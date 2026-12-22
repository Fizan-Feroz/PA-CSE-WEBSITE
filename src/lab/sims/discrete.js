// Pure Discrete Mathematics engines (VTU BCS301): propositional logic, relation closures, Euler/Hamilton.
// Nothing mutates its input. Bad input returns { error } instead of throwing.
// Stepwise functions return [{ ...state, note: 'plain-English explanation', done: boolean }].

const MAX_VARS = 6;
const MAX_TRACE = 4000;

// ============================================================================
// 1. PROPOSITIONAL LOGIC
// ============================================================================

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const rest = src.slice(i);
    let m;
    if ((m = /^(<->|<=>|↔)/.exec(rest))) { tokens.push({ t: 'iff' }); i += m[0].length; continue; }
    if ((m = /^(->|=>|→)/.exec(rest))) { tokens.push({ t: 'imp' }); i += m[0].length; continue; }
    if ((m = /^(xor\b|\^|⊕)/i.exec(rest))) { tokens.push({ t: 'xor' }); i += m[0].length; continue; }
    if ('!~¬'.includes(c)) { tokens.push({ t: 'not' }); i++; continue; }
    if ('&∧'.includes(c)) { tokens.push({ t: 'and' }); i++; continue; }
    if ('|∨'.includes(c)) { tokens.push({ t: 'or' }); i++; continue; }
    if (c === '(') { tokens.push({ t: 'lp' }); i++; continue; }
    if (c === ')') { tokens.push({ t: 'rp' }); i++; continue; }
    if (c === '0' || c === '1') { tokens.push({ t: 'const', value: c === '1' }); i++; continue; }
    if ((m = /^[A-Za-z][A-Za-z0-9_]*/.exec(rest))) { tokens.push({ t: 'var', name: m[0] }); i += m[0].length; continue; }
    throw new Error(`Unexpected character "${c}".`);
  }
  return tokens;
}

function parseTokens(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];

  function binaryLeft(next, ops) {
    return () => {
      let left = next();
      while (peek() && ops.includes(peek().t)) {
        const op = take().t;
        left = { op, a: left, b: next() };
      }
      return left;
    };
  }
  function parseImp() {
    const left = parseOr();
    if (peek() && peek().t === 'imp') {
      take();
      return { op: 'imp', a: left, b: parseImp() }; // right-associative
    }
    return left;
  }
  const parseIff = binaryLeft(parseImp, ['iff']);
  const parseOr = binaryLeft(() => parseXor(), ['or']);
  const parseXor = binaryLeft(() => parseAnd(), ['xor']);
  const parseAnd = binaryLeft(() => parseNot(), ['and']);
  function parseNot() {
    if (peek() && peek().t === 'not') {
      take();
      return { op: 'not', a: parseNot() };
    }
    return parseAtom();
  }
  function parseAtom() {
    const tok = take();
    if (!tok) throw new Error('Formula ended unexpectedly.');
    if (tok.t === 'var') return { op: 'var', name: tok.name };
    if (tok.t === 'const') return { op: 'const', value: tok.value };
    if (tok.t === 'lp') {
      const inner = parseIff();
      if (!peek() || peek().t !== 'rp') throw new Error('Missing closing parenthesis.');
      take();
      return inner;
    }
    throw new Error('Expected a variable, constant or "(".');
  }

  const ast = parseIff();
  if (pos < tokens.length) throw new Error('Unexpected token after the end of the formula.');
  return ast;
}

/** parseFormula(text: string) -> { ast, text, vars: string[] } | { error }. Syntax: ! ~ (not), & (and), | (or), ^ (xor), -> (implies), <-> (iff), 0/1, parentheses. */
export function parseFormula(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'Enter a formula, for example p & q -> r.' };
  try {
    const ast = parseTokens(tokenize(text));
    const vars = [...new Set(collectVars(ast))].sort();
    return { ast, text: formulaToString(ast), vars };
  } catch (e) {
    return { error: e.message };
  }
}

function collectVars(n, out = []) {
  if (n.op === 'var') out.push(n.name);
  else if (n.op !== 'const') { collectVars(n.a, out); if (n.b) collectVars(n.b, out); }
  return out;
}

const SYMBOL = { and: '∧', or: '∨', xor: '⊕', imp: '→', iff: '↔' };

/** formulaToString(ast) -> string; binary sub-formulas are parenthesised so the structure is unambiguous. */
export function formulaToString(n, top = true) {
  if (n.op === 'var') return n.name;
  if (n.op === 'const') return n.value ? '1' : '0';
  if (n.op === 'not') return `¬${formulaToString(n.a, false)}`;
  const s = `${formulaToString(n.a, false)} ${SYMBOL[n.op]} ${formulaToString(n.b, false)}`;
  return top ? s : `(${s})`;
}

function evalNode(n, env) {
  switch (n.op) {
    case 'var': return env[n.name];
    case 'const': return n.value;
    case 'not': return !evalNode(n.a, env);
    case 'and': return evalNode(n.a, env) && evalNode(n.b, env);
    case 'or': return evalNode(n.a, env) || evalNode(n.b, env);
    case 'xor': return evalNode(n.a, env) !== evalNode(n.b, env);
    case 'imp': return !evalNode(n.a, env) || evalNode(n.b, env);
    default: return evalNode(n.a, env) === evalNode(n.b, env); // iff
  }
}

// Non-leaf sub-formulas in post-order (operands before the operator), unique by text.
function subformulas(ast) {
  const seen = new Map();
  (function walk(n) {
    if (n.op === 'var' || n.op === 'const') return;
    walk(n.a);
    if (n.b) walk(n.b);
    const key = formulaToString(n);
    if (!seen.has(key)) seen.set(key, n);
  })(ast);
  return [...seen.entries()].map(([label, node]) => ({ label, node }));
}

function assignments(vars) {
  const n = vars.length;
  const rows = [];
  for (let i = 0; i < 1 << n; i++) {
    const env = {};
    vars.forEach((v, k) => { env[v] = !((i >> (n - 1 - k)) & 1); }); // first row = all true
    rows.push(env);
  }
  return rows;
}

function classify(results) {
  if (results.every(Boolean)) return 'tautology';
  if (results.every((r) => !r)) return 'contradiction';
  return 'contingent';
}

/** truthTable(text: string) -> { vars, columns: string[], rows: [{ env, values: boolean[], result }], classification: 'tautology'|'contradiction'|'contingent', note } | { error } */
export function truthTable(text) {
  const p = parseFormula(text);
  if (p.error) return p;
  if (p.vars.length > MAX_VARS) return { error: `Use at most ${MAX_VARS} variables.` };
  const subs = subformulas(p.ast);
  const rows = assignments(p.vars).map((env) => ({
    env,
    values: subs.map((s) => evalNode(s.node, env)),
    result: evalNode(p.ast, env)
  }));
  const classification = classify(rows.map((r) => r.result));
  const trues = rows.filter((r) => r.result).length;
  return {
    formula: p.text,
    vars: p.vars,
    columns: subs.map((s) => s.label),
    rows,
    classification,
    note: `${p.text} is true in ${trues} of ${rows.length} rows, so it is a ${classification}.`
  };
}

/** checkEquivalence(textA: string, textB: string) -> { vars, rows: [{ env, a, b, same }], equivalent, counterexample: env|null, note } | { error } */
export function checkEquivalence(textA, textB) {
  const pa = parseFormula(textA);
  if (pa.error) return { error: `First formula: ${pa.error}` };
  const pb = parseFormula(textB);
  if (pb.error) return { error: `Second formula: ${pb.error}` };
  const vars = [...new Set([...pa.vars, ...pb.vars])].sort();
  if (vars.length > MAX_VARS) return { error: `Use at most ${MAX_VARS} variables.` };
  const rows = assignments(vars).map((env) => {
    const a = evalNode(pa.ast, env);
    const b = evalNode(pb.ast, env);
    return { env, a, b, same: a === b };
  });
  const bad = rows.find((r) => !r.same);
  const equivalent = !bad;
  return {
    vars,
    rows,
    equivalent,
    counterexample: bad ? bad.env : null,
    note: equivalent
      ? `${pa.text} and ${pb.text} agree in all ${rows.length} rows, so they are logically equivalent.`
      : `${pa.text} and ${pb.text} differ in at least one row, so they are not equivalent.`
  };
}

// ============================================================================
// 2. CLOSURES OF A RELATION
// ============================================================================

/** relationClosure(elements: string[], pairs: [string, string][], kind: 'reflexive'|'symmetric'|'transitive') -> [{ matrix: 0|1[][], added: [i, j][], k?, note, done }] | { error }. Transitive uses Warshall (one step per pivot k). */
export function relationClosure(elements, pairs, kind) {
  if (!Array.isArray(elements) || elements.length === 0 || elements.length > 12) {
    return { error: 'Give 1 to 12 elements.' };
  }
  const names = elements.map((e) => String(e).trim());
  if (names.some((e) => !e) || new Set(names).size !== names.length) {
    return { error: 'Elements must be non-empty and distinct.' };
  }
  if (!Array.isArray(pairs)) return { error: 'Pairs must be a list of [a, b].' };
  if (!['reflexive', 'symmetric', 'transitive'].includes(kind)) {
    return { error: 'Closure kind must be reflexive, symmetric or transitive.' };
  }
  const n = names.length;
  const m = Array.from({ length: n }, () => Array(n).fill(0));
  for (const p of pairs) {
    if (!Array.isArray(p) || p.length !== 2) return { error: 'Each pair must be [a, b].' };
    const i = names.indexOf(String(p[0]).trim());
    const j = names.indexOf(String(p[1]).trim());
    if (i < 0 || j < 0) return { error: `Pair (${p[0]}, ${p[1]}) uses an unknown element.` };
    m[i][j] = 1;
  }
  const snap = () => m.map((r) => [...r]);
  const steps = [{ matrix: snap(), added: [], note: `Start: relation R on {${names.join(', ')}} has ${m.flat().filter(Boolean).length} pair(s).`, done: false }];

  if (kind === 'reflexive') {
    const added = [];
    for (let i = 0; i < n; i++) if (!m[i][i]) { m[i][i] = 1; added.push([i, i]); }
    steps.push({ matrix: snap(), added, note: added.length ? `Added the missing loop(s): ${added.map(([i]) => `(${names[i]}, ${names[i]})`).join(', ')}.` : 'R is already reflexive; nothing to add.', done: false });
  } else if (kind === 'symmetric') {
    const added = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (m[i][j] && !m[j][i]) { added.push([j, i]); }
    }
    for (const [i, j] of added) m[i][j] = 1;
    steps.push({ matrix: snap(), added, note: added.length ? `Added the reverse pair(s): ${added.map(([i, j]) => `(${names[i]}, ${names[j]})`).join(', ')}.` : 'R is already symmetric; nothing to add.', done: false });
  } else {
    for (let k = 0; k < n; k++) {
      const added = [];
      for (let i = 0; i < n; i++) {
        if (!m[i][k]) continue;
        for (let j = 0; j < n; j++) {
          if (m[k][j] && !m[i][j]) { m[i][j] = 1; added.push([i, j]); }
        }
      }
      steps.push({
        matrix: snap(), added, k,
        note: added.length
          ? `Pivot ${names[k]}: paths through ${names[k]} add ${added.map(([i, j]) => `(${names[i]}, ${names[j]})`).join(', ')}.`
          : `Pivot ${names[k]}: no new pairs.`,
        done: false
      });
    }
  }
  const total = m.flat().filter(Boolean).length;
  steps.push({ matrix: snap(), added: [], note: `The ${kind} closure has ${total} pair(s).`, done: true });
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

// ============================================================================
// 3. EULER AND HAMILTON
// ============================================================================

// Validate an undirected simple graph given as adjacency lists (array index = vertex).
function readGraph(adj) {
  if (!Array.isArray(adj) || adj.length === 0 || adj.length > 12) return { error: 'Give an adjacency list for 1 to 12 vertices.' };
  const n = adj.length;
  const sets = [];
  for (let u = 0; u < n; u++) {
    if (!Array.isArray(adj[u])) return { error: `Neighbours of vertex ${u} must be a list.` };
    const s = new Set();
    for (const v of adj[u]) {
      if (!Number.isInteger(v) || v < 0 || v >= n) return { error: `Vertex ${u} lists an unknown neighbour ${v}.` };
      if (v === u) return { error: 'Self-loops are not supported.' };
      s.add(v);
    }
    sets.push(s);
  }
  for (let u = 0; u < n; u++) for (const v of sets[u]) {
    if (!sets[v].has(u)) return { error: `Edge ${u}-${v} is not listed in both directions.` };
  }
  return { n, sets };
}

/** eulerTrail(adj: number[][]) -> [{ phase: 'degrees'|'walk'|'result', degrees?, odd?, stack?, trail?, kind?: 'circuit'|'path'|'none', note, done }] | { error }. adj[u] = neighbours of u (undirected, symmetric). */
export function eulerTrail(adj) {
  const g = readGraph(adj);
  if (g.error) return g;
  const { sets } = g;
  const degrees = sets.map((s) => s.size);
  const odd = degrees.map((d, v) => (d % 2 ? v : -1)).filter((v) => v >= 0);
  const withEdges = degrees.map((d, v) => (d ? v : -1)).filter((v) => v >= 0);
  const steps = [];
  const edgeCount = degrees.reduce((a, b) => a + b, 0) / 2;

  steps.push({ phase: 'degrees', degrees, odd, note: `Degrees: ${degrees.join(', ')}. ${odd.length} odd vertex(es)${odd.length ? ` (${odd.join(', ')})` : ''}.`, done: false });

  if (edgeCount === 0) {
    steps.push({ phase: 'result', kind: 'none', trail: [], note: 'The graph has no edges, so there is no Euler trail.', done: true });
    return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
  }
  // connectivity of the vertices that have edges
  const seen = new Set([withEdges[0]]);
  const queue = [withEdges[0]];
  while (queue.length) {
    const u = queue.shift();
    for (const v of sets[u]) if (!seen.has(v)) { seen.add(v); queue.push(v); }
  }
  if (withEdges.some((v) => !seen.has(v))) {
    steps.push({ phase: 'result', kind: 'none', trail: [], note: 'The edges are not all in one connected piece, so no Euler trail exists.', done: true });
    return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
  }
  if (odd.length !== 0 && odd.length !== 2) {
    steps.push({ phase: 'result', kind: 'none', trail: [], note: `${odd.length} vertices have odd degree; an Euler trail needs 0 (circuit) or 2 (path).`, done: true });
    return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
  }

  // Hierholzer
  const left = sets.map((s) => new Set(s));
  const start = odd.length ? odd[0] : withEdges[0];
  const stack = [start];
  const trail = [];
  steps.push({ phase: 'walk', stack: [...stack], trail: [], note: `Start Hierholzer at vertex ${start}.`, done: false });
  while (stack.length) {
    const u = stack[stack.length - 1];
    const next = [...left[u]].sort((a, b) => a - b)[0];
    if (next === undefined) {
      stack.pop();
      trail.push(u);
      steps.push({ phase: 'walk', stack: [...stack], trail: [...trail], note: `Vertex ${u} has no unused edges; move it to the trail.`, done: false });
    } else {
      left[u].delete(next);
      left[next].delete(u);
      stack.push(next);
      steps.push({ phase: 'walk', stack: [...stack], trail: [...trail], note: `Use edge ${u}-${next}.`, done: false });
    }
  }
  trail.reverse();
  const kind = odd.length ? 'path' : 'circuit';
  steps.push({ phase: 'result', kind, trail, note: `Euler ${kind}: ${trail.join(' → ')}.`, done: true });
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

/** hamiltonSearch(adj: number[][], mode: 'cycle'|'path') -> [{ path: number[], action: 'extend'|'backtrack'|'found'|'none', found: boolean, note, done }] | { error }. Backtracking from vertex 0 (cycle) or from every vertex (path); the trace is capped at 4000 steps but the final step is always the true answer. */
export function hamiltonSearch(adj, mode = 'cycle') {
  const g = readGraph(adj);
  if (g.error) return g;
  if (mode !== 'cycle' && mode !== 'path') return { error: 'Mode must be cycle or path.' };
  const { n, sets } = g;
  const nbrs = sets.map((s) => [...s].sort((a, b) => a - b));
  const steps = [];
  const record = (path, action, note) => {
    if (steps.length < MAX_TRACE) steps.push({ path: [...path], action, found: false, note, done: false });
  };
  const path = [];
  const used = Array(n).fill(false);
  let result = null;

  function go() {
    if (path.length === n) {
      if (mode === 'path' || (n > 2 && sets[path[n - 1]].has(path[0]))) return true;
      return false;
    }
    const last = path[path.length - 1];
    for (const v of nbrs[last]) {
      if (used[v]) continue;
      used[v] = true; path.push(v);
      record(path, 'extend', `Extend to vertex ${v}.`);
      if (go()) return true;
      path.pop(); used[v] = false;
      record(path, 'backtrack', `Dead end at ${v}; backtrack.`);
    }
    return false;
  }

  const starts = mode === 'cycle' ? [0] : [...Array(n).keys()];
  if (n === 1) {
    result = mode === 'path' ? [0] : null;
  } else {
    for (const s of starts) {
      used.fill(false);
      path.length = 0;
      path.push(s); used[s] = true;
      record(path, 'extend', `Start at vertex ${s}.`);
      if (go()) { result = [...path]; break; }
    }
  }
  const final = result
    ? { path: mode === 'cycle' ? [...result, result[0]] : result, action: 'found', found: true, note: `Hamilton ${mode} found: ${(mode === 'cycle' ? [...result, result[0]] : result).join(' → ')}.`, done: true }
    : { path: [], action: 'none', found: false, note: `No Hamilton ${mode} exists in this graph.`, done: true };
  if (steps.length >= MAX_TRACE) steps.length = MAX_TRACE - 1;
  steps.push(final);
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}
