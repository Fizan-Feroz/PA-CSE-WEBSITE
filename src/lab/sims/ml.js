// Pure step-by-step Machine Learning simulation engines (VTU BCS602).
// Every export is pure (never mutates inputs). Stepwise functions return
// [{ ...state, note: 'plain-English explanation', done: boolean }].
// Bad input returns { error: 'text' } instead of throwing. Randomness is seeded.

const MAX_POINTS = 500;

/** Seeded PRNG (mulberry32). rng(seed) -> () => float in [0,1). */
export function rng(seed = 1) {
  let a = (Number(seed) || 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const fail = (error) => ({ error });
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const roundVec = (v, d = 4) => v.map((x) => round(x, d));

function markDone(steps) {
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

/** Accept numbers (1-D) or numeric arrays; returns array of vectors or an error string. */
function toVectors(points, label) {
  if (!Array.isArray(points) || points.length === 0) return `${label} must be a non-empty array.`;
  if (points.length > MAX_POINTS) return `${label}: at most ${MAX_POINTS} points.`;
  const vecs = points.map((p) => (isNum(p) ? [p] : p));
  const dim = Array.isArray(vecs[0]) ? vecs[0].length : 0;
  if (dim < 1) return `${label} must contain numbers or numeric arrays.`;
  for (const v of vecs) {
    if (!Array.isArray(v) || v.length !== dim || !v.every(isNum)) {
      return `${label} must all be finite numbers with the same number of coordinates.`;
    }
  }
  return vecs.map((v) => [...v]);
}

const dist = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));

// ============================================================================
// 1. K-MEANS
// ============================================================================

/**
 * kmeans(points: number[]|number[][], k: int, opts?: { seed?: int, maxIter?: int, init?: number[]|number[][] })
 * -> [{ iteration, centroids: number[][], assignments: int[], clusters: int[][], moved: boolean, note, done }]
 * Ties go to the lowest cluster index. Empty cluster keeps its old centroid.
 */
export function kmeans(points, k, opts = {}) {
  const vecs = toVectors(points, 'Points');
  if (typeof vecs === 'string') return fail(vecs);
  if (!Number.isInteger(k) || k < 1 || k > vecs.length) return fail(`k must be an integer between 1 and ${vecs.length}.`);
  const maxIter = opts.maxIter ?? 50;
  if (!Number.isInteger(maxIter) || maxIter < 1 || maxIter > 200) return fail('maxIter must be an integer between 1 and 200.');

  let centroids;
  if (opts.init !== undefined) {
    const init = toVectors(opts.init, 'Initial centroids');
    if (typeof init === 'string') return fail(init);
    if (init.length !== k || init[0].length !== vecs[0].length) return fail(`Provide exactly ${k} initial centroids with ${vecs[0].length} coordinate(s).`);
    centroids = init;
  } else {
    const rand = rng(opts.seed ?? 1);
    const pool = vecs.map((_, i) => i);
    centroids = [];
    for (let c = 0; c < k; c++) {
      const j = Math.floor(rand() * pool.length);
      centroids.push([...vecs[pool.splice(j, 1)[0]]]);
    }
  }

  const steps = [{
    iteration: 0, centroids: centroids.map((c) => roundVec(c)), assignments: vecs.map(() => -1),
    clusters: centroids.map(() => []), moved: false,
    note: `Start: pick ${k} initial centroid(s).`
  }];
  let prev = null;
  for (let it = 1; it <= maxIter; it++) {
    const assignments = vecs.map((v) => {
      let best = 0;
      let bd = Infinity;
      centroids.forEach((c, ci) => {
        const d = dist(v, c);
        if (d < bd) { bd = d; best = ci; }
      });
      return best;
    });
    const clusters = centroids.map((_, ci) => assignments.flatMap((a, i) => (a === ci ? [i] : [])));
    const next = centroids.map((c, ci) => {
      if (!clusters[ci].length) return c;
      return c.map((_, d) => clusters[ci].reduce((s, i) => s + vecs[i][d], 0) / clusters[ci].length);
    });
    const changed = prev === null || assignments.some((a, i) => a !== prev[i]);
    centroids = next;
    prev = assignments;
    steps.push({
      iteration: it, centroids: centroids.map((c) => roundVec(c)), assignments, clusters, moved: changed,
      note: changed
        ? `Iteration ${it}: assign each point to its nearest centroid, then move each centroid to the mean of its cluster.`
        : `Iteration ${it}: no point changed cluster, so k-means has converged.`
    });
    if (!changed) break;
  }
  return markDone(steps);
}

// ============================================================================
// 2. KNN
// ============================================================================

/**
 * knn(samples: [{ x: number[], label: string }], query: number[], k: int)
 * -> [{ phase: 'distances'|'neighbours'|'vote', distances: [{index,label,distance}], neighbours: [...], votes: {label:count}, predicted: string|null, note, done }]
 */
export function knn(samples, query, k) {
  if (!Array.isArray(samples) || samples.length === 0) return fail('Samples must be a non-empty array.');
  if (samples.length > MAX_POINTS) return fail(`At most ${MAX_POINTS} samples.`);
  if (!Array.isArray(query) || !query.length || !query.every(isNum)) return fail('Query must be a numeric array.');
  for (const s of samples) {
    if (!s || !Array.isArray(s.x) || s.x.length !== query.length || !s.x.every(isNum) || typeof s.label !== 'string' || !s.label) {
      return fail(`Each sample needs { x: ${query.length} numbers, label: non-empty string }.`);
    }
  }
  if (!Number.isInteger(k) || k < 1 || k > samples.length) return fail(`k must be an integer between 1 and ${samples.length}.`);

  const distances = samples.map((s, index) => ({ index, label: s.label, distance: round(dist(s.x, query)) }));
  const exact = samples.map((s, index) => ({ index, d: dist(s.x, query) }));
  exact.sort((a, b) => a.d - b.d || a.index - b.index);
  const neighbours = exact.slice(0, k).map((e) => distances[e.index]);
  const votes = {};
  for (const n of neighbours) votes[n.label] = (votes[n.label] || 0) + 1;
  const top = Math.max(...Object.values(votes));
  // Tie-break: the tied label whose member is nearest wins.
  const predicted = neighbours.find((n) => votes[n.label] === top).label;
  const tied = Object.values(votes).filter((v) => v === top).length > 1;

  return markDone([
    { phase: 'distances', distances, neighbours: [], votes: {}, predicted: null, note: 'Compute the Euclidean distance from the query to every training sample.' },
    { phase: 'neighbours', distances, neighbours, votes: {}, predicted: null, note: `Sort by distance and keep the ${k} nearest neighbour(s).` },
    {
      phase: 'vote', distances, neighbours, votes, predicted,
      note: `Majority vote among the ${k} neighbour(s) gives "${predicted}"${tied ? ' (tie broken by the nearest neighbour)' : ''}.`
    }
  ]);
}

// ============================================================================
// 3. PERCEPTRON
// ============================================================================

/**
 * perceptron(samples: [{ x: number[], y: 0|1 }], opts?: { lr?: number, epochs?: int, w?: number[], b?: number })
 * -> [{ epoch, sample: int|null, x, target, net, output, error, weights: number[], bias, errorsInEpoch, note, done }]
 * Step activation: output = net >= 0 ? 1 : 0. Update: w += lr*(target-output)*x, b += lr*(target-output).
 * Stops after an epoch with zero errors or when epochs run out.
 */
export function perceptron(samples, opts = {}) {
  if (!Array.isArray(samples) || samples.length === 0) return fail('Samples must be a non-empty array.');
  if (samples.length > MAX_POINTS) return fail(`At most ${MAX_POINTS} samples.`);
  const dim = samples[0]?.x?.length;
  for (const s of samples) {
    if (!s || !Array.isArray(s.x) || !dim || s.x.length !== dim || !s.x.every(isNum) || (s.y !== 0 && s.y !== 1)) {
      return fail('Each sample needs { x: numbers (same length), y: 0 or 1 }.');
    }
  }
  const lr = opts.lr ?? 1;
  const epochs = opts.epochs ?? 20;
  if (!isNum(lr) || lr <= 0) return fail('Learning rate must be a positive number.');
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > 200) return fail('epochs must be an integer between 1 and 200.');
  let w = opts.w ?? new Array(dim).fill(0);
  let b = opts.b ?? 0;
  if (!Array.isArray(w) || w.length !== dim || !w.every(isNum) || !isNum(b)) return fail(`Initial weights need ${dim} numbers and a numeric bias.`);
  w = [...w];

  const steps = [{
    epoch: 0, sample: null, x: null, target: null, net: null, output: null, error: null,
    weights: roundVec(w), bias: round(b), errorsInEpoch: 0, note: 'Start with the initial weights and bias.'
  }];
  for (let e = 1; e <= epochs; e++) {
    let errs = 0;
    const epochSteps = [];
    samples.forEach((s, i) => {
      const net = s.x.reduce((acc, xi, d) => acc + xi * w[d], b);
      const output = net >= 0 ? 1 : 0;
      const error = s.y - output;
      if (error !== 0) {
        errs++;
        w = w.map((wi, d) => wi + lr * error * s.x[d]);
        b += lr * error;
      }
      epochSteps.push({
        epoch: e, sample: i, x: [...s.x], target: s.y, net: round(net), output, error,
        weights: roundVec(w), bias: round(b), errorsInEpoch: 0,
        note: error === 0
          ? `Epoch ${e}, sample ${i + 1}: net = ${round(net)} gives ${output}, matches target ${s.y}. No change.`
          : `Epoch ${e}, sample ${i + 1}: net = ${round(net)} gives ${output} but target is ${s.y}. Update w += ${lr}*(${error})*x and b += ${lr}*(${error}).`
      });
    });
    epochSteps.forEach((st) => { st.errorsInEpoch = errs; });
    steps.push(...epochSteps);
    if (errs === 0) {
      steps[steps.length - 1].note += ' Epoch finished with zero errors: the perceptron has converged.';
      break;
    }
  }
  return markDone(steps);
}

// ============================================================================
// 4. LINEAR REGRESSION (gradient descent)
// ============================================================================

/**
 * linearRegression(points: [[x,y],...], opts?: { lr?: number, epochs?: int, w?: number, b?: number })
 * -> [{ epoch, w, b, mse, gradW, gradB, note, done }]  (model y = w*x + b, MSE loss; steps capped at 200 epochs)
 */
export function linearRegression(points, opts = {}) {
  if (!Array.isArray(points) || points.length < 2) return fail('Provide at least 2 [x, y] points.');
  if (points.length > MAX_POINTS) return fail(`At most ${MAX_POINTS} points.`);
  if (!points.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum))) return fail('Each point must be [x, y] with finite numbers.');
  const lr = opts.lr ?? 0.01;
  const epochs = opts.epochs ?? 50;
  if (!isNum(lr) || lr <= 0) return fail('Learning rate must be a positive number.');
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > 200) return fail('epochs must be an integer between 1 and 200.');
  let w = opts.w ?? 0;
  let b = opts.b ?? 0;
  if (!isNum(w) || !isNum(b)) return fail('Initial w and b must be numbers.');
  const n = points.length;
  const mseOf = (ww, bb) => points.reduce((s, [x, y]) => s + (ww * x + bb - y) ** 2, 0) / n;

  const steps = [{ epoch: 0, w: round(w), b: round(b), mse: round(mseOf(w, b)), gradW: null, gradB: null, note: 'Start with the initial slope w and intercept b.' }];
  for (let e = 1; e <= epochs; e++) {
    const gradW = (2 / n) * points.reduce((s, [x, y]) => s + (w * x + b - y) * x, 0);
    const gradB = (2 / n) * points.reduce((s, [x, y]) => s + (w * x + b - y), 0);
    w -= lr * gradW;
    b -= lr * gradB;
    if (!isNum(w) || !isNum(b)) {
      steps.push({ epoch: e, w: null, b: null, mse: null, gradW: round(gradW), gradB: round(gradB), note: 'The values blew up: the learning rate is too large. Try a smaller one.' });
      break;
    }
    steps.push({
      epoch: e, w: round(w), b: round(b), mse: round(mseOf(w, b)), gradW: round(gradW), gradB: round(gradB),
      note: `Epoch ${e}: move w and b against the gradient (dw = ${round(gradW)}, db = ${round(gradB)}) with learning rate ${lr}.`
    });
  }
  return markDone(steps);
}

// ============================================================================
// 5. ID3 DECISION TREE
// ============================================================================

const log2 = Math.log2;

/** entropy(labels: string[]) -> number (bits). 0 for empty input. */
export function entropy(labels) {
  if (!labels.length) return 0;
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] || 0) + 1;
  return Object.values(counts).reduce((s, c) => {
    const p = c / labels.length;
    return s - p * log2(p);
  }, 0);
}

function majority(labels) {
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] || 0) + 1;
  const top = Math.max(...Object.values(counts));
  return Object.keys(counts).sort().find((l) => counts[l] === top);
}

/**
 * id3(rows: object[], attributes: string[], target: string)
 * -> [{ path: string[], rows: int, entropy, gains: [{attribute, gain}], chosen: string|null, leaf: string|null, tree, note, done }]
 * One step per node expanded (depth-first, attribute values in sorted order); the last step's `tree` is the full tree:
 * { attribute, branches: { value: subtree } } or { leaf: label }. Ties in gain go to the earlier attribute.
 */
export function id3(rows, attributes, target) {
  if (!Array.isArray(rows) || rows.length === 0) return fail('Rows must be a non-empty array.');
  if (rows.length > MAX_POINTS) return fail(`At most ${MAX_POINTS} rows.`);
  if (!Array.isArray(attributes) || !attributes.length || attributes.some((a) => typeof a !== 'string')) return fail('Attributes must be a non-empty array of column names.');
  if (typeof target !== 'string' || attributes.includes(target)) return fail('Target must be a column name not listed in attributes.');
  for (const r of rows) {
    if (!r || typeof r !== 'object' || [...attributes, target].some((c) => r[c] === undefined || r[c] === null || r[c] === '')) {
      return fail('Every row needs a value for each attribute and the target.');
    }
  }

  const steps = [];
  const build = (subset, attrs, path) => {
    const labels = subset.map((r) => String(r[target]));
    const ent = entropy(labels);
    const base = { path, rows: subset.length, entropy: round(ent) };
    if (new Set(labels).size === 1) {
      steps.push({ ...base, gains: [], chosen: null, leaf: labels[0], note: `All ${subset.length} row(s) are "${labels[0]}", so this is a pure leaf.` });
      return { leaf: labels[0] };
    }
    if (!attrs.length) {
      const leaf = majority(labels);
      steps.push({ ...base, gains: [], chosen: null, leaf, note: `No attributes left, so this leaf takes the majority class "${leaf}".` });
      return { leaf };
    }
    const gains = attrs.map((attribute) => {
      const groups = {};
      for (const r of subset) (groups[r[attribute]] ||= []).push(String(r[target]));
      const remainder = Object.values(groups).reduce((s, g) => s + (g.length / subset.length) * entropy(g), 0);
      return { attribute, gain: ent - remainder };
    });
    let best = gains[0];
    for (const g of gains) if (g.gain > best.gain + 1e-12) best = g;
    steps.push({
      ...base, gains: gains.map((g) => ({ attribute: g.attribute, gain: round(g.gain) })), chosen: best.attribute, leaf: null,
      note: `Entropy here is ${round(ent)}. "${best.attribute}" has the highest information gain (${round(best.gain)}), so split on it.`
    });
    const values = [...new Set(subset.map((r) => String(r[best.attribute])))].sort();
    const branches = {};
    for (const v of values) {
      branches[v] = build(subset.filter((r) => String(r[best.attribute]) === v), attrs.filter((a) => a !== best.attribute), [...path, `${best.attribute}=${v}`]);
    }
    return { attribute: best.attribute, branches };
  };

  const tree = build(rows, attributes, []);
  const out = steps.map((s) => ({ ...s, tree: null }));
  out[out.length - 1].tree = tree;
  return markDone(out);
}
