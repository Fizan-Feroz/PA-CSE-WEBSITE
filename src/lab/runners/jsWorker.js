// Runs inside the sandboxed worker (imported as text, see runners/index.js).
import * as acorn from 'https://cdn.jsdelivr.net/npm/acorn@8.19.2/dist/acorn.mjs';

const MAX_STEPS = 1000;
const MAX_OUTPUT = 200000;
const Run = Object.getPrototypeOf(async () => {}).constructor;

function patternNames(node, names) {
  if (!node) return names;
  if (node.type === 'Identifier') names.push(node.name);
  else if (node.type === 'ObjectPattern') node.properties.forEach((p) => patternNames(p.value || p.argument, names));
  else if (node.type === 'ArrayPattern') node.elements.forEach((e) => patternNames(e, names));
  else if (node.type === 'AssignmentPattern') patternNames(node.left, names);
  else if (node.type === 'RestElement') patternNames(node.argument, names);
  return names;
}

function declared(statement) {
  if (statement?.type !== 'VariableDeclaration') return [];
  return statement.declarations.flatMap((d) => patternNames(d.id, []));
}

// Inserts a __t() call before every statement in a block, and enter/leave calls
// around function bodies, so each step knows its line, call stack and variables.
function instrument(source) {
  const tree = acorn.parse(source, { ecmaVersion: 'latest', locations: true, allowAwaitOutsideFunction: true });
  const inserts = [];
  const insert = (at, text) => inserts.push({ at, text, order: inserts.length });

  function statements(list, outer, isProgram = false) {
    const scope = [...outer];
    let lastExec = null;
    for (const statement of list) {
      if (!statement.directive && statement.type !== 'FunctionDeclaration') {
        const getters = [...new Set(scope)].map((n) => `[${JSON.stringify(n)},()=>${n}]`).join(',');
        insert(statement.start, `;__t(${statement.loc.start.line},[${getters}]);`);
        lastExec = statement;
      }
      visit(statement, scope);
      scope.push(...declared(statement));
    }
    if (isProgram && lastExec && lastExec.type !== 'ReturnStatement' && lastExec.type !== 'ThrowStatement') {
      const finalGetters = [...new Set(scope)].map((n) => `[${JSON.stringify(n)},()=>${n}]`).join(',');
      insert(tree.end, `\n;__t(${lastExec.loc.end.line},[${finalGetters}]);`);
    }
  }

  function visit(node, scope, name) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'Program') {
      statements(node.body, scope, true);
    } else if (node.type === 'BlockStatement' || node.type === 'StaticBlock') {
      statements(node.body, scope);
    } else if (node.type === 'SwitchStatement') {
      visit(node.discriminant, scope);
      node.cases.forEach((c) => statements(c.consequent, scope));
    } else if (/Function/.test(node.type)) {
      const inner = [...scope, ...node.params.flatMap((p) => patternNames(p, []))];
      if (node.body.type === 'BlockStatement') {
        insert(node.body.start + 1, `__e(${JSON.stringify(node.id?.name || name || 'anonymous')});try{`);
        statements(node.body.body, inner);
        insert(node.body.end - 1, '}finally{__l()}');
      } else {
        visit(node.body, inner);
      }
    } else if (/^For/.test(node.type)) {
      const head = node.init || node.left;
      visit(node.body, [...scope, ...declared(head)]);
    } else {
      const childName = node.id?.name || node.key?.name;
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach((child) => visit(child, scope, childName));
        else if (value && typeof value.type === 'string') visit(value, scope, childName);
      }
    }
  }

  visit(tree, []);
  let code = source;
  inserts
    .sort((a, b) => b.at - a.at || b.order - a.order)
    .forEach(({ at, text }) => { code = code.slice(0, at) + text + code.slice(at); });
  return code;
}

function show(value, depth = 0) {
  if (typeof value === 'string') return depth ? JSON.stringify(value) : value;
  if (typeof value === 'function') return `[function ${value.name || 'anonymous'}]`;
  if (value === null || typeof value !== 'object') return String(value);
  if (depth > 2) return '...';
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (value instanceof Map) return `Map {${[...value].map(([k, v]) => `${show(k, 1)} => ${show(v, depth + 1)}`).join(', ')}}`;
  if (value instanceof Set) return `Set {${[...value].map((v) => show(v, depth + 1)).join(', ')}}`;
  if (Array.isArray(value)) return `[${value.map((v) => show(v, depth + 1)).join(', ')}]`;
  return `{${Object.entries(value).map(([k, v]) => `${k}: ${show(v, depth + 1)}`).join(', ')}}`;
}

self.onmessage = async ({ data }) => {
  if (data.type !== 'run') return;
  let stdout = '';
  let truncated = false;
  const trace = [];
  const stack = [{ fn: 'main', locals: {} }];
  const lines = data.stdin.split('\n');
  const stopRun = {};

  const print = (...args) => {
    stdout += `${args.map((a) => show(a)).join(' ')}\n`;
    if (stdout.length > MAX_OUTPUT) throw stopRun;
  };
  const readline = () => (lines.length ? lines.shift() : null);
  const step = (line, getters) => {
    if (trace.length >= MAX_STEPS) {
      truncated = true;
      throw stopRun;
    }
    const locals = {};
    for (const [name, get] of getters) {
      try {
        const value = get();
        if (typeof value !== 'function') locals[name] = show(value, 1).slice(0, 80);
      } catch {
        // Not initialised yet.
      }
    }
    stack[stack.length - 1].locals = locals;
    trace.push({ line, stack: stack.map((f) => ({ ...f })), out: stdout.length });
  };

  let error = '';
  try {
    const code = data.tracing ? instrument(data.source) : data.source;
    const program = new Run('__t', '__e', '__l', 'console', 'prompt', 'readline', code);
    await program(
      step,
      (fn) => stack.push({ fn, locals: {} }),
      () => { if (stack.length > 1) stack.pop(); },
      { log: print, info: print, warn: print, error: print, table: print },
      readline,
      readline
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (data.tracing && trace.length > 0 && trace[trace.length - 1].out < stdout.length && trace.length < MAX_STEPS) {
      const prev = trace[trace.length - 1];
      trace.push({
        line: prev.line,
        stack: prev.stack.map((f) => ({ fn: f.fn, locals: { ...f.locals } })),
        out: stdout.length
      });
    }
  } catch (caught) {
    if (caught !== stopRun) error = `${caught?.name || 'Error'}: ${caught?.message ?? caught}`;
    else if (!truncated) error = 'Stopped: too much output.';
  }
  self.postMessage({ type: 'done', stdout, error, exitCode: error ? 1 : 0, trace, truncated });
};

self.postMessage({ type: 'ready' });
