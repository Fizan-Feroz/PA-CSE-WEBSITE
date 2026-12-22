import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../server/index.mjs';
import { createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { createWhatsAppProcessor } from '../server/lib/whatsapp.mjs';
import { PERMISSIONS } from '../shared/permissions.js';

const baseContent = await loadBaseContent();
const USN = '4PA22CS001';

const account = (username, role, extra = {}) => ({
  username,
  name: username,
  role,
  passwordHash: hashPassword('secret-123456'),
  ...extra
});

async function setup(t) {
  const store = createMemoryStore({
    allowlist: [
      account('hod', 'hod'),
      account('alice', 'faculty'),
      // Extras stored on a coordinator must count for nothing.
      account('coord', 'coordinator', {
        phone: '+919876543213',
        permissions: [
          PERMISSIONS.APPROVE_ALL,
          PERMISSIONS.MANAGE_CLASSES,
          PERMISSIONS.MANAGE_ALL_STUDENTS,
          PERMISSIONS.VIEW_ALL_LOGS
        ]
      }),
      account('off', 'coordinator', { active: false })
    ]
  });
  const app = await createApp({
    store,
    baseContent,
    agent: {
      async proposeOps() {
        return { reply: 'Drafted.', summary: 'AI notice', ops: [addNotice('not-ai')] };
      }
    }
  });
  t.after(() => app.close());

  const call = async (method, route, { token, body } = {}) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await app.handleRequest(
      new Request(`http://local${route}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    );
    return { status: res.status, data: await res.json() };
  };
  const login = async (username) =>
    (await call('POST', '/api/faculty-login', { body: { username, password: 'secret-123456' } })).data.token;

  return {
    app,
    store,
    call,
    hod: await login('hod'),
    alice: await login('alice'),
    coord: await login('coord')
  };
}

function addNotice(id, fields = {}) {
  return {
    op: 'add',
    collection: 'notices',
    id,
    fields: { ...baseContent.notices[0], id, title: `Title ${id}`, ...fields }
  };
}

function addEvent(id, fields = {}) {
  return {
    op: 'add',
    collection: 'events',
    id,
    fields: {
      id,
      title: `Event ${id}`,
      date: 'Dec 20, 2026',
      venue: 'Seminar Hall',
      type: 'Workshop',
      description: 'A workshop.',
      startDate: '2026-12-20',
      endDate: '2026-12-20',
      ...fields
    }
  };
}

test('faculty submits a notice, which stays pending until approved', async (t) => {
  const { app, call, alice } = await setup(t);
  const res = await call('POST', '/api/submit', {
    token: alice,
    body: { ops: [addNotice('not-s1', { audience: 'sem-3', pinned: 'yes' })], note: '  secret note  ' }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.canApprove, true);
  const { proposal } = res.data;
  assert.equal(proposal.status, 'pending');
  assert.equal(proposal.source, 'form');
  assert.equal(proposal.message, 'secret note');
  assert.equal(proposal.summary, 'add notice "Title not-s1"');
  assert.equal(proposal.needsRole, 'faculty');
  assert.equal(proposal.preview[0].after.title, 'Title not-s1');

  const before = await call('GET', '/api/content');
  assert.ok(!JSON.stringify(before.data).includes('not-s1'));

  const log = app.activity.query({ actor: 'alice', action: 'proposal.submit' }).entries;
  assert.match(log[0].detail, /source=form; ops=add:notices; needsRole=faculty/);
  assert.ok(!JSON.stringify(log).includes('secret note'));

  const approved = await call('POST', '/api/decide', { token: alice, body: { action: 'approve', id: proposal.id } });
  assert.equal(approved.status, 200);
  // The notice is for semester 3 only, so a visitor no longer receives it; staff do.
  const after = await call('GET', '/api/content', { token: alice });
  assert.ok(JSON.stringify(after.data).includes('not-s1'));
  assert.ok(!JSON.stringify((await call('GET', '/api/content')).data).includes('not-s1'));
});

test('coordinator submits an event but only others can publish it', async (t) => {
  const { call, coord, alice, hod } = await setup(t);
  const res = await call('POST', '/api/submit', { token: coord, body: { ops: [addEvent('evt-s1')] } });
  assert.equal(res.status, 200);
  assert.equal(res.data.canApprove, false);
  const { id } = res.data.proposal;

  for (const action of ['approve', 'reject', 'undo']) {
    const denied = await call('POST', '/api/decide', { token: coord, body: { action, id } });
    assert.equal(denied.status, 403, action);
  }
  // Existing rule: faculty approve only their own proposals.
  const other = await call('POST', '/api/decide', { token: alice, body: { action: 'approve', id } });
  assert.equal(other.status, 403);
  const approved = await call('POST', '/api/decide', { token: hod, body: { action: 'approve', id } });
  assert.equal(approved.status, 200);
});

test('removing a record needs the HOD', async (t) => {
  const { call, alice } = await setup(t);
  const res = await call('POST', '/api/submit', {
    token: alice,
    body: { ops: [{ op: 'remove', collection: 'notices', id: baseContent.notices[0].id }] }
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.proposal.needsRole, 'hod');
  assert.equal(res.data.canApprove, false);
});

test('invalid submissions are 400 and create nothing', async (t) => {
  const { store, call, coord } = await setup(t);
  const bodies = [
    {},
    { ops: 'x' },
    { ops: [] },
    { ops: [null] },
    { ops: Array.from({ length: 21 }, (_, i) => addEvent(`evt-${i}`)) },
    { ops: [addEvent('evt-a')], extra: 1 },
    { ops: [addEvent('evt-a')], note: 5 },
    { ops: [addEvent('evt-a')], note: 'x'.repeat(1001) },
    { ops: [{ op: 'update', collection: 'faculty', id: baseContent.faculty[0].id, fields: { office: 'x' } }] },
    { ops: [addEvent('evt-a'), { op: 'update', collection: 'courses', id: 'x', fields: {} }] },
    { ops: [{ ...addEvent('evt-a'), surprise: true }] },
    { ops: [addEvent('evt-a', { startDate: '2026-02-31' })] },
    { ops: [addEvent('evt-a', { startDate: '2026-12-21', endDate: '2026-12-20' })] },
    { ops: [addEvent('evt-a', { posterUrl: 'javascript:alert(1)' })] },
    { ops: [addNotice('not-a', { publishAt: 'tomorrow' })] }
  ];
  for (const body of bodies) {
    const res = await call('POST', '/api/submit', { token: coord, body });
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 200));
    assert.equal(typeof res.data.error, 'string');
  }
  assert.equal((await store.getProposals()).length, 0);
});

test('submit requires an active signed-in staff account and POST', async (t) => {
  const { call, alice } = await setup(t);
  const body = { ops: [addEvent('evt-a')] };
  assert.equal((await call('POST', '/api/submit', { body })).status, 401);
  assert.equal((await call('POST', '/api/submit', { token: 'not-a-token', body })).status, 401);
  assert.equal((await call('GET', '/api/submit', { token: alice })).status, 405);
  const off = await call('POST', '/api/faculty-login', { body: { username: 'off', password: 'secret-123456' } });
  assert.equal(off.status, 401);
});

test('coordinator can sign in, draft by chat and see only their own work', async (t) => {
  const { call, coord, alice, hod } = await setup(t);
  const me = await call('GET', '/api/me', { token: coord });
  assert.equal(me.status, 200);
  assert.deepEqual(me.data.user.effectivePermissions, [PERMISSIONS.SUBMIT_CONTENT]);
  assert.deepEqual(me.data.user.permissions, []);

  // Someone else's published update stays out of the coordinator's history.
  const theirs = await call('POST', '/api/submit', { token: alice, body: { ops: [addEvent('evt-al')] } });
  await call('POST', '/api/decide', { token: alice, body: { action: 'approve', id: theirs.data.proposal.id } });
  await call('POST', '/api/submit', { token: alice, body: { ops: [addEvent('evt-al2')] } });

  const chat = await call('POST', '/api/chat', { token: coord, body: { text: 'Add a notice' } });
  assert.equal(chat.status, 200);
  assert.equal(chat.data.proposal.by.username, 'coord');

  const list = await call('GET', '/api/proposals', { token: coord });
  assert.equal(list.status, 200);
  assert.deepEqual(list.data.pending.map((p) => p.by.username), ['coord']);
  assert.deepEqual(list.data.mine.map((p) => p.by.username), ['coord']);
  assert.deepEqual(list.data.history, []);

  await call('GET', '/api/me', { token: hod });
  const logs = await call('GET', '/api/logs?actor=hod', { token: coord });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.entries.length > 0);
  assert.ok(logs.data.entries.every((e) => e.actor === 'coord'));
  assert.equal((await call('GET', `/api/logs?actor=student:${USN.toLowerCase()}`, { token: coord })).status, 403);
});

test('coordinator gets 403 on accounts, students, assignments and class teachers', async (t) => {
  const { app, call, coord } = await setup(t);
  const routes = [
    ['GET', '/api/accounts'],
    ['POST', '/api/accounts', { username: 'newbie', name: 'N', role: 'faculty' }],
    ['PATCH', '/api/accounts', { username: 'coord', role: 'hod' }],
    ['POST', '/api/accounts/reset', { username: 'hod' }],
    ['GET', '/api/students'],
    ['GET', '/api/students?section=CSE-3A'],
    ['PATCH', '/api/students', { usn: USN, name: 'X' }],
    ['POST', '/api/students/import', { section: 'CSE-3A', students: [{ usn: USN, name: 'X' }] }],
    ['POST', '/api/students/reset', { usn: USN }],
    ['GET', '/api/assignments'],
    ['PUT', '/api/assignments', { section: 'CSE-3A', courseCode: 'x', faculty: '' }],
    ['GET', '/api/class-teachers'],
    ['PUT', '/api/class-teachers', { section: 'CSE-3A', faculty: 'coord' }]
  ];
  for (const [method, route, body] of routes) {
    const res = await call(method, route, { token: coord, body });
    assert.equal(res.status, 403, `${method} ${route}`);
  }
  assert.equal(app.students.listClassTeachers().length, 0);
});

test('coordinators are never offered or accepted as class teacher or course faculty', async (t) => {
  const { call, hod } = await setup(t);
  const snapshot = await call('GET', '/api/assignments', { token: hod });
  assert.deepEqual(snapshot.data.faculty.map((f) => f.username).sort(), ['alice', 'hod']);

  const teacher = await call('PUT', '/api/class-teachers', { token: hod, body: { section: 'CSE-3A', faculty: 'coord' } });
  assert.equal(teacher.status, 400);
  const course = await call('PUT', '/api/assignments', {
    token: hod,
    body: { section: 'CSE-3A', courseCode: 'x', faculty: 'coord' }
  });
  assert.equal(course.status, 400);
  assert.match(course.data.error, /faculty account/);
});

test('the HOD manages coordinator accounts, which never keep extra permissions', async (t) => {
  const { store, call, hod } = await setup(t);
  const stored = async (name) => (await store.getAllowlist()).find((a) => a.username === name);

  const created = await call('POST', '/api/accounts', {
    token: hod,
    body: { username: 'coord2', name: 'C2', role: 'coordinator', permissions: [PERMISSIONS.APPROVE_ALL] }
  });
  assert.equal(created.status, 201);
  assert.deepEqual((await stored('coord2')).permissions, []);

  await call('PATCH', '/api/accounts', {
    token: hod,
    body: { username: 'alice', permissions: [PERMISSIONS.VIEW_ALL_LOGS] }
  });
  const demoted = await call('PATCH', '/api/accounts', { token: hod, body: { username: 'alice', role: 'coordinator' } });
  assert.equal(demoted.status, 200);
  assert.deepEqual((await stored('alice')).permissions, []);
});

test('WhatsApp: a coordinator may draft but gets no approval buttons', async (t) => {
  const { app, store } = await setup(t);
  const sent = [];
  const processWa = createWhatsAppProcessor({
    store,
    pipeline: app.pipeline,
    whatsapp: {
      async sendText(to, body) {
        sent.push(body);
      },
      async sendApprovalButtons() {
        throw new Error('coordinator must not get buttons');
      }
    }
  });
  const [outcome] = await processWa({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: { messages: [{ from: '919876543213', id: 'wamid.c1', type: 'text', text: { body: 'Notice' } }] }
          }
        ]
      }
    ]
  });
  assert.equal(outcome.handled, 'hod_queue');
  assert.match(sent[0], /requires HOD approval/);
});
