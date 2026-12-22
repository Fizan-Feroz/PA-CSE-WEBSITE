import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../server/index.mjs';
import { createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword, signStudentSessionToken } from '../server/lib/auth.mjs';

const passwordHash = hashPassword('secret-123456');
const account = (username, role) => ({ username, name: username, role, passwordHash });
const ALLOWLIST = [account('hod', 'hod'), account('alice', 'faculty'), account('coord', 'coordinator')];

const notice = (id, fields = {}) => ({ id, title: id, ...fields });
const NOTICES = [
  notice('live'),
  notice('section', { audience: 'CSE-5A' }),
  notice('started', { publishAt: '2000-01-01', expiresAt: '2999-01-01' }),
  notice('scheduled', { publishAt: '2999-01-01' }),
  notice('expired', { expiresAt: '2000-01-01' })
];
// Notices aimed at one section or semester are withheld from visitors by the server.
const PUBLIC_IDS = ['live', 'started'];

async function setup(t, options = {}) {
  const store = createMemoryStore({
    allowlist: ALLOWLIST,
    content: { version: 1, collections: { notices: NOTICES, events: [] } }
  });
  const app = await createApp({ store, ...options });
  t.after(() => app.close());

  const read = async (token) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await app.handleRequest(new Request('http://local/api/content', { headers }));
    assert.equal(res.status, 200);
    return (await res.json()).collections.notices.map((n) => n.id);
  };
  const login = async (username) => {
    const res = await app.handleRequest(
      new Request('http://local/api/faculty-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: 'secret-123456' })
      })
    );
    return (await res.json()).token;
  };
  return { store, read, login };
}

test('a notice goes public at midnight in India, not in the server time zone', async (t) => {
  const clock = { at: Date.parse('2999-01-01T00:00:00+05:30') - 1000 };
  const { read } = await setup(t, { now: () => clock.at });
  assert.ok(!(await read()).includes('scheduled'));
  clock.at += 2000;
  assert.ok((await read()).includes('scheduled'));
});

test('visitors, students and bad tokens get only notices within their dates', async (t) => {
  const { read, store } = await setup(t);
  assert.deepEqual(await read(), PUBLIC_IDS);
  assert.deepEqual(await read('not-a-token'), PUBLIC_IDS);
  assert.deepEqual(await read('a.b.c'), PUBLIC_IDS);
  assert.deepEqual(await read(signStudentSessionToken({ usn: '4PA22CS001' })), PUBLIC_IDS);
  // Filtering the answer leaves the stored content alone.
  assert.equal((await store.getContent()).collections.notices.length, NOTICES.length);
});

test('signed-in staff get every notice', async (t) => {
  const { read, login } = await setup(t);
  for (const username of ['hod', 'alice', 'coord']) {
    assert.deepEqual(await read(await login(username)), NOTICES.map((n) => n.id));
  }
});

test('a disabled account is treated as a visitor', async (t) => {
  const { read, login, store } = await setup(t);
  const token = await login('alice');
  await store.setAllowlist(ALLOWLIST.map((a) => (a.username === 'alice' ? { ...a, active: false } : a)));
  assert.deepEqual(await read(token), PUBLIC_IDS);
});
