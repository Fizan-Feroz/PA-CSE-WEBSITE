// Runs inside the sandboxed worker (imported as text, see runners/index.js).
const BASE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';

const HARNESS = `
import io, json, sys, traceback

class _StepLimit(BaseException):
    pass

class _Capped(io.StringIO):
    def write(self, text):
        if self.tell() + len(text) > 200000:
            raise _StepLimit('output')
        return super().write(text)

def _short(value):
    try:
        text = repr(value)
    except Exception:
        text = '<unprintable>'
    return text if len(text) <= 80 else text[:77] + '...'

def _locals(frame):
    return {k: _short(v) for k, v in frame.f_locals.items()
            if not k.startswith('__') and not callable(v) and type(v).__name__ != 'module'}

def pace_run(source, stdin, tracing):
    out = _Capped()
    steps = []
    result = {'exitCode': 0, 'error': '', 'truncated': False}

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != 'main.py':
            return None
        if event in ('line', 'return'):
            if len(steps) >= 1000:
                raise _StepLimit('steps')
            stack = []
            current = frame
            while current is not None and current.f_code.co_filename == 'main.py':
                name = current.f_code.co_name
                stack.append({'fn': 'main' if name == '<module>' else name, 'locals': _locals(current)})
                current = current.f_back
            steps.append({'line': frame.f_lineno, 'stack': stack[::-1], 'out': len(out.getvalue())})
        return tracer

    saved = sys.stdin, sys.stdout, sys.stderr
    sys.stdin, sys.stdout, sys.stderr = io.StringIO(stdin), out, out
    try:
        code = compile(source, 'main.py', 'exec')
        if tracing:
            sys.settrace(tracer)
        exec(code, {'__name__': '__main__'})
    except _StepLimit as limit:
        result['truncated'] = True
        if str(limit) == 'output':
            result['exitCode'], result['error'] = 1, 'Stopped: too much output.'
    except SystemExit as stop:
        result['exitCode'] = stop.code if isinstance(stop.code, int) else (0 if stop.code is None else 1)
    except BaseException as error:
        frames = [f for f in traceback.extract_tb(error.__traceback__) if f.filename == 'main.py']
        where = ''.join(f'  line {f.lineno}, in {f.name}\\n' for f in frames)
        result['exitCode'] = 1
        result['error'] = where + ''.join(traceback.format_exception_only(type(error), error))
    finally:
        sys.settrace(None)
        sys.stdin, sys.stdout, sys.stderr = saved
    result['stdout'] = out.getvalue()
    result['trace'] = steps
    return json.dumps(result)
`;

let run;

async function boot() {
  const { loadPyodide } = await import(`${BASE}pyodide.mjs`);
  const pyodide = await loadPyodide({ indexURL: BASE });
  pyodide.runPython(HARNESS);
  run = pyodide.globals.get('pace_run');
  self.postMessage({ type: 'ready' });
}

self.onmessage = ({ data }) => {
  if (data.type !== 'run') return;
  try {
    self.postMessage({ type: 'done', ...JSON.parse(run(data.source, data.stdin, data.tracing)) });
  } catch (error) {
    self.postMessage({ type: 'crash', message: String(error?.message || error) });
  }
};

boot().catch((error) => {
  self.postMessage({ type: 'crash', message: `Python failed to load: ${error?.message || error}` });
});
