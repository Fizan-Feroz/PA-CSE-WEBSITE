import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createApp } from '../server/index.mjs';
import { createFileStore } from '../server/lib/store.mjs';
import { hashPassword } from '../server/lib/auth.mjs';
import {
  buildReviewList,
  describeRecord,
  parseReviewInput,
  recordHash,
  REVIEW_FILE
} from '../server/lib/contentReview.mjs';

const passwordHash = hashPassword('secret-123456');
const account = (username, role, name = username) => ({ username, name, role, passwordHash });
const ALLOWLIST = [
  account('hod', 'hod', 'Head'),
  account('alice', 'faculty', 'Alice'),
  account('coord', 'coordinator')
];

const BASE = {
  projects: [
    { id: 'proj-1', title: 'Mesh', team: 'ASCII', domain: 'IoT', status: 'Finalist', description: 'd', technologies: [] }
  ],
  labs: [
    { id: 'lab-1', code: 'LAB-101', name: 'AI Lab', purpose: 'p', hardware: 'RTX', capacity: '36', inCharge: 'X', activeTools: [] }
  ],
  milestones: [{ id: 'ms-1', year: '2000', title: 'Founded', phase: 'p', desc: 'Started.' }],
  timetables: [
    { section: 'CSE-3A', semester: 'Semester 3', room: 'R104', schedule: [{ day: 'MON', slots: ['a', 'b'] }] }
  ],
  events: [{ id: 'ev-1', title: 'Conf', date: 'Nov 20', venue: 'Hall', type: 'National', description: 'd' }],
  faculty: [{ id: 'fac-1', name: 'Dr. A', designation: 'Prof', publications: 4, tags: [] }],
  achievements: [],
  placements: [],
  collegeInfo: { name: 'PACE', accreditation: 'NBA', established: 2000 },
  notices: [],
  courses: []
};

async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pace-review-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = createFileStore(dir);
  await store.setAllowlist(ALLOWLIST);
  const clock = { at: Date.parse('2026-12-01T10:00:00Z') };
  const app = await createApp({ store, baseContent: structuredClone(BASE), now: () => clock.at });
  t.after(() => app.close());

  const call = async (method, token, body) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await app.handleRequest(
      new Request('http://local/api/content-review', {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    );
    return { status: res.status, body: await res.json() };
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
  return { app, store, dir, clock, call, login };
}

test('the list has one item per checkable record, collegeInfo last, all unchecked at first', async (t) => {
  const { call, login } = await setup(t);
  const { status, body } = await call('GET', await login('alice'));
  assert.equal(status, 200);
  assert.deepEqual(
    body.items.map((i) => `${i.collection}/${i.id}`),
    ['projects/proj-1', 'labs/lab-1', 'milestones/ms-1', 'timetables/CSE-3A', 'events/ev-1', 'faculty/fac-1', 'collegeInfo/collegeInfo']
  );
  assert.deepEqual(body.counts, { unchecked: 7, confirmed: 0, flagged: 0 });
  const lab = body.items.find((i) => i.id === 'lab-1');
  assert.equal(lab.label, 'LAB-101 · AI Lab');
  assert.match(lab.text, /Hardware: RTX/);
  assert.equal(lab.status, 'unchecked');
});

test('published content replaces the bundled records in the list', async (t) => {
  const { call, login, store } = await setup(t);
  await store.transact(async (tx) => {
    await tx.writeContent({
      version: 2,
      collections: {
        projects: [],
        achievements: [
          { id: 'ach-1', title: 'Best paper', category: 'award', owner: 'faculty', people: 'Dr. A', date: '2026-08-01', academicYear: '2026-27', description: '' }
        ]
      }
    });
  });
  const { body } = await call('GET', await login('hod'));
  const keys = body.items.map((i) => `${i.collection}/${i.id}`);
  assert.ok(!keys.includes('projects/proj-1'));
  assert.ok(keys.includes('achievements/ach-1'));
  assert.match(body.items.find((i) => i.id === 'ach-1').text, /Award · Faculty · Dr\. A/);
});

test('confirm and flag are saved with who and when, logged, and written to the data dir', async (t) => {
  const { call, login, app, dir, clock } = await setup(t);
  const token = await login('alice');

  let res = await call('POST', token, { collection: 'projects', id: 'proj-1', status: 'flagged', note: 'No SIH record found' });
  assert.equal(res.status, 200);
  const item = res.body.items.find((i) => i.id === 'proj-1');
  assert.equal(item.status, 'flagged');
  assert.equal(item.note, 'No SIH record found');
  assert.equal(item.by, 'Alice');
  assert.equal(item.at, new Date(clock.at).toISOString());
  assert.deepEqual(res.body.counts, { unchecked: 6, confirmed: 0, flagged: 1 });

  res = await call('POST', token, { collection: 'collegeInfo', id: 'collegeInfo', status: 'confirmed' });
  assert.equal(res.body.counts.confirmed, 1);

  const saved = JSON.parse(await fs.readFile(path.join(dir, REVIEW_FILE), 'utf8'));
  assert.equal(saved.marks['projects/proj-1'].status, 'flagged');
  assert.equal(saved.marks['projects/proj-1'].hash, recordHash(BASE.projects[0]));
  assert.equal(saved.marks['collegeInfo/collegeInfo'].by.username, 'alice');
  // No temp files are left behind by the atomic write.
  assert.deepEqual((await fs.readdir(dir)).filter((n) => n.endsWith('.tmp')), []);

  const logged = app.activity.query({ action: 'content.review' }).entries;
  assert.equal(logged.length, 2);
  assert.ok(logged.some((e) => e.target === 'projects/proj-1' && e.detail.includes('status=flagged')));

  res = await call('POST', token, { collection: 'projects', id: 'proj-1', status: 'unchecked' });
  assert.equal(res.body.items.find((i) => i.id === 'proj-1').status, 'unchecked');
  assert.deepEqual(res.body.counts, { unchecked: 6, confirmed: 1, flagged: 0 });
});

test('a mark counts as unchecked again once the record changes', async (t) => {
  const { call, login, store } = await setup(t);
  const token = await login('hod');
  await call('POST', token, { collection: 'labs', id: 'lab-1', status: 'confirmed' });

  await store.transact(async (tx) => {
    await tx.writeContent({
      version: 2,
      collections: { labs: [{ ...BASE.labs[0], hardware: 'RTX 5090' }] }
    });
  });
  const { body } = await call('GET', token);
  const lab = body.items.find((i) => i.id === 'lab-1');
  assert.equal(lab.status, 'unchecked');
  assert.equal(lab.by, '');
  assert.equal(lab.changedSinceReview, true);
  assert.equal(body.counts.confirmed, 0);
});

test('coordinators and visitors cannot read or mark; bad input is refused', async (t) => {
  const { call, login, app } = await setup(t);
  assert.equal((await call('GET')).status, 401);
  const coord = await login('coord');
  assert.equal((await call('GET', coord)).status, 403);
  assert.equal(
    (await call('POST', coord, { collection: 'labs', id: 'lab-1', status: 'confirmed' })).status,
    403
  );
  assert.equal(app.activity.query({ action: 'content.review' }).entries[0].result, 'denied');

  const alice = await login('alice');
  const bad = [
    { collection: 'notices', id: 'x', status: 'confirmed' },
    { collection: 'labs', id: '', status: 'confirmed' },
    { collection: 'labs', id: 'lab-1', status: 'approved' },
    { collection: 'labs', id: 'lab-1', status: 'flagged', note: 'x'.repeat(501) },
    { collection: 'labs', id: 'lab-1', status: 'flagged', note: 5 }
  ];
  for (const body of bad) assert.equal((await call('POST', alice, body)).status, 400, JSON.stringify(body));
  assert.equal((await call('POST', alice, { collection: 'labs', id: 'lab-9', status: 'confirmed' })).status, 404);
  assert.equal((await call('PUT', alice, {})).status, 405);
});

test('describeRecord, buildReviewList and parseReviewInput helpers', () => {
  assert.equal(describeRecord('timetables', BASE.timetables[0]).text, 'R104 · 1 days, 2 periods');
  assert.match(describeRecord('placements', { company: 'Acme', academicYear: '2025-26', kind: 'placement', offers: 1 }).text, /Placement offer · 1 offer/);
  // Key order does not change the hash.
  assert.equal(recordHash({ a: 1, b: [1, { c: 2, d: 3 }] }), recordHash({ b: [1, { d: 3, c: 2 }], a: 1 }));
  const list = buildReviewList({ labs: [{ id: 'l' }, { id: 'l' }, { name: 'no id' }] }, null);
  assert.equal(list.items.length, 1);
  assert.deepEqual(parseReviewInput({ collection: 'labs', id: ' l ', status: 'confirmed' }), {
    collection: 'labs',
    id: 'l',
    status: 'confirmed',
    note: ''
  });
});
