// Student code never runs on this site's origin. Each runner is a Web Worker
// started inside an iframe sandboxed without allow-same-origin, so the code gets
// an opaque origin: no cookies, no storage, no Faculty Desk session. Removing the
// iframe kills the worker, which is how Stop and timeouts work.

const FRAME_HTML = `<script>
let worker;
addEventListener('message', (event) => {
  if (event.source !== parent) return;
  const data = event.data;
  if (data.type !== 'boot') { worker.postMessage(data); return; }
  // A data: module worker: blob: ones fail in an opaque origin, and Pyodide
  // needs a module worker.
  worker = new Worker('data:text/javascript,' + encodeURIComponent(data.source), { type: 'module' });
  worker.onmessage = (m) => parent.postMessage(m.data, '*');
  worker.onerror = (e) => parent.postMessage({ type: 'crash', message: e.message || 'The runtime stopped.' }, '*');
});
parent.postMessage({ type: 'frame' }, '*');
</scr` + `ipt>`;

const LOAD_TIMEOUT_MS = 180000;

// `source` is the worker script. The worker posts {type:'ready'} once its
// runtime is loaded, then {type:'done', ...result} for each {type:'run'}.
export function createRunner(source, { runTimeoutMs = 10000, keepAlive = false } = {}) {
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
    pending.onStatus?.('Running...');
    timer = window.setTimeout(
      () => fail(`Stopped after ${runTimeoutMs / 1000} seconds. Check for an endless loop.`),
      runTimeoutMs
    );
    frame.contentWindow.postMessage({ type: 'run', ...pending.payload }, '*');
  }

  function onMessage(event) {
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data || {};
    if (!pending) {
      if (data.type === 'crash') destroy();
      return;
    }
    if (data.type === 'frame') {
      frame.contentWindow.postMessage({ type: 'boot', source }, '*');
    } else if (data.type === 'ready') {
      window.clearTimeout(timer);
      ready = true;
      start();
    } else if (data.type === 'done') {
      settle(data, keepAlive);
    } else if (data.type === 'crash') {
      fail(String(data.message));
    }
  }

  return {
    run(payload, onStatus) {
      if (pending) settle({ stdout: '', error: 'Stopped.', exitCode: 1, trace: [] }, false);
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
