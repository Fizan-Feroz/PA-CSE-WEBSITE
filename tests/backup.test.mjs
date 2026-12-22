import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import {
  BACKUP_PREFIX,
  GALLERY_MIRROR,
  backupData,
  formatVerifyReport,
  isSameOrInsidePath,
  parseArgs,
  verifyBackups
} from '../scripts/backup-data.mjs';

const execFileAsync = promisify(execFile);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKUP_SCRIPT = path.join(ROOT_DIR, 'scripts', 'backup-data.mjs');

async function makeTempSandbox(t) {
  const base = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(path.join(base, 'pace-backup-test-'));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });
  return root;
}

async function seedSampleDataDir(dataDir) {
  await fs.mkdir(path.join(dataDir, 'files'), { recursive: true });
  await fs.writeFile(path.join(dataDir, 'allowlist.json'), '[{"username":"hod"}]\n', 'utf8');
  await fs.writeFile(path.join(dataDir, 'content.json'), '{"version":3,"collections":{}}\n', 'utf8');
  await fs.writeFile(path.join(dataDir, 'files', 'circular-1'), Buffer.from('PDFDATA'));
  await fs.writeFile(
    path.join(dataDir, 'files', 'circular-1.meta.json'),
    '{"id":"circular-1","name":"circular.pdf"}\n',
    'utf8'
  );
  // Transient atomic-write file from store.mjs should be skipped cleanly.
  await fs.writeFile(path.join(dataDir, 'content.json.1234.1.tmp'), 'partial', 'utf8');
}

test('copies data directory to a dated folder and preserves nested files', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups', 'nested');
  await seedSampleDataDir(dataDir);

  const fixedDate = new Date(2026, 11, 14, 2, 30, 5, 123);
  const result = await backupData({ dataDir, dest: destDir, keep: 5, now: () => fixedDate });

  assert.ok(result.folderName.startsWith(`${BACKUP_PREFIX}2026-12-14_`));
  assert.equal(result.kept.length, 1);
  assert.equal(result.pruned.length, 0);

  assert.equal(
    await fs.readFile(path.join(result.backupPath, 'allowlist.json'), 'utf8'),
    '[{"username":"hod"}]\n'
  );
  assert.deepEqual(
    await fs.readFile(path.join(result.backupPath, 'files', 'circular-1')),
    Buffer.from('PDFDATA')
  );
  await assert.rejects(fs.stat(path.join(result.backupPath, 'content.json.1234.1.tmp')), { code: 'ENOENT' });
});

test('keeps only the newest N backups and handles same-timestamp runs', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);

  const times = [
    new Date(2026, 11, 10, 2, 30, 0, 0),
    new Date(2026, 11, 11, 2, 30, 0, 0),
    new Date(2026, 11, 11, 2, 30, 0, 0),
    new Date(2026, 11, 12, 2, 30, 0, 0)
  ];

  const created = [];
  for (let i = 0; i < times.length; i += 1) {
    await fs.writeFile(path.join(dataDir, 'content.json'), JSON.stringify({ version: i + 1 }), 'utf8');
    const res = await backupData({ dataDir, dest: destDir, keep: 2, now: () => times[i] });
    created.push(res.folderName);
  }

  const entries = await fs.readdir(destDir);
  const backupFolders = entries.filter((name) => name.startsWith(BACKUP_PREFIX));
  assert.equal(backupFolders.length, 2);
  assert.deepEqual(backupFolders.sort(), [created[2], created[3]].sort());

  const newestContent = JSON.parse(await fs.readFile(path.join(destDir, created[3], 'content.json'), 'utf8'));
  assert.equal(newestContent.version, 4);
});

test('never deletes files or folders it did not create', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);
  await fs.mkdir(destDir, { recursive: true });

  // Pre-existing user files and folders, including ones with date-like or matching prefix names.
  const userNotes = path.join(destDir, 'readme.txt');
  const userFolder = path.join(destDir, 'manual-archive');
  const userDateFolder = path.join(destDir, '2025-01-01');
  const userSpoofedFolder = path.join(destDir, `${BACKUP_PREFIX}2020-01-01_00-00-00-000`);

  await fs.writeFile(userNotes, 'keep me', 'utf8');
  await fs.mkdir(userFolder, { recursive: true });
  await fs.writeFile(path.join(userFolder, 'doc.txt'), 'keep me too', 'utf8');
  await fs.mkdir(userDateFolder, { recursive: true });
  await fs.mkdir(userSpoofedFolder, { recursive: true });
  await fs.writeFile(path.join(userSpoofedFolder, 'manual.json'), '{}', 'utf8');

  for (let day = 1; day <= 3; day += 1) {
    await backupData({
      dataDir,
      dest: destDir,
      keep: 1,
      now: () => new Date(2026, 11, day, 2, 30, 0, 0)
    });
  }

  assert.equal(await fs.readFile(userNotes, 'utf8'), 'keep me');
  assert.equal(await fs.readFile(path.join(userFolder, 'doc.txt'), 'utf8'), 'keep me too');
  assert.ok((await fs.stat(userDateFolder)).isDirectory());
  assert.equal(await fs.readFile(path.join(userSpoofedFolder, 'manual.json'), 'utf8'), '{}');

  const createdBackups = (await fs.readdir(destDir)).filter(
    (name) => name.startsWith(BACKUP_PREFIX) && name !== path.basename(userSpoofedFolder)
  );
  assert.equal(createdBackups.length, 1);
  assert.ok(createdBackups[0].startsWith(`${BACKUP_PREFIX}2026-12-03_`));
});

test('refuses destinations inside or equal to data directory, while allowing shared-prefix siblings', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  await seedSampleDataDir(dataDir);

  const badDestinations = [
    dataDir,
    path.join(dataDir, 'backups'),
    path.join(dataDir, 'nested', 'deep', 'backups'),
    path.join(dataDir, 'sub', '..', 'backups')
  ];

  for (const dest of badDestinations) {
    await assert.rejects(
      () => backupData({ dataDir, dest, keep: 2 }),
      /Refusing backup destination/
    );
  }

  // Symlink / junction pointing inside dataDir must also be refused.
  const linkPath = path.join(root, 'data-link');
  await fs.symlink(dataDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(
    () => backupData({ dataDir, dest: path.join(linkPath, 'backups'), keep: 2 }),
    /Refusing backup destination/
  );

  // Sibling with shared prefix must succeed.
  const siblingDest = path.join(root, 'data-backups');
  assert.equal(isSameOrInsidePath(dataDir, siblingDest), false);
  const ok = await backupData({ dataDir, dest: siblingDest, keep: 2 });
  assert.ok(ok.backupPath.startsWith(siblingDest));
});

test('validates arguments and source/destination paths', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);

  await assert.rejects(
    () => backupData({ dataDir: path.join(root, 'missing'), dest: destDir }),
    /does not exist/
  );
  await assert.rejects(
    () => backupData({ dataDir, dest: destDir, keep: 0 }),
    /positive integer/
  );
  await assert.rejects(
    () => backupData({ dataDir, dest: destDir, keep: -3 }),
    /positive integer/
  );

  const fileAsDest = path.join(root, 'not-a-dir');
  await fs.writeFile(fileAsDest, 'x', 'utf8');
  await assert.rejects(
    () => backupData({ dataDir, dest: fileAsDest }),
    /not a directory/
  );

  assert.throws(() => parseArgs(['--keep', '0']), /positive integer|Invalid/);
  assert.throws(() => parseArgs(['--unknown']), /Unknown option/);
});

test('CLI executes backup end-to-end and keeps newest N', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'cli-backups');
  await seedSampleDataDir(dataDir);

  for (let i = 0; i < 3; i += 1) {
    const { stdout } = await execFileAsync(process.execPath, [
      BACKUP_SCRIPT,
      '--data-dir',
      dataDir,
      '--dest',
      destDir,
      '--keep',
      '2'
    ]);
    assert.match(stdout, /Created/);
  }

  const dirs = (await fs.readdir(destDir)).filter((name) => name.startsWith(BACKUP_PREFIX));
  assert.equal(dirs.length, 2);
});

test('snapshots live WAL portal.db with VACUUM INTO and omits -wal/-shm files', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);

  const liveDbPath = path.join(dataDir, 'portal.db');
  const liveDb = new DatabaseSync(liveDbPath);
  try {
    liveDb.exec(
      'PRAGMA journal_mode = WAL;' +
        'CREATE TABLE activity_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, actor TEXT, action TEXT, target TEXT, result TEXT, detail TEXT);'
    );
    liveDb
      .prepare(
        'INSERT INTO activity_log (at, actor, action, target, result, detail) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run('2026-12-14T10:00:00.000Z', 'hod@pace.edu.in', 'login', 'hod@pace.edu.in', 'ok', '');

    // Keep liveDb open in WAL mode while backing up so -wal and -shm exist during backup.
    const srcFiles = await fs.readdir(dataDir);
    assert.ok(srcFiles.includes('portal.db'));
    assert.ok(srcFiles.includes('portal.db-wal'));
    assert.ok(srcFiles.includes('portal.db-shm'));

    const result = await backupData({ dataDir, dest: destDir, keep: 3 });
    const backupFiles = await fs.readdir(result.backupPath);
    assert.ok(backupFiles.includes('portal.db'));
    assert.equal(backupFiles.includes('portal.db-wal'), false);
    assert.equal(backupFiles.includes('portal.db-shm'), false);

    const snapDb = new DatabaseSync(path.join(result.backupPath, 'portal.db'), { readOnly: true });
    try {
      const rows = snapDb.prepare('SELECT actor, action, result FROM activity_log').all();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].actor, 'hod@pace.edu.in');
      assert.equal(rows[0].action, 'login');
      assert.equal(rows[0].result, 'ok');
    } finally {
      snapDb.close();
    }
  } finally {
    liveDb.close();
  }
});

test('restores missing gallery photos without overwriting or reviving deleted ones', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  const mirror = path.join(destDir, 'pace-cse-gallery-mirror');
  const gallery = path.join(dataDir, 'gallery');
  const id = (n) => `gal-0000000${n}-0000-0000-0000-000000000000`;
  const files = (n) => [`${id(n)}.jpg`, `${id(n)}-thumb.jpg`];
  await fs.mkdir(mirror, { recursive: true });
  await fs.mkdir(gallery, { recursive: true });
  for (const name of [1, 2, 3].flatMap(files)) await fs.writeFile(path.join(mirror, name), 'mirror');
  await fs.writeFile(path.join(mirror, 'notes.txt'), 'stray');
  await fs.writeFile(path.join(gallery, files(2)[0]), 'live');
  await fs.writeFile(path.join(dataDir, 'gallery-deleted.json'), JSON.stringify([id(3)]));

  const { stdout } = await execFileAsync(process.execPath, [
    BACKUP_SCRIPT, '--restore-gallery', '--dest', destDir, '--data-dir', dataDir
  ]);
  assert.match(stdout, /Restored 3 gallery file\(s\).*1 already there, 2 skipped as deleted/);
  assert.deepEqual((await fs.readdir(gallery)).sort(), [...files(1), ...files(2)].sort());
  assert.equal(await fs.readFile(path.join(gallery, files(2)[0]), 'utf8'), 'live');
  assert.equal(await fs.readFile(path.join(gallery, files(1)[0]), 'utf8'), 'mirror');
  // A restore is not a backup: no dated folder or manifest appears.
  assert.deepEqual(await fs.readdir(destDir), ['pace-cse-gallery-mirror']);

  await assert.rejects(
    execFileAsync(process.execPath, [
      BACKUP_SCRIPT, '--restore-gallery', '--dest', path.join(root, 'nowhere'), '--data-dir', dataDir
    ]),
    /No gallery backup found/
  );
  const missing = path.join(root, 'typo');
  await assert.rejects(
    execFileAsync(process.execPath, [
      BACKUP_SCRIPT, '--restore-gallery', '--dest', destDir, '--data-dir', missing
    ]),
    /Data directory does not exist/
  );
  await assert.rejects(fs.stat(missing), { code: 'ENOENT' });
  assert.throws(() => parseArgs(['--restore-gallery', '--keep', '3']), /cannot be used/);
});

const photoId = (n) => `gal-${String(n).padStart(8, '0')}-0000-0000-0000-000000000000`;

async function seedGallery(dataDir, ids) {
  const gallery = path.join(dataDir, 'gallery');
  await fs.mkdir(gallery, { recursive: true });
  for (const n of ids) {
    await fs.writeFile(path.join(gallery, `${photoId(n)}.jpg`), `photo-${n}`);
    await fs.writeFile(path.join(gallery, `${photoId(n)}-thumb.jpg`), `thumb-${n}`);
  }
  // Photos must predate the backups that verify compares them with.
  const old = new Date(2026, 0, 1);
  for (const name of await fs.readdir(gallery)) await fs.utimes(path.join(gallery, name), old, old);
}

function makeSqlite(dbPath, wal = false) {
  const db = new DatabaseSync(dbPath);
  db.exec(`${wal ? 'PRAGMA journal_mode = WAL;' : ''}CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT);`);
  db.prepare('INSERT INTO t (v) VALUES (?)').run(path.basename(dbPath));
  return db;
}

test('snapshots every top-level *.db with VACUUM INTO and skips their -wal/-shm files', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);
  const open = ['portal.db', 'feedback.db', 'registrations.db'].map((name) =>
    makeSqlite(path.join(dataDir, name), true)
  );
  try {
    assert.ok((await fs.readdir(dataDir)).includes('feedback.db-wal'));
    const result = await backupData({ dataDir, dest: destDir, keep: 3 });
    const files = await fs.readdir(result.backupPath);
    for (const name of ['portal.db', 'feedback.db', 'registrations.db']) {
      assert.ok(files.includes(name), `${name} missing`);
      assert.equal(files.includes(`${name}-wal`), false);
      assert.equal(files.includes(`${name}-shm`), false);
      const snap = new DatabaseSync(path.join(result.backupPath, name), { readOnly: true });
      try {
        assert.equal(snap.prepare('SELECT v FROM t').get().v, name);
      } finally {
        snap.close();
      }
    }
  } finally {
    for (const db of open) db.close();
  }
});

test('--mirror copies the new backup and gallery mirror to each extra destination with the same pruning', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  const mirrorA = path.join(root, 'second-drive', 'pace');
  const mirrorB = path.join(root, 'gdrive-sync');
  await seedSampleDataDir(dataDir);
  await seedGallery(dataDir, [1, 2]);
  makeSqlite(path.join(dataDir, 'portal.db')).close();
  await fs.mkdir(mirrorB, { recursive: true });
  await fs.writeFile(path.join(mirrorB, 'other-file.txt'), 'not ours');

  let last;
  for (let day = 1; day <= 3; day += 1) {
    last = await backupData({
      dataDir,
      dest: destDir,
      keep: 2,
      mirrors: [mirrorA, mirrorB],
      now: () => new Date(2026, 11, day, 2, 30, 0, 0)
    });
  }
  assert.equal(last.mirrors.length, 2);
  for (const [i, mirror] of [mirrorA, mirrorB].entries()) {
    assert.equal(last.mirrors[i].ok, true, last.mirrors[i].error);
    assert.equal(last.mirrors[i].pruned.length, 1);
    const dated = (await fs.readdir(mirror)).filter((name) => name.startsWith(BACKUP_PREFIX)).sort();
    assert.equal(dated.length, 2);
    assert.ok(dated[1].startsWith(`${BACKUP_PREFIX}2026-12-03_`));
    assert.deepEqual(
      (await fs.readdir(path.join(mirror, dated[1]))).sort(),
      (await fs.readdir(last.backupPath)).sort()
    );
    assert.equal(
      await fs.readFile(path.join(mirror, dated[1], 'allowlist.json'), 'utf8'),
      '[{"username":"hod"}]\n'
    );
    assert.equal((await fs.readdir(path.join(mirror, GALLERY_MIRROR))).length, 4);
  }
  assert.equal(await fs.readFile(path.join(mirrorB, 'other-file.txt'), 'utf8'), 'not ours');

  // A deleted photo leaves every mirror; a photo lost from the live folder stays.
  await fs.writeFile(path.join(dataDir, 'gallery-deleted.json'), JSON.stringify([photoId(1)]));
  await fs.rm(path.join(dataDir, 'gallery', `${photoId(1)}.jpg`));
  await fs.rm(path.join(dataDir, 'gallery', `${photoId(1)}-thumb.jpg`));
  await fs.rm(path.join(dataDir, 'gallery', `${photoId(2)}-thumb.jpg`));
  await backupData({ dataDir, dest: destDir, keep: 2, mirrors: [mirrorA], now: () => new Date(2026, 11, 4) });
  assert.deepEqual(
    (await fs.readdir(path.join(mirrorA, GALLERY_MIRROR))).sort(),
    [`${photoId(2)}-thumb.jpg`, `${photoId(2)}.jpg`]
  );
});

test('--mirror refuses unsafe destinations and reports a failed mirror without losing the main backup', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);

  await assert.rejects(
    () => backupData({ dataDir, dest: destDir, mirrors: [path.join(dataDir, 'offsite')] }),
    /Refusing mirror destination/
  );
  await assert.rejects(fs.stat(destDir), { code: 'ENOENT' });

  const fileAsMirror = path.join(root, 'not-a-dir');
  await fs.writeFile(fileAsMirror, 'x');
  const good = path.join(root, 'good');
  const result = await backupData({
    dataDir,
    dest: destDir,
    mirrors: [fileAsMirror, destDir, path.join(destDir, 'inner'), good]
  });
  assert.ok((await fs.stat(result.backupPath)).isDirectory());
  assert.deepEqual(result.mirrors.map((m) => m.ok), [false, false, false, true]);
  assert.match(result.mirrors[0].error, /not a directory/);
  assert.match(result.mirrors[1].error, /same as the backup destination/);
  assert.match(result.mirrors[2].error, /inside the backup destination/);

  const { stdout, stderr } = await execFileAsync(process.execPath, [
    BACKUP_SCRIPT, '--data-dir', dataDir, '--dest', destDir, '--mirror', fileAsMirror, '--mirror', good
  ]).catch((err) => err);
  assert.match(stdout, /Created/);
  assert.match(stdout, /Mirrored to/);
  assert.match(stderr, /Mirror .* FAILED/);
  await assert.rejects(
    execFileAsync(process.execPath, [BACKUP_SCRIPT, '--data-dir', dataDir, '--dest', destDir, '--mirror', fileAsMirror]),
    (err) => err.code === 1
  );
});

test('--verify passes on a good backup and its mirrors and checks the gallery against DATA_DIR', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  const mirror = path.join(root, 'offsite');
  await seedSampleDataDir(dataDir);
  await seedGallery(dataDir, [1, 2, 3]);
  makeSqlite(path.join(dataDir, 'portal.db')).close();
  makeSqlite(path.join(dataDir, 'feedback.db')).close();
  await backupData({ dataDir, dest: destDir, keep: 3, mirrors: [mirror] });

  const report = await verifyBackups({ dest: destDir, mirrors: [mirror], dataDir });
  assert.equal(report.ok, true, formatVerifyReport(report));
  assert.equal(report.results.length, 2);
  for (const item of report.results) {
    assert.deepEqual(item.databases.map((db) => db.file).sort(), ['feedback.db', 'portal.db']);
    assert.ok(item.jsonCount >= 3);
    assert.equal(item.gallery.checked, 6);
    assert.deepEqual(item.gallery.missing, []);
  }

  // A photo uploaded after the backup is reported, not failed.
  await fs.writeFile(path.join(dataDir, 'gallery', `${photoId(9)}.jpg`), 'new');
  const later = await verifyBackups({ dest: destDir, dataDir });
  assert.equal(later.ok, true);
  assert.equal(later.results[0].gallery.newer, 1);

  const { stdout } = await execFileAsync(process.execPath, [
    BACKUP_SCRIPT, '--verify', '--dest', destDir, '--mirror', mirror, '--data-dir', dataDir
  ]);
  assert.match(stdout, /ok {3}portal\.db: integrity ok/);
  assert.match(stdout, /\[verify\] PASS: 2 backup location\(s\) checked/);
  // Verify writes nothing.
  assert.equal((await fs.readdir(destDir)).filter((name) => name.startsWith(BACKUP_PREFIX)).length, 1);
});

test('--verify fails on a corrupt database, invalid JSON, missing photos or no backup', async (t) => {
  const root = await makeTempSandbox(t);
  const dataDir = path.join(root, 'data');
  const destDir = path.join(root, 'backups');
  await seedSampleDataDir(dataDir);
  await seedGallery(dataDir, [1, 2]);
  makeSqlite(path.join(dataDir, 'portal.db')).close();
  const { backupPath } = await backupData({ dataDir, dest: destDir });

  await fs.writeFile(path.join(backupPath, 'portal.db'), 'this is not sqlite at all, just text');
  await fs.writeFile(path.join(backupPath, 'files', 'circular-1.meta.json'), '{broken');
  await fs.rm(path.join(destDir, GALLERY_MIRROR, `${photoId(2)}.jpg`));

  const report = await verifyBackups({ dest: destDir, dataDir });
  assert.equal(report.ok, false);
  const [item] = report.results;
  assert.equal(item.databases[0].ok, false);
  assert.deepEqual(item.jsonErrors, [path.join('files', 'circular-1.meta.json')]);
  assert.deepEqual(item.gallery.missing, [`${photoId(2)}.jpg`]);
  assert.equal(item.problems.length, 3);

  const text = formatVerifyReport(report);
  assert.match(text, /FAIL portal\.db/);
  assert.match(text, /FAIL Gallery mirror is missing 1 of 4/);
  assert.match(text, /\[verify\] FAIL: 1 of 1/);

  await assert.rejects(
    execFileAsync(process.execPath, [BACKUP_SCRIPT, '--verify', '--dest', destDir, '--data-dir', dataDir]),
    (err) => err.code === 1 && /\[verify\] FAIL/.test(err.stdout)
  );

  const empty = path.join(root, 'empty');
  await fs.mkdir(empty);
  const none = await verifyBackups({ dest: empty, mirrors: [path.join(root, 'missing')] });
  assert.equal(none.ok, false);
  assert.match(none.results[0].problems[0], /No dated backup folder/);
  assert.match(none.results[1].problems[0], /not found/);
});

test('parses --mirror and --verify and rejects conflicting options', () => {
  const args = parseArgs(['--dest', 'a', '--mirror', 'b', '--mirror', 'c', '--keep', '3']);
  assert.deepEqual(args.mirrors, ['b', 'c']);
  assert.equal(args.keep, 3);
  assert.equal(parseArgs(['--verify', '--dest', 'a']).verify, true);
  assert.throws(() => parseArgs(['--mirror']), /Missing value/);
  assert.throws(() => parseArgs(['--verify', '--keep', '2']), /cannot be used with --verify/);
  assert.throws(() => parseArgs(['--verify', '--restore-gallery']), /cannot be used/);
  assert.throws(() => parseArgs(['--restore-gallery', '--mirror', 'x']), /cannot be used/);
});
