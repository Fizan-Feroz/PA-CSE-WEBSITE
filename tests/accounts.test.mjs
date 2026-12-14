import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { createApp, createNodeServer } from '../server/index.mjs';
import { createMemoryStore, createFileStore } from '../server/lib/store.mjs';
import { createActivityLog } from '../server/lib/activity.mjs';
import { hashPassword, signFacultySessionToken } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { createWhatsAppProcessor } from '../server/lib/whatsapp.mjs';
import { upsertUsers } from '../scripts/seed-allowlist.mjs';
import { PERMISSIONS } from '../shared/permissions.js';

const execFileAsync = promisify(execFile);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEED_SCRIPT = path.join(ROOT_DIR, 'scripts', 'seed-allowlist.mjs');
const baseContent = await loadBaseContent();
const sampleNotice = baseContent.notices[0];
const sampleFaculty = baseContent.faculty[0];

function makeJsonReq(url, { method = 'GET', token = '', body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
}

async function readJson(res) {
  return res.json();
}

function makeTestUsers() {
  return [
    {
      username: 'hod@pace.edu.in',
      name: 'Dr. HOD',
      role: 'hod',
      phone: '+919876543210',
      passwordHash: hashPassword('hod-secret-123')
    },
    {
      username: 'alice@pace.edu.in',
      name: 'Prof. Alice',
      role: 'faculty',
      phone: '+919876543211',
      passwordHash: hashPassword('alice-secret-123')
    },
    {
      username: 'bob@pace.edu.in',
      name: 'Prof. Bob',
      role: 'faculty',
      phone: '+919876543212',
      passwordHash: hashPassword('bob-secret-123'),
      active: false
    },
    {
      username: 'coord@pace.edu.in',
      name: 'Student Coord',
      role: 'coordinator',
      phone: '+919876543213',
      passwordHash: hashPassword('coord-secret-123')
    }
  ];
}

async function loginAs(app, username, password) {
  const res = await app.handleRequest(
    makeJsonReq('http://local/api/faculty-login', {
      method: 'POST',
      body: { username, password }
    })
  );
  const data = await readJson(res);
  return { status: res.status, data };
}

function createDraftAgent() {
  let seq = 0;
  return {
    async proposeOps({ text }) {
      seq += 1;
      if (text.includes('HOD_ONLY')) {
        return {
          reply: 'Drafted faculty office update.',
          summary: 'Update faculty office',
          ops: [
            {
              op: 'update',
              collection: 'faculty',
              id: sampleFaculty.id,
              fields: { office: `Room ${200 + seq}` }
            }
          ]
        };
      }
      return {
        reply: 'Drafted notice.',
        summary: `Notice ${seq}`,
        ops: [
          {
            op: 'add',
            collection: 'notices',
            id: `not-acc-${seq}`,
            fields: { ...sampleNotice, id: `not-acc-${seq}`, title: `Title ${seq}` }
          }
        ]
      };
    }
  };
}

async function makeTempDir(t) {
  const base = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(base, { recursive: true });
  const dir = await fs.mkdtemp(path.join(base, 'pace-accounts-test-'));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test('legacy accounts without new fields keep working and return sanitized PublicAccount', async (t) => {
  const store = createMemoryStore({ allowlist: makeTestUsers() });
  const app = await createApp({ store, baseContent, agent: createDraftAgent() });
  t.after(() => app.close());

  assert.equal(app.activity.dbPath, ':memory:');

  const login = await loginAs(app, 'alice@pace.edu.in', 'alice-secret-123');
  assert.equal(login.status, 200);
  assert.ok(login.data.token);
  assert.equal(login.data.user.username, 'alice@pace.edu.in');
  assert.equal(login.data.user.active, true);
  assert.equal(login.data.user.mustChangePassword, false);
  assert.deepEqual(login.data.user.permissions, []);
  assert.equal(login.data.user.directoryId, '');
  assert.deepEqual(login.data.user.effectivePermissions, [
    PERMISSIONS.SUBMIT_CONTENT,
    PERMISSIONS.APPROVE_OWN
  ]);
  assert.equal(Object.hasOwn(login.data.user, 'passwordHash'), false);
  assert.equal(Object.hasOwn(login.data.user, 'pwVersion'), false);

  const meRes = await app.handleRequest(makeJsonReq('http://local/api/me', { token: login.data.token }));
  assert.equal(meRes.status, 200);
  const meJson = await readJson(meRes);
  assert.equal(meJson.user.username, 'alice@pace.edu.in');

  const propRes = await app.handleRequest(
    makeJsonReq('http://local/api/proposals', { token: login.data.token })
  );
  assert.equal(propRes.status, 200);
});

// Allowlisted, but with a role that may not sign in.
const guestUser = () => ({
  username: 'guest@pace.edu.in',
  name: 'Guest',
  role: 'guest',
  phone: '+919876543214',
  passwordHash: hashPassword('guest-secret-123')
});

test('login returns identical 401 for wrong password, unknown user, disabled account, and a role that cannot sign in', async (t) => {
  const store = createMemoryStore({ allowlist: [...makeTestUsers(), guestUser()] });
  const app = await createApp({ store, baseContent });
  t.after(() => app.close());

  const wrongPw = await loginAs(app, 'alice@pace.edu.in', 'wrong-pass');
  const unknown = await loginAs(app, 'nobody@pace.edu.in', 'alice-secret-123');
  const disabled = await loginAs(app, 'bob@pace.edu.in', 'bob-secret-123');
  const guest = await loginAs(app, 'guest@pace.edu.in', 'guest-secret-123');

  for (const res of [wrongPw, unknown, disabled, guest]) {
    assert.equal(res.status, 401);
    assert.deepEqual(res.data, wrongPw.data);
  }

  const coord = await loginAs(app, 'coord@pace.edu.in', 'coord-secret-123');
  assert.equal(coord.status, 200);
  assert.deepEqual(coord.data.user.effectivePermissions, [PERMISSIONS.SUBMIT_CONTENT]);
});

test('disabled accounts receive 403 across auth routes, pipeline, and WhatsApp', async (t) => {
  const users = [...makeTestUsers(), guestUser()];
  const store = createMemoryStore({ allowlist: users });
  let aiCalls = 0;
  const app = await createApp({
    store,
    baseContent,
    agent: {
      async proposeOps() {
        aiCalls += 1;
        return { reply: 'Should not run', summary: '', ops: [] };
      }
    }
  });
  t.after(() => app.close());

  // Alice logs in while active, then is disabled via store/PATCH.
  const aliceLogin = await loginAs(app, 'alice@pace.edu.in', 'alice-secret-123');
  assert.equal(aliceLogin.status, 200);
  const hodLogin = await loginAs(app, 'hod@pace.edu.in', 'hod-secret-123');

  const disableRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'alice@pace.edu.in', active: false }
    })
  );
  assert.equal(disableRes.status, 200);
  assert.equal((await readJson(disableRes)).account.active, false);

  // Every authenticated endpoint rejects Alice's still-unexpired token with 403.
  const endpoints = [
    ['GET', '/api/me'],
    ['POST', '/api/me/password', { currentPassword: 'alice-secret-123', newPassword: 'new-password-1' }],
    ['GET', '/api/proposals'],
    ['POST', '/api/chat', { text: 'Hello' }],
    ['POST', '/api/decide', { action: 'undo' }],
    ['POST', '/api/submit', { ops: [{ op: 'remove', collection: 'notices', id: sampleNotice.id }] }],
    ['GET', '/api/accounts'],
    ['POST', '/api/accounts', { username: 'x123', name: 'X', role: 'faculty' }],
    ['PATCH', '/api/accounts', { username: 'alice@pace.edu.in', active: true }],
    ['POST', '/api/accounts/reset', { username: 'alice@pace.edu.in' }],
    ['GET', '/api/logs']
  ];
  for (const [method, route, body] of endpoints) {
    const res = await app.handleRequest(
      makeJsonReq(`http://local${route}`, { method, token: aliceLogin.data.token, body })
    );
    assert.equal(res.status, 403, `Expected 403 for disabled user on ${method} ${route}`);
  }

  // Disabled account on WhatsApp is refused with status 403 and zero AI calls.
  const sentTexts = [];
  const waMock = {
    async sendText(to, body) {
      sentTexts.push({ to, body });
    },
    async sendApprovalButtons() {
      throw new Error('Should not send approval buttons to disabled user');
    }
  };
  const processWa = createWhatsAppProcessor({
    store,
    pipeline: app.pipeline,
    whatsapp: waMock
  });

  const waOutcomes = await processWa({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              messages: [
                { from: '919876543211', id: 'wamid.dis.1', type: 'text', text: { body: 'Post notice' } },
                {
                  from: '919876543214',
                  id: 'wamid.guest.1',
                  type: 'text',
                  text: { body: 'Guest message' }
                }
              ]
            }
          }
        ]
      }
    ]
  });

  assert.equal(aiCalls, 0);
  assert.equal(waOutcomes[0].skipped, true);
  assert.equal(waOutcomes[0].reason, 'disabled');
  assert.equal(waOutcomes[0].status, 403);
  assert.equal(waOutcomes[1].skipped, true);
  assert.equal(waOutcomes[1].status, 403);
  assert.equal(sentTexts.length, 2);
  assert.match(sentTexts[0].body, /disabled/i);

  // Direct pipeline calls also reject disabled user with 403.
  const disabledAlice = await app.pipeline.findUser({ username: 'alice@pace.edu.in' });
  await assert.rejects(
    () => app.pipeline.propose({ user: disabledAlice, text: 'Test' }),
    (err) => err.status === 403
  );
  const decideDisabled = await app.pipeline.decide({ user: disabledAlice, action: 'undo' });
  assert.equal(decideDisabled.ok, false);
});

test('forced password change, validation, rate limit, and old token invalidation', async (t) => {
  const store = createMemoryStore({ allowlist: makeTestUsers() });
  const app = await createApp({ store, baseContent, agent: createDraftAgent() });
  t.after(() => app.close());

  const hodLogin = await loginAs(app, 'hod@pace.edu.in', 'hod-secret-123');

  // Create new faculty account with directoryId and extra permission.
  const createRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'POST',
      token: hodLogin.data.token,
      body: {
        username: 'carol@pace.edu.in',
        name: 'Prof. Carol',
        role: 'faculty',
        phone: '+919876543215',
        directoryId: sampleFaculty.id,
        permissions: [PERMISSIONS.VIEW_ALL_LOGS]
      }
    })
  );
  assert.equal(createRes.status, 201);
  const created = await readJson(createRes);
  assert.ok(created.temporaryPassword.length >= 12);
  assert.equal(created.account.mustChangePassword, true);
  assert.equal(created.account.directoryId, sampleFaculty.id);
  assert.deepEqual(created.account.permissions, [PERMISSIONS.VIEW_ALL_LOGS]);
  assert.equal(Object.hasOwn(created.account, 'passwordHash'), false);
  assert.equal(Object.hasOwn(created.account, 'pwVersion'), false);

  // Duplicate username -> 409.
  const dupRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'POST',
      token: hodLogin.data.token,
      body: { username: 'CAROL@pace.edu.in', name: 'Dup', role: 'faculty' }
    })
  );
  assert.equal(dupRes.status, 409);

  // Carol logs in with temporary password.
  const tempLogin = await loginAs(app, 'carol@pace.edu.in', created.temporaryPassword);
  assert.equal(tempLogin.status, 200);
  assert.equal(tempLogin.data.user.mustChangePassword, true);
  const oldToken = tempLogin.data.token;

  // GET /api/me is allowed; all other authenticated routes return 403 PASSWORD_CHANGE_REQUIRED.
  const meOk = await app.handleRequest(makeJsonReq('http://local/api/me', { token: oldToken }));
  assert.equal(meOk.status, 200);

  for (const [method, route, body] of [
    ['GET', '/api/proposals'],
    ['POST', '/api/chat', { text: 'Draft notice' }],
    ['POST', '/api/decide', { action: 'undo' }],
    ['GET', '/api/logs']
  ]) {
    const blocked = await app.handleRequest(
      makeJsonReq(`http://local${route}`, { method, token: oldToken, body })
    );
    assert.equal(blocked.status, 403);
    const errBody = await readJson(blocked);
    assert.equal(errBody.code, 'PASSWORD_CHANGE_REQUIRED');
  }

  // Validation checks on POST /api/me/password.
  const shortPw = await app.handleRequest(
    makeJsonReq('http://local/api/me/password', {
      method: 'POST',
      token: oldToken,
      body: { currentPassword: created.temporaryPassword, newPassword: 'short' }
    })
  );
  assert.equal(shortPw.status, 400);

  const samePw = await app.handleRequest(
    makeJsonReq('http://local/api/me/password', {
      method: 'POST',
      token: oldToken,
      body: {
        currentPassword: created.temporaryPassword,
        newPassword: created.temporaryPassword
      }
    })
  );
  assert.equal(samePw.status, 400);

  const wrongCurr = await app.handleRequest(
    makeJsonReq('http://local/api/me/password', {
      method: 'POST',
      token: oldToken,
      body: { currentPassword: 'wrong-password', newPassword: 'carol-new-password-1' }
    })
  );
  assert.equal(wrongCurr.status, 403);

  // Successful password change clears mustChangePassword and invalidates old token.
  const changeOk = await app.handleRequest(
    makeJsonReq('http://local/api/me/password', {
      method: 'POST',
      token: oldToken,
      body: {
        currentPassword: created.temporaryPassword,
        newPassword: 'carol-new-password-1'
      }
    })
  );
  assert.equal(changeOk.status, 200);
  const changed = await readJson(changeOk);
  assert.equal(changed.user.mustChangePassword, false);
  assert.ok(changed.token);
  assert.notEqual(changed.token, oldToken);

  // Old token stops working (401).
  const oldMe = await app.handleRequest(makeJsonReq('http://local/api/me', { token: oldToken }));
  assert.equal(oldMe.status, 401);
  const oldProps = await app.handleRequest(
    makeJsonReq('http://local/api/proposals', { token: oldToken })
  );
  assert.equal(oldProps.status, 401);

  // New token works normally.
  const newProps = await app.handleRequest(
    makeJsonReq('http://local/api/proposals', { token: changed.token })
  );
  assert.equal(newProps.status, 200);

  // Failed password change tries are rate limited after 5 wrong attempts.
  for (let i = 0; i < 5; i += 1) {
    const failRes = await app.handleRequest(
      makeJsonReq('http://local/api/me/password', {
        method: 'POST',
        token: changed.token,
        body: { currentPassword: 'bad-guess', newPassword: 'another-valid-password' }
      })
    );
    assert.equal(failRes.status, 403);
  }
  const lockedRes = await app.handleRequest(
    makeJsonReq('http://local/api/me/password', {
      method: 'POST',
      token: changed.token,
      body: { currentPassword: 'carol-new-password-1', newPassword: 'another-valid-password' }
    })
  );
  assert.equal(lockedRes.status, 429);

  // Resetting Carol's password bumps pwVersion and invalidates changed.token.
  const resetRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts/reset', {
      method: 'POST',
      token: hodLogin.data.token,
      body: { username: 'carol@pace.edu.in' }
    })
  );
  assert.equal(resetRes.status, 200);
  const resetJson = await readJson(resetRes);
  assert.equal(resetJson.account.mustChangePassword, true);
  assert.ok(resetJson.temporaryPassword.length >= 12);
  assert.notEqual(resetJson.temporaryPassword, created.temporaryPassword);

  const afterResetMe = await app.handleRequest(
    makeJsonReq('http://local/api/me', { token: changed.token })
  );
  assert.equal(afterResetMe.status, 401);

  // Ensure neither temporary password nor new passwords ever appeared in activity logs.
  const allLogs = app.activity.query({ limit: 200 });
  const serializedLogs = JSON.stringify(allLogs.entries);
  assert.equal(serializedLogs.includes(created.temporaryPassword), false);
  assert.equal(serializedLogs.includes(resetJson.temporaryPassword), false);
  assert.equal(serializedLogs.includes('carol-new-password-1'), false);
});

test('account management validation, no delete endpoint, and last-HOD protection (including concurrent)', async (t) => {
  const store = createMemoryStore({ allowlist: makeTestUsers() });
  const app = await createApp({ store, baseContent });
  t.after(() => app.close());

  const hodLogin = await loginAs(app, 'hod@pace.edu.in', 'hod-secret-123');
  const aliceLogin = await loginAs(app, 'alice@pace.edu.in', 'alice-secret-123');

  // Non-HOD cannot manage accounts even if granted other extra permissions.
  const grantRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: {
        username: 'alice@pace.edu.in',
        permissions: [PERMISSIONS.VIEW_ALL_LOGS, PERMISSIONS.APPROVE_ALL]
      }
    })
  );
  assert.equal(grantRes.status, 200);

  for (const [method, route, body] of [
    ['GET', '/api/accounts'],
    ['POST', '/api/accounts', { username: 'newuser', name: 'New', role: 'faculty' }],
    ['PATCH', '/api/accounts', { username: 'alice@pace.edu.in', name: 'Hacked' }],
    ['POST', '/api/accounts/reset', { username: 'hod@pace.edu.in' }]
  ]) {
    const res = await app.handleRequest(
      makeJsonReq(`http://local${route}`, { method, token: aliceLogin.data.token, body })
    );
    assert.equal(res.status, 403);
  }

  // No DELETE endpoint on /api/accounts.
  const delRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', { method: 'DELETE', token: hodLogin.data.token })
  );
  assert.equal(delRes.status, 405);

  // Unknown fields on PATCH -> 400; invalid permission / directoryId -> 400.
  const unknownPatch = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'alice@pace.edu.in', pwVersion: 99 }
    })
  );
  assert.equal(unknownPatch.status, 400);

  const badPerm = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'POST',
      token: hodLogin.data.token,
      body: {
        username: 'badperm',
        name: 'Bad Perm',
        role: 'faculty',
        permissions: [PERMISSIONS.MANAGE_ACCOUNTS]
      }
    })
  );
  assert.equal(badPerm.status, 400);

  const badDir = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'POST',
      token: hodLogin.data.token,
      body: {
        username: 'baddir',
        name: 'Bad Dir',
        role: 'faculty',
        directoryId: 'fac-does-not-exist'
      }
    })
  );
  assert.equal(badDir.status, 400);

  // Add a second INACTIVE HOD: disabling/demoting the only ACTIVE HOD must still fail with 409.
  await store.transact(async (tx) => {
    const list = await tx.readAllowlist();
    list.push({
      username: 'inactive_hod@pace.edu.in',
      name: 'Retired HOD',
      role: 'hod',
      phone: '',
      passwordHash: hashPassword('retired-hod-123'),
      active: false
    });
    await tx.writeAllowlist(list);
  });

  const demoteLast = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'hod@pace.edu.in', role: 'faculty' }
    })
  );
  assert.equal(demoteLast.status, 409);

  const disableLast = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'hod@pace.edu.in', active: false }
    })
  );
  assert.equal(disableLast.status, 409);

  // Promote Alice to HOD so there are 2 active HODs, then concurrently try to disable both.
  const promoteAlice = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'alice@pace.edu.in', role: 'hod' }
    })
  );
  assert.equal(promoteAlice.status, 200);

  const [r1, r2] = await Promise.all([
    app.handleRequest(
      makeJsonReq('http://local/api/accounts', {
        method: 'PATCH',
        token: hodLogin.data.token,
        body: { username: 'hod@pace.edu.in', active: false }
      })
    ),
    app.handleRequest(
      makeJsonReq('http://local/api/accounts', {
        method: 'PATCH',
        token: aliceLogin.data.token,
        body: { username: 'alice@pace.edu.in', active: false }
      })
    )
  ]);

  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  // Verify GET /api/accounts still shows exactly one active HOD and zero secrets.
  const activeToken = r1.status === 200 ? aliceLogin.data.token : hodLogin.data.token;
  const listRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', { token: activeToken })
  );
  assert.equal(listRes.status, 200);
  const { accounts } = await readJson(listRes);
  assert.equal(accounts.filter((a) => a.role === 'hod' && a.active).length, 1);
  for (const acc of accounts) {
    assert.equal(Object.hasOwn(acc, 'passwordHash'), false);
    assert.equal(Object.hasOwn(acc, 'pwVersion'), false);
  }
});

test('content.approveAll lets a faculty grantee approve and undo HOD-level and others proposals', async (t) => {
  const store = createMemoryStore({ allowlist: makeTestUsers() });
  const app = await createApp({ store, baseContent, agent: createDraftAgent() });
  t.after(() => app.close());

  const hodLogin = await loginAs(app, 'hod@pace.edu.in', 'hod-secret-123');
  const aliceLogin = await loginAs(app, 'alice@pace.edu.in', 'alice-secret-123');

  // Create third faculty member Dave and draft a notice + an HOD-only proposal by Dave.
  await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'POST',
      token: hodLogin.data.token,
      body: { username: 'dave@pace.edu.in', name: 'Prof. Dave', role: 'faculty' }
    })
  );
  const daveUser = await app.pipeline.findUser({ username: 'dave@pace.edu.in' });
  const daveNotice = await app.pipeline.propose({ user: daveUser, text: 'Notice by Dave' });
  const hodLevel = await app.pipeline.propose({ user: daveUser, text: 'HOD_ONLY office change' });

  // Without approveAll, Alice sees neither in pending and cannot approve either.
  const beforeList = await readJson(
    await app.handleRequest(makeJsonReq('http://local/api/proposals', { token: aliceLogin.data.token }))
  );
  assert.equal(beforeList.pending.length, 0);

  const deniedApprove = await app.handleRequest(
    makeJsonReq('http://local/api/decide', {
      method: 'POST',
      token: aliceLogin.data.token,
      body: { action: 'approve', id: hodLevel.proposal.id }
    })
  );
  assert.equal(deniedApprove.status, 403);

  // Grant content.approveAll to Alice.
  const patchRes = await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'alice@pace.edu.in', permissions: [PERMISSIONS.APPROVE_ALL] }
    })
  );
  assert.equal(patchRes.status, 200);

  // Alice's pending queue now includes both proposals, and she can approve & undo HOD-level work.
  const afterList = await readJson(
    await app.handleRequest(makeJsonReq('http://local/api/proposals', { token: aliceLogin.data.token }))
  );
  assert.equal(afterList.pending.length, 2);

  const approveNotice = await app.handleRequest(
    makeJsonReq('http://local/api/decide', {
      method: 'POST',
      token: aliceLogin.data.token,
      body: { action: 'approve', id: daveNotice.proposal.id }
    })
  );
  assert.equal(approveNotice.status, 200);

  const approveHod = await app.handleRequest(
    makeJsonReq('http://local/api/decide', {
      method: 'POST',
      token: aliceLogin.data.token,
      body: { action: 'approve', id: hodLevel.proposal.id }
    })
  );
  assert.equal(approveHod.status, 200);
  assert.equal((await readJson(approveHod)).version, 2);

  const undoHod = await app.handleRequest(
    makeJsonReq('http://local/api/decide', {
      method: 'POST',
      token: aliceLogin.data.token,
      body: { action: 'undo' }
    })
  );
  assert.equal(undoHod.status, 200);
  assert.equal((await readJson(undoHod)).version, 1);

  // WhatsApp also sends Approve/Reject buttons to Alice for HOD-only proposals.
  const sentButtons = [];
  const processWa = createWhatsAppProcessor({
    store,
    pipeline: app.pipeline,
    whatsapp: {
      async sendText() {},
      async sendApprovalButtons(to, bodyText, proposalId) {
        sentButtons.push({ to, bodyText, proposalId });
      }
    }
  });
  const waOutcome = await processWa({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              messages: [
                { from: '919876543211', id: 'wamid.grant.1', type: 'text', text: { body: 'HOD_ONLY wa' } }
              ]
            }
          }
        ]
      }
    ]
  });
  assert.equal(waOutcome[0].handled, 'buttons_sent');
  assert.equal(sentButtons.length, 1);
});

test('activity log visibility, cursor pagination, inclusive date filters, retention, and failure tolerance', async (t) => {
  const tempDir = await makeTempDir(t);
  let currentMs = Date.parse('2026-12-14T12:00:00.000Z');
  const store = createFileStore(tempDir);
  await store.setAllowlist(makeTestUsers());

  const app = await createApp({
    store,
    baseContent,
    agent: createDraftAgent(),
    now: () => currentMs
  });
  t.after(() => app.close());

  // Building the server must not create a database file; the first log entry does.
  await assert.rejects(fs.stat(path.join(tempDir, 'portal.db')), { code: 'ENOENT' });

  // Login failures: existing user logs username; nonexistent user logs "(unknown)".
  await loginAs(app, 'alice@pace.edu.in', 'wrong-pw');
  await loginAs(app, 'nonexistent-user@pace.edu.in', 'secret-pw-attempt');
  assert.ok((await fs.stat(path.join(tempDir, 'portal.db'))).isFile());

  const hodLogin = await loginAs(app, 'hod@pace.edu.in', 'hod-secret-123');
  const aliceLogin = await loginAs(app, 'alice@pace.edu.in', 'alice-secret-123');

  // Proposal submit & reject by Alice, with secret message text that must NEVER appear in logs.
  const secretMessage = 'PRIVATE_CHAT_TEXT_DO_NOT_LOG_12345';
  const propRes = await app.handleRequest(
    makeJsonReq('http://local/api/chat', {
      method: 'POST',
      token: aliceLogin.data.token,
      body: { text: secretMessage }
    })
  );
  assert.equal(propRes.status, 200);
  const { proposal } = await readJson(propRes);

  const rejectRes = await app.handleRequest(
    makeJsonReq('http://local/api/decide', {
      method: 'POST',
      token: aliceLogin.data.token,
      body: { action: 'reject', id: proposal.id }
    })
  );
  assert.equal(rejectRes.status, 200);

  // Without logs.viewAll, Alice is forced to see only her own entries even if passing ?actor=hod.
  const aliceLogsRes = await app.handleRequest(
    makeJsonReq('http://local/api/logs?actor=hod@pace.edu.in', {
      token: aliceLogin.data.token
    })
  );
  assert.equal(aliceLogsRes.status, 200);
  const aliceLogs = await readJson(aliceLogsRes);
  assert.ok(aliceLogs.entries.length >= 4);
  assert.ok(aliceLogs.entries.every((e) => e.actor === 'alice@pace.edu.in'));
  assert.equal(JSON.stringify(aliceLogs.entries).includes(secretMessage), false);
  assert.equal(JSON.stringify(aliceLogs.entries).includes('secret-pw-attempt'), false);

  // Grant logs.viewAll to Alice -> now she can see HOD and "(unknown)" entries.
  await app.handleRequest(
    makeJsonReq('http://local/api/accounts', {
      method: 'PATCH',
      token: hodLogin.data.token,
      body: { username: 'alice@pace.edu.in', permissions: [PERMISSIONS.VIEW_ALL_LOGS] }
    })
  );

  const unknownLogs = await readJson(
    await app.handleRequest(
      makeJsonReq('http://local/api/logs?actor=(unknown)&action=login.failed', {
        token: aliceLogin.data.token
      })
    )
  );
  assert.equal(unknownLogs.entries.length, 1);
  assert.equal(unknownLogs.entries[0].actor, '(unknown)');
  assert.equal(unknownLogs.entries[0].result, 'denied');

  // Cursor pagination (newest first, limit, nextBefore).
  const page1 = await readJson(
    await app.handleRequest(
      makeJsonReq('http://local/api/logs?limit=2', { token: hodLogin.data.token })
    )
  );
  assert.equal(page1.entries.length, 2);
  assert.ok(page1.entries[0].id > page1.entries[1].id);
  assert.equal(page1.nextBefore, page1.entries[1].id);

  const page2 = await readJson(
    await app.handleRequest(
      makeJsonReq(`http://local/api/logs?limit=2&before=${page1.nextBefore}`, {
        token: hodLogin.data.token
      })
    )
  );
  assert.equal(page2.entries.length, 2);
  assert.ok(page2.entries[0].id < page1.entries[1].id);

  // Inclusive from/to date filters (date-only includes same-day timestamps).
  const sameDay = await readJson(
    await app.handleRequest(
      makeJsonReq('http://local/api/logs?from=2026-12-14&to=2026-12-14', {
        token: hodLogin.data.token
      })
    )
  );
  assert.ok(sameDay.entries.length >= 6);

  const futureDay = await readJson(
    await app.handleRequest(
      makeJsonReq('http://local/api/logs?from=2026-12-15&to=2026-12-15', {
        token: hodLogin.data.token
      })
    )
  );
  assert.equal(futureDay.entries.length, 0);
  assert.equal(futureDay.nextBefore, null);

  // 12-month retention: insert an entry > 12 months old, write a new entry, verify old entry pruned.
  const directActivity = createActivityLog({ dataDir: tempDir, now: () => currentMs });
  directActivity.log({
    actor: 'alice@pace.edu.in',
    action: 'login',
    target: 'alice@pace.edu.in',
    result: 'ok',
    at: '2025-12-14T11:59:59.000Z'
  });
  directActivity.log({
    actor: 'alice@pace.edu.in',
    action: 'login',
    target: 'alice@pace.edu.in',
    result: 'ok',
    at: '2026-12-14T12:05:00.000Z'
  });
  const afterPrune = directActivity.query({ from: '2025-01-01', to: '2026-12-31', limit: 200 });
  assert.equal(
    afterPrune.entries.some((e) => e.at === '2025-12-14T11:59:59.000Z'),
    false
  );

  // Log write failure prints to console and does not fail requests.
  const errors = [];
  const origConsoleError = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  try {
    const failingApp = await createApp({
      store: createMemoryStore({ allowlist: makeTestUsers() }),
      baseContent,
      activity: {
        log() {
          throw new Error('simulated sqlite disk full');
        },
        query() {
          return { entries: [], nextBefore: null };
        },
        close() {}
      }
    });
    const okLogin = await loginAs(failingApp, 'alice@pace.edu.in', 'alice-secret-123');
    assert.equal(okLogin.status, 200);
    assert.ok(errors.some((line) => line.includes('simulated sqlite disk full')));
    failingApp.close();
  } finally {
    console.error = origConsoleError;
  }
});

test('seed-allowlist preserves active, permissions, directoryId and bumps pwVersion (invalidating old tokens)', async (t) => {
  const tempDir = await makeTempDir(t);
  const store = createFileStore(tempDir);

  await store.setAllowlist([
    {
      username: 'alice@pace.edu.in',
      phone: '+919876543211',
      name: 'Prof. Alice',
      role: 'faculty',
      passwordHash: hashPassword('initial-pass-123'),
      active: false,
      permissions: [PERMISSIONS.VIEW_ALL_LOGS],
      directoryId: sampleFaculty.id,
      pwVersion: 2,
      createdAt: '2026-01-01T00:00:00.000Z'
    }
  ]);

  // Verify upsertUsers directly.
  const existing = await store.getAllowlist();
  const merged = upsertUsers(existing, [
    {
      username: 'alice@pace.edu.in',
      phone: '+919876543299',
      name: 'Prof. Alice Updated',
      role: 'faculty',
      passwordHash: hashPassword('second-pass-123')
    }
  ]);
  assert.equal(merged[0].active, false);
  assert.deepEqual(merged[0].permissions, [PERMISSIONS.VIEW_ALL_LOGS]);
  assert.equal(merged[0].directoryId, sampleFaculty.id);
  assert.equal(merged[0].pwVersion, 3);
  assert.equal(merged[0].createdAt, '2026-01-01T00:00:00.000Z');

  // Also test real CLI execution against tempDir, then verify old token becomes invalid.
  await store.setAllowlist([
    {
      username: 'alice@pace.edu.in',
      phone: '+919876543211',
      name: 'Prof. Alice',
      role: 'faculty',
      passwordHash: hashPassword('initial-pass-123'),
      active: true,
      permissions: [PERMISSIONS.APPROVE_ALL],
      directoryId: sampleFaculty.id,
      pwVersion: 1
    }
  ]);

  const app = await createApp({ store, baseContent });
  t.after(() => app.close());

  const loginBefore = await loginAs(app, 'alice@pace.edu.in', 'initial-pass-123');
  assert.equal(loginBefore.status, 200);
  const oldToken = loginBefore.data.token;

  await execFileAsync(
    process.execPath,
    [
      SEED_SCRIPT,
      '--data-dir',
      tempDir,
      '--username',
      'alice@pace.edu.in',
      '--name',
      'Prof. Alice Renamed',
      '--role',
      'faculty',
      '--phone',
      '+919876543211'
    ],
    {
      env: { ...process.env, NEW_PASSWORD: 'cli-updated-password' }
    }
  );

  const afterSeed = await app.pipeline.findUser({ username: 'alice@pace.edu.in' });
  assert.equal(afterSeed.active, true);
  assert.deepEqual(afterSeed.permissions, [PERMISSIONS.APPROVE_ALL]);
  assert.equal(afterSeed.directoryId, sampleFaculty.id);
  assert.equal(afterSeed.pwVersion, 2);

  // Old token fails with 401; new password works.
  const oldMe = await app.handleRequest(makeJsonReq('http://local/api/me', { token: oldToken }));
  assert.equal(oldMe.status, 401);

  const loginAfter = await loginAs(app, 'alice@pace.edu.in', 'cli-updated-password');
  assert.equal(loginAfter.status, 200);
  assert.deepEqual(loginAfter.data.user.permissions, [PERMISSIONS.APPROVE_ALL]);
  assert.equal(loginAfter.data.user.directoryId, sampleFaculty.id);
});

test('HTTP server round-trip enforces auth and PublicAccount over real sockets', async (t) => {
  const store = createMemoryStore({ allowlist: makeTestUsers() });
  const app = await createApp({ store, baseContent });
  const port = (Number(process.env.ORCH_PORT_BASE) || 20460) + 5;
  const server = createNodeServer(app, { port });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    app.close();
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const loginRes = await fetch(`${baseUrl}/api/faculty-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'hod@pace.edu.in', password: 'hod-secret-123' })
  });
  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();

  const badQuery = await fetch(`${baseUrl}/api/logs?from=not-a-date`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(badQuery.status, 400);

  const badBefore = await fetch(`${baseUrl}/api/logs?before=abc`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(badBefore.status, 400);

  const badLimit = await fetch(`${baseUrl}/api/logs?limit=0`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(badLimit.status, 400);

  // Verify limit > 200 is clamped to 200 cleanly.
  for (let i = 0; i < 205; i += 1) {
    app.activity.log({
      actor: 'hod@pace.edu.in',
      action: 'login',
      target: 'hod@pace.edu.in',
      result: 'ok'
    });
  }
  const cappedRes = await fetch(`${baseUrl}/api/logs?limit=500`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(cappedRes.status, 200);
  const cappedJson = await cappedRes.json();
  assert.equal(cappedJson.entries.length, 200);
  assert.equal(cappedJson.nextBefore, cappedJson.entries.at(-1).id);

  const logsRes = await fetch(`${baseUrl}/api/logs?limit=1`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(logsRes.status, 200);
  const { entries } = await logsRes.json();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].action, 'login');
  assert.equal(signFacultySessionToken({ username: 'x', name: 'X', role: 'faculty' }).split('.').length, 3);
});
