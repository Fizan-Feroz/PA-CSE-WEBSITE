import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { GALLERY_DELETED_FILE, GALLERY_DIR, GALLERY_FILE_PATTERN } from '../server/lib/store.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_FILENAME = '.pace-backup-manifest.json';
export const BACKUP_PREFIX = 'pace-cse-data-';
// One copy of the gallery photos, shared by every dated backup.
export const GALLERY_MIRROR = 'pace-cse-gallery-mirror';
const DEFAULT_KEEP = 14;
const STORE_TMP_PATTERN = /\.\d+\.\d+\.tmp$/;
// SQLite files at the top of DATA_DIR (portal.db, feedback.db, ...). Each *.db is snapshotted with
// VACUUM INTO; its live file and -wal/-shm/-journal side files are never copied byte for byte.
const TOP_LEVEL_SQLITE_PATTERN = /\.db(?:-wal|-shm|-journal)?$/i;
const SQLITE_DB_PATTERN = /\.db$/i;
const MAX_BACKUP_AGE_MS = 2 * 24 * 60 * 60 * 1000;

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // Ignore malformed .env during CLI usage; explicit flags still work.
    }
  }
}

function normalizeForCompare(targetPath) {
  const resolved = path.resolve(targetPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

async function resolveExistingAware(targetPath) {
  let current = path.resolve(targetPath);
  const tail = [];

  while (true) {
    try {
      const realBase = await fsPromises.realpath(current);
      return tail.length > 0 ? path.join(realBase, ...tail.reverse()) : realBase;
    } catch (err) {
      if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') {
        throw err;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        return path.resolve(targetPath);
      }
      tail.push(path.basename(current));
      current = parent;
    }
  }
}

export function isSameOrInsidePath(parentDir, candidateDir) {
  const normParent = normalizeForCompare(parentDir);
  const normCandidate = normalizeForCompare(candidateDir);
  const rel = path.relative(normParent, normCandidate);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function formatBackupStamp(date) {
  const pad = (n, width = 2) => String(n).padStart(width, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  const ms = pad(date.getMilliseconds(), 3);
  return `${BACKUP_PREFIX}${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}-${ms}`;
}

async function pathExists(targetPath) {
  try {
    await fsPromises.lstat(targetPath);
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT') return false;
    throw err;
  }
}

async function pickUniqueFolderName(destDir, date) {
  const base = formatBackupStamp(date);
  if (!(await pathExists(path.join(destDir, base)))) {
    return base;
  }
  for (let i = 1; i < 10000; i += 1) {
    const candidate = `${base}-${String(i).padStart(2, '0')}`;
    if (!(await pathExists(path.join(destDir, candidate)))) {
      return candidate;
    }
  }
  throw new Error('Could not allocate a unique backup folder name.');
}

async function readManifest(destDir) {
  const manifestPath = path.join(destDir, MANIFEST_FILENAME);
  try {
    const raw = await fsPromises.readFile(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.backups)) {
      return parsed.backups.filter(
        (item) =>
          item &&
          typeof item.name === 'string' &&
          item.name.startsWith(BACKUP_PREFIX) &&
          !item.name.includes('/') &&
          !item.name.includes('\\') &&
          item.name !== '.' &&
          item.name !== '..'
      );
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      throw new Error(`Invalid backup manifest at ${manifestPath}: ${err.message}`, { cause: err });
    }
  }
  return [];
}

async function writeManifestAtomic(destDir, backups) {
  const manifestPath = path.join(destDir, MANIFEST_FILENAME);
  const tempPath = path.join(destDir, `.${MANIFEST_FILENAME}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  const payload = `${JSON.stringify({ version: 1, backups }, null, 2)}\n`;
  try {
    await fsPromises.writeFile(tempPath, payload, 'utf8');
    await fsPromises.rename(tempPath, manifestPath);
  } catch (err) {
    await fsPromises.unlink(tempPath).catch(() => {});
    throw err;
  }
}

function snapshotSqliteDb(srcDbPath, destDbPath) {
  const db = new DatabaseSync(srcDbPath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const escapedDest = destDbPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedDest}'`);
  } finally {
    db.close();
  }
}

async function copyDirectoryContents(srcDir, targetDir) {
  await fsPromises.mkdir(targetDir, { recursive: true });
  const normSrcDir = normalizeForCompare(srcDir);
  await fsPromises.cp(srcDir, targetDir, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    filter: (srcPath) => {
      const base = path.basename(srcPath);
      if (STORE_TMP_PATTERN.test(base)) return false;
      // The gallery is mirrored once (mirrorGallery), not copied into every dated folder.
      if (base === GALLERY_DIR && normalizeForCompare(path.dirname(srcPath)) === normSrcDir) {
        return false;
      }
      if (
        normalizeForCompare(path.dirname(srcPath)) === normSrcDir &&
        TOP_LEVEL_SQLITE_PATTERN.test(base)
      ) {
        return false;
      }
      return true;
    }
  });

  for (const entry of await fsPromises.readdir(srcDir, { withFileTypes: true })) {
    if (entry.isFile() && SQLITE_DB_PATTERN.test(entry.name)) {
      snapshotSqliteDb(path.join(srcDir, entry.name), path.join(targetDir, entry.name));
    }
  }
}

async function readDeletedPhotos(dataDir) {
  try {
    const parsed = JSON.parse(await fsPromises.readFile(path.join(dataDir, GALLERY_DELETED_FILE), 'utf8'));
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch (err) {
    if (err?.code === 'ENOENT') return new Set();
    throw err;
  }
}

async function listPhotoFiles(dir) {
  try {
    return (await fsPromises.readdir(dir)).filter((name) => GALLERY_FILE_PATTERN.test(name));
  } catch (err) {
    if (err?.code === 'ENOENT') return [];
    throw err;
  }
}

// Adds photos from `srcDir` to `mirrorDir`. A photo leaves the mirror only when the server recorded
// its deletion, so a lost or emptied gallery folder never empties the backup.
async function syncPhotoDir(srcDir, mirrorDir, isDeleted) {
  for (const name of await listPhotoFiles(mirrorDir)) {
    if (isDeleted(name)) await fsPromises.rm(path.join(mirrorDir, name), { force: true });
  }

  const sources = (await listPhotoFiles(srcDir)).filter((name) => !isDeleted(name));
  if (sources.length === 0) return;
  await fsPromises.mkdir(mirrorDir, { recursive: true });
  for (const name of sources) {
    const from = path.join(srcDir, name);
    const to = path.join(mirrorDir, name);
    try {
      const [source, copy] = await Promise.all([
        fsPromises.stat(from),
        fsPromises.stat(to).catch(() => null)
      ]);
      // Photos never change once written; a size mismatch means an interrupted copy.
      if (copy && copy.size === source.size) continue;
      await fsPromises.copyFile(from, to);
      await fsPromises.utimes(to, source.atime, source.mtime);
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
  }
}

function deletedPhotoTest(deleted) {
  return (name) => deleted.has(GALLERY_FILE_PATTERN.exec(name)[1]);
}

async function mirrorGallery(dataDir, destDir) {
  const isDeleted = deletedPhotoTest(await readDeletedPhotos(dataDir));
  await syncPhotoDir(path.join(dataDir, GALLERY_DIR), path.join(destDir, GALLERY_MIRROR), isDeleted);
}

/**
 * Copies gallery photos that are missing from `dataDir` back from the mirror under `dest`. Photos
 * recorded as deleted stay deleted, and existing files are left alone.
 */
export async function restoreGallery({ dataDir, dest } = {}) {
  if (!dataDir || typeof dataDir !== 'string') {
    throw new Error('Data directory is required.');
  }
  if (!dest || typeof dest !== 'string') {
    throw new Error('Backup directory is required (--dest).');
  }
  const mirrorDir = path.join(path.resolve(dest), GALLERY_MIRROR);
  if (!(await pathExists(mirrorDir))) {
    throw new Error(`No gallery backup found at ${mirrorDir}`);
  }
  // A mistyped path must not look like a successful restore.
  const dataStat = await fsPromises.stat(dataDir).catch((err) => {
    if (err?.code === 'ENOENT') return null;
    throw err;
  });
  if (!dataStat?.isDirectory()) {
    throw new Error(`Data directory does not exist: ${path.resolve(dataDir)}`);
  }
  const targetDir = path.join(path.resolve(dataDir), GALLERY_DIR);
  const deleted = await readDeletedPhotos(dataDir);
  const result = { targetDir, restored: 0, present: 0, deleted: 0 };

  await fsPromises.mkdir(targetDir, { recursive: true });
  for (const name of await listPhotoFiles(mirrorDir)) {
    if (deleted.has(GALLERY_FILE_PATTERN.exec(name)[1])) {
      result.deleted += 1;
      continue;
    }
    const from = path.join(mirrorDir, name);
    const to = path.join(targetDir, name);
    try {
      await fsPromises.copyFile(from, to, fs.constants.COPYFILE_EXCL);
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      result.present += 1;
      continue;
    }
    const source = await fsPromises.stat(from);
    await fsPromises.utimes(to, source.atime, source.mtime);
    result.restored += 1;
  }
  return result;
}

// Records `entry` in the destination manifest and prunes older backups created by this script
// beyond `keep`. Folders it did not create are never touched.
async function recordAndPrune(destDir, entry, keep) {
  const existingEntries = await readManifest(destDir);
  const validTracked = [];
  for (const item of existingEntries) {
    if (item.name === entry.name) continue;
    const candidate = path.join(destDir, item.name);
    try {
      const stat = await fsPromises.lstat(candidate);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        validTracked.push(item);
      }
    } catch {
      // Drop entries no longer present on disk.
    }
  }

  const nextSeq = validTracked.reduce((max, item) => Math.max(max, Number(item.seq) || 0), 0) + 1;
  validTracked.push({ ...entry, seq: nextSeq });

  // Sort newest-first so we keep the newest N and prune only older tracked backups.
  validTracked.sort(compareNewestFirst);

  const kept = validTracked.slice(0, keep);
  const toPrune = validTracked.slice(keep);
  const pruned = [];

  for (const item of toPrune) {
    if (!item.name.startsWith(BACKUP_PREFIX)) continue;
    const target = path.join(destDir, item.name);
    try {
      const stat = await fsPromises.lstat(target);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        await fsPromises.rm(target, { recursive: true, force: true });
        pruned.push(item.name);
      }
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
  }

  await writeManifestAtomic(destDir, kept);
  return { kept: kept.map((item) => item.name), pruned };
}

function compareNewestFirst(a, b) {
  const msDiff = (Number(b.createdMs) || Date.parse(b.createdAt) || 0) -
    (Number(a.createdMs) || Date.parse(a.createdAt) || 0);
  if (msDiff !== 0) return msDiff;
  return (Number(b.seq) || 0) - (Number(a.seq) || 0);
}

// Resolves a destination folder (creating it) and refuses one inside or equal to the data folder.
async function prepareDestination(dest, realDataDir, label) {
  const resolved = await resolveExistingAware(dest);
  if (isSameOrInsidePath(realDataDir, resolved)) {
    throw new Error(
      `Refusing ${label} "${resolved}" because it is inside or equal to data directory "${realDataDir}".`
    );
  }
  try {
    const destStat = await fsPromises.stat(resolved);
    if (!destStat.isDirectory()) {
      throw new Error(`${label[0].toUpperCase()}${label.slice(1)} exists and is not a directory: ${resolved}`);
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }

  await fsPromises.mkdir(resolved, { recursive: true });
  const realDir = await fsPromises.realpath(resolved);
  if (isSameOrInsidePath(realDataDir, realDir)) {
    throw new Error(
      `Refusing ${label} "${realDir}" because it is inside or equal to data directory "${realDataDir}".`
    );
  }
  return realDir;
}

function stagingPathIn(destDir) {
  return path.join(destDir, `.pace-backup-staging-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
}

// Copies one finished dated backup and the gallery mirror to an extra destination, then applies the
// same --keep pruning there.
async function copyToMirror({ realDataDir, realDestDir, backupPath, timestamp, mirrorDir, keep }) {
  const folderName = await pickUniqueFolderName(mirrorDir, timestamp);
  const finalPath = path.join(mirrorDir, folderName);
  const stagingPath = stagingPathIn(mirrorDir);
  try {
    await fsPromises.cp(backupPath, stagingPath, { recursive: true, force: true, preserveTimestamps: true });
    await fsPromises.rename(stagingPath, finalPath);
  } catch (err) {
    await fsPromises.rm(stagingPath, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  // Copy photos from the main mirror, not the live gallery, so the extra copy also keeps photos the
  // live folder may have lost.
  const isDeleted = deletedPhotoTest(await readDeletedPhotos(realDataDir));
  await syncPhotoDir(path.join(realDestDir, GALLERY_MIRROR), path.join(mirrorDir, GALLERY_MIRROR), isDeleted);

  const { kept, pruned } = await recordAndPrune(
    mirrorDir,
    {
      name: folderName,
      createdAt: timestamp.toISOString(),
      createdMs: timestamp.getTime(),
      source: realDataDir,
      copiedFrom: backupPath
    },
    keep
  );
  return { backupPath: finalPath, folderName, kept, pruned };
}

/**
 * Copies `dataDir` into a new dated folder under `dest`, records it in the
 * destination manifest, and prunes older backups created by this script beyond `keep`.
 * Each folder in `mirrors` then receives a copy of the new dated folder and the gallery mirror,
 * with the same pruning. A failed mirror is reported in `mirrors[i].error` and does not undo the
 * main backup.
 */
export async function backupData({
  dataDir,
  dest,
  keep = DEFAULT_KEEP,
  mirrors = [],
  now = () => new Date()
} = {}) {
  if (!dataDir || typeof dataDir !== 'string') {
    throw new Error('Source data directory is required.');
  }
  if (!dest || typeof dest !== 'string') {
    throw new Error('Backup destination directory is required (--dest).');
  }
  if (!Number.isInteger(keep) || keep < 1) {
    throw new Error('--keep must be a positive integer (at least 1).');
  }
  if (!Array.isArray(mirrors) || mirrors.some((item) => !item || typeof item !== 'string')) {
    throw new Error('--mirror values must be directory paths.');
  }

  let dataStat;
  try {
    dataStat = await fsPromises.stat(dataDir);
  } catch (err) {
    if (err?.code === 'ENOENT') {
      throw new Error(`Source data directory does not exist: ${path.resolve(dataDir)}`, { cause: err });
    }
    throw err;
  }
  if (!dataStat.isDirectory()) {
    throw new Error(`Source data path is not a directory: ${path.resolve(dataDir)}`);
  }

  const realDataDir = await fsPromises.realpath(dataDir);
  // Check every mirror path against the data folder before writing anything.
  for (const mirror of mirrors) {
    const resolvedMirror = await resolveExistingAware(mirror);
    if (isSameOrInsidePath(realDataDir, resolvedMirror)) {
      throw new Error(
        `Refusing mirror destination "${resolvedMirror}" because it is inside or equal to data directory "${realDataDir}".`
      );
    }
  }
  const realDestDir = await prepareDestination(dest, realDataDir, 'backup destination');

  const timestamp = now();
  const folderName = await pickUniqueFolderName(realDestDir, timestamp);
  const finalPath = path.join(realDestDir, folderName);
  const stagingPath = stagingPathIn(realDestDir);

  try {
    await copyDirectoryContents(realDataDir, stagingPath);
    await fsPromises.rename(stagingPath, finalPath);
  } catch (err) {
    await fsPromises.rm(stagingPath, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  await mirrorGallery(realDataDir, realDestDir);

  const { kept, pruned } = await recordAndPrune(
    realDestDir,
    {
      name: folderName,
      createdAt: timestamp.toISOString(),
      createdMs: timestamp.getTime(),
      source: realDataDir
    },
    keep
  );

  const mirrorResults = [];
  const seen = new Set([normalizeForCompare(realDestDir)]);
  for (const mirror of mirrors) {
    const result = { dest: path.resolve(mirror) };
    try {
      const mirrorDir = await prepareDestination(mirror, realDataDir, 'mirror destination');
      result.dest = mirrorDir;
      const key = normalizeForCompare(mirrorDir);
      if (seen.has(key)) {
        throw new Error(`Mirror destination "${mirrorDir}" is the same as the backup destination or another mirror.`);
      }
      if (isSameOrInsidePath(realDestDir, mirrorDir)) {
        throw new Error(`Mirror destination "${mirrorDir}" is inside the backup destination "${realDestDir}".`);
      }
      seen.add(key);
      Object.assign(
        result,
        await copyToMirror({ realDataDir, realDestDir, backupPath: finalPath, timestamp, mirrorDir, keep })
      );
      result.ok = true;
    } catch (err) {
      result.ok = false;
      result.error = err instanceof Error ? err.message : String(err);
    }
    mirrorResults.push(result);
  }

  return {
    backupPath: finalPath,
    folderName,
    destDir: realDestDir,
    dataDir: realDataDir,
    kept,
    pruned,
    mirrors: mirrorResults
  };
}

// Newest backup folder in `destDir`: the manifest first, then any dated folder by name.
async function findNewestBackup(destDir) {
  const tracked = (await readManifest(destDir)).sort(compareNewestFirst);
  for (const entry of tracked) {
    const stat = await fsPromises.lstat(path.join(destDir, entry.name)).catch(() => null);
    if (stat?.isDirectory() && !stat.isSymbolicLink()) {
      const createdMs = Number(entry.createdMs) || Date.parse(entry.createdAt) || stat.mtimeMs;
      return { name: entry.name, createdMs };
    }
  }
  const names = (await fsPromises.readdir(destDir, { withFileTypes: true }))
    .filter((item) => item.isDirectory() && item.name.startsWith(BACKUP_PREFIX))
    .map((item) => item.name)
    .sort()
    .reverse();
  if (names.length === 0) return null;
  const stat = await fsPromises.stat(path.join(destDir, names[0]));
  return { name: names[0], createdMs: stat.mtimeMs };
}

async function walkFiles(dir) {
  const out = [];
  for (const entry of await fsPromises.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkFiles(full)));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function checkSqlite(filePath) {
  let db;
  try {
    db = new DatabaseSync(filePath, { readOnly: true });
    const rows = db.prepare('PRAGMA integrity_check').all();
    const messages = rows.map((row) => String(Object.values(row)[0]));
    if (messages.length === 1 && messages[0] === 'ok') return { ok: true, detail: 'integrity ok' };
    return { ok: false, detail: messages.slice(0, 5).join('; ') || 'no result' };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  } finally {
    db?.close();
  }
}

// Every live, non-deleted photo older than the backup must be in the mirror with the same size.
async function checkGallery(destDir, dataDir, backupCreatedMs) {
  const mirrorDir = path.join(destDir, GALLERY_MIRROR);
  const mirrorNames = await listPhotoFiles(mirrorDir);
  const result = {
    compared: Boolean(dataDir),
    mirrorCount: mirrorNames.length,
    liveCount: 0,
    checked: 0,
    newer: 0,
    missing: [],
    extra: 0
  };
  if (!dataDir) return result;

  const isDeleted = deletedPhotoTest(await readDeletedPhotos(dataDir));
  const liveDir = path.join(dataDir, GALLERY_DIR);
  const live = (await listPhotoFiles(liveDir)).filter((name) => !isDeleted(name));
  result.liveCount = live.length;
  const mirrorSet = new Set(mirrorNames);
  for (const name of live) {
    const source = await fsPromises.stat(path.join(liveDir, name)).catch(() => null);
    if (!source) continue;
    if (source.mtimeMs > backupCreatedMs) {
      result.newer += 1;
      continue;
    }
    result.checked += 1;
    const copy = mirrorSet.has(name) ? await fsPromises.stat(path.join(mirrorDir, name)).catch(() => null) : null;
    if (!copy || copy.size !== source.size) result.missing.push(name);
  }
  const liveSet = new Set(live);
  result.extra = mirrorNames.filter((name) => !liveSet.has(name) && !isDeleted(name)).length;
  return result;
}

async function verifyDestination(dest, dataDir, nowMs) {
  const report = {
    dest: path.resolve(dest),
    ok: false,
    backupName: '',
    createdAt: '',
    databases: [],
    jsonCount: 0,
    jsonErrors: [],
    gallery: null,
    problems: [],
    fileProblems: [],
    warnings: []
  };
  const destStat = await fsPromises.stat(report.dest).catch(() => null);
  if (!destStat?.isDirectory()) {
    report.problems.push(`Backup folder not found: ${report.dest}`);
    return report;
  }

  const newest = await findNewestBackup(report.dest);
  if (!newest) {
    report.problems.push('No dated backup folder found.');
    return report;
  }
  report.backupName = newest.name;
  report.createdAt = new Date(newest.createdMs).toISOString();
  if (nowMs - newest.createdMs > MAX_BACKUP_AGE_MS) {
    const days = ((nowMs - newest.createdMs) / 86400000).toFixed(1);
    report.warnings.push(`Newest backup is ${days} days old; check that the daily backup task runs.`);
  }

  const backupDir = path.join(report.dest, newest.name);
  const files = await walkFiles(backupDir);
  if (files.length === 0) report.problems.push(`Backup folder ${newest.name} is empty.`);
  for (const file of files) {
    const rel = path.relative(backupDir, file);
    if (SQLITE_DB_PATTERN.test(file)) {
      const check = checkSqlite(file);
      report.databases.push({ file: rel, ...check });
      if (!check.ok) report.fileProblems.push(`${rel}: ${check.detail}`);
    } else if (/\.json$/i.test(file)) {
      report.jsonCount += 1;
      try {
        JSON.parse(await fsPromises.readFile(file, 'utf8'));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        report.jsonErrors.push(rel);
        report.fileProblems.push(`${rel}: invalid JSON (${message})`);
      }
    }
  }

  if (dataDir) {
    const dataStat = await fsPromises.stat(dataDir).catch(() => null);
    if (!dataStat?.isDirectory()) {
      report.warnings.push(`Data directory not found (${path.resolve(dataDir)}); gallery not compared.`);
    } else {
      report.gallery = await checkGallery(report.dest, dataDir, newest.createdMs);
      if (report.gallery.missing.length > 0) {
        report.problems.push(
          `Gallery mirror is missing ${report.gallery.missing.length} of ${report.gallery.checked} live photo file(s).`
        );
      }
    }
  } else {
    report.gallery = await checkGallery(report.dest, '', newest.createdMs);
  }

  report.problems.unshift(...report.fileProblems);
  report.ok = report.problems.length === 0;
  return report;
}

/**
 * Checks the newest backup in `dest` and in each of `mirrors`: every *.db opens read-only and passes
 * PRAGMA integrity_check, every *.json parses, and (when `dataDir` is given) every live gallery
 * photo older than the backup is in the gallery mirror.
 */
export async function verifyBackups({ dest, mirrors = [], dataDir = '', now = () => new Date() } = {}) {
  if (!dest || typeof dest !== 'string') {
    throw new Error('Backup directory is required (--dest).');
  }
  const nowMs = now().getTime();
  const results = [];
  for (const target of [dest, ...mirrors]) {
    results.push(await verifyDestination(target, dataDir, nowMs));
  }
  return { ok: results.every((item) => item.ok), results };
}

export function formatVerifyReport(report) {
  const lines = [];
  for (const item of report.results) {
    lines.push(`[verify] ${item.dest}`);
    if (item.backupName) lines.push(`  newest backup  ${item.backupName} (created ${item.createdAt})`);
    for (const db of item.databases) {
      lines.push(`  ${db.ok ? 'ok  ' : 'FAIL'} ${db.file}: ${db.detail}`);
    }
    if (item.backupName) {
      lines.push(
        `  ${item.jsonErrors.length === 0 ? 'ok  ' : 'FAIL'} ${item.jsonCount} JSON file(s) parsed` +
          (item.jsonErrors.length > 0 ? `, ${item.jsonErrors.length} invalid` : '')
      );
    }
    if (item.gallery) {
      const g = item.gallery;
      if (g.compared) {
        lines.push(
          `  ${g.missing.length === 0 ? 'ok  ' : 'FAIL'} gallery mirror ${g.mirrorCount} file(s), live gallery ${g.liveCount}; ` +
            `${g.checked - g.missing.length} of ${g.checked} checked present` +
            (g.newer > 0 ? `, ${g.newer} newer than the backup not checked` : '') +
            (g.extra > 0 ? `, ${g.extra} kept in the mirror but not in the live gallery` : '')
        );
      } else {
        lines.push(`  info gallery mirror ${g.mirrorCount} file(s) (pass --data-dir to compare with the live gallery)`);
      }
    }
    for (const warning of item.warnings) lines.push(`  WARN ${warning}`);
    for (const problem of item.problems.filter((text) => !item.fileProblems.includes(text))) {
      lines.push(`  FAIL ${problem}`);
    }
  }
  const failed = report.results.filter((item) => !item.ok).length;
  lines.push(
    report.ok
      ? `[verify] PASS: ${report.results.length} backup location(s) checked.`
      : `[verify] FAIL: ${failed} of ${report.results.length} backup location(s) have problems.`
  );
  return lines.join('\n');
}

function printUsage() {
  console.log(`Usage:
  node scripts/backup-data.mjs --dest <backup-dir> [--data-dir <dir>] [--keep <N>] [--mirror <dir> ...]
  node scripts/backup-data.mjs --verify --dest <backup-dir> [--mirror <dir> ...] [--data-dir <dir>]
  node scripts/backup-data.mjs --restore-gallery --dest <backup-dir> [--data-dir <dir>]

Options:
  --dest, --to <dir>  Destination directory for dated backup folders (or set BACKUP_DIR)
  --data-dir <dir>    Source DATA_DIR to copy (default: process.env.DATA_DIR || ./data)
  --keep <N>          Number of newest backups created by this script to retain (default: ${DEFAULT_KEEP})
  --mirror <dir>      Extra destination (second drive, Google Drive for desktop folder, ...).
                      After the backup, the new dated folder and ${GALLERY_MIRROR} are
                      copied there and --keep pruning is applied there too. Repeatable.
                      A failed mirror is reported and makes the exit code non-zero, but the
                      main backup is kept.
  --verify            Check the newest backup in --dest and in each --mirror: every *.db must
                      pass PRAGMA integrity_check (opened read-only), every *.json must parse,
                      and with --data-dir (or DATA_DIR) every live gallery photo older than
                      the backup must be in the gallery mirror. Writes nothing. Exits 1 on
                      any failure.
  --restore-gallery   Copy missing gallery photos from <backup-dir>/${GALLERY_MIRROR} into
                      <data-dir>/gallery. Deleted photos are not restored and no file is
                      overwritten. Stop the server and restore the data snapshot first.
  -h, --help          Show this help message`);
}

export function parseArgs(argv) {
  const args = {
    dest: '',
    dataDir: '',
    keep: DEFAULT_KEEP,
    mirrors: [],
    verify: false,
    restoreGallery: false,
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      args.help = true;
    } else if (token === '--restore-gallery') {
      args.restoreGallery = true;
    } else if (token === '--verify') {
      args.verify = true;
    } else if (token === '--dest' || token === '--to') {
      const next = argv[++i];
      if (!next) throw new Error(`Missing value for ${token}`);
      args.dest = next;
    } else if (token === '--mirror') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value for --mirror');
      args.mirrors.push(next);
    } else if (token === '--data-dir') {
      const next = argv[++i];
      if (!next) throw new Error('Missing value for --data-dir');
      args.dataDir = next;
    } else if (token === '--keep') {
      const raw = argv[++i];
      if (!raw || !/^\d+$/.test(raw)) {
        throw new Error(`Invalid --keep value "${String(raw || '')}": expected a positive integer.`);
      }
      const parsedKeep = Number.parseInt(raw, 10);
      if (!Number.isInteger(parsedKeep) || parsedKeep < 1) {
        throw new Error(`Invalid --keep value "${raw}": expected a positive integer (at least 1).`);
      }
      args.keep = parsedKeep;
    } else {
      throw new Error(`Unknown option: ${token}`);
    }
  }

  if (args.restoreGallery && argv.includes('--keep')) {
    throw new Error('--keep cannot be used with --restore-gallery.');
  }
  if (args.restoreGallery && args.mirrors.length > 0) {
    throw new Error('--mirror cannot be used with --restore-gallery.');
  }
  if (args.verify && args.restoreGallery) {
    throw new Error('--verify cannot be used with --restore-gallery.');
  }
  if (args.verify && argv.includes('--keep')) {
    throw new Error('--keep cannot be used with --verify.');
  }

  return args;
}

async function main() {
  loadLocalEnv();
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const dest = args.dest || process.env.BACKUP_DIR || '';
  if (!dest) {
    printUsage();
    throw new Error('Backup destination is required (--dest <dir> or BACKUP_DIR).');
  }

  if (args.verify) {
    // Compare with the live gallery only when a data folder was named, not the ./data default.
    const report = await verifyBackups({
      dest,
      mirrors: args.mirrors,
      dataDir: args.dataDir || process.env.DATA_DIR || ''
    });
    console.log(formatVerifyReport(report));
    if (!report.ok) process.exitCode = 1;
    return;
  }

  const dataDir = args.dataDir || process.env.DATA_DIR || path.join(ROOT_DIR, 'data');

  if (args.restoreGallery) {
    const restored = await restoreGallery({ dataDir, dest });
    console.log(
      `[backup-data] Restored ${restored.restored} gallery file(s) into ${restored.targetDir}; ` +
        `${restored.present} already there, ${restored.deleted} skipped as deleted.`
    );
    return;
  }

  const result = await backupData({ dataDir, dest, keep: args.keep, mirrors: args.mirrors });
  console.log(`[backup-data] Created ${result.backupPath}`);
  console.log(
    `[backup-data] Retained ${result.kept.length} backup(s)` +
      (result.pruned.length > 0 ? `; pruned ${result.pruned.length} older backup(s): ${result.pruned.join(', ')}` : '.')
  );
  for (const mirror of result.mirrors) {
    if (mirror.ok) {
      console.log(
        `[backup-data] Mirrored to ${mirror.backupPath}; retained ${mirror.kept.length}` +
          (mirror.pruned.length > 0 ? `, pruned ${mirror.pruned.length}` : '')
      );
    } else {
      console.error(`[backup-data] Mirror ${mirror.dest} FAILED: ${mirror.error}`);
      process.exitCode = 1;
    }
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[backup-data] ${err.message}`);
    process.exit(1);
  });
}
