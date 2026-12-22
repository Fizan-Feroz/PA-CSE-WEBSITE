import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { createApp } from '../server/index.mjs';
import { createMemoryStore } from '../server/lib/store.mjs';
import { createStudentStore } from '../server/lib/students.mjs';
import { hashPassword, signFacultySessionToken, signStudentSessionToken } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { createFeedbackStore, formStatus, validateFormInput } from '../server/lib/feedback.mjs';

const baseContent = await loadBaseContent();
const START = Date.parse('2026-09-15T06:00:00Z'); // 2026-09-15 in India
const DAY = 24 * 60 * 60 * 1000;

const HOD = 'hod@pace.edu.in';
const ALICE = 'alice@pace.edu.in';
const BEN = 'ben@pace.edu.in';
const COORD = 'coord@pace.edu.in';

const users = () =>
  [
    [HOD, 'Dr. HOD', 'hod'],
    [ALICE, 'Prof. Alice', 'faculty'],
    [BEN, 'Prof. Ben', 'faculty'],
    [COORD, 'Club Coordinator', 'coordinator']
  ].map(([username, name, role]) => ({ username, name, role, passwordHash: hashPassword('staff-secret-123') }));

const courseExit = (extra = {}) => ({
  kind: 'course-exit',
  title: 'Computer Networks exit survey',
  courseCode: 'BCS502',
  section: 'CSE-5A',
  term: '2026-27 odd',
  cos: [
    { id: 'CO1', text: 'Explain the layers of the TCP/IP model' },
    { id: 'CO2', text: 'Configure routing and addressing' }
  ],
  opensAt: '2026-09-10',
  closesAt: '2026-09-30',
  ...extra
});

const stakeholder = (extra = {}) => ({
  kind: 'stakeholder',
  title: 'Alumni feedback on the curriculum',
  audience: 'alumni',
  questions: ['The curriculum prepared me for my job', 'Labs were useful'],
  opensAt: '2026-09-01',
  closesAt: '2026-10-31',
  ...extra
});

async function setup(t, options = {}) {
  const clock = { ms: START };
  const now = () => clock.ms;
  const students = createStudentStore({ now });
  const app = await createApp({
    store: createMemoryStore({ allowlist: users() }),
    students,
    baseContent,
    now,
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

  const staff = (username) => signFacultySessionToken({ username }, { now });
  // Students straight into the store, password already changed.
  const passwordHash = hashPassword('student-pass-1');
  function student(usn, section) {
    students.transaction((q) => {
      q.insertStudent({ usn, name: `Student ${usn}`, section, scheme: '2022', passwordHash });
      q.updateStudent(usn, { mustChangePassword: false });
    });
    return studentToken(usn);
  }
  const studentToken = (usn) => signStudentSessionToken({ usn, pwVersion: 0 }, { now });

  return { app, clock, call, student, studentToken, hod: staff(HOD), alice: staff(ALICE), ben: staff(BEN), coord: staff(COORD) };
}

test('validateFormInput and formStatus', () => {
  assert.ok(validateFormInput('course-exit', courseExit()).value);
  assert.ok(validateFormInput('stakeholder', stakeholder()).value);
  for (const bad of [
    courseExit({ section: 'CSE-9A' }),
    courseExit({ term: '2026 odd' }),
    courseExit({ courseCode: 'x' }),
    courseExit({ cos: [] }),
    courseExit({ cos: [{ id: 'CO1', text: 'a' }, { id: 'co1', text: 'b' }] }),
    courseExit({ opensAt: '2026-02-30' }),
    courseExit({ closesAt: '2026-09-01' }),
    courseExit({ title: '' })
  ]) {
    assert.ok(validateFormInput('course-exit', bad).error, JSON.stringify(bad));
  }
  assert.ok(validateFormInput('stakeholder', stakeholder({ audience: 'press' })).error);
  assert.ok(validateFormInput('stakeholder', stakeholder({ questions: Array(16).fill('q') })).error);
  assert.ok(validateFormInput('other', {}).error);

  const form = { opensAt: '2026-09-10', closesAt: '2026-09-30', closedAt: null };
  assert.equal(formStatus(form, '2026-09-09'), 'upcoming');
  assert.equal(formStatus(form, '2026-09-10'), 'open');
  assert.equal(formStatus(form, '2026-09-30'), 'open');
  assert.equal(formStatus(form, '2026-10-01'), 'closed');
  assert.equal(formStatus({ ...form, closedAt: '2026-09-12T00:00:00Z' }, '2026-09-15'), 'closed');
});

test('faculty create, list, edit, close and delete course exit surveys', async (t) => {
  const ctx = await setup(t);
  const { call, hod, alice, ben, coord } = ctx;

  assert.equal((await call('GET', '/api/feedback/forms')).status, 401);
  assert.equal((await call('GET', '/api/feedback/forms', { token: coord })).status, 403);
  assert.equal((await call('POST', '/api/feedback/forms', { token: alice, body: courseExit({ term: 'x' }) })).status, 400);

  const created = await call('POST', '/api/feedback/forms', { token: alice, body: courseExit() });
  assert.equal(created.status, 201);
  const form = created.data.form;
  assert.match(form.id, /^fb-[0-9a-f]{16}$/);
  assert.equal(form.status, 'open');
  assert.equal(form.courseTitle, 'Computer Networks');
  assert.deepEqual(form.cos.map((c) => c.id), ['CO1', 'CO2']);

  const list = await call('GET', '/api/feedback/forms', { token: alice });
  assert.deepEqual(Object.keys(list.data.forms[0]).sort(), [
    'audience', 'closesAt', 'courseCode', 'courseTitle', 'editable', 'id', 'kind', 'opensAt', 'owner',
    'ownerName', 'responseCount', 'section', 'status', 'term', 'title'
  ]);
  assert.equal(list.data.forms[0].responseCount, 0);
  assert.equal(list.data.forms[0].audience, '');

  // Ben sees nothing of Alice's; the HOD sees everything.
  assert.equal((await call('GET', '/api/feedback/forms', { token: ben })).data.forms.length, 0);
  assert.equal((await call('GET', `/api/feedback/forms/${form.id}`, { token: ben })).status, 404);
  assert.equal((await call('PATCH', `/api/feedback/forms/${form.id}`, { token: ben, body: courseExit() })).status, 404);
  assert.equal((await call('POST', `/api/feedback/forms/${form.id}/close`, { token: ben })).status, 404);
  assert.equal((await call('GET', '/api/feedback/forms', { token: hod })).data.forms.length, 1);

  const edited = await call('PATCH', `/api/feedback/forms/${form.id}`, {
    token: alice,
    body: courseExit({ title: 'CN exit survey', kind: undefined })
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.form.title, 'CN exit survey');
  assert.equal(
    (await call('PATCH', `/api/feedback/forms/${form.id}`, { token: alice, body: stakeholder() })).status,
    400
  );

  const closed = await call('POST', `/api/feedback/forms/${form.id}/close`, { token: alice });
  assert.equal(closed.data.form.status, 'closed');
  assert.equal((await call('POST', `/api/feedback/forms/${form.id}/close`, { token: alice })).status, 409);
  assert.equal((await call('PATCH', `/api/feedback/forms/${form.id}`, { token: alice, body: courseExit() })).status, 409);

  assert.equal((await call('DELETE', `/api/feedback/forms/${form.id}`, { token: hod })).data.ok, true);
  assert.equal((await call('GET', '/api/feedback/forms', { token: hod })).data.forms.length, 0);

  const actions = ctx.app.activity.query({ limit: 50 }).entries.map((e) => `${e.actor} ${e.action}`);
  assert.ok(actions.includes(`${ALICE} feedback.create`));
  assert.ok(actions.includes(`${ALICE} feedback.close`));
  assert.ok(actions.includes(`${HOD} feedback.delete`));
});

test('students answer once, anonymously, and results wait for five answers', async (t) => {
  const ctx = await setup(t);
  const { call, alice, student } = ctx;
  const form = (await call('POST', '/api/feedback/forms', { token: alice, body: courseExit() })).data.form;
  await call('POST', '/api/feedback/forms', { token: alice, body: courseExit({ section: 'CSE-5B' }) });
  await call('POST', '/api/feedback/forms', {
    token: alice,
    body: courseExit({ opensAt: '2026-10-01', closesAt: '2026-10-10', title: 'Later survey' })
  });

  const tokens = ['4PA24CS001', '4PA24CS002', '4PA24CS003', '4PA24CS004', '4PA24CS005', '4PA24CS006'].map((usn) =>
    student(usn, 'CSE-5A')
  );
  const other = student('4PA24CS050', 'CSE-5B');

  assert.equal((await call('GET', '/api/feedback/student/forms', { token: alice })).status, 401);
  const listed = await call('GET', '/api/feedback/student/forms', { token: tokens[0] });
  assert.equal(listed.status, 200);
  assert.equal(listed.data.forms.length, 1, 'only open surveys for their own section');
  assert.equal(listed.data.forms[0].id, form.id);
  assert.equal(listed.data.forms[0].answered, false);

  const answer = (token, ratings, comment) =>
    call('POST', `/api/feedback/student/forms/${form.id}`, { token, body: { ratings, comment } });

  assert.equal((await answer(other, { CO1: 3, CO2: 3 })).status, 403);
  assert.equal((await answer(tokens[0], { CO1: 3 })).status, 400);
  assert.equal((await answer(tokens[0], { CO1: 4, CO2: 1 })).status, 400);
  assert.equal((await answer(tokens[0], { CO1: 3, CO2: 2 }, 'x'.repeat(501))).status, 400);

  assert.equal((await answer(tokens[0], { CO1: 3, CO2: 2 }, 'Good labs')).status, 200);
  const again = await answer(tokens[0], { CO1: 1, CO2: 1 });
  assert.equal(again.status, 409, 'double submit refused');
  assert.equal(
    (await call('GET', '/api/feedback/student/forms', { token: tokens[0] })).data.forms[0].answered,
    true
  );

  // Fewer than five answers: counts only.
  let results = await call('GET', `/api/feedback/forms/${form.id}/results`, { token: alice });
  assert.equal(results.status, 200);
  assert.equal(results.data.visible, false);
  assert.equal(results.data.responseCount, 1);
  assert.deepEqual(results.data.comments, []);
  assert.equal(results.data.cos[0].average, null);
  assert.equal((await call('GET', `/api/feedback/forms/${form.id}/results`, { token: ctx.ben })).status, 404);

  for (const [i, token] of tokens.slice(1, 5).entries()) {
    assert.equal((await answer(token, { CO1: i % 2 ? 1 : 2, CO2: 3 })).status, 200);
  }
  results = await call('GET', `/api/feedback/forms/${form.id}/results`, { token: ctx.hod });
  assert.equal(results.data.visible, true);
  assert.equal(results.data.responseCount, 5);
  assert.deepEqual(results.data.cos[0], {
    id: 'CO1',
    text: 'Explain the layers of the TCP/IP model',
    average: 1.8,
    count: 5,
    distribution: { 1: 2, 2: 2, 3: 1 }
  });
  assert.equal(results.data.cos[1].average, 2.8);
  assert.deepEqual(results.data.comments, ['Good labs']);

  // Answers lock the form.
  assert.equal(
    (await call('PATCH', `/api/feedback/forms/${form.id}`, { token: alice, body: courseExit() })).status,
    409
  );
  assert.equal((await call('DELETE', `/api/feedback/forms/${form.id}`, { token: alice })).status, 409);
  const summary = (await call('GET', '/api/feedback/forms', { token: alice })).data.forms.find((f) => f.id === form.id);
  assert.equal(summary.responseCount, 5);
  assert.equal(summary.editable, false);

  // After the closing day no more answers.
  ctx.clock.ms += 20 * DAY;
  const late = ctx.studentToken('4PA24CS006');
  assert.equal((await answer(late, { CO1: 3, CO2: 3 })).status, 409);
  const nowOpen = (await call('GET', '/api/feedback/student/forms', { token: late })).data.forms;
  assert.deepEqual(nowOpen.map((f) => f.title), ['Later survey']);

  // Responses never go to the activity log.
  const logged = ctx.app.activity.query({ limit: 200 }).entries;
  assert.ok(!logged.some((e) => /feedback/.test(e.action) && e.actor.startsWith('student:')));
});

test('a closed form shows results below the threshold', async (t) => {
  const ctx = await setup(t);
  const { call, alice, student } = ctx;
  const form = (await call('POST', '/api/feedback/forms', { token: alice, body: courseExit() })).data.form;
  const token = student('4PA24CS001', 'CSE-5A');
  await call('POST', `/api/feedback/student/forms/${form.id}`, { token, body: { ratings: { CO1: 2, CO2: 3 } } });
  await call('POST', `/api/feedback/forms/${form.id}/close`, { token: alice });
  const results = await call('GET', `/api/feedback/forms/${form.id}/results`, { token: alice });
  assert.equal(results.data.visible, true);
  assert.equal(results.data.cos[0].average, 2);
});

test('stakeholder forms: public page, honeypot, hourly cap and results', async (t) => {
  const ctx = await setup(t);
  const { call, ben } = ctx;
  assert.equal((await call('POST', '/api/feedback/forms', { token: ben, body: stakeholder({ audience: 'x' }) })).status, 400);
  const form = (await call('POST', '/api/feedback/forms', { token: ben, body: stakeholder() })).data.form;
  assert.deepEqual(form.questions, ['The curriculum prepared me for my job', 'Labs were useful']);

  const page = await call('GET', `/api/feedback/public/${form.id}`);
  assert.equal(page.status, 200);
  assert.equal(page.data.form.status, 'open');
  assert.equal(page.data.form.questions.length, 2);
  assert.equal(page.data.form.owner, undefined);
  assert.equal((await call('GET', '/api/feedback/public/fb-0000000000000000')).status, 404);

  // Course exit surveys have no public page.
  const exit = (await call('POST', '/api/feedback/forms', { token: ben, body: courseExit() })).data.form;
  assert.equal((await call('GET', `/api/feedback/public/${exit.id}`)).status, 404);
  assert.equal((await call('POST', `/api/feedback/public/${exit.id}`, { body: { ratings: [1, 1] } })).status, 404);

  const send = (body) => call('POST', `/api/feedback/public/${form.id}`, { body });
  assert.equal((await send({ ratings: [5] })).status, 400);
  assert.equal((await send({ ratings: [6, 1] })).status, 400);
  assert.equal((await send({ ratings: [5, 4], website: 'http://spam' })).data.ok, true);
  for (const ratings of [[5, 4], [4, 4], [3, 2], [5, 5]]) {
    assert.equal((await send({ ratings, comment: '' })).status, 200);
  }
  let results = await call('GET', `/api/feedback/forms/${form.id}/results`, { token: ben });
  assert.equal(results.data.responseCount, 4, 'honeypot answer not stored');
  assert.equal(results.data.visible, false);
  assert.equal((await send({ ratings: [4, 3], comment: 'Add more cloud labs' })).status, 200);
  results = await call('GET', `/api/feedback/forms/${form.id}/results`, { token: ben });
  assert.equal(results.data.visible, true);
  assert.equal(results.data.questions[0].average, 4.2);
  assert.equal(results.data.questions[0].count, 5);
  assert.deepEqual(results.data.comments, ['Add more cloud labs']);

  // Closed: details withheld, answers refused.
  await call('POST', `/api/feedback/forms/${form.id}/close`, { token: ben });
  const closedPage = await call('GET', `/api/feedback/public/${form.id}`);
  assert.equal(closedPage.data.form.status, 'closed');
  assert.equal(closedPage.data.form.questions, undefined);
  assert.equal((await send({ ratings: [5, 5] })).status, 409);
});

test('public answers are capped per form per hour', async (t) => {
  const ctx = await setup(t);
  const { ben, clock } = ctx;
  // A handler of its own, with a small cap.
  const { createFeedbackHandler } = await import('../server/handlers/feedback.mjs');
  const handler = createFeedbackHandler({
    auth: ctx.app.auth,
    studentAuth: async () => {
      throw new Error('unused');
    },
    store: { dataDir: null },
    now: () => clock.ms,
    publicHourlyCap: 2
  });
  t.after(() => handler.close());
  const req = (method, route, body, token) =>
    handler(
      new Request(`http://local${route}`, {
        method,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    );
  const form = await (await req('POST', '/api/feedback/forms', stakeholder(), ben)).json();
  const route = `/api/feedback/public/${form.form.id}`;
  assert.equal((await req('POST', route, { ratings: [5, 5] })).status, 200);
  assert.equal((await req('POST', route, { ratings: [5, 5] })).status, 200);
  const capped = await req('POST', route, { ratings: [5, 5] });
  assert.equal(capped.status, 429);
  assert.ok(Number(capped.headers.get('retry-after')) > 0);
  clock.ms += 61 * 60 * 1000;
  assert.equal((await req('POST', route, { ratings: [5, 5] })).status, 200);
});

test('feedback.db keeps no USN and no answer time; the voter key needs the secret', (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'feedback-'));
  let db;
  // Hooks run in the order they were added, and Windows cannot delete an open file.
  t.after(() => {
    db?.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  const now = () => START;
  const store = createFeedbackStore({ dataDir, now });
  assert.deepEqual(store.listForms(), []);
  assert.equal(fs.existsSync(path.join(dataDir, 'feedback.db')), false, 'reading creates nothing');

  const { value } = validateFormInput('course-exit', courseExit());
  const form = store.createForm(value, { owner: ALICE, ownerName: 'Prof. Alice' });
  const usn = '4PA24CS007';
  store.submitCourseExit(form.id, { usn, section: 'CSE-5A' }, { ratings: { CO1: 3, CO2: 1 }, comment: 'fine' });
  assert.throws(
    () => store.submitCourseExit(form.id, { usn, section: 'CSE-5A' }, { ratings: { CO1: 1, CO2: 1 } }),
    /already answered/
  );

  const secretFile = path.join(dataDir, 'feedback-secret.key');
  assert.match(fs.readFileSync(secretFile, 'utf8'), /^[0-9a-f]{64}$/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(secretFile).mode & 0o077, 0);

  db = new DatabaseSync(path.join(dataDir, 'feedback.db'));
  const responseCols = db.prepare('PRAGMA table_info(response)').all().map((c) => c.name);
  assert.deepEqual(responseCols.sort(), ['comment', 'formId', 'id', 'ratings']);
  const dump = JSON.stringify([
    db.prepare('SELECT * FROM response').all(),
    db.prepare('SELECT * FROM answered').all()
  ]);
  assert.ok(!dump.toUpperCase().includes(usn), 'no USN in answers or the answered table');
  const [answered] = db.prepare('SELECT voter FROM answered').all();
  assert.equal(answered.voter, store.voterKey(usn));
  assert.notEqual(answered.voter, createFeedbackStore({ now }).voterKey(usn), 'another secret, another key');

  // A second store on the same folder reuses the secret, so the student still cannot answer twice.
  const reopened = createFeedbackStore({ dataDir, now });
  assert.equal(reopened.openSurveysFor('CSE-5A', usn)[0].answered, true);
  assert.equal(reopened.openSurveysFor('CSE-5A', '4PA24CS008')[0].answered, false);
});
