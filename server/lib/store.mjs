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

  const txApi = {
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

  const txApi = {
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
      const entry = files.get(id);
      return entry ? { ...entry, buffer: Buffer.from(entry.buffer) } : null;
    }
  };
}
