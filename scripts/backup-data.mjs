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
const LIVE_SQLITE_FILES = new Set([
  'portal.db',
  'portal.db-wal',
  'portal.db-shm',
  'portal.db-journal'
]);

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
        LIVE_SQLITE_FILES.has(base)
      ) {
        return false;
      }
      return true;
    }
  });

  const srcDbPath = path.join(srcDir, 'portal.db');
  if (await pathExists(srcDbPath)) {
    snapshotSqliteDb(srcDbPath, path.join(targetDir, 'portal.db'));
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

// Adds new photos to the mirror. A photo leaves it only when the server recorded its deletion, so a
// lost or emptied gallery folder never empties the backup.
async function mirrorGallery(dataDir, destDir) {
  const srcDir = path.join(dataDir, GALLERY_DIR);
  const mirrorDir = path.join(destDir, GALLERY_MIRROR);
  const deleted = await readDeletedPhotos(dataDir);
  const isDeleted = (name) => deleted.has(GALLERY_FILE_PATTERN.exec(name)[1]);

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

/**
 * Copies `dataDir` into a new dated folder under `dest`, records it in the
 * destination manifest, and prunes older backups created by this script beyond `keep`.
 */
export async function backupData({
  dataDir,
  dest,
  keep = DEFAULT_KEEP,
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
  const resolvedDest = await resolveExistingAware(dest);

  if (isSameOrInsidePath(realDataDir, resolvedDest)) {
    throw new Error(
      `Refusing backup destination "${resolvedDest}" because it is inside or equal to data directory "${realDataDir}".`
    );
  }

  try {
    const destStat = await fsPromises.stat(resolvedDest);
    if (!destStat.isDirectory()) {
      throw new Error(`Backup destination exists and is not a directory: ${resolvedDest}`);
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }

  await fsPromises.mkdir(resolvedDest, { recursive: true });
  const realDestDir = await fsPromises.realpath(resolvedDest);

  if (isSameOrInsidePath(realDataDir, realDestDir)) {
    throw new Error(
      `Refusing backup destination "${realDestDir}" because it is inside or equal to data directory "${realDataDir}".`
    );
  }

  const timestamp = now();
  const folderName = await pickUniqueFolderName(realDestDir, timestamp);
  const finalPath = path.join(realDestDir, folderName);
  const stagingPath = path.join(
    realDestDir,
    `.pace-backup-staging-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
  );

  try {
    await copyDirectoryContents(realDataDir, stagingPath);
    await fsPromises.rename(stagingPath, finalPath);
  } catch (err) {
    await fsPromises.rm(stagingPath, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  await mirrorGallery(realDataDir, realDestDir);

  const existingEntries = await readManifest(realDestDir);
  const validTracked = [];
  for (const entry of existingEntries) {
    if (entry.name === folderName) continue;
    const candidate = path.join(realDestDir, entry.name);
    try {
      const stat = await fsPromises.lstat(candidate);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        validTracked.push(entry);
      }
    } catch {
      // Drop entries no longer present on disk.
    }
  }

  const nextSeq = validTracked.reduce((max, item) => Math.max(max, Number(item.seq) || 0), 0) + 1;
  validTracked.push({
    name: folderName,
    createdAt: timestamp.toISOString(),
    createdMs: timestamp.getTime(),
    seq: nextSeq,
    source: realDataDir
  });

  // Sort newest-first so we keep the newest N and prune only older tracked backups.
  validTracked.sort((a, b) => {
    const msDiff = (Number(b.createdMs) || Date.parse(b.createdAt) || 0) -
      (Number(a.createdMs) || Date.parse(a.createdAt) || 0);
    if (msDiff !== 0) return msDiff;
    return (Number(b.seq) || 0) - (Number(a.seq) || 0);
  });

  const kept = validTracked.slice(0, keep);
  const toPrune = validTracked.slice(keep);
  const pruned = [];

  for (const entry of toPrune) {
    if (!entry.name.startsWith(BACKUP_PREFIX)) continue;
    const target = path.join(realDestDir, entry.name);
    try {
      const stat = await fsPromises.lstat(target);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        await fsPromises.rm(target, { recursive: true, force: true });
        pruned.push(entry.name);
      }
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
  }

  await writeManifestAtomic(realDestDir, kept);

  return {
    backupPath: finalPath,
    folderName,
    destDir: realDestDir,
    dataDir: realDataDir,
    kept: kept.map((item) => item.name),
    pruned
  };
}

function printUsage() {
  console.log(`Usage:
  node scripts/backup-data.mjs --dest <backup-dir> [--data-dir <dir>] [--keep <N>]
  node scripts/backup-data.mjs --restore-gallery --dest <backup-dir> [--data-dir <dir>]

Options:
  --dest, --to <dir>  Destination directory for dated backup folders (or set BACKUP_DIR)
  --data-dir <dir>    Source DATA_DIR to copy (default: process.env.DATA_DIR || ./data)
  --keep <N>          Number of newest backups created by this script to retain (default: ${DEFAULT_KEEP})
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
    restoreGallery: false,
    help: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      args.help = true;
    } else if (token === '--restore-gallery') {
      args.restoreGallery = true;
    } else if (token === '--dest' || token === '--to') {
      const next = argv[++i];
      if (!next) throw new Error(`Missing value for ${token}`);
      args.dest = next;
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

  return args;
}

async function main() {
  loadLocalEnv();
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const dataDir = args.dataDir || process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
  const dest = args.dest || process.env.BACKUP_DIR || '';
  if (!dest) {
    printUsage();
    throw new Error('Backup destination is required (--dest <dir> or BACKUP_DIR).');
  }

  if (args.restoreGallery) {
    const restored = await restoreGallery({ dataDir, dest });
    console.log(
      `[backup-data] Restored ${restored.restored} gallery file(s) into ${restored.targetDir}; ` +
        `${restored.present} already there, ${restored.deleted} skipped as deleted.`
    );
    return;
  }

  const result = await backupData({ dataDir, dest, keep: args.keep });
  console.log(`[backup-data] Created ${result.backupPath}`);
  console.log(
    `[backup-data] Retained ${result.kept.length} backup(s)` +
      (result.pruned.length > 0 ? `; pruned ${result.pruned.length} older backup(s): ${result.pruned.join(', ')}` : '.')
  );
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[backup-data] ${err.message}`);
    process.exit(1);
  });
}
