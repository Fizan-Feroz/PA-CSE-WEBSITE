import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createApp, createNodeServer } from '../server/index.mjs';
import { createFileStore, createMemoryStore } from '../server/lib/store.mjs';
import { hashPassword } from '../server/lib/auth.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import { UNUSED_UPLOAD_MS } from '../server/lib/uploads.mjs';
import { MAX_PHOTO_BYTES, MAX_THUMB_BYTES, UPLOADS_PER_HOUR } from '../server/handlers/uploads.mjs';
import { backupData, GALLERY_MIRROR } from '../scripts/backup-data.mjs';

const baseContent = await loadBaseContent();
const passwordHash = hashPassword('secret-123456');
const account = (username, role) => ({ username, name: username, role, passwordHash });
const ALLOWLIST = [account('hod', 'hod'), account('alice', 'faculty'), account('coord', 'coordinator')];

const jpeg = (size = 64) => {
  const buffer = Buffer.alloc(size, 1);
  buffer.set([0xff, 0xd8, 0xff, 0xe0]);
  return buffer.toString('base64');
};

async function tempDir(t) {
  const base = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(base, { recursive: true });
  const dir = await fs.mkdtemp(path.join(base, 'pace-uploads-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

async function setup(t, { store = createMemoryStore({ allowlist: ALLOWLIST }), ...options } = {}) {
  const clock = { offset: 0 };
  const app = await createApp({ store, baseContent, now: () => Date.now() + clock.offset, ...options });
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
  const tokens = { hod: await login('hod'), alice: await login('alice'), coord: await login('coord') };

  const upload = (token = tokens.coord, body = {}) =>
    call('POST', '/api/uploads', { token, body: { name: 'a.jpg', data: jpeg(), thumb: jpeg(), ...body } });
  const fetchFile = (url) => app.handleRequest(new Request(`http://local${url}`));
  const submit = (ops, token = tokens.coord) => call('POST', '/api/submit', { token, body: { ops } });
  const decide = (id, action = 'approve') =>
    call('POST', '/api/decide', { token: tokens.hod, body: { action, id } });
  const albums = async () => (await call('GET', '/api/content')).data.collections.gallery;

  return { app, store, clock, call, tokens, upload, fetchFile, submit, decide, albums };
}

const addAlbum = (id, uploads) => ({
  op: 'add',
  collection: 'gallery',
  id,
  fields: {
    title: 'Tech day',
    date: 'Dec 15, 2026',
    photos: uploads.map((u) => ({ id: u.id, url: u.url, thumbUrl: u.thumbUrl, caption: '' }))
  }
});

test('upload stores both pictures under unguessable ids and serves them', async (t) => {
  const { upload, fetchFile, app, tokens } = await setup(t);
  for (const token of Object.values(tokens)) assert.equal((await upload(token)).status, 200);

  const { data } = await upload();
  assert.match(data.id, /^gal-[0-9a-f-]{36}$/);
  assert.equal(data.url, `/api/files/${data.id}.jpg`);
  assert.equal(data.thumbUrl, `/api/files/${data.id}-thumb.jpg`);
  const res = await fetchFile(data.thumbUrl);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=3600');
  assert.equal(app.activity.query({ action: 'gallery.upload' }).entries.length, 4);
});

test('upload checks the caller, the type and the size', async (t) => {
  const { upload, call } = await setup(t);
  assert.equal((await call('POST', '/api/uploads', { body: {} })).status, 401);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]).toString('base64');
  assert.equal((await upload(undefined, { data: png })).status, 400);
  assert.equal((await upload(undefined, { thumb: png })).status, 400);
  assert.equal((await upload(undefined, { data: 'not base64!!' })).status, 400);
  assert.equal((await upload(undefined, { thumb: null })).status, 400);
  assert.equal((await upload(undefined, { data: jpeg(MAX_PHOTO_BYTES + 1) })).status, 413);
  assert.equal((await upload(undefined, { thumb: jpeg(MAX_THUMB_BYTES + 1) })).status, 413);
  assert.equal(
    (await upload(undefined, { data: jpeg(MAX_PHOTO_BYTES), thumb: jpeg(MAX_THUMB_BYTES) })).status,
    200
  );
});

test('uploads are limited per person per hour and by total storage', async (t) => {
  const { upload, tokens, clock } = await setup(t);
  for (let i = 0; i < UPLOADS_PER_HOUR; i += 1) assert.equal((await upload()).status, 200);
  assert.equal((await upload()).status, 429);
  assert.equal((await upload(tokens.alice)).status, 200);
  clock.offset = 61 * 60 * 1000;
  assert.equal((await upload()).status, 200);

  const full = await setup(t, { galleryLimitMb: 1, galleryUserLimitMb: 1 });
  const big = { data: jpeg(600 * 1024) };
  assert.equal((await full.upload(undefined, big)).status, 200);
  const refused = await full.upload(undefined, big);
  assert.equal(refused.status, 507);
  assert.ok(refused.data.error);
});

test('albums need HOD approval and real uploads', async (t) => {
  const { upload, submit, decide, albums, call, tokens } = await setup(t);
  const photo = (await upload()).data;
  const fake = { id: 'x', url: '/api/files/nothing.jpg', thumbUrl: '/api/files/nothing.jpg' };
  assert.equal((await submit([addAlbum('alb-1', [fake])])).status, 400);

  const sent = await submit([addAlbum('alb-1', [photo])], tokens.alice);
  assert.equal(sent.status, 200);
  assert.equal(sent.data.canApprove, false);
  const { id } = sent.data.proposal;
  const own = await call('POST', '/api/decide', { token: tokens.alice, body: { action: 'approve', id } });
  assert.equal(own.status, 403);
  assert.equal((await decide(id)).status, 200);
  assert.equal((await albums())[0].id, 'alb-1');
});

test('only the HOD deletes a photo, and it leaves albums, undo and pending proposals', async (t) => {
  const { upload, submit, decide, albums, call, tokens, fetchFile, app } = await setup(t);
  const [a, b] = [(await upload()).data, (await upload()).data];
  await decide((await submit([addAlbum('alb-1', [a, b]), addAlbum('alb-2', [a])])).data.proposal.id);
  // A later change, so the undo snapshot still holds the albums with the photo.
  await decide((await submit([addAlbum('alb-3', [b])])).data.proposal.id);
  const pending = (await submit([addAlbum('alb-4', [a])])).data.proposal.id;

  const remove = (token) => call('DELETE', '/api/uploads', { token, body: { id: a.id } });
  assert.equal((await remove(tokens.coord)).status, 403);
  assert.equal((await remove(tokens.alice)).status, 403);
  assert.equal((await remove(tokens.hod)).status, 200);
  assert.equal((await remove(tokens.hod)).status, 404);
  assert.equal((await fetchFile(a.url)).status, 404);
  assert.equal((await fetchFile(a.thumbUrl)).status, 404);

  const traversal = await call('DELETE', '/api/uploads', { token: tokens.hod, body: { id: '../content' } });
  assert.equal(traversal.status, 400);
  for (const route of ['/api/files/%2e%2e%2fcontent.json', '/api/files/..%5Ccontent.json']) {
    assert.ok([400, 404].includes((await fetchFile(route)).status));
  }

  const shape = async () => (await albums()).map((x) => [x.id, x.photos.length]);
  assert.deepEqual(await shape(), [['alb-1', 1], ['alb-3', 1]]);
  assert.equal((await decide(pending)).status, 400);
  assert.equal((await decide(undefined, 'undo')).status, 200);
  assert.deepEqual(await shape(), [['alb-1', 1]]);
  const deletes = app.activity.query({ action: 'gallery.delete' }).entries;
  assert.equal(deletes.filter((e) => e.result === 'ok').length, 1);
});

test('cleanup removes only unused uploads older than a day', async (t) => {
  const { app, clock, upload, submit, decide, fetchFile } = await setup(t);
  const photos = [];
  for (let i = 0; i < 4; i += 1) photos.push((await upload()).data);
  const [published, pending, rejected, unused] = photos;
  await decide((await submit([addAlbum('alb-1', [published])])).data.proposal.id);
  await submit([addAlbum('alb-2', [pending])]);
  await decide((await submit([addAlbum('alb-3', [rejected])])).data.proposal.id, 'reject');

  assert.deepEqual(await app.cleanupUploads(), []);
  clock.offset = UNUSED_UPLOAD_MS + 1000;
  assert.deepEqual((await app.cleanupUploads()).sort(), [rejected.id, unused.id].sort());
  assert.equal((await fetchFile(published.url)).status, 200);
  assert.equal((await fetchFile(pending.url)).status, 200);
  assert.equal((await fetchFile(unused.url)).status, 404);
});

test('backups keep one mirrored copy of photos and drop deleted ones', async (t) => {
  const root = await tempDir(t);
  const dataDir = path.join(root, 'data');
  const dest = path.join(root, 'backups');
  const store = createFileStore(dataDir);
  await store.setAllowlist(ALLOWLIST);
  const { app, clock, upload, call, tokens, fetchFile } = await setup(t, { store });
  const [a, b] = [(await upload()).data, (await upload()).data];
  assert.equal((await fetchFile(a.url)).status, 200);

  const first = await backupData({ dataDir, dest, keep: 5 });
  const second = await backupData({ dataDir, dest, keep: 5 });
  for (const { backupPath } of [first, second]) {
    await assert.rejects(fs.stat(path.join(backupPath, 'gallery')), { code: 'ENOENT' });
  }
  const mirror = path.join(dest, GALLERY_MIRROR);
  assert.equal((await fs.readdir(mirror)).length, 4);

  await call('DELETE', '/api/uploads', { token: tokens.hod, body: { id: a.id } });
  await backupData({ dataDir, dest, keep: 5 });
  assert.deepEqual((await fs.readdir(mirror)).sort(), [`${b.id}-thumb.jpg`, `${b.id}.jpg`]);

  // Losing the gallery folder must not empty the mirror.
  await fs.rename(path.join(dataDir, 'gallery'), path.join(root, 'lost'));
  await backupData({ dataDir, dest, keep: 5 });
  assert.equal((await fs.readdir(mirror)).length, 2);

  // The file store's cleanup works from file times.
  await fs.rename(path.join(root, 'lost'), path.join(dataDir, 'gallery'));
  clock.offset = UNUSED_UPLOAD_MS + 1000;
  assert.deepEqual(await app.cleanupUploads(), [b.id]);
  await backupData({ dataDir, dest, keep: 5 });
  assert.deepEqual(await fs.readdir(mirror), []);
});

test('the Node server accepts a full-size upload and keeps other limits', async (t) => {
  const { app, tokens } = await setup(t);
  const server = createNodeServer(app);
  const port = process.env.ORCH_PORT_BASE ? Number(process.env.ORCH_PORT_BASE) + 9 : 0;
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const post = (route, body) =>
    fetch(`http://127.0.0.1:${server.address().port}${route}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.coord}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(
      (res) => res.status,
      () => 'closed'
    );

  assert.equal(await post('/api/uploads', { data: jpeg(MAX_PHOTO_BYTES), thumb: jpeg(MAX_THUMB_BYTES) }), 200);
  assert.ok([413, 'closed'].includes(await post('/api/submit', { note: 'x'.repeat(2 * 1024 * 1024) })));
});

test('one person cannot fill the gallery; the HOD is limited only by the total', async (t) => {
  const dir = await tempDir(t);
  for (const store of [createMemoryStore({ allowlist: ALLOWLIST }), createFileStore(dir)]) {
    await store.setAllowlist(ALLOWLIST);
    const { upload, call, tokens } = await setup(t, { store, galleryLimitMb: 3, galleryUserLimitMb: 1 });
    const big = { data: jpeg(600 * 1024) };

    // Parallel uploads cannot slip past the limit together.
    const both = await Promise.all([upload(tokens.coord, big), upload(tokens.coord, big)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 507]);
    assert.match(both.find((r) => r.status === 507).data.error, /Your gallery storage limit of 1 MB/);
    assert.equal((await upload(tokens.alice, big)).status, 200);

    // The HOD goes past the per-person limit, up to the total.
    assert.equal((await upload(tokens.hod, big)).status, 200);
    assert.equal((await upload(tokens.hod, big)).status, 200);
    assert.equal((await upload(tokens.hod, big)).status, 200);
    assert.match((await upload(tokens.hod, big)).data.error, /Gallery storage is full/);

    // Removing a photo gives its uploader the space back.
    const { id } = both.find((r) => r.status === 200).data;
    assert.equal((await call('DELETE', '/api/uploads', { token: tokens.hod, body: { id } })).status, 200);
    assert.equal((await upload(tokens.coord, big)).status, 200);
  }
});

test('the default per-person limit is a share of the total', async (t) => {
  const { upload, tokens } = await setup(t, { galleryLimitMb: 5 });
  const big = { data: jpeg(600 * 1024) };
  assert.equal((await upload(tokens.coord, big)).status, 200);
  assert.match((await upload(tokens.coord, big)).data.error, /limit of 1 MB/);
});
