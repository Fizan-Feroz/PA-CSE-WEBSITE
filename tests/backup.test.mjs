import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { BACKUP_PREFIX, backupData, isSameOrInsidePath, parseArgs } from '../scripts/backup-data.mjs';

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
