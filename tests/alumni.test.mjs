import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createApp } from '../server/index.mjs';
import { createFileStore, createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import {
  ALUMNI_REQUESTS_FILE,
  MAX_PENDING_REQUESTS,
  PENDING_RETENTION_MS,
  createHourlyLimiter,
  parseSignup,
  toAlumniRecord
} from '../server/lib/alumni.mjs';
import { validateRecord } from '../shared/contentSchema.js';
import {
  alumniLine,
  checkAlumniForm,
  groupAlumniByBatch,
  safeProfileUrl
} from '../src/faculty/nba/alumniUtils.js';

const baseContent = await loadBaseContent();
const NOW = Date.parse('2026-12-22T06:00:00.000Z');

const account = (username, role) => ({
  username,
  name: username,
  role,
  passwordHash: hashPassword('secret-123456')
});

async function setup(t, { store: customStore, clock } = {}) {
  const time = clock || { ms: NOW };
  const store = customStore || createMemoryStore({ allowlist: [account('hod', 'hod'), account('alice', 'faculty')] });
  const app = await createApp({ store, baseContent, agent: {}, now: () => time.ms });
  t.after(() => app.close());

  const call = async (method, route, { token, body, headers = {} } = {}) => {
    const all = { ...headers };
    if (token) all.Authorization = `Bearer ${token}`;
    if (body !== undefined) all['Content-Type'] = 'application/json';
    const res = await app.handleRequest(new Request(`http://local${route}`, {
      method,
      headers: all,
      body: body === undefined ? undefined : JSON.stringify(body)
    }));
    return { status: res.status, data: await res.json() };
  };
  const login = async (username) =>
    (await call('POST', '/api/faculty-login', { body: { username, password: 'secret-123456' } })).data.token;
  const pending = () => store.readJson(ALUMNI_REQUESTS_FILE, []);

  return { app, store, call, pending, time, hod: await login('hod'), alice: await login('alice') };
}

const signup = (fields = {}) => ({
  name: 'Test Person',
  batch: '2020',
  company: 'Example Co',
  role: 'Engineer',
  city: 'Mangaluru',
  profileUrl: 'https://example.com/test-person',
  consent: true,
  website: '',
  ...fields
});

test('a public sign-up is stored as a pending request with a neutral answer', async (t) => {
  const { call, pending } = await setup(t);
  const res = await call('POST', '/api/alumni-signup', { body: signup({ name: '  Test   Person ' }) });
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.match(res.data.message, /review/i);
  const list = await pending();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Test Person');
  assert.equal(list[0].consentAt, new Date(NOW).toISOString());
  assert.deepEqual(
    Object.keys(list[0]).sort(),
    ['batch', 'city', 'company', 'consentAt', 'createdAt', 'id', 'name', 'profileUrl', 'role']
  );
});

test('sign-up rejects bad input and needs consent', async (t) => {
  const { call, pending } = await setup(t);
  const bad = [
    signup({ consent: false }),
    signup({ consent: 'yes' }),
    signup({ name: 'A' }),
    signup({ name: 'x'.repeat(81) }),
    signup({ company: 'x'.repeat(101) }),
    signup({ batch: '20' }),
    signup({ batch: '1999' }),
    signup({ batch: '2027' }),
    signup({ profileUrl: 'http://example.com' }),
    signup({ profileUrl: 'javascript:alert(1)' }),
    signup({ profileUrl: 'https://user:pw@example.com' }),
    signup({ city: 'line\nbreak' }),
    signup({ role: 5 }),
    signup({ email: 'a@b.c' }),
    signup({ company: 'Win the prize pool' })
  ];
  for (const body of bad) {
    const res = await call('POST', '/api/alumni-signup', { body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal((await pending()).length, 0);
  // Optional fields may be left out entirely.
  const minimal = await call('POST', '/api/alumni-signup', { body: { name: 'Only Name', batch: 2010, consent: true } });
  assert.equal(minimal.status, 200);
  assert.equal((await pending()).length, 1);
});

test('honeypot posts and repeats get the same answer but are not stored', async (t) => {
  const { call, pending } = await setup(t);
  const bot = await call('POST', '/api/alumni-signup', { body: signup({ website: 'http://spam' }) });
  assert.equal(bot.status, 200);
  assert.equal((await pending()).length, 0);

  await call('POST', '/api/alumni-signup', { body: signup() });
  const repeat = await call('POST', '/api/alumni-signup', { body: signup({ name: 'TEST PERSON', company: 'Other' }) });
  assert.equal(repeat.status, 200);
  assert.deepEqual(repeat.data, bot.data);
  assert.equal((await pending()).length, 1);
  // Another batch is another person.
  await call('POST', '/api/alumni-signup', { body: signup({ batch: '2021' }) });
  assert.equal((await pending()).length, 2);
});

test('requests per hour are capped per client and overall', async (t) => {
  const { call, time } = await setup(t);
  const from = (ip, i) => call('POST', '/api/alumni-signup', {
    body: signup({ name: `Person ${ip} ${i}` }),
    headers: { 'X-Forwarded-For': ip }
  });
  for (let i = 0; i < 3; i += 1) assert.equal((await from('10.0.0.1', i)).status, 200);
  assert.equal((await from('10.0.0.1', 3)).status, 429);
  time.ms += 61 * 60 * 1000;
  assert.equal((await from('10.0.0.1', 4)).status, 200);

  const limiter = createHourlyLimiter({ now: () => 0, total: 2, perClient: 5 });
  limiter.record('a');
  limiter.record('b');
  assert.equal(limiter.allowed('c'), false);
});

test('pending requests are capped and old ones are dropped', async (t) => {
  const { call, store, pending, time } = await setup(t);
  const old = Array.from({ length: MAX_PENDING_REQUESTS }, (_, i) => ({
    id: `alr-${i}`, name: `Old ${i}`, batch: '2015', consentAt: new Date(NOW).toISOString(),
    createdAt: new Date(NOW).toISOString()
  }));
  await store.writeJson(ALUMNI_REQUESTS_FILE, old);
  const full = await call('POST', '/api/alumni-signup', { body: signup() });
  assert.equal(full.status, 429);
  time.ms += PENDING_RETENTION_MS + 1000;
  const later = await call('POST', '/api/alumni-signup', { body: signup({ batch: '2020' }) });
  assert.equal(later.status, 200);
  assert.equal((await pending()).length, 1);
});

test('only the HOD lists and decides requests', async (t) => {
  const { call, hod, alice, app } = await setup(t);
  await call('POST', '/api/alumni-signup', { body: signup() });
  assert.equal((await call('GET', '/api/alumni-signup')).status, 401);
  assert.equal((await call('GET', '/api/alumni-signup', { token: alice })).status, 403);
  const listed = await call('GET', '/api/alumni-signup', { token: hod });
  assert.equal(listed.status, 200);
  assert.equal(listed.data.requests.length, 1);
  const id = listed.data.requests[0].id;
  const denied = await call('POST', '/api/alumni-signup/decide', { token: alice, body: { id, action: 'approve' } });
  assert.equal(denied.status, 403);
  assert.ok(app.activity.query({ action: 'alumni.decide' }).entries.some((e) => e.result === 'denied'));
  assert.equal((await call('POST', '/api/alumni-signup/decide', { token: hod, body: { id, action: 'maybe' } })).status, 400);
  assert.equal((await call('POST', '/api/alumni-signup/decide', { token: hod, body: { id: 'nope', action: 'reject' } })).status, 404);
  assert.equal((await call('PUT', '/api/alumni-signup', { token: hod })).status, 405);
  assert.equal((await call('GET', '/api/alumni-signup/other', { token: hod })).status, 404);
});

test('approve publishes the entry through the pipeline; reject deletes the request', async (t) => {
  const { call, hod, pending, app } = await setup(t);
  await call('POST', '/api/alumni-signup', { body: signup() });
  await call('POST', '/api/alumni-signup', { body: signup({ name: 'Second Person', profileUrl: '' }) });
  const [first, second] = (await call('GET', '/api/alumni-signup', { token: hod })).data.requests;

  const approved = await call('POST', '/api/alumni-signup/decide', { token: hod, body: { id: first.id, action: 'approve' } });
  assert.equal(approved.status, 200);
  assert.equal(approved.data.ok, true);
  const content = (await call('GET', '/api/content', { token: hod })).data.collections;
  assert.equal(content.alumni.length, 1);
  // Visitors see the entry without the consent time.
  const visible = (await call('GET', '/api/content')).data.collections.alumni[0];
  assert.equal(Object.hasOwn(visible, 'consentAt'), false);
  assert.equal(visible.name, 'Test Person');
  assert.deepEqual(content.alumni[0], {
    id: approved.data.entry.id,
    name: 'Test Person',
    batch: '2020',
    consentAt: first.consentAt,
    company: 'Example Co',
    role: 'Engineer',
    city: 'Mangaluru',
    profileUrl: 'https://example.com/test-person'
  });
  const history = await app.store.getHistory();
  assert.equal(history.length, 1);

  const rejected = await call('POST', '/api/alumni-signup/decide', { token: hod, body: { id: second.id, action: 'reject' } });
  assert.equal(rejected.status, 200);
  assert.equal((await pending()).length, 0);
  assert.equal((await call('GET', '/api/content')).data.collections.alumni.length, 1);

  const actions = app.activity.query({}).entries.map((e) => e.action);
  assert.ok(actions.includes('alumni.approve'));
  assert.ok(actions.includes('alumni.reject'));

  // Someone already listed asking again is not queued.
  await call('POST', '/api/alumni-signup', { body: signup() });
  assert.equal((await pending()).length, 0);
});

test('requests are written to DATA_DIR with the file store', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'alumni-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createFileStore(dir);
  await store.setAllowlist([account('hod', 'hod')]);
  const { call } = await setup(t, { store });
  await call('POST', '/api/alumni-signup', { body: signup() });
  const saved = JSON.parse(await fs.readFile(path.join(dir, ALUMNI_REQUESTS_FILE), 'utf8'));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Test Person');
});

test('parseSignup and toAlumniRecord build a valid published entry', () => {
  const { fields } = parseSignup(signup({ company: '' }), { nowMs: NOW });
  const record = toAlumniRecord({ id: 'alr-abc', ...fields, consentAt: '2026-12-22T06:00:00.000Z' });
  assert.equal(record.id, 'alum-abc');
  assert.equal(Object.hasOwn(record, 'company'), false);
  assert.deepEqual(validateRecord('alumni', record), []);
});

test('alumni display and form helpers', () => {
  const groups = groupAlumniByBatch([
    { id: '1', name: 'Zed', batch: '2019' },
    { id: '2', name: 'Amy', batch: '2021' },
    { id: '3', name: 'Bo', batch: '2019' },
    null
  ]);
  assert.deepEqual(groups.map(([batch, people]) => [batch, people.map((p) => p.name)]), [['2021', ['Amy']], ['2019', ['Bo', 'Zed']]]);
  assert.equal(alumniLine({ role: 'Engineer', company: 'Example Co', city: 'Mangaluru' }), 'Engineer at Example Co · Mangaluru');
  assert.equal(alumniLine({ company: 'Example Co' }), 'Example Co');
  assert.equal(alumniLine({}), '');
  assert.equal(safeProfileUrl('javascript:alert(1)'), '');
  assert.equal(safeProfileUrl('http://example.com'), '');
  assert.equal(safeProfileUrl('https://example.com/a'), 'https://example.com/a');
  const ok = { name: 'Test Person', batch: '2020', profileUrl: '', consent: true };
  assert.equal(checkAlumniForm(ok, 2026), '');
  assert.match(checkAlumniForm({ ...ok, consent: false }, 2026), /agree/);
  assert.match(checkAlumniForm({ ...ok, batch: '2030' }, 2026), /Batch/);
  assert.match(checkAlumniForm({ ...ok, profileUrl: 'http://x.y' }, 2026), /https/);
});
