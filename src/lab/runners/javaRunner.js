// Compiles and runs single-file student Java in an opaque-origin sandboxed
// iframe (<iframe sandbox="allow-scripts"> without allow-same-origin) using
// CheerpJ 5.0 from its CDN. Removing the iframe is Stop / timeout.
//
// Why this doesn't reuse sandbox.js directly: sandbox.js spawns a module
// worker ({ type: 'module' }), whereas CheerpJ's loader.js and cj3.js rely on
// classic-worker importScripts() and cannot run inside an opaque-origin window
// (its IFrameProxyDownloader drops postMessage on null origin). Inside a
// classic data: Web Worker in the sandboxed iframe, CheerpJ uses CORS
// DirectDownloader and stays off the UI thread during infinite loops.

const CHEERPJ_LOADER_URL = 'https://cjrtnc.leaningtech.com/5.0/loader.js';
const JAVA_VERSION = 21;
const LOAD_TIMEOUT_MS = 180000;
// javac itself runs in the browser: about a minute the first time, 10-15 s
// after that. So compiling has its own limit and the run limit starts after it.
const COMPILE_TIMEOUT_MS = 150000;
const RUN_TIMEOUT_MS = 20000;
const MAX_OUTPUT_BYTES = 200000;

const FRAME_HTML = `<script>
let worker;
addEventListener('message', (event) => {
  if (event.source !== parent) return;
  const data = event.data;
  if (data.type !== 'boot') {
    if (worker) worker.postMessage(data);
    return;
  }
  worker = new Worker('data:text/javascript,' + encodeURIComponent(data.source));
  worker.onmessage = (m) => parent.postMessage(m.data, '*');
  worker.onerror = (e) => parent.postMessage({ type: 'crash', message: e.message || 'The Java runtime stopped.' }, '*');
});
parent.postMessage({ type: 'frame' }, '*');
</scr` + `ipt>`;

const WORKER_SOURCE = `
const LOADER_URL = ${JSON.stringify(CHEERPJ_LOADER_URL)};
const JAVA_VERSION = ${JAVA_VERSION};
const MAX_OUTPUT = ${MAX_OUTPUT_BYTES};

// In sandbox="allow-scripts" without allow-same-origin, indexedDB.open throws
// SecurityError. CheerpJ mounts /files/ as CheerpJIndexedDBFolder and writes
// javac output and java.io.tmpdir there, so we supply an in-memory IDB handle.
function createMemoryIdbConnection() {
  const storeMap = new Map();
  const now = (Date.now() / 1000) | 0;
  storeMap.set('', { type: 'dir', contents: ['/downloads', '/uploads'], uid: 0, gid: 0, lastModified: now, inodeId: 1, nextInode: 4 });
  storeMap.set('/downloads', { type: 'dir', contents: [], inodeId: 2, permType: 0x4000 | 0o1777, uid: 0, gid: 0, lastModified: now });
  storeMap.set('/uploads', { type: 'dir', contents: [], inodeId: 3, permType: 0x4000 | 0o1777, uid: 0, gid: 0, lastModified: now });

  function cloneValue(val) {
    if (val == null || typeof val !== 'object') return val;
    if (val instanceof Uint8Array) return new Uint8Array(val);
    if (Array.isArray(val)) return val.map(cloneValue);
    const copy = {};
    for (const key of Object.keys(val)) copy[key] = cloneValue(val[key]);
    return copy;
  }

  return {
    transaction() {
      let pending = 0;
      let completed = false;
      const tx = { onerror: null, onabort: null, oncomplete: null, objectStore: null };
      function finishOp() {
        pending -= 1;
        if (pending === 0 && !completed) {
          queueMicrotask(() => {
            if (pending === 0 && !completed) {
              completed = true;
              if (tx.oncomplete) tx.oncomplete({ target: tx });
            }
          });
        }
      }
      const store = {
        get(key) {
          const req = { readyState: 'pending', result: undefined, onerror: null, onsuccess: null, source: store };
          pending += 1;
          queueMicrotask(() => {
            req.readyState = 'done';
            req.result = cloneValue(storeMap.get(key));
            if (req.onsuccess) req.onsuccess({ target: req });
            finishOp();
          });
          return req;
        },
        put(val, key) {
          const req = { readyState: 'pending', result: key, onerror: null, onsuccess: null, source: store };
          storeMap.set(key, cloneValue(val));
          pending += 1;
          queueMicrotask(() => {
            req.readyState = 'done';
            if (req.onsuccess) req.onsuccess({ target: req });
            finishOp();
          });
          return req;
        },
        add(val, key) {
          return store.put(val, key);
        },
        delete(key) {
          const req = { readyState: 'pending', result: undefined, onerror: null, onsuccess: null, source: store };
          storeMap.delete(key);
          pending += 1;
          queueMicrotask(() => {
            req.readyState = 'done';
            if (req.onsuccess) req.onsuccess({ target: req });
            finishOp();
          });
          return req;
        }
      };
      tx.objectStore = () => store;
      queueMicrotask(() => {
        if (pending === 0 && !completed) {
          completed = true;
          if (tx.oncomplete) tx.oncomplete({ target: tx });
        }
      });
      return tx;
    }
  };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let stdinBytes = new Uint8Array(0);
let stdinOffset = 0;
let stdoutChunks = [];
let stderrChunks = [];
let combinedChunks = [];
let totalBytes = 0;
let overflowed = false;
let runSeq = 0;

function resetIO(stdinText) {
  stdinBytes = encoder.encode(stdinText || '');
  stdinOffset = 0;
  stdoutChunks = [];
  stderrChunks = [];
  combinedChunks = [];
  totalBytes = 0;
  overflowed = false;
}

function mergeChunks(chunks) {
  const size = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(size);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return decoder.decode(out);
}

function pushOutput(target, buf, off, len) {
  if (overflowed || len <= 0) return;
  const room = MAX_OUTPUT - totalBytes;
  if (len > room) {
    if (room > 0) {
      const slice = new Uint8Array(buf.subarray(off, off + room));
      target.push(slice);
      combinedChunks.push(slice);
      totalBytes += room;
    }
    overflowed = true;
    self.postMessage({
      type: 'done',
      stdout: mergeChunks(stdoutChunks),
      error: 'Stopped: too much output.',
      exitCode: 1,
      trace: [],
      overflow: true
    });
    return;
  }
  const copy = new Uint8Array(buf.subarray(off, off + len));
  target.push(copy);
  combinedChunks.push(copy);
  totalBytes += len;
}

function installConsoleHooks() {
  self.cheerpOSInitFds = function(fds) {
    const inFD = {
      fileData: self.cheerpjCreateConsole(null, (_p, _o, buf, off, len, cb) => {
        const avail = stdinBytes.length - stdinOffset;
        if (avail <= 0) return cb(0);
        const n = Math.min(len, avail);
        buf.set(stdinBytes.subarray(stdinOffset, stdinOffset + n), off);
        stdinOffset += n;
        cb(n);
      }, null),
      offset: 0,
      flags: 0
    };
    const outFD = {
      fileData: self.cheerpjCreateConsole(null, null, (_p, _o, buf, off, len, cb) => {
        pushOutput(stdoutChunks, buf, off, len);
        cb(len);
      }),
      offset: 0,
      flags: 0
    };
    const errFD = {
      fileData: self.cheerpjCreateConsole(null, null, (_p, _o, buf, off, len, cb) => {
        pushOutput(stderrChunks, buf, off, len);
        cb(len);
      }),
      offset: 0,
      flags: 0
    };
    inFD.fileData.refCount += 1;
    outFD.fileData.refCount += 1;
    errFD.fileData.refCount += 1;
    fds[0] = inFD;
    fds[1] = outFD;
    fds[2] = errFD;
  };
}

function createDir(dirPath) {
  return new Promise((resolve) => self.cheerpOSCreateDir(dirPath, {}, 0o777, resolve));
}

function loadLoaderScript() {
  try {
    importScripts(LOADER_URL);
  } catch (_firstErr) {
    importScripts(LOADER_URL);
  }
}

async function boot() {
  loadLoaderScript();
  await self.cheerpjInit({ version: JAVA_VERSION, status: 'none' });
  const filesMount = self.cheerpjFSMounts.find((m) => m.mountPoint === '/files/');
  if (filesMount) {
    filesMount.dbConnection = createMemoryIdbConnection();
    filesMount.inodeId = 4;
  }
  self.cheerpOSWatchFiles('/files/downloads', null);
  installConsoleHooks();

  // Warm up javac and Scanner during the 90s boot phase so student runs stay
  // comfortably inside the 20s run timeout.
  await createDir('/files/_warm');
  resetIO('');
  self.cheerpOSAddStringFile('/str/_Warm.java', 'import java.util.Scanner; class _Warm { public static void main(String[] a) { new Scanner(System.in).hasNext(); } }');
  await self.cheerpjRunMain('com.sun.tools.javac.Main', '', '-d', '/files/_warm', '/str/_Warm.java');
  self.cheerpOSRemoveStringFile('/str/_Warm.java');
  self.postMessage({ type: 'ready' });
}

self.onmessage = async ({ data }) => {
  if (data.type !== 'run') return;
  try {
    runSeq += 1;
    const outDir = '/files/r' + runSeq;
    await createDir(outDir);
    const srcPath = '/str/' + data.fileName;
    self.cheerpOSAddStringFile(srcPath, data.source);

    resetIO('');
    const javacRc = await self.cheerpjRunMain('com.sun.tools.javac.Main', '', '-d', outDir, srcPath);
    const compileErr = (mergeChunks(stderrChunks) || mergeChunks(stdoutChunks)).replace(/\\/str\\//g, '').trim();
    self.cheerpOSRemoveStringFile(srcPath);
    if (overflowed) return;

    if (javacRc !== 0) {
      self.postMessage({
        type: 'done',
        stdout: '',
        error: compileErr || 'Compilation failed.',
        exitCode: javacRc,
        trace: []
      });
      return;
    }

    self.postMessage({ type: 'status', message: 'Running...' });
    resetIO(data.stdin);
    const runRc = await self.cheerpjRunMain(data.mainClass, outDir);
    if (overflowed) return;
    const outText = mergeChunks(stdoutChunks);
    const errText = mergeChunks(stderrChunks);
    const allText = mergeChunks(combinedChunks);

    if (runRc !== 0 && !errText && /^Error:\\s/m.test(outText)) {
      self.postMessage({ type: 'done', stdout: '', error: outText.trim(), exitCode: runRc, trace: [] });
      return;
    }

    if (/^Exception in thread "/m.test(errText) || (runRc !== 0 && errText)) {
      self.postMessage({ type: 'done', stdout: outText, error: errText.trim(), exitCode: runRc || 1, trace: [] });
      return;
    }

    self.postMessage({
      type: 'done',
      stdout: runRc === 0 ? allText : outText,
      error: '',
      exitCode: runRc,
      trace: []
    });
  } catch (err) {
    self.postMessage({ type: 'crash', message: String(err?.message || err) });
  }
};

boot().catch((err) => {
  self.postMessage({ type: 'crash', message: 'Java failed to load: ' + String(err?.message || err) });
});
`;

const MODIFIERS = new Set(['public', 'final', 'abstract', 'strictfp', 'sealed', 'non-sealed']);
const TYPE_KEYWORDS = new Set(['class', 'record', 'enum']);

function isIdentStart(ch) {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch === '$';
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

// Scans a class body (ignoring comments and strings) for a `void main(` declaration.
function bodyHasMain(bodySource) {
  const len = bodySource.length;
  let i = 0;
  let prevWord = '';
  while (i < len) {
    const ch = bodySource[i];
    const next = bodySource[i + 1];
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && bodySource[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(bodySource[i] === '*' && bodySource[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === '"' && next === '"' && bodySource[i + 2] === '"') {
      i += 3;
      while (i < len && !(bodySource[i] === '"' && bodySource[i + 1] === '"' && bodySource[i + 2] === '"')) {
        i += bodySource[i] === '\\' ? 2 : 1;
      }
      i += 3;
      prevWord = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < len && bodySource[i] !== quote) {
        i += bodySource[i] === '\\' ? 2 : 1;
      }
      i += 1;
      prevWord = '';
      continue;
    }
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(bodySource[end])) end += 1;
      const word = bodySource.slice(i, end);
      i = end;
      if (word === 'main' && prevWord === 'void') {
        let j = i;
        while (j < len && /\s/.test(bodySource[j])) j += 1;
        if (bodySource[j] === '(') return true;
      }
      prevWord = word;
      continue;
    }
    if (!/\s/.test(ch)) prevWord = '';
    i += 1;
  }
  return false;
}

// Scans top-level Java tokens (ignoring comments, strings, and nested blocks)
// to extract an optional package name and the entry class name.
function resolveEntryClass(source) {
  const len = source.length;
  let i = 0;
  let depth = 0;
  let pkg = '';
  let seenPublic = false;
  let expectingClassName = false;
  let expectingPublic = false;
  let pendingIsPublic = false;
  let pendingType = null;
  const types = [];
  let inPackage = false;
  let pkgParts = [];

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === '"' && next === '"' && source[i + 2] === '"') {
      i += 3;
      while (i < len && !(source[i] === '"' && source[i + 1] === '"' && source[i + 2] === '"')) {
        i += source[i] === '\\' ? 2 : 1;
      }
      i += 3;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < len && source[i] !== quote) {
        i += source[i] === '\\' ? 2 : 1;
      }
      i += 1;
      continue;
    }

    if (ch === '{') {
      if (depth === 0 && pendingType) pendingType.bodyStart = i;
      depth += 1;
      seenPublic = false;
      expectingPublic = false;
      expectingClassName = false;
      inPackage = false;
      i += 1;
      continue;
    }
    if (ch === '}') {
      if (depth > 0) depth -= 1;
      if (depth === 0 && pendingType) {
        pendingType.hasMain = pendingType.bodyStart >= 0 && bodyHasMain(source.slice(pendingType.bodyStart, i + 1));
        types.push(pendingType);
        pendingType = null;
      }
      i += 1;
      continue;
    }

    if (depth !== 0) {
      i += 1;
      continue;
    }

    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(source[end])) end += 1;
      const word = source.slice(i, end);
      i = end;

      if (inPackage) {
        pkgParts.push(word);
        continue;
      }
      if (expectingClassName) {
        pendingType = { name: word, isPublic: pendingIsPublic, bodyStart: -1, hasMain: false };
        expectingClassName = false;
        pendingIsPublic = false;
        seenPublic = false;
        expectingPublic = false;
        continue;
      }
      if (word === 'package' && !pkg) {
        inPackage = true;
        pkgParts = [];
        continue;
      }
      if (word === 'public') {
        seenPublic = true;
        expectingPublic = true;
        continue;
      }
      if (TYPE_KEYWORDS.has(word)) {
        pendingIsPublic = expectingPublic && seenPublic;
        expectingClassName = true;
        expectingPublic = false;
        continue;
      }
      if (expectingPublic && MODIFIERS.has(word)) {
        continue;
      }
      if (expectingPublic && word === 'non' && source.startsWith('-sealed', i)) {
        i += 7;
        continue;
      }
      seenPublic = false;
      expectingPublic = false;
      continue;
    }

    if (inPackage && ch === ';') {
      pkg = pkgParts.join('.');
      inPackage = false;
    } else if (!inPackage && ch === ';' && !seenPublic) {
      expectingPublic = false;
      pendingType = null;
    }
    i += 1;
  }

  if (pendingType) {
    if (pendingType.bodyStart >= 0) {
      pendingType.hasMain = bodyHasMain(source.slice(pendingType.bodyStart));
    }
    types.push(pendingType);
  }

  const chosen =
    types.find((t) => t.isPublic && t.hasMain) ||
    types.find((t) => t.isPublic) ||
    types.find((t) => t.hasMain) ||
    types[0];

  const className = chosen ? chosen.name : 'Main';
  return { className, mainClass: pkg ? `${pkg}.${className}` : className };
}

export function createJavaRunner() {
  let frame = null;
  let ready = false;
  let pending = null;
  let timer = 0;

  function destroy() {
    window.clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    frame?.remove();
    frame = null;
    ready = false;
  }

  function settle(result, keep) {
    window.clearTimeout(timer);
    const job = pending;
    pending = null;
    if (!keep) destroy();
    job?.resolve(result);
  }

  function fail(message) {
    settle({ stdout: '', error: message, exitCode: 1, trace: [] }, false);
  }

  function start() {
    pending.onStatus?.('Compiling... (the first time can take a minute)');
    timer = window.setTimeout(
      () => fail(`Compiling took more than ${COMPILE_TIMEOUT_MS / 1000} seconds and was stopped.`),
      COMPILE_TIMEOUT_MS
    );
    frame.contentWindow.postMessage({ type: 'run', ...pending.payload }, '*');
  }

  function onMessage(event) {
    if (!frame || event.source !== frame.contentWindow || !pending) return;
    const data = event.data || {};
    if (data.type === 'frame') {
      frame.contentWindow.postMessage({ type: 'boot', source: WORKER_SOURCE }, '*');
    } else if (data.type === 'ready') {
      window.clearTimeout(timer);
      ready = true;
      start();
    } else if (data.type === 'status') {
      // The worker sends this once javac has finished.
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => fail(`Stopped after ${RUN_TIMEOUT_MS / 1000} seconds. Check for an endless loop.`),
        RUN_TIMEOUT_MS
      );
      pending.onStatus?.(String(data.message || 'Running...'));
    } else if (data.type === 'done') {
      settle(
        {
          stdout: String(data.stdout ?? ''),
          error: String(data.error ?? ''),
          exitCode: Number(data.exitCode ?? 0),
          trace: []
        },
        !data.overflow
      );
    } else if (data.type === 'crash') {
      fail(String(data.message || 'The Java runtime stopped.'));
    }
  }

  return {
    run({ source = '', stdin = '' } = {}, onStatus) {
      if (pending) settle({ stdout: '', error: 'Stopped.', exitCode: 1, trace: [] }, false);
      const code = String(source ?? '');
      if (!code.trim()) {
        return Promise.resolve({ stdout: '', error: 'No source code provided.', exitCode: 1, trace: [] });
      }
      const { className, mainClass } = resolveEntryClass(code);
      const payload = {
        source: code,
        stdin: String(stdin ?? ''),
        fileName: `${className}.java`,
        mainClass
      };

      return new Promise((resolve) => {
        pending = { payload, resolve, onStatus };
        if (frame && ready) {
          start();
          return;
        }
        destroy();
        onStatus?.('Loading the runtime (first run only)...');
        frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.style.display = 'none';
        frame.srcdoc = FRAME_HTML;
        window.addEventListener('message', onMessage);
        timer = window.setTimeout(
          () => fail('The runtime did not load. Check your internet connection and try again.'),
          LOAD_TIMEOUT_MS
        );
        document.body.appendChild(frame);
      });
    },
    stop() {
      if (pending) fail('Stopped.');
      else destroy();
    }
  };
}
