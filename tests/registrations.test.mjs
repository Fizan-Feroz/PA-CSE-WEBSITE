import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createApp } from '../server/index.mjs';
import { createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword, signFacultySessionToken } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { createRegistrationStore } from '../server/lib/registrations.mjs';
import { validateRecord } from '../shared/contentSchema.js';

const realContent = await loadBaseContent();
const START = Date.parse('2026-09-15T06:00:00Z');

const HOD = 'hod@pace.edu.in';
const ALICE = 'alice@pace.edu.in';
const COORD = 'coord@pace.edu.in';

const EVENT_BASE = { venue: 'Seminar hall', type: 'Workshop', description: 'Test event.' };
const testEvents = [
  { id: 'ev-cap', title: 'Capped', date: 'Oct 1, 2026', startDate: '2026-10-01', registration: 'open', capacity: 2, ...EVENT_BASE },
  { id: 'ev-open', title: 'Open', date: 'Oct 5, 2026', startDate: '2026-10-05', registration: 'open', ...EVENT_BASE },
  { id: 'ev-closed', title: 'Closed', date: 'Oct 9, 2026', startDate: '2026-10-09', registration: 'closed', ...EVENT_BASE },
  { id: 'ev-none', title: 'No registration', date: 'Oct 9, 2026', startDate: '2026-10-09', ...EVENT_BASE },
  { id: 'ev-soon', title: 'Starts tomorrow', date: 'Sep 16, 2026', startDate: '2026-09-16', registration: 'open', ...EVENT_BASE }
];
const baseContent = { ...realContent, events: testEvents };

const users = () =>
  [
    [HOD, 'Dr. HOD', 'hod'],
    [ALICE, 'Prof. Alice', 'faculty'],
    [COORD, 'Coordinator', 'coordinator']
  ].map(([username, name, role]) => ({ username, name, role, passwordHash: hashPassword('staff-secret-123') }));

async function setup(t) {
  const clock = { ms: START };
  const app = await createApp({
    store: createMemoryStore({ allowlist: users() }),
    baseContent,
    now: () => clock.ms
  });
  t.after(() => app.close());

  async function call(method, route, { token, body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await app.handleRequest(
      new Request(`http://local${route}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    );
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }

  const staff = (username) => signFacultySessionToken({ username }, { now: () => clock.ms });
  return { app, clock, call, hod: staff(HOD), alice: staff(ALICE), coord: staff(COORD) };
}

async function readyStudent(ctx, usn, name, section = 'CSE-3A') {
  const imported = await ctx.call('POST', '/api/students/import', {
    token: signFacultySessionToken({ username: HOD }, { now: () => ctx.clock.ms }),
    body: { section, students: [{ usn, name }] }
  });
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  const { temporaryPassword } = imported.data.created[0];
  const first = await ctx.call('POST', '/api/student-login', { body: { usn, password: temporaryPassword } });
  const changed = await ctx.call('POST', '/api/student/me/password', {
    token: first.data.token,
    body: { currentPassword: temporaryPassword, newPassword: 'student-pass-1' }
  });
  assert.equal(changed.status, 200);
  return changed.data.token;
}

test('registration store: duplicates, capacity, cancel, attendance and counts', () => {
  const clock = { ms: START };
  const store = createRegistrationStore({ now: () => clock.ms });
  assert.equal(store.register({ eventId: 'e1', usn: 'A1', capacity: 2 }).ok, true);
  assert.deepEqual(store.register({ eventId: 'e1', usn: 'A1', capacity: 2 }), { ok: false, reason: 'duplicate' });
  assert.equal(store.register({ eventId: 'e1', usn: 'A2', capacity: 2 }).ok, true);
  assert.deepEqual(store.register({ eventId: 'e1', usn: 'A3', capacity: 2 }), { ok: false, reason: 'full' });
  assert.equal(store.register({ eventId: 'e2', usn: 'A3' }).ok, true);

  assert.deepEqual(store.cancel({ eventId: 'e1', usn: 'A9' }), { ok: false, reason: 'not_registered' });
  assert.deepEqual(store.cancel({ eventId: 'e1', usn: 'A2' }), { ok: true });
  assert.equal(store.register({ eventId: 'e1', usn: 'A3', capacity: 2 }).ok, true);

  const marked = store.setAttendance({ eventId: 'e1', usns: ['A1', 'A3', 'NOPE'], attended: true, by: HOD });
  assert.deepEqual(marked, { changed: ['A1', 'A3'], unknown: ['NOPE'] });
  assert.deepEqual(store.setAttendance({ eventId: 'e1', usns: ['A1'], attended: true, by: HOD }).changed, []);
  assert.deepEqual(store.cancel({ eventId: 'e1', usn: 'A1' }), { ok: false, reason: 'attended' });

  assert.deepEqual(store.counts(), { e1: { registered: 2, attended: 2 }, e2: { registered: 1, attended: 0 } });
  assert.equal(store.get('e1', 'A1').attendedBy, HOD);
  assert.deepEqual(store.listForStudent('A3').map((r) => r.eventId).sort(), ['e1', 'e2']);
  store.close();
});

test('registration store: file-backed database is created on first write only', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'reg-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createRegistrationStore({ dataDir: dir });
  assert.deepEqual(store.counts(), {});
  await assert.rejects(fs.access(path.join(dir, 'registrations.db')));
  assert.equal(store.register({ eventId: 'e1', usn: 'A1' }).ok, true);
  await fs.access(path.join(dir, 'registrations.db'));
  assert.equal(createRegistrationStore({ dataDir: dir }).get('e1', 'A1').usn, 'A1');
});

test('students list open events, register within capacity, and cannot register twice', async (t) => {
  const ctx = await setup(t);
  const asha = await readyStudent(ctx, '4PA25CS001', 'Asha Test');
  const bala = await readyStudent(ctx, '4PA25CS002', 'Bala Test', 'CSE-3B');
  const chetan = await readyStudent(ctx, '4PA25CS003', 'Chetan Test');

  const listed = await ctx.call('GET', '/api/registrations/events', { token: asha });
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.data.events.map((e) => e.eventId), ['ev-cap', 'ev-open', 'ev-soon']);
  const capped = listed.data.events[0];
  assert.equal(capped.capacity, 2);
  assert.equal(capped.spotsLeft, 2);
  assert.equal(capped.registered, false);
  assert.equal(Object.hasOwn(capped, 'usn'), false);
  assert.deepEqual(listed.data.mine, []);

  const reg = (token, eventId) => ctx.call('POST', '/api/registrations/register', { token, body: { eventId } });
  assert.equal((await reg(asha, 'ev-cap')).status, 200);
  const dup = await reg(asha, 'ev-cap');
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'ALREADY_REGISTERED');
  assert.equal((await reg(bala, 'ev-cap')).status, 200);
  const full = await reg(chetan, 'ev-cap');
  assert.equal(full.status, 409);
  assert.equal(full.data.code, 'EVENT_FULL');

  assert.equal((await reg(chetan, 'ev-closed')).status, 409);
  assert.equal((await reg(chetan, 'ev-none')).status, 409);
  assert.equal((await reg(chetan, 'ev-missing')).status, 404);
  assert.equal((await reg(chetan, '../bad')).status, 400);

  const after = await ctx.call('GET', '/api/registrations/events', { token: chetan });
  assert.equal(after.data.events[0].spotsLeft, 0);
  const mine = await ctx.call('GET', '/api/registrations/events', { token: asha });
  assert.equal(mine.data.events[0].registered, true);
  assert.deepEqual(mine.data.mine.map((r) => [r.eventId, r.attended, r.canCancel]), [['ev-cap', false, true]]);
});

async function signIn(ctx, usn) {
  const res = await ctx.call('POST', '/api/student-login', { body: { usn, password: 'student-pass-1' } });
  assert.equal(res.status, 200);
  return res.data.token;
}

test('cancelling frees a seat; registering and cancelling stop after the start date', async (t) => {
  const ctx = await setup(t);
  let asha = await readyStudent(ctx, '4PA25CS001', 'Asha Test');
  const reg = (eventId) => ctx.call('POST', '/api/registrations/register', { token: asha, body: { eventId } });
  const cancel = (eventId) => ctx.call('POST', '/api/registrations/cancel', { token: asha, body: { eventId } });

  assert.equal((await cancel('ev-open')).status, 404);
  assert.equal((await reg('ev-open')).status, 200);
  assert.equal((await cancel('ev-open')).status, 200);
  assert.equal((await reg('ev-open')).status, 200);

  assert.equal((await reg('ev-soon')).status, 200);
  // The start day itself still takes registrations; the day after does not.
  ctx.clock.ms = Date.parse('2026-09-16T10:00:00Z');
  asha = await signIn(ctx, '4PA25CS001');
  const sameDay = await ctx.call('GET', '/api/registrations/events', { token: asha });
  assert.ok(sameDay.data.events.some((e) => e.eventId === 'ev-soon'));
  ctx.clock.ms = Date.parse('2026-09-17T04:00:00Z');
  asha = await signIn(ctx, '4PA25CS001');
  const late = await cancel('ev-soon');
  assert.equal(late.status, 409);
  assert.equal(late.data.code, 'EVENT_STARTED');
  const listed = await ctx.call('GET', '/api/registrations/events', { token: asha });
  assert.ok(!listed.data.events.some((e) => e.eventId === 'ev-soon'));
  assert.equal(listed.data.mine.find((r) => r.eventId === 'ev-soon').canCancel, false);

  ctx.clock.ms = Date.parse('2026-10-06T04:00:00Z');
  const tooLate = await ctx.call('POST', '/api/registrations/register', {
    token: await readyStudent(ctx, '4PA25CS009', 'Late Student'),
    body: { eventId: 'ev-open' }
  });
  assert.equal(tooLate.status, 409);
  assert.equal(tooLate.data.code, 'EVENT_STARTED');
});

test('staff see lists, mark attendance, export CSV and print certificates; students cannot', async (t) => {
  const ctx = await setup(t);
  const asha = await readyStudent(ctx, '4PA25CS001', 'Asha Test');
  const bala = await readyStudent(ctx, '4PA25CS002', 'Bala Test', 'CSE-3B');
  for (const token of [asha, bala]) {
    await ctx.call('POST', '/api/registrations/register', { token, body: { eventId: 'ev-open' } });
  }

  // Students and anonymous callers are refused on staff routes, and staff on student routes.
  for (const route of ['summary', 'event?eventId=ev-open', 'export?eventId=ev-open', 'certificates?eventId=ev-open']) {
    assert.equal((await ctx.call('GET', `/api/registrations/${route}`, { token: asha })).status, 401);
    assert.equal((await ctx.call('GET', `/api/registrations/${route}`)).status, 401);
  }
  assert.equal(
    (await ctx.call('POST', '/api/registrations/attendance', { token: asha, body: { eventId: 'ev-open', usns: ['4PA25CS001'], attended: true } })).status,
    401
  );
  assert.equal((await ctx.call('GET', '/api/registrations/events', { token: ctx.alice })).status, 401);
  assert.equal((await ctx.call('POST', '/api/registrations/register', { token: ctx.hod, body: { eventId: 'ev-open' } })).status, 401);
  assert.equal((await ctx.call('GET', '/api/registrations/nope', { token: ctx.hod })).status, 404);
  assert.equal((await ctx.call('POST', '/api/registrations/summary', { token: ctx.hod, body: {} })).status, 405);

  const list = await ctx.call('GET', '/api/registrations/event?eventId=ev-open', { token: ctx.coord });
  assert.equal(list.status, 200);
  assert.equal(list.data.event.title, 'Open');
  assert.equal(list.data.event.registration, 'open');
  assert.deepEqual(
    list.data.registrations.map(({ usn, name, section, attended }) => ({ usn, name, section, attended })),
    [
      { usn: '4PA25CS001', name: 'Asha Test', section: 'CSE-3A', attended: false },
      { usn: '4PA25CS002', name: 'Bala Test', section: 'CSE-3B', attended: false }
    ]
  );

  const bad = { eventId: 'ev-open', usns: ['4PA25CS001'] };
  assert.equal((await ctx.call('POST', '/api/registrations/attendance', { token: ctx.alice, body: bad })).status, 400);
  assert.equal(
    (await ctx.call('POST', '/api/registrations/attendance', { token: ctx.alice, body: { ...bad, attended: true, usns: [] } })).status,
    400
  );
  const marked = await ctx.call('POST', '/api/registrations/attendance', {
    token: ctx.alice,
    body: { eventId: 'ev-open', usns: ['4pa25cs001', '4PA25CS002', '4PA25CS999'], attended: true }
  });
  assert.equal(marked.status, 200);
  assert.equal(marked.data.changed, 2);
  assert.deepEqual(marked.data.unknown, ['4PA25CS999']);
  const unmark = await ctx.call('POST', '/api/registrations/attendance', {
    token: ctx.alice,
    body: { eventId: 'ev-open', usns: ['4PA25CS002'], attended: false }
  });
  assert.equal(unmark.data.changed, 1);

  // An attended student cannot cancel.
  assert.equal((await ctx.call('POST', '/api/registrations/cancel', { token: asha, body: { eventId: 'ev-open' } })).status, 409);

  const csv = await ctx.call('GET', '/api/registrations/export?eventId=ev-open', { token: ctx.hod });
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  const lines = csv.data.trim().split('\r\n');
  assert.equal(lines[0], 'USN,Name,Section,Registered at,Attended');
  assert.match(lines[1], /^4PA25CS001,Asha Test,CSE-3A,.*,yes$/);
  assert.match(lines[2], /^4PA25CS002,Bala Test,CSE-3B,.*,no$/);

  const logs = await ctx.call('GET', '/api/logs?limit=50', { token: ctx.hod });
  const actions = logs.data.entries.map((e) => `${e.actor} ${e.action} ${e.target}`);
  assert.ok(actions.includes(`${HOD} registration.export event:ev-open`));
  assert.ok(actions.includes(`${ALICE} registration.attendance event:ev-open`));

  const certs = await ctx.call('GET', '/api/registrations/certificates?eventId=ev-open', { token: ctx.alice });
  assert.equal(certs.status, 200);
  assert.deepEqual(certs.data.certificates, [{ name: 'Asha Test', usn: '4PA25CS001' }]);
  assert.equal(certs.data.event.title, 'Open');
  assert.equal(certs.data.event.startDate, '2026-10-05');
  assert.equal(certs.data.college.name, realContent.collegeInfo.name);
  assert.equal(certs.data.college.department, realContent.collegeInfo.department);

  const own = await ctx.call('GET', '/api/registrations/certificate?eventId=ev-open', { token: asha });
  assert.equal(own.status, 200);
  assert.deepEqual(own.data.certificates, [{ name: 'Asha Test', usn: '4PA25CS001' }]);
  assert.equal((await ctx.call('GET', '/api/registrations/certificate?eventId=ev-open', { token: bala })).status, 404);
  const ashaView = await ctx.call('GET', '/api/registrations/events', { token: asha });
  assert.deepEqual(ashaView.data.mine.map((r) => [r.eventId, r.attended]), [['ev-open', true]]);
});

test('summary has exactly { events: [{ eventId, title, registered, attended }] }', async (t) => {
  const ctx = await setup(t);
  const asha = await readyStudent(ctx, '4PA25CS001', 'Asha Test');
  await ctx.call('POST', '/api/registrations/register', { token: asha, body: { eventId: 'ev-cap' } });
  await ctx.call('POST', '/api/registrations/attendance', {
    token: ctx.hod,
    body: { eventId: 'ev-cap', usns: ['4PA25CS001'], attended: true }
  });
  const res = await ctx.call('GET', '/api/registrations/summary', { token: ctx.coord });
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.data), ['events']);
  for (const item of res.data.events) {
    assert.deepEqual(Object.keys(item).sort(), ['attended', 'eventId', 'registered', 'title']);
  }
  assert.deepEqual(res.data.events, [
    { eventId: 'ev-cap', title: 'Capped', registered: 1, attended: 1 },
    { eventId: 'ev-open', title: 'Open', registered: 0, attended: 0 },
    { eventId: 'ev-closed', title: 'Closed', registered: 0, attended: 0 },
    { eventId: 'ev-soon', title: 'Starts tomorrow', registered: 0, attended: 0 }
  ]);
});

test('event schema: registration and capacity fields', () => {
  const event = { id: 'e', title: 'T', date: 'Oct 1, 2026', venue: 'V', type: 'W', description: 'D' };
  assert.deepEqual(validateRecord('events', event), []);
  assert.deepEqual(validateRecord('events', { ...event, registration: 'open', capacity: 40 }), []);
  assert.deepEqual(validateRecord('events', { ...event, registration: '' }), []);
  assert.equal(validateRecord('events', { ...event, registration: 'maybe' }).length, 1);
  assert.equal(validateRecord('events', { ...event, capacity: 2.5 }).length, 1);
  assert.deepEqual(validateRecord('events', { ...event, capacity: 0 }), []);
  assert.equal(validateRecord('events', { ...event, capacity: -1 }).length, 1);
  assert.equal(validateRecord('events', { ...event, capacity: '10' }).length, 1);
});
