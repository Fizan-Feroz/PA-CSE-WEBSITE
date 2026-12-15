import fs from 'node:fs/promises';
import path from 'node:path';

const SAFE_FILE_ID = /^(?!\.+$)[\w.-]+$/;
const SAFE_REL_JSON = /^(?!\.+$)[\w.-]+\.json$/;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renameWithRetry(src, dest) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await fs.rename(src, dest);
      return;
    } catch (err) {
      lastErr = err;
      if ((err.code === 'EPERM' || err.code === 'EBUSY') && attempt < 3) {
        await sleep(15 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

// Gallery photos live apart from other files so backups can keep one mirrored copy of them.
export const GALLERY_DIR = 'gallery';
export const GALLERY_ID_PATTERN = /^gal-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const GALLERY_FILE_PATTERN = /^(gal-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(-thumb)?\.jpg$/;
export const GALLERY_DELETED_FILE = 'gallery-deleted.json';
// { photo id: username of the uploader }, for the per-person storage limit.
export const GALLERY_OWNERS_FILE = 'gallery-owners.json';

export const galleryFileNames = (id) => [`${id}.jpg`, `${id}-thumb.jpg`];

export function isValidFileId(id) {
  return typeof id === 'string' && SAFE_FILE_ID.test(id) && !id.endsWith('.meta.json');
}

function assertSafeJsonName(name) {
  if (typeof name !== 'string' || !SAFE_REL_JSON.test(name)) {
    throw new Error(`Invalid store filename "${String(name)}"`);
  }
}

export function createFileStore(dataDir = process.env.DATA_DIR || './data') {
  const rootDir = path.resolve(dataDir);
  const filesDir = path.join(rootDir, 'files');
  const galleryDir = path.join(rootDir, GALLERY_DIR);

  let mutex = Promise.resolve();
  let tempSeq = 0;

  function withLock(fn) {
    const run = mutex.then(() => fn(), () => fn());
    mutex = run.catch(() => {});
    return run;
  }

  async function atomicWrite(targetPath, payload, encoding) {
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    tempSeq += 1;
    const tempPath = `${targetPath}.${process.pid}.${tempSeq}.tmp`;
    try {
      await fs.writeFile(tempPath, payload, encoding);
      await renameWithRetry(tempPath, targetPath);
    } catch (err) {
      await fs.unlink(tempPath).catch(() => {});
      throw err;
    }
  }

  async function readJsonRaw(relName, fallback) {
    assertSafeJsonName(relName);
    const targetPath = path.join(rootDir, relName);
    try {
      const raw = await fs.readFile(targetPath, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      if (err.code === 'ENOENT') {
        return structuredClone(fallback);
      }
      throw err;
    }
  }

  async function writeJsonRaw(relName, value) {
    assertSafeJsonName(relName);
    const targetPath = path.join(rootDir, relName);
    await atomicWrite(targetPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  }

  // [{ name, size, mtimeMs }] of the stored gallery files.
  async function galleryEntries() {
    let names;
    try {
      names = await fs.readdir(galleryDir);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
    const entries = [];
    for (const name of names) {
      if (!GALLERY_FILE_PATTERN.test(name)) continue;
      const stat = await fs.stat(path.join(galleryDir, name));
      entries.push({ name, size: stat.size, mtimeMs: stat.mtimeMs });
    }
    return entries;
  }

  const gallery = {
    async listGalleryPhotos() {
      const found = new Map();
      for (const { name, mtimeMs } of await galleryEntries()) {
        const id = GALLERY_FILE_PATTERN.exec(name)[1];
        found.set(id, Math.max(found.get(id) || 0, mtimeMs));
      }
      return [...found].map(([id, createdMs]) => ({ id, createdMs }));
    },
    async hasGalleryFile(name) {
      if (!GALLERY_FILE_PATTERN.test(name)) return false;
      try {
        await fs.access(path.join(galleryDir, name));
        return true;
      } catch {
        return false;
      }
    },
    // Removes both files for good and notes the id so the backup mirror drops it too.
    async deleteGalleryPhoto(id) {
      if (!GALLERY_ID_PATTERN.test(id)) return false;
      const present = [];
      for (const name of galleryFileNames(id)) {
        if (await gallery.hasGalleryFile(name)) present.push(name);
      }
      if (present.length === 0) return false;
      const deleted = await readJsonRaw(GALLERY_DELETED_FILE, []);
      await writeJsonRaw(GALLERY_DELETED_FILE, [...deleted, id]);
      for (const name of present) await fs.rm(path.join(galleryDir, name), { force: true });
      const owners = await readJsonRaw(GALLERY_OWNERS_FILE, {});
      if (Object.hasOwn(owners, id)) {
        delete owners[id];
        await writeJsonRaw(GALLERY_OWNERS_FILE, owners);
      }
      return true;
    }
  };

  const txApi = {
    ...gallery,
    readJson: readJsonRaw,
    writeJson: writeJsonRaw,
    readContent: () => readJsonRaw('content.json', { version: 0, collections: {} }),
    writeContent: (data) => writeJsonRaw('content.json', data),
    readProposals: () => readJsonRaw('proposals.json', []),
    writeProposals: (data) => writeJsonRaw('proposals.json', data),
    readHistory: () => readJsonRaw('history.json', []),
    writeHistory: (data) => writeJsonRaw('history.json', data),
    readSnapshots: () => readJsonRaw('snapshots.json', {}),
    writeSnapshots: (data) => writeJsonRaw('snapshots.json', data),
    readAllowlist: () => readJsonRaw('allowlist.json', []),
    writeAllowlist: (data) => writeJsonRaw('allowlist.json', data)
  };

  return {
    dataDir: rootDir,

    // False when the photo would take the gallery over limitBytes, 'owner-limit' when it would take
    // the uploader's own photos over ownerLimitBytes.
    saveGalleryPhoto({ id, data, thumb, limitBytes, owner, ownerLimitBytes }) {
      if (!GALLERY_ID_PATTERN.test(id)) {
        return Promise.reject(new Error(`Invalid photo id "${String(id)}"`));
      }
      return withLock(async () => {
        const entries = await galleryEntries();
        const sum = (list) => list.reduce((total, entry) => total + entry.size, 0);
        const size = data.length + thumb.length;
        if (sum(entries) + size > limitBytes) return false;
        const owners = await readJsonRaw(GALLERY_OWNERS_FILE, {});
        if (owner) {
          const own = entries.filter((e) => owners[GALLERY_FILE_PATTERN.exec(e.name)[1]] === owner);
          if (sum(own) + size > ownerLimitBytes) return 'owner-limit';
        }
        const [dataPath, thumbPath] = galleryFileNames(id).map((name) => path.join(galleryDir, name));
        try {
          await atomicWrite(dataPath, data);
          await atomicWrite(thumbPath, thumb);
          if (owner) await writeJsonRaw(GALLERY_OWNERS_FILE, { ...owners, [id]: owner });
        } catch (err) {
          await fs.rm(dataPath, { force: true });
          await fs.rm(thumbPath, { force: true });
          throw err;
        }
        return true;
      });
    },

    transact(fn) {
      return withLock(() => fn(txApi));
    },

    readJson(relName, fallback) {
      return withLock(() => readJsonRaw(relName, fallback));
    },

    writeJson(relName, value) {
      return withLock(() => writeJsonRaw(relName, value));
    },

    updateJson(relName, fallback, updater) {
      return withLock(async () => {
        const current = await readJsonRaw(relName, fallback);
        const next = await updater(current);
        await writeJsonRaw(relName, next);
        return next;
      });
    },

    getContent() {
      return withLock(() => txApi.readContent());
    },

    getProposals() {
      return withLock(() => txApi.readProposals());
    },

    getHistory() {
      return withLock(() => txApi.readHistory());
    },

    getAllowlist() {
      return withLock(() => txApi.readAllowlist());
    },

    setAllowlist(users) {
      return withLock(() => txApi.writeAllowlist(users));
    },

    saveFile({ id, name, mimeType, buffer }) {
      if (!isValidFileId(id)) {
        return Promise.reject(new Error(`Invalid file id "${String(id)}"`));
      }
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return Promise.reject(new Error('File buffer must be non-empty'));
      }
      return withLock(async () => {
        const binPath = path.join(filesDir, id);
        const metaPath = path.join(filesDir, `${id}.meta.json`);
        const meta = {
          id,
          name: String(name || id),
          mimeType: String(mimeType || 'application/octet-stream'),
          size: buffer.length,
          createdAt: new Date().toISOString()
        };
        await atomicWrite(binPath, buffer);
        await atomicWrite(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
        return meta;
      });
    },

    async getFile(id) {
      if (!isValidFileId(id)) return null;
      if (GALLERY_FILE_PATTERN.test(id)) {
        try {
          const buffer = await fs.readFile(path.join(galleryDir, id));
          return { id, name: id, mimeType: 'image/jpeg', size: buffer.length, buffer };
        } catch (err) {
          if (err.code === 'ENOENT') return null;
          throw err;
        }
      }
      const binPath = path.join(filesDir, id);
      const metaPath = path.join(filesDir, `${id}.meta.json`);
      try {
        const [buffer, metaRaw] = await Promise.all([
          fs.readFile(binPath),
          fs.readFile(metaPath, 'utf8')
        ]);
        const meta = JSON.parse(metaRaw);
        return { ...meta, buffer };
      } catch (err) {
        if (err.code === 'ENOENT') return null;
        throw err;
      }
    }
  };
}

export function createMemoryStore(initial = {}) {
  const state = {
    'content.json': structuredClone(initial.content || { version: 0, collections: {} }),
    'proposals.json': structuredClone(initial.proposals || []),
    'history.json': structuredClone(initial.history || []),
    'snapshots.json': structuredClone(initial.snapshots || {}),
    'allowlist.json': structuredClone(initial.allowlist || [])
  };
  const files = new Map();
  let mutex = Promise.resolve();

  function withLock(fn) {
    const run = mutex.then(() => fn(), () => fn());
    mutex = run.catch(() => {});
    return run;
  }

  const readJsonRaw = async (relName, fallback) => {
    assertSafeJsonName(relName);
    if (!Object.hasOwn(state, relName)) return structuredClone(fallback);
    return structuredClone(state[relName]);
  };

  const writeJsonRaw = async (relName, value) => {
    assertSafeJsonName(relName);
    state[relName] = structuredClone(value);
  };

  const photos = new Map();
  const gallery = {
    listGalleryPhotos: async () => [...photos].map(([id, p]) => ({ id, createdMs: p.createdMs })),
    hasGalleryFile: async (name) => {
      const match = GALLERY_FILE_PATTERN.exec(name);
      return Boolean(match) && photos.has(match[1]);
    },
    deleteGalleryPhoto: async (id) => {
      if (!photos.delete(id)) return false;
      const deleted = await readJsonRaw(GALLERY_DELETED_FILE, []);
      await writeJsonRaw(GALLERY_DELETED_FILE, [...deleted, id]);
      return true;
    }
  };

  const txApi = {
    ...gallery,
    readJson: readJsonRaw,
    writeJson: writeJsonRaw,
    readContent: () => readJsonRaw('content.json', { version: 0, collections: {} }),
    writeContent: (data) => writeJsonRaw('content.json', data),
    readProposals: () => readJsonRaw('proposals.json', []),
    writeProposals: (data) => writeJsonRaw('proposals.json', data),
    readHistory: () => readJsonRaw('history.json', []),
    writeHistory: (data) => writeJsonRaw('history.json', data),
    readSnapshots: () => readJsonRaw('snapshots.json', {}),
    writeSnapshots: (data) => writeJsonRaw('snapshots.json', data),
    readAllowlist: () => readJsonRaw('allowlist.json', []),
    writeAllowlist: (data) => writeJsonRaw('allowlist.json', data)
  };

  return {
    dataDir: null,
    saveGalleryPhoto: ({ id, data, thumb, limitBytes, owner, ownerLimitBytes }) =>
      withLock(async () => {
        const sum = (list) => list.reduce((total, p) => total + p.data.length + p.thumb.length, 0);
        const size = data.length + thumb.length;
        if (sum([...photos.values()]) + size > limitBytes) return false;
        if (owner && sum([...photos.values()].filter((p) => p.owner === owner)) + size > ownerLimitBytes) {
          return 'owner-limit';
        }
        photos.set(id, { data: Buffer.from(data), thumb: Buffer.from(thumb), owner, createdMs: Date.now() });
        return true;
      }),
    transact: (fn) => withLock(() => fn(txApi)),
    readJson: (relName, fallback) => withLock(() => readJsonRaw(relName, fallback)),
    writeJson: (relName, value) => withLock(() => writeJsonRaw(relName, value)),
    updateJson: (relName, fallback, updater) =>
      withLock(async () => {
        const current = await readJsonRaw(relName, fallback);
        const next = await updater(current);
        await writeJsonRaw(relName, next);
        return next;
      }),
    getContent: () => withLock(() => txApi.readContent()),
    getProposals: () => withLock(() => txApi.readProposals()),
    getHistory: () => withLock(() => txApi.readHistory()),
    getAllowlist: () => withLock(() => txApi.readAllowlist()),
    setAllowlist: (users) => withLock(() => txApi.writeAllowlist(users)),
    saveFile: ({ id, name, mimeType, buffer }) => {
      if (!isValidFileId(id)) {
        return Promise.reject(new Error(`Invalid file id "${String(id)}"`));
      }
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return Promise.reject(new Error('File buffer must be non-empty'));
      }
      return withLock(async () => {
        const meta = {
          id,
          name: String(name || id),
          mimeType: String(mimeType || 'application/octet-stream'),
          size: buffer.length,
          createdAt: new Date().toISOString()
        };
        files.set(id, { ...meta, buffer: Buffer.from(buffer) });
        return meta;
      });
    },
    getFile: async (id) => {
      if (!isValidFileId(id)) return null;
      const match = GALLERY_FILE_PATTERN.exec(id);
      if (match) {
        const photo = photos.get(match[1]);
        if (!photo) return null;
        const buffer = Buffer.from(match[2] ? photo.thumb : photo.data);
        return { id, name: id, mimeType: 'image/jpeg', size: buffer.length, buffer };
      }
      const entry = files.get(id);
      return entry ? { ...entry, buffer: Buffer.from(entry.buffer) } : null;
    }
  };
}
