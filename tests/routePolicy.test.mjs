import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createApp } from '../server/index.mjs';
import { createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword, signFacultySessionToken, signStudentSessionToken } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { createGeminiAgent } from '../server/lib/agent.mjs';
import { ROUTES, findRoute, viewerMayUse, VIEWER_KINDS } from '../server/lib/routePolicy.mjs';
import { assertActiveHodRemains } from '../scripts/seed-allowlist.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseContent = await loadBaseContent();
const NOW = Date.parse('2026-09-15T06:00:00Z');
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

const account = (username, role, extra = {}) => ({
  username,
  name: username,
  role,
  passwordHash: hashPassword('staff-secret-123'),
  ...extra
});

async function setup(t, { content, options = {} } = {}) {
  const app = await createApp({
    store: createMemoryStore({
      allowlist: [
        account('hod', 'hod'),
        account('alice', 'faculty'),
        account('teacher', 'faculty'),
        account('coord', 'coordinator')
      ],
      ...(content ? { content } : {})
    }),
    baseContent,
    now: () => NOW,
    ...options
  });
  t.after(() => app.close());

  app.students.transaction((q) => {
    q.insertStudent({ usn: '4PA25CS001', name: 'Asha', section: 'CSE-3A', scheme: '2025', passwordHash: hashPassword('x-secret-123') });
    q.setClassTeacher({ section: 'CSE-3A', faculty: 'teacher' });
  });
  const staff = (username) => signFacultySessionToken({ username }, { now: () => NOW });
  const tokens = {
    visitor: '',
    student: signStudentSessionToken({ usn: '4PA25CS001', pwVersion: 0 }, { now: () => NOW }),
    coordinator: staff('coord'),
    faculty: staff('alice'),
    classTeacher: staff('teacher'),
    hod: staff('hod')
  };
  async function call(method, route, { token = '', body } = {}) {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await app.handleRequest(
      new Request(`http://local${route}`, {
        method,
        headers,
        body: body === undefined || method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body)
      })
    );
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      // not JSON (CSV, files)
    }
    return { status: res.status, data, headers: res.headers };
  }
  return { app, tokens, call };
}

const kindOf = { visitor: 'visitor', student: 'student', coordinator: 'coordinator', faculty: 'faculty', classTeacher: 'faculty', hod: 'hod' };
const permissionsOf = { hod: ['accounts.manage'] };

// What the table says a viewer should get when the route refuses them.
function expectedRefusal(who, viewerName) {
  const kind = kindOf[viewerName];
  const holds = (entry) => (entry.includes('.') ? (permissionsOf[kind] || []).includes(entry) : entry === kind);
  if (who.some(holds)) return null;
  if (viewerName === 'visitor') return 401;
  const studentRoute = who.includes('student') && !who.some((e) => ['coordinator', 'faculty', 'hod'].includes(e));
  return (kind === 'student') !== studentRoute ? 401 : 403;
}

const concretePath = (pattern) => pattern.replace(/:[a-z]+/g, 'gal-0');

test('every route and method, as every kind of caller, gets the status the table promises', async (t) => {
  const { tokens, call } = await setup(t);
  let checked = 0;
  for (const [pattern] of ROUTES) {
    for (const method of METHODS) {
      const found = findRoute(concretePath(pattern), method);
      assert.ok(found.known, pattern);
      for (const [viewerName, token] of Object.entries(tokens)) {
        const label = `${viewerName} ${method} ${pattern}`;
        const res = await call(method, concretePath(pattern), { token, body: {} });
        checked += 1;
        if (!found.rule) {
          assert.equal(res.status, 405, label);
          continue;
        }
        const refusal = expectedRefusal(found.rule[2], viewerName);
        if (refusal) {
          assert.equal(res.status, refusal, label);
        } else if (pattern === '/api/class-teachers' && method === 'GET') {
          // Listed for GET only so coordinators are told 403; the handler itself answers 405.
          assert.equal(res.status, 405, label);
        } else {
          assert.ok(![401, 405].includes(res.status), `${label} -> ${res.status}`);
        }
      }
    }
  }
  assert.ok(checked > 500);
});

test('a path that is not in the table is 404 for everyone, even the HOD', async (t) => {
  const { tokens, call } = await setup(t);
  for (const token of Object.values(tokens)) {
    assert.equal((await call('GET', '/api/nope', { token })).status, 404);
    assert.equal((await call('POST', '/api/accounts/delete-all', { token, body: {} })).status, 404);
    assert.equal((await call('GET', '/api/feedback/forms/a/b/c', { token })).status, 404);
  }
});

test('spot checks that do not lean on the table', async (t) => {
  const { tokens, call } = await setup(t);
  const expectStatus = async (who, method, route, status) =>
    assert.equal((await call(method, route, { token: tokens[who], body: {} })).status, status, `${who} ${method} ${route}`);
  await expectStatus('visitor', 'GET', '/api/me', 401);
  await expectStatus('visitor', 'GET', '/api/accounts', 401);
  await expectStatus('faculty', 'GET', '/api/accounts', 403);
  await expectStatus('hod', 'GET', '/api/accounts', 200);
  await expectStatus('coordinator', 'GET', '/api/students', 403);
  await expectStatus('classTeacher', 'GET', '/api/students', 200);
  await expectStatus('student', 'GET', '/api/students', 401);
  await expectStatus('hod', 'GET', '/api/student/me', 401);
  await expectStatus('student', 'GET', '/api/student/me', 200);
  await expectStatus('visitor', 'GET', '/api/content', 200);
  await expectStatus('visitor', 'DELETE', '/api/content', 405);
  await expectStatus('faculty', 'GET', '/api/alumni-signup', 403);
  await expectStatus('hod', 'GET', '/api/alumni-signup', 200);
  const refused = await call('DELETE', '/api/content');
  assert.match(refused.headers.get('allow'), /GET/);
});

test('a bad token on a signed-in route is 401, and a disabled account is 403', async (t) => {
  const { app, call } = await setup(t);
  assert.equal((await call('GET', '/api/me', { token: 'not-a-token' })).status, 401);
  assert.equal((await call('GET', '/api/me', { token: 'a.b.c' })).status, 401);
  const list = await app.store.getAllowlist();
  await app.store.setAllowlist(list.map((a) => (a.username === 'alice' ? { ...a, active: false } : a)));
  const token = signFacultySessionToken({ username: 'alice' }, { now: () => NOW });
  assert.equal((await call('GET', '/api/me', { token })).status, 403);
});

test('extraHandlers paths still work and unknown extra paths stay closed', async (t) => {
  const { call } = await setup(t, {
    options: { extraHandlers: { '/api/custom-test': async () => new Response(JSON.stringify({ ok: true }), { status: 200 }) } }
  });
  assert.equal((await call('GET', '/api/custom-test')).status, 200);
  assert.equal((await call('GET', '/api/custom-other')).status, 404);
});

test('every /api path named in server code is in the route table', () => {
  const files = [
    path.join(ROOT, 'server/index.mjs'),
    ...fs.readdirSync(path.join(ROOT, 'server/handlers')).map((f) => path.join(ROOT, 'server/handlers', f))
  ];
  const named = new Set();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/['`"](\/api\/[A-Za-z0-9/_-]*)['`"]/g)) {
      named.add(match[1].replace(/\/+$/, ''));
    }
  }
  assert.ok(named.size >= 20, `found only ${named.size} paths`);
  const patterns = ROUTES.map(([pattern]) => pattern);
  const missing = [...named].filter(
    (p) => !patterns.some((pattern) => pattern === p || pattern.startsWith(`${p}/`))
  );
  assert.deepEqual(missing, []);
});

test('the route table only holds known viewer kinds and permissions', () => {
  for (const [pattern, methods, who] of ROUTES) {
    assert.ok(pattern.startsWith('/api/'), pattern);
    assert.ok(methods.length > 0, pattern);
    for (const entry of who) {
      assert.ok(VIEWER_KINDS.includes(entry) || entry.includes('.'), `${pattern}: ${entry}`);
    }
  }
  assert.equal(viewerMayUse({ kind: 'hod', account: { role: 'hod' } }, ['accounts.manage']), true);
  assert.equal(viewerMayUse({ kind: 'faculty', account: { role: 'faculty' } }, ['accounts.manage']), false);
});

// --- /api/content per viewer ---

const NOTICES = [
  { id: 'all', audience: 'everyone' },
  { id: 'sem3', audience: 'sem-3' },
  { id: 'sem5', audience: 'sem-5' },
  { id: 'sec3a', audience: 'CSE-3A' },
  { id: 'sec3b', audience: 'CSE-3B' },
  { id: 'future', audience: 'everyone', publishAt: '2999-01-01' }
];
const ACHIEVEMENTS = [
  { id: 'a1', owner: 'student', people: 'Secret Student', title: 'T' },
  { id: 'a2', owner: 'faculty', people: 'Dr. Visible', title: 'T' }
];
const ALUMNI = [{ id: 'al1', name: 'Old Student', consentAt: '2026-01-01T00:00:00Z' }];

test('content is cut per viewer on the server and never cached across viewers', async (t) => {
  const { tokens, call } = await setup(t, {
    content: { version: 1, collections: { notices: NOTICES, achievements: ACHIEVEMENTS, alumni: ALUMNI, events: [] } }
  });
  const read = async (who) => {
    const res = await call('GET', '/api/content', { token: tokens[who] });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('vary') || '', /authorization/i);
    return res.data.collections;
  };

  const visitor = await read('visitor');
  assert.deepEqual(visitor.notices.map((n) => n.id), ['all']);
  assert.equal(visitor.achievements[0].people, 'Student achievement');
  assert.equal(visitor.achievements[1].people, 'Dr. Visible');
  assert.ok(!('consentAt' in visitor.alumni[0]));

  const student = await read('student');
  assert.deepEqual(student.notices.map((n) => n.id), ['all', 'sem3', 'sec3a']);
  assert.equal(student.achievements[0].people, 'Student achievement');
  assert.ok(!('consentAt' in student.alumni[0]));

  for (const who of ['coordinator', 'faculty', 'classTeacher']) {
    const staff = await read(who);
    assert.equal(staff.notices.length, NOTICES.length, who);
    assert.equal(staff.achievements[0].people, 'Secret Student', who);
    assert.ok(!('consentAt' in staff.alumni[0]), who);
  }
  const hod = await read('hod');
  assert.equal(hod.notices.length, NOTICES.length);
  assert.equal(hod.alumni[0].consentAt, '2026-01-01T00:00:00Z');
  assert.equal(JSON.stringify(await read('visitor')).includes('Secret Student'), false);
});

// --- PATCH /api/students ---

test('a class teacher cannot move a student into a class they do not teach', async (t) => {
  const { app, tokens, call } = await setup(t);
  const patch = (token, section) => call('PATCH', '/api/students', { token, body: { usn: '4PA25CS001', section } });
  assert.equal((await patch(tokens.classTeacher, 'CSE-3B')).status, 403);
  assert.equal((await patch(tokens.classTeacher, 'CSE-3Z')).status, 403);
  assert.equal(app.students.getStudent('4PA25CS001').section, 'CSE-3A');
  const denied = app.activity.query({ action: 'student.update' }).entries;
  assert.ok(denied.some((e) => e.result === 'denied' && e.target.includes('CSE-3B')));
  assert.equal((await patch(tokens.hod, 'CSE-3B')).status, 200);
});

// --- account log ---

test('account changes are logged as old -> new, without phones or hashes', async (t) => {
  const { app, tokens, call } = await setup(t);
  const res = await call('PATCH', '/api/accounts', {
    token: tokens.hod,
    body: { username: 'alice', role: 'hod', permissions: ['logs.viewAll'], phone: '+919876543210', active: false }
  });
  assert.equal(res.status, 200);
  const [entry] = app.activity.query({ action: 'account.update' }).entries;
  assert.equal(entry.detail, 'role: faculty -> hod; phone: changed; permissions: +logs.viewAll; active: true -> false');
  assert.ok(!entry.detail.includes('9876'));

  const created = await call('POST', '/api/accounts', {
    token: tokens.hod,
    body: { username: 'newbie', name: 'New B', role: 'faculty', permissions: ['logs.viewAll'], phone: '+919876543211' }
  });
  assert.equal(created.status, 201);
  const [made] = app.activity.query({ action: 'account.create' }).entries;
  assert.equal(made.detail, 'role: (none) -> faculty; phone: changed; permissions: +logs.viewAll; active: false -> true');
  assert.ok(!made.detail.includes('9876'));
  assert.ok(!made.detail.includes(created.data.temporaryPassword));
});

// --- Gemini chat context ---

test('the staff update chat sends Gemini only the collections it can edit', async () => {
  let sent = '';
  const agent = createGeminiAgent({
    apiKey: 'test-key',
    fetchImpl: async (_url, init) => {
      sent = init.body;
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'ok', summary: '', ops: [] }) }] } }] }),
        { status: 200 }
      );
    }
  });
  await agent.proposeOps({
    text: 'hello',
    content: {
      notices: [{ id: 'n1' }],
      courses: [{ code: 'C1' }],
      achievements: [{ id: 'a1', people: 'Secret Student' }],
      alumni: [{ id: 'al1', name: 'Old Student' }],
      placements: [{ id: 'p1' }]
    }
  });
  assert.ok(sent.includes('n1') && sent.includes('C1'));
  for (const hidden of ['Secret Student', 'Old Student', 'p1"']) assert.ok(!sent.includes(hidden), hidden);
});

// --- seed script ---

test('the seed script refuses to leave the allowlist without an active HOD', () => {
  const before = [account('hod', 'hod'), account('alice', 'faculty')];
  assert.throws(() => assertActiveHodRemains(before, [account('alice', 'faculty')]), /last active HOD/);
  assert.throws(() => assertActiveHodRemains(before, [account('hod', 'faculty')]), /last active HOD/);
  assert.throws(() => assertActiveHodRemains(before, [account('hod', 'hod', { active: false })]), /last active HOD/);
  assertActiveHodRemains(before, [...before, account('hod2', 'hod')]);
  assertActiveHodRemains([account('alice', 'faculty')], [account('alice', 'faculty'), account('hod', 'hod')]);
});
