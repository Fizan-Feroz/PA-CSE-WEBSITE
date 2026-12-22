// Pure step-by-step Algorithm Design part 2 engines (VTU BCS401).
// Every function is pure (never mutates input) and returns an array of step states
// [{ ...state, note, done }], or { error } for bad input. Infinity is shown as null.

const bad = (error) => ({ error });
const isInt = (v, min = -Infinity, max = Infinity) => Number.isInteger(v) && v >= min && v <= max;
const finish = (steps) => steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
const grid = (r, c, v = 0) => Array.from({ length: r }, () => Array(c).fill(v));
const copy2 = (m) => m.map((r) => r.slice());

/** knapsack(weights: int[], values: number[], capacity: int) -> steps {table, cell:[i,w]|null, take, chosen, note, done} */
export function knapsack(weights, values, capacity) {
  if (!Array.isArray(weights) || !Array.isArray(values) || weights.length === 0) return bad('Weights and values must be non-empty arrays.');
  if (weights.length !== values.length) return bad('Weights and values must have the same length.');
  if (weights.length > 8) return bad('At most 8 items are supported.');
  if (!weights.every((w) => isInt(w, 1))) return bad('Weights must be positive integers.');
  if (!values.every((v) => Number.isFinite(v) && v >= 0)) return bad('Values must be non-negative numbers.');
  if (!isInt(capacity, 1, 30)) return bad('Capacity must be an integer between 1 and 30.');
  const n = weights.length;
  const t = grid(n + 1, capacity + 1);
  const steps = [{ table: copy2(t), cell: null, take: null, chosen: [], note: 'Row 0 and column 0 are 0: no items or no capacity gives value 0.' }];
  for (let i = 1; i <= n; i++) {
    for (let w = 1; w <= capacity; w++) {
      const skip = t[i - 1][w];
      let take = null;
      if (weights[i - 1] <= w) take = t[i - 1][w - weights[i - 1]] + values[i - 1];
      t[i][w] = take !== null && take > skip ? take : skip;
      const note = take === null
        ? `Item ${i} (w=${weights[i - 1]}) does not fit in ${w}; copy ${skip} from above.`
        : `Item ${i}: max(skip=${skip}, take=${take}) = ${t[i][w]}.`;
      steps.push({ table: copy2(t), cell: [i, w], take, chosen: [], note });
    }
  }
  const chosen = [];
  let w = capacity;
  for (let i = n; i >= 1; i--) {
    if (t[i][w] !== t[i - 1][w]) { chosen.push(i); w -= weights[i - 1]; }
  }
  chosen.reverse();
  steps.push({ table: copy2(t), cell: [n, capacity], take: null, chosen, best: t[n][capacity], note: `Best value ${t[n][capacity]} using items ${chosen.length ? chosen.join(', ') : 'none'} (traced back from the corner).` });
  return finish(steps);
}

/** lcs(a: string, b: string) -> steps {table, cell:[i,j]|null, path:[[i,j]], lcs, note, done} (max 12 chars each) */
export function lcs(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return bad('Both strings must be non-empty.');
  if (a.length > 12 || b.length > 12) return bad('Strings may be at most 12 characters.');
  const m = a.length, n = b.length;
  const t = grid(m + 1, n + 1);
  const steps = [{ table: copy2(t), cell: null, path: [], lcs: '', note: 'Row 0 and column 0 are 0: an empty string has no common subsequence.' }];
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      let note;
      if (a[i - 1] === b[j - 1]) { t[i][j] = t[i - 1][j - 1] + 1; note = `'${a[i - 1]}' matches: diagonal ${t[i - 1][j - 1]} + 1 = ${t[i][j]}.`; }
      else { t[i][j] = Math.max(t[i - 1][j], t[i][j - 1]); note = `'${a[i - 1]}' ≠ '${b[j - 1]}': max(up=${t[i - 1][j]}, left=${t[i][j - 1]}) = ${t[i][j]}.`; }
      steps.push({ table: copy2(t), cell: [i, j], path: [], lcs: '', note });
    }
  }
  let i = m, j = n, out = '';
  const path = [[i, j]];
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) { out = a[i - 1] + out; i--; j--; }
    else if (t[i - 1][j] >= t[i][j - 1]) i--;
    else j--;
    path.push([i, j]);
  }
  steps.push({ table: copy2(t), cell: [m, n], path, lcs: out, note: `Traceback gives LCS "${out}" of length ${t[m][n]}.` });
  return finish(steps);
}

/** floydWarshall(matrix: (number|null)[][]) -> steps {k, matrix, changed:[[i,j]], note, done}; null = no edge; matrix[i][i] ignored (treated 0) */
export function floydWarshall(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0 || matrix.length > 8) return bad('Matrix must be square with 1 to 8 vertices.');
  const n = matrix.length;
  if (!matrix.every((r) => Array.isArray(r) && r.length === n)) return bad('Matrix must be square.');
  const d = matrix.map((r, i) => r.map((v, j) => {
    if (i === j) return 0;
    if (v === null || v === Infinity) return Infinity;
    return v;
  }));
  if (!d.every((r) => r.every((v) => v === Infinity || Number.isFinite(v)))) return bad('Matrix entries must be numbers or null.');
  const show = (m) => m.map((r) => r.map((v) => (v === Infinity ? null : v)));
  const steps = [{ k: null, matrix: show(d), changed: [], note: 'D0: direct edge weights (null = no edge, diagonal 0).' }];
  for (let k = 0; k < n; k++) {
    const changed = [];
    const prev = copy2(d);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const via = prev[i][k] + prev[k][j];
      if (via < prev[i][j]) { d[i][j] = via; changed.push([i, j]); }
    }
    steps.push({ k, matrix: show(d), changed, note: changed.length ? `Allow vertex ${k} as intermediate: ${changed.length} distance(s) improved.` : `Allow vertex ${k} as intermediate: no distance improved.` });
  }
  return finish(steps);
}

/** nQueens(n: int 1..8) -> steps {queens:[col per row], row, col, event:'try'|'place'|'conflict'|'backtrack'|'solution', solutions, note, done}; stops at first solution */
export function nQueens(n) {
  if (!isInt(n, 1, 8)) return bad('N must be an integer between 1 and 8.');
  const steps = [];
  const queens = [];
  const safe = (r, c) => queens.every((qc, qr) => qc !== c && Math.abs(qc - c) !== r - qr);
  const snap = (extra) => steps.push({ queens: queens.slice(), row: null, col: null, ...extra });
  let found = false;
  const place = (r) => {
    if (r === n) { found = true; snap({ event: 'solution', note: `All ${n} queens placed: columns ${queens.map((c) => c + 1).join(', ')}.` }); return; }
    for (let c = 0; c < n && !found; c++) {
      if (safe(r, c)) {
        queens.push(c);
        snap({ event: 'place', row: r, col: c, note: `Row ${r + 1}, column ${c + 1} is safe: place queen.` });
        place(r + 1);
        if (!found) { queens.pop(); snap({ event: 'backtrack', row: r, col: c, note: `Dead end below: remove queen from row ${r + 1}, column ${c + 1}.` }); }
      } else {
        snap({ event: 'conflict', row: r, col: c, note: `Row ${r + 1}, column ${c + 1} is attacked; skip.` });
      }
    }
  };
  place(0);
  if (!found) snap({ event: 'none', note: `No solution exists for N=${n}.` });
  return finish(steps.map((s) => ({ ...s, solutions: found ? 1 : 0 })));
}

/** subsetSum(nums: positive int[] (max 10), target: int) -> steps {chosen:int[], index, sum, event:'include'|'exclude'|'prune'|'solution'|'none', note, done}; first solution */
export function subsetSum(nums, target) {
  if (!Array.isArray(nums) || nums.length === 0 || nums.length > 10) return bad('Provide 1 to 10 numbers.');
  if (!nums.every((x) => isInt(x, 1))) return bad('Numbers must be positive integers.');
  if (!isInt(target, 1)) return bad('Target must be a positive integer.');
  const s = [...nums].sort((a, b) => a - b);
  const total = s.reduce((a, b) => a + b, 0);
  const steps = [];
  const chosen = [];
  let found = false;
  const snap = (index, sum, event, note) => steps.push({ sorted: s, chosen: chosen.slice(), index, sum, event, note });
  const go = (i, sum, rest) => {
    if (found) return;
    if (sum === target) { found = true; snap(i, sum, 'solution', `Sum ${sum} equals target ${target}: subset {${chosen.join(', ')}}.`); return; }
    if (i === s.length) return;
    if (sum + s[i] > target) { snap(i, sum, 'prune', `${sum} + ${s[i]} exceeds ${target}; sorted order, so prune this branch.`); return; }
    if (sum + rest < target) { snap(i, sum, 'prune', `Even taking all remaining (${rest}) gives ${sum + rest} < ${target}; prune.`); return; }
    chosen.push(s[i]);
    snap(i, sum + s[i], 'include', `Include ${s[i]}: sum becomes ${sum + s[i]}.`);
    go(i + 1, sum + s[i], rest - s[i]);
    if (found) return;
    chosen.pop();
    snap(i, sum, 'exclude', `Exclude ${s[i]}: sum stays ${sum}.`);
    go(i + 1, sum, rest - s[i]);
  };
  go(0, 0, total);
  if (!found) steps.push({ sorted: s, chosen: [], index: s.length, sum: 0, event: 'none', note: `No subset sums to ${target}.` });
  return finish(steps.map((st) => ({ ...st, found })));
}

/** huffman(freqs: {symbol:string, freq:number>0}[] (2..10)) -> steps {forest:node[], merged, codes, note, done}; node={symbol?,freq,left?,right?}; ties broken by insertion order (stable) */
export function huffman(freqs) {
  if (!Array.isArray(freqs) || freqs.length < 2 || freqs.length > 10) return bad('Provide 2 to 10 symbols.');
  if (!freqs.every((f) => f && typeof f.symbol === 'string' && f.symbol && Number.isFinite(f.freq) && f.freq > 0)) return bad('Each entry needs a symbol and a positive frequency.');
  if (new Set(freqs.map((f) => f.symbol)).size !== freqs.length) return bad('Symbols must be unique.');
  let forest = freqs.map((f) => ({ symbol: f.symbol, freq: f.freq }));
  const steps = [{ forest: structuredClone(forest), merged: null, codes: null, note: 'Start with one leaf per symbol.' }];
  while (forest.length > 1) {
    const sorted = forest.map((nd, idx) => ({ nd, idx })).sort((a, b) => a.nd.freq - b.nd.freq || a.idx - b.idx).map((x) => x.nd);
    const [l, r, ...rest] = sorted;
    const parent = { freq: l.freq + r.freq, left: l, right: r };
    forest = [...rest, parent];
    steps.push({ forest: structuredClone(forest), merged: [l.freq, r.freq], codes: null, note: `Merge the two smallest (${l.freq} and ${r.freq}) into a node of weight ${parent.freq}.` });
  }
  const codes = {};
  const walk = (nd, p) => {
    if (nd.symbol !== undefined) { codes[nd.symbol] = p; return; }
    walk(nd.left, p + '0'); walk(nd.right, p + '1');
  };
  walk(forest[0], '');
  const bits = freqs.reduce((a, f) => a + f.freq * codes[f.symbol].length, 0);
  steps.push({ forest: structuredClone(forest), merged: null, codes, totalBits: bits, note: `Tree complete. Left edge = 0, right edge = 1. Total weighted length ${bits} bits.` });
  return finish(steps);
}

function checkGraph(n, edges) {
  if (!isInt(n, 1, 10)) return 'Vertex count must be an integer between 1 and 10.';
  if (!Array.isArray(edges) || !edges.every((e) => Array.isArray(e) && e.length === 2 && isInt(e[0], 0, n - 1) && isInt(e[1], 0, n - 1))) return 'Edges must be [from, to] pairs of vertices 0..n-1.';
  return null;
}

/** topoKahn(n: int 1..10, edges: [from,to][]) -> steps {queue, order, indegree, removed, event, cycle, note, done} */
export function topoKahn(n, edges) {
  const err = checkGraph(n, edges);
  if (err) return bad(err);
  const indeg = Array(n).fill(0);
  edges.forEach(([, v]) => indeg[v]++);
  const queue = [];
  for (let v = 0; v < n; v++) if (indeg[v] === 0) queue.push(v);
  const order = [];
  const steps = [{ queue: queue.slice(), order: [], indegree: indeg.slice(), removed: null, cycle: false, note: `In-degrees computed. Vertices with in-degree 0 start the queue: ${queue.join(', ') || 'none'}.` }];
  while (queue.length) {
    const u = queue.shift();
    order.push(u);
    for (const [a, b] of edges) if (a === u) { indeg[b]--; if (indeg[b] === 0) queue.push(b); }
    steps.push({ queue: queue.slice(), order: order.slice(), indegree: indeg.slice(), removed: u, cycle: false, note: `Remove ${u}, lower its neighbours' in-degrees. Queue: ${queue.join(', ') || 'empty'}.` });
  }
  const cycle = order.length < n;
  steps.push({ queue: [], order: order.slice(), indegree: indeg.slice(), removed: null, cycle, note: cycle ? 'Not all vertices were removed: the graph has a cycle, so no topological order exists.' : `Topological order: ${order.join(' → ')}.` });
  return finish(steps);
}

/** topoDfs(n: int 1..10, edges: [from,to][]) -> steps {visiting, finished, stack, current, cycle, event:'enter'|'finish'|'cycle'|'result', note, done}; order = reverse finish */
export function topoDfs(n, edges) {
  const err = checkGraph(n, edges);
  if (err) return bad(err);
  const state = Array(n).fill(0); // 0 white, 1 grey, 2 black
  const finished = [];
  const steps = [];
  let cycle = false;
  const snap = (current, event, note) => steps.push({ visiting: state.map((s, v) => (s === 1 ? v : -1)).filter((v) => v >= 0), finished: finished.slice(), order: [...finished].reverse(), current, cycle, event, note });
  const visit = (u) => {
    state[u] = 1;
    snap(u, 'enter', `Enter ${u} (grey).`);
    for (const [a, b] of edges) {
      if (a !== u || cycle) continue;
      if (state[b] === 0) visit(b);
      else if (state[b] === 1) { cycle = true; snap(b, 'cycle', `Edge ${u} → ${b} reaches a grey vertex: back edge, so there is a cycle.`); }
    }
    state[u] = 2;
    finished.push(u);
    snap(u, 'finish', `Finish ${u} (black); push to the finish list.`);
  };
  for (let v = 0; v < n && !cycle; v++) if (state[v] === 0) visit(v);
  const note = cycle ? 'Cycle found: no topological order.' : `Reverse finish order gives topological order: ${[...finished].reverse().join(' → ')}.`;
  snap(null, 'result', note);
  return finish(steps);
}
