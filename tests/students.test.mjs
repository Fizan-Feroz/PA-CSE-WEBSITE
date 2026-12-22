import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createApp } from '../server/index.mjs';
import { createFileStore, createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword, signFacultySessionToken, signStudentSessionToken } from '../server/lib/auth.mjs';
import { createThrottle } from '../server/lib/throttle.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';

const baseContent = await loadBaseContent();
const START = Date.parse('2026-09-15T06:00:00Z'); // term 2026-odd

const HOD = 'hod@pace.edu.in';
const ALICE = 'alice@pace.edu.in'; // class teacher of CSE-3A
const BEN = 'ben@pace.edu.in'; // class teacher of CSE-3B

const users = () =>
  [
    [HOD, 'Dr. HOD', 'hod'],
    [ALICE, 'Prof. Alice', 'faculty'],
    [BEN, 'Prof. Ben', 'faculty']
  ].map(([username, name, role]) => ({
    username,
    name,
    role,
    passwordHash: hashPassword('staff-secret-123')
  }));

async function setup(t, options = {}) {
  const clock = { ms: START };
  const app = await createApp({
    store: createMemoryStore({ allowlist: users() }),
    baseContent,
    now: () => clock.ms,
    ...options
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
    return { status: res.status, data: await res.json(), headers: res.headers };
  }

  const staffToken = (username) => signFacultySessionToken({ username }, { now: () => clock.ms });
  const hod = staffToken(HOD);
  const alice = staffToken(ALICE);
  const ben = staffToken(BEN);
  return { app, clock, call, hod, alice, ben };
}

async function classes({ call, hod }) {
  for (const [section, faculty] of [['CSE-3A', ALICE], ['CSE-3B', BEN]]) {
    const res = await call('PUT', '/api/class-teachers', { token: hod, body: { section, faculty } });
    assert.equal(res.status, 200);
  }
}

async function importStudents({ call }, token, section, students, extra = {}) {
  return call('POST', '/api/students/import', { token, body: { section, students, ...extra } });
}

const login = ({ call }, usn, password) => call('POST', '/api/student-login', { body: { usn, password } });

// Imports one student and completes the forced password change.
async function readyStudent(ctx, usn = '4PA25CS001', section = 'CSE-3A', name = 'Asha Test') {
  const imported = await importStudents(ctx, ctx.hod, section, [{ usn, name }]);
  const { temporaryPassword } = imported.data.created[0];
  const first = await login(ctx, usn, temporaryPassword);
  const changed = await ctx.call('POST', '/api/student/me/password', {
    token: first.data.token,
    body: { currentPassword: temporaryPassword, newPassword: 'student-pass-1' }
  });
  assert.equal(changed.status, 200);
  return changed.data.token;
}

test('assignments and class teachers: permission, validation and response shape', async (t) => {
  const ctx = await setup(t);
  const { call, hod, alice } = ctx;

  const body = { section: 'CSE-3A', courseCode: 'BCS304', faculty: ALICE };
  assert.equal((await call('PUT', '/api/assignments', { token: alice, body })).status, 403);
  assert.equal(
    (await call('PUT', '/api/class-teachers', { token: alice, body: { section: 'CSE-3A', faculty: ALICE } }))
      .status,
    403
  );
  for (const bad of [
    { ...body, section: 'CSE-2A' },
    { ...body, courseCode: 'BCS401' },
    { ...body, faculty: 'nobody@pace.edu.in' }
  ]) {
    assert.equal((await call('PUT', '/api/assignments', { token: hod, body: bad })).status, 400);
  }

  assert.equal((await call('PUT', '/api/assignments', { token: hod, body })).status, 200);
  await classes(ctx);
  const listed = await call('GET', '/api/assignments', { token: alice });
  assert.equal(listed.data.term, '2026-odd');
  assert.deepEqual(listed.data.assignments, [
    {
      section: 'CSE-3A',
      courseCode: 'BCS304',
      title: 'Data Structures and Applications',
      scheme: '2022',
      faculty: ALICE,
      facultyName: 'Prof. Alice'
    }
  ]);
  assert.deepEqual(listed.data.classTeachers[0], { section: 'CSE-3A', faculty: ALICE, facultyName: 'Prof. Alice' });
  assert.equal(listed.data.faculty.length, 3);

  const removed = await call('PUT', '/api/assignments', { token: hod, body: { ...body, faculty: '' } });
  assert.deepEqual(removed.data.assignments, []);
});

test('import creates, updates without changing passwords, and reports bad rows', async (t) => {
  const ctx = await setup(t);
  await classes(ctx);
  const first = await importStudents(ctx, ctx.alice, 'CSE-3A', [
    { usn: '4pa25cs001', name: 'Asha Test' },
    { usn: '4PA25EC002', name: 'Other Branch' },
    { usn: 'nonsense', name: 'Bad' },
    { usn: '4PA25CS001', name: 'Twice' },
    { usn: '4PA19CS003', name: 'No Scheme' },
    { usn: '4PA25CS004', name: '' }
  ]);
  assert.equal(first.status, 200);
  assert.deepEqual(first.data.created.map((s) => s.usn), ['4PA25CS001']);
  assert.deepEqual(first.data.errors.map((e) => e.row), [2, 3, 4, 5, 6]);

  const password = first.data.created[0].temporaryPassword;
  const again = await importStudents(ctx, ctx.alice, 'CSE-3A', [{ usn: '4PA25CS001', name: 'Asha Renamed' }]);
  assert.deepEqual(again.data.created, []);
  assert.deepEqual(again.data.updated, [{ usn: '4PA25CS001', name: 'Asha Renamed' }]);
  const signedIn = await login(ctx, '4PA25CS001', password);
  assert.equal(signedIn.status, 200);
  assert.deepEqual(signedIn.data.student, {
    usn: '4PA25CS001',
    name: 'Asha Renamed',
    section: 'CSE-3A',
    semester: 3,
    scheme: '2025',
    mustChangePassword: true
  });

  const tooMany = Array.from({ length: 101 }, () => ({ usn: '4PA25CS009', name: 'X' }));
  assert.equal((await importStudents(ctx, ctx.alice, 'CSE-3A', tooMany)).status, 400);
});

test('a class teacher is limited to their own class for read, write, import and logs', async (t) => {
  const ctx = await setup(t);
  const { call, hod, alice, ben } = ctx;
  await classes(ctx);
  await readyStudent(ctx, '4PA25CS001', 'CSE-3A', 'Asha Test');
  await readyStudent(ctx, '4PA25CS002', 'CSE-3B', 'Bala Test');

  const own = await call('GET', '/api/students', { token: alice });
  assert.deepEqual(own.data.students.map((s) => s.usn), ['4PA25CS001']);
  assert.equal((await call('GET', '/api/students?section=CSE-3B', { token: alice })).status, 403);
  assert.equal((await call('GET', '/api/students', { token: hod })).data.students.length, 2);

  const patch = { usn: '4PA25CS002', active: false };
  assert.equal((await call('PATCH', '/api/students', { token: alice, body: patch })).status, 403);
  assert.equal((await call('POST', '/api/students/reset', { token: alice, body: { usn: '4PA25CS002' } })).status, 403);
  // An unknown USN looks the same as another class's student.
  assert.equal(
    (await call('PATCH', '/api/students', { token: alice, body: { usn: '4PA25CS099', active: false } })).status,
    403
  );

  assert.equal((await importStudents(ctx, alice, 'CSE-3B', [{ usn: '4PA25CS003', name: 'X' }])).status, 403);
  const takeover = await importStudents(ctx, alice, 'CSE-3A', [{ usn: '4PA25CS002', name: 'Taken' }]);
  assert.deepEqual(takeover.data.updated, []);
  assert.equal(takeover.data.errors.length, 1);
  const bala = (await call('GET', '/api/students?section=CSE-3B', { token: ben })).data.students[0];
  assert.equal(bala.name, 'Bala Test');
  assert.equal(bala.active, true);

  const mine = await call('GET', '/api/logs?actor=student:4pa25cs001', { token: alice });
  assert.equal(mine.status, 200);
  assert.ok(mine.data.entries.length > 0);
  assert.ok(mine.data.entries.every((e) => e.actor === 'student:4pa25cs001'));
  assert.equal((await call('GET', '/api/logs?actor=student:4pa25cs002', { token: alice })).status, 403);
  assert.equal((await call('GET', '/api/logs?actor=student:4pa25cs002', { token: hod })).status, 200);

  // A section move is judged by the student's current class; afterwards it is no longer theirs.
  const move = { usn: '4PA25CS001', section: 'CSE-3B' };
  // A class teacher cannot move a student into a class they do not teach (the HOD can).
  assert.equal((await call('PATCH', '/api/students', { token: alice, body: move })).status, 403);
  assert.equal((await call('PATCH', '/api/students', { token: alice, body: { usn: '4PA25CS001', section: 'CSE-3Z' } })).status, 403);
  assert.equal((await call('PATCH', '/api/students', { token: alice, body: { usn: '4PA25CS001', section: 'CSE-3A', name: 'Asha T' } })).status, 200);
  assert.equal((await call('PATCH', '/api/students', { token: hod, body: move })).status, 200);
  assert.equal((await call('PATCH', '/api/students', { token: alice, body: move })).status, 403);
});

test('faculty and student tokens are rejected on each other’s routes', async (t) => {
  const ctx = await setup(t);
  const { call, hod, clock } = ctx;
  const student = await readyStudent(ctx);

  for (const route of ['/api/me', '/api/students', '/api/assignments', '/api/proposals', '/api/logs']) {
    assert.equal((await call('GET', route, { token: student })).status, 401, route);
  }
  for (const route of ['/api/student/me', '/api/student/logs']) {
    assert.equal((await call('GET', route, { token: hod })).status, 401, route);
  }

  // A student token naming a faculty username still is not a faculty token.
  const forged = signStudentSessionToken({ usn: HOD }, { now: () => clock.ms });
  assert.equal((await call('GET', '/api/me', { token: forged })).status, 401);
  assert.equal((await call('GET', '/api/student/me', { token: student })).status, 200);
});

test('temporary password must be changed; disabled students lose access', async (t) => {
  const ctx = await setup(t);
  const { call, hod } = ctx;
  const imported = await importStudents(ctx, hod, 'CSE-3A', [{ usn: '4PA25CS001', name: 'Asha Test' }]);
  const password = imported.data.created[0].temporaryPassword;
  const first = await login(ctx, '4PA25CS001', password);
  const { token } = first.data;

  const blocked = await call('GET', '/api/student/logs', { token });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal(
    (await call('POST', '/api/student/events', { token, body: { action: 'material.download', target: 'x' } })).status,
    403
  );
  assert.equal((await call('GET', '/api/student/me', { token })).status, 200);

  const change = (currentPassword, newPassword) =>
    call('POST', '/api/student/me/password', { token, body: { currentPassword, newPassword } });
  assert.equal((await change('wrong-password', 'student-pass-1')).status, 403);
  assert.equal((await change(password, password)).status, 400);
  assert.equal((await change(password, 'short')).status, 400);
  const changed = await change(password, 'student-pass-1');
  assert.equal(changed.status, 200);
  assert.equal(changed.data.student.mustChangePassword, false);
  assert.equal((await call('GET', '/api/student/me', { token })).status, 401);

  const fresh = changed.data.token;
  const event = { action: 'material.download', target: 'BCS304 notes' };
  assert.deepEqual((await call('POST', '/api/student/events', { token: fresh, body: event })).data, { ok: true });
  assert.equal(
    (await call('POST', '/api/student/events', { token: fresh, body: { ...event, target: 'a'.repeat(201) } })).status,
    400
  );
  const logs = await call('GET', '/api/student/logs', { token: fresh });
  assert.ok(logs.data.entries.some((e) => e.action === 'material.download'));
  assert.ok(logs.data.entries.every((e) => e.actor === 'student:4pa25cs001'));
  for (let i = 1; i < 60; i += 1) await call('POST', '/api/student/events', { token: fresh, body: event });
  assert.equal((await call('POST', '/api/student/events', { token: fresh, body: event })).status, 429);

  await call('PATCH', '/api/students', { token: hod, body: { usn: '4PA25CS001', active: false } });
  assert.equal((await call('GET', '/api/student/me', { token: fresh })).status, 403);
  assert.equal((await login(ctx, '4PA25CS001', 'student-pass-1')).status, 401);
});

test('lock-out grows with failures and a teacher reset clears it', async (t) => {
  const ctx = await setup(t);
  const { call, alice, clock } = ctx;
  await classes(ctx);
  await readyStudent(ctx);
  const good = () => login(ctx, '4PA25CS001', 'student-pass-1');
  const bad = () => login(ctx, '4PA25CS001', 'wrong-password');

  const unknown = await login(ctx, '4PA25CS077', 'wrong-password');
  for (let i = 0; i < 5; i += 1) {
    const res = await bad();
    assert.equal(res.status, 401);
    assert.deepEqual(res.data, unknown.data);
  }
  const locked = await good();
  assert.equal(locked.status, 429);
  assert.equal(locked.headers.get('retry-after'), '30');

  clock.ms += 30_000;
  assert.equal((await bad()).status, 401);
  clock.ms += 30_000;
  assert.equal((await good()).status, 429); // the delay has doubled to 60 s

  const reset = await call('POST', '/api/students/reset', { token: alice, body: { usn: '4PA25CS001' } });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.student.mustChangePassword, true);
  assert.equal((await login(ctx, '4PA25CS001', reset.data.temporaryPassword)).status, 200);
});

test('throttle: delay is capped and there is a cap across all keys', () => {
  let ms = 0;
  const throttle = createThrottle({ now: () => ms, globalLimit: 20, globalWindowMs: 60_000 });
  for (let i = 0; i < 15; i += 1) throttle.fail('a');
  assert.equal(throttle.waitMs('a'), 15 * 60 * 1000);
  assert.equal(throttle.waitMs('b'), 0);
  for (let i = 0; i < 5; i += 1) throttle.fail('');
  // Over the cap: someone who has not failed still gets a try, someone who has must wait.
  assert.equal(throttle.waitMs('b'), 0);
  throttle.fail('b');
  assert.equal(throttle.waitMs('b'), 60_000);
  ms = 60_000;
  assert.equal(throttle.waitMs('b'), 0);
});

function courseAgent(seen = []) {
  let code = 'BCS304';
  let calls = 0;
  return {
    seen,
    use: (next) => {
      code = next;
    },
    async proposeOps(input) {
      seen.push(input);
      calls += 1;
      const course = baseContent.courses.find((c) => c.code === code);
      const material = { id: `mat-${calls}`, type: 'Notes', title: 'Notes', format: 'PDF', url: '', content: 'x' };
      return {
        reply: 'Drafted.',
        summary: 'Add notes',
        ops: [{ op: 'update', collection: 'courses', id: code, fields: { materials: [...course.materials, material] } }]
      };
    }
  };
}

test('faculty may only change materials of courses assigned to them this term', async (t) => {
  const agent = courseAgent();
  const ctx = await setup(t, { agent, enforceCourseAssignments: true });
  const { call, hod, alice } = ctx;
  const assign = (faculty) =>
    call('PUT', '/api/assignments', { token: hod, body: { section: 'CSE-3A', courseCode: 'BCS304', faculty } });
  const chat = (token) => call('POST', '/api/chat', { token, body: { text: 'Add notes' } });

  assert.equal((await chat(alice)).status, 403);
  await assign(ALICE);
  const allowed = await chat(alice);
  assert.equal(allowed.status, 200);
  const { id } = allowed.data.proposal;

  agent.use('BCS401');
  assert.equal((await chat(alice)).status, 403);
  assert.equal((await chat(hod)).status, 200);

  await assign('');
  const approve = (token) => call('POST', '/api/decide', { token, body: { action: 'approve', id } });
  assert.equal((await approve(alice)).status, 403);
  await assign(ALICE);
  assert.equal((await approve(alice)).status, 200);
});

test('no student data reaches the AI agent', async (t) => {
  const agent = courseAgent();
  const ctx = await setup(t, { agent });
  await readyStudent(ctx, '4PA25CS001', 'CSE-3A', 'Zubeida Uniquename');
  const res = await ctx.call('POST', '/api/chat', { token: ctx.hod, body: { text: 'Add notes' } });
  assert.equal(res.status, 200);
  assert.equal(agent.seen.length, 1);
  assert.doesNotMatch(JSON.stringify(agent.seen), /4PA25CS001|Zubeida|Uniquename/i);
});

test('reads create no database file and temporary passwords are never stored', async (t) => {
  const base = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(base, { recursive: true });
  const dataDir = await fs.mkdtemp(path.join(base, 'pace-students-test-'));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  const store = createFileStore(dataDir);
  await store.setAllowlist(users());
  const ctx = await setup(t, { store });
  const dbFile = path.join(dataDir, 'portal.db');

  assert.equal((await ctx.call('GET', '/api/assignments', { token: ctx.hod })).status, 200);
  assert.equal((await ctx.call('GET', '/api/students', { token: ctx.hod })).status, 200);
  await assert.rejects(fs.stat(dbFile), { code: 'ENOENT' });

  const imported = await importStudents(ctx, ctx.hod, 'CSE-3A', [{ usn: '4PA25CS001', name: 'Asha Test' }]);
  const password = imported.data.created[0].temporaryPassword;
  assert.equal((await login(ctx, '4PA25CS001', password)).status, 200);
  for (const name of await fs.readdir(dataDir)) {
    const bytes = await fs.readFile(path.join(dataDir, name));
    assert.equal(bytes.includes(password), false, name);
  }
});
