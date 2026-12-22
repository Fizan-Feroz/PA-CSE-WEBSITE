import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createApp } from '../server/index.mjs';
import { createMemoryStore } from '../server/lib/store.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { createVersionHandler, readServerCommit } from '../server/handlers/version.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('GET /api/version returns the commit and start time; HEAD works; other methods 405', async () => {
  const handle = createVersionHandler({ commit: 'abc1234', now: () => Date.parse('2026-12-22T01:00:00Z') });

  const res = await handle(new Request('http://local/api/version'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { commit: 'abc1234', startedAt: '2026-12-22T01:00:00.000Z' });

  const head = await handle(new Request('http://local/api/version', { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');

  for (const method of ['POST', 'PUT', 'DELETE']) {
    const bad = await handle(new Request('http://local/api/version', { method }));
    assert.equal(bad.status, 405);
    assert.equal(bad.headers.get('allow'), 'GET, HEAD');
  }

  const deeper = await handle(new Request('http://local/api/version/extra'));
  assert.equal(deeper.status, 404);
});

test('readServerCommit uses git without a shell and falls back to GIT_COMMIT, then unknown', () => {
  const calls = [];
  const fakeGit = (file, args, options) => {
    calls.push({ file, args, options });
    return 'D3ADB33\n';
  };
  assert.equal(readServerCommit('/repo', {}, fakeGit), 'd3adb33');
  assert.equal(calls[0].file, 'git');
  assert.deepEqual(calls[0].args, ['rev-parse', '--short', 'HEAD']);
  assert.equal(calls[0].options.cwd, '/repo');
  assert.equal(calls[0].options.timeout, 3000);
  assert.equal(calls[0].options.shell, undefined);

  const failingGit = () => {
    throw new Error('git not found');
  };
  assert.equal(readServerCommit('/repo', { GIT_COMMIT: '0123456789abcdef' }, failingGit), '0123456');
  assert.equal(readServerCommit('/repo', { GIT_COMMIT: 'not a sha' }, failingGit), 'unknown');
  assert.equal(readServerCommit('/repo', {}, () => 'fatal: not a git repository'), 'unknown');
});

test('the app serves /api/version publicly with the checked-out commit', async () => {
  let expected = 'unknown';
  try {
    expected = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT_DIR, encoding: 'utf8' }).trim();
  } catch {
    // No git here: the handler reports 'unknown' (or GIT_COMMIT).
    expected = process.env.GIT_COMMIT ? process.env.GIT_COMMIT.slice(0, 7).toLowerCase() : 'unknown';
  }
  const app = await createApp({ store: createMemoryStore(), baseContent: await loadBaseContent() });
  const res = await app.handleRequest(new Request('http://local/api/version'));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.commit, expected);
  assert.ok(!Number.isNaN(Date.parse(body.startedAt)));
});

test('version badge helpers compare short and full commits and cache main for 10 minutes', async () => {
  const {
    GITHUB_CACHE_KEY,
    readCachedMainSha,
    sameCommit,
    versionWarnings,
    writeCachedMainSha
  } = await import('../src/faculty/versionUtils.js');

  const full = 'abc1234def5678901234567890abcdef12345678';
  assert.equal(sameCommit('abc1234', full), true);
  assert.equal(sameCommit('abc12345', 'abc1234'), true);
  assert.equal(sameCommit('abc1234', 'abc1235'), false);
  assert.equal(sameCommit('dev', 'dev'), false);
  assert.equal(sameCommit('unknown', 'abc1234'), false);

  assert.deepEqual(versionWarnings({ build: 'abc1234', pc: 'abc1234', main: full }), []);
  assert.deepEqual(versionWarnings({ build: 'abc1234', pc: '9999999', main: full }), [
    'Site build and college PC run different commits.',
    'College PC is behind main.'
  ]);
  assert.deepEqual(versionWarnings({ build: 'dev', pc: 'abc1234', main: '' }), []);
  assert.deepEqual(versionWarnings({ build: 'abc1234', pc: '', main: '9999999' }), []);

  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readCachedMainSha(storage, 1000), '');
  writeCachedMainSha(storage, full, 1000);
  assert.ok(store.has(GITHUB_CACHE_KEY));
  assert.equal(readCachedMainSha(storage, 1000 + 9 * 60 * 1000), full);
  assert.equal(readCachedMainSha(storage, 1000 + 10 * 60 * 1000), '');
  store.set(GITHUB_CACHE_KEY, '{not json');
  assert.equal(readCachedMainSha(storage, 1000), '');
  assert.equal(readCachedMainSha(null, 1000), '');
  const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
  assert.equal(readCachedMainSha(throwing, 1000), '');
  writeCachedMainSha(throwing, full, 1000);
});
