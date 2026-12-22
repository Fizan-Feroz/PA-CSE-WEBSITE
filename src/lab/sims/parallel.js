// Pure Parallel Computing simulation engines (VTU BCS702).
// Stepwise functions return [{ ...state, note, done }]; bad input returns { error } (never throws).
// Inputs are never mutated.

const isInt = (v, min = -Infinity, max = Infinity) => Number.isInteger(v) && v >= min && v <= max;
const round = (v, d = 4) => Number(v.toFixed(d));
const finish = (steps) => steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));

// ---------------------------------------------------------------------------
// Speedup laws
// ---------------------------------------------------------------------------

/** amdahlSpeedup(parallelFraction 0..1, processors int>=1) -> { speedup, efficiency, limit, note } | { error } */
export function amdahlSpeedup(parallelFraction, processors) {
  if (typeof parallelFraction !== 'number' || !(parallelFraction >= 0 && parallelFraction <= 1)) {
    return { error: 'Parallel fraction must be a number between 0 and 1.' };
  }
  if (!isInt(processors, 1)) return { error: 'Processors must be an integer >= 1.' };
  const serial = 1 - parallelFraction;
  const speedup = 1 / (serial + parallelFraction / processors);
  const limit = serial === 0 ? Infinity : round(1 / serial);
  return {
    speedup: round(speedup),
    efficiency: round(speedup / processors),
    limit,
    note: `Amdahl: S = 1 / ((1 - p) + p/n) = 1 / (${round(serial)} + ${round(parallelFraction)}/${processors}) = ${round(speedup)}. ` +
      (Number.isFinite(limit) ? `No matter how many processors, speedup can never exceed 1/(1 - p) = ${round(limit)}.` : 'Fully parallel code scales without limit.')
  };
}

/** gustafsonSpeedup(parallelFraction 0..1, processors int>=1) -> { speedup, efficiency, note } | { error } (p = parallel share of the SCALED run) */
export function gustafsonSpeedup(parallelFraction, processors) {
  if (typeof parallelFraction !== 'number' || !(parallelFraction >= 0 && parallelFraction <= 1)) {
    return { error: 'Parallel fraction must be a number between 0 and 1.' };
  }
  if (!isInt(processors, 1)) return { error: 'Processors must be an integer >= 1.' };
  const serial = 1 - parallelFraction;
  const speedup = processors - serial * (processors - 1);
  return {
    speedup: round(speedup),
    efficiency: round(speedup / processors),
    note: `Gustafson: S = n - s(n - 1) = ${processors} - ${round(serial)}(${processors - 1}) = ${round(speedup)}. The problem grows with the machine, so speedup keeps rising almost linearly.`
  };
}

/** speedupCurves(parallelFraction 0..1, maxProcessors int 1..1024) -> { points: [{ n, amdahl, gustafson }], amdahlLimit, note } | { error } */
export function speedupCurves(parallelFraction, maxProcessors) {
  if (!isInt(maxProcessors, 1, 1024)) return { error: 'Max processors must be an integer from 1 to 1024.' };
  const first = amdahlSpeedup(parallelFraction, 1);
  if (first.error) return first;
  const points = [];
  for (let n = 1; n <= maxProcessors; n++) {
    points.push({
      n,
      amdahl: amdahlSpeedup(parallelFraction, n).speedup,
      gustafson: gustafsonSpeedup(parallelFraction, n).speedup
    });
  }
  return {
    points,
    amdahlLimit: first.limit,
    note: 'Amdahl keeps the problem size fixed (flattens at 1/(1-p)); Gustafson scales the problem with the processors (near-linear).'
  };
}

// ---------------------------------------------------------------------------
// OpenMP loop scheduling
// ---------------------------------------------------------------------------

/**
 * ompSchedule(iterations int 1..200, threads int 1..16, kind 'static'|'dynamic'|'guided', chunk int>=1 (optional), costs number[] (optional, per-iteration time, default 1))
 * -> [{ owner: (thread|null)[], chunks: [{thread,start,end,from,to}], threadTime: number[], chunk, makespan, note, done }] | { error }
 * start/end are time units; from/to are inclusive iteration indices.
 */
export function ompSchedule(iterations, threads, kind, chunk, costs) {
  if (!isInt(iterations, 1, 200)) return { error: 'Iterations must be an integer from 1 to 200.' };
  if (!isInt(threads, 1, 16)) return { error: 'Threads must be an integer from 1 to 16.' };
  if (!['static', 'dynamic', 'guided'].includes(kind)) return { error: "Schedule kind must be 'static', 'dynamic' or 'guided'." };
  if (chunk !== undefined && chunk !== null && !isInt(chunk, 1)) return { error: 'Chunk size must be an integer >= 1.' };
  let cost;
  if (costs === undefined || costs === null) cost = new Array(iterations).fill(1);
  else if (!Array.isArray(costs) || costs.length !== iterations || costs.some((c) => typeof c !== 'number' || !Number.isFinite(c) || c <= 0)) {
    return { error: 'Costs must be an array of positive numbers, one per iteration.' };
  } else cost = [...costs];

  const hasChunk = chunk !== undefined && chunk !== null;
  // Build the ordered list of chunk requests as [from, to] plus (static only) a fixed thread.
  const requests = [];
  if (kind === 'static') {
    if (!hasChunk) {
      const base = Math.floor(iterations / threads);
      const extra = iterations % threads;
      let at = 0;
      for (let t = 0; t < threads; t++) {
        const size = base + (t < extra ? 1 : 0);
        if (size > 0) requests.push({ from: at, to: at + size - 1, thread: t });
        at += size;
      }
    } else {
      let at = 0;
      let k = 0;
      while (at < iterations) {
        const to = Math.min(at + chunk, iterations) - 1;
        requests.push({ from: at, to, thread: k % threads });
        at = to + 1;
        k++;
      }
    }
  } else {
    let at = 0;
    const minChunk = hasChunk ? chunk : 1;
    while (at < iterations) {
      const remaining = iterations - at;
      const size = kind === 'dynamic' ? minChunk : Math.max(minChunk, Math.ceil(remaining / threads));
      const to = Math.min(at + size, iterations) - 1;
      requests.push({ from: at, to });
      at = to + 1;
    }
  }

  const free = new Array(threads).fill(0);
  const owner = new Array(iterations).fill(null);
  const chunks = [];
  const steps = [];
  for (const req of requests) {
    let thread = req.thread;
    if (thread === undefined) {
      thread = 0;
      for (let t = 1; t < threads; t++) if (free[t] < free[thread]) thread = t;
    }
    let work = 0;
    for (let i = req.from; i <= req.to; i++) {
      work += cost[i];
      owner[i] = thread;
    }
    const start = free[thread];
    const end = round(start + work);
    free[thread] = end;
    chunks.push({ thread, start, end, from: req.from, to: req.to });
    const range = req.from === req.to ? `iteration ${req.from}` : `iterations ${req.from}-${req.to}`;
    const why = kind === 'static'
      ? 'fixed in advance at compile time'
      : `thread ${thread} was free first (at t=${start}), so it grabs the next chunk`;
    steps.push({
      owner: [...owner],
      chunks: chunks.map((c) => ({ ...c })),
      threadTime: [...free],
      chunk: { ...chunks[chunks.length - 1] },
      makespan: Math.max(...free),
      note: `Thread ${thread} gets ${range} (${req.to - req.from + 1} iteration${req.to === req.from ? '' : 's'}), running t=${start} to t=${end}: ${why}.`
    });
  }
  const finalSteps = finish(steps);
  const last = finalSteps[finalSteps.length - 1];
  last.note += ` All done: loop finishes at t=${last.makespan}.`;
  return finalSteps;
}

// ---------------------------------------------------------------------------
// MPI collectives
// ---------------------------------------------------------------------------

function checkRanks(ranks, root) {
  if (!isInt(ranks, 1, 16)) return 'Ranks must be an integer from 1 to 16.';
  if (!isInt(root, 0, ranks - 1)) return `Root must be an integer from 0 to ${ranks - 1}.`;
  return null;
}

const toReal = (v, root, ranks) => (v + root) % ranks;

/** mpiBroadcast(ranks int 1..16, root int, value) -> [{ round, held: (value|null)[], messages: [{from,to,data}], note, done }] | { error } (binomial tree) */
export function mpiBroadcast(ranks, root, value) {
  const err = checkRanks(ranks, root);
  if (err) return { error: err };
  if (value === undefined || value === null || value === '') return { error: 'Broadcast value is required.' };
  const held = new Array(ranks).fill(null);
  held[root] = value;
  const steps = [{ round: 0, held: [...held], messages: [], note: `Rank ${root} (root) holds ${JSON.stringify(value)}; every other rank has nothing yet.` }];
  let round_ = 0;
  for (let gap = 1; gap < ranks; gap *= 2) {
    round_++;
    const messages = [];
    for (let v = 0; v < gap && v + gap < ranks; v++) {
      messages.push({ from: toReal(v, root, ranks), to: toReal(v + gap, root, ranks), data: value });
    }
    for (const m of messages) held[m.to] = value;
    steps.push({
      round: round_,
      held: [...held],
      messages,
      note: `Round ${round_}: ${messages.map((m) => `rank ${m.from} -> rank ${m.to}`).join(', ')}. The number of ranks holding the value doubles each round, so ${ranks} ranks need only ${Math.ceil(Math.log2(ranks))} round(s).`
    });
  }
  return finish(steps);
}

/** mpiScatter(ranks int 1..16, root int, data array with length = ranks * k) -> [{ round, held: (array|null)[], messages: [{from,to,data}], note, done }] | { error } */
export function mpiScatter(ranks, root, data) {
  const err = checkRanks(ranks, root);
  if (err) return { error: err };
  if (!Array.isArray(data) || data.length === 0 || data.length % ranks !== 0) {
    return { error: `Data must be a non-empty array whose length is a multiple of ${ranks} ranks.` };
  }
  const k = data.length / ranks;
  const held = new Array(ranks).fill(null);
  held[root] = [...data];
  const steps = [{ round: 0, held: held.map((h) => (h ? [...h] : null)), messages: [], note: `Rank ${root} (root) holds the whole array of ${data.length} items; each rank will get ${k}.` }];
  let n = 0;
  for (let r = 0; r < ranks; r++) {
    const piece = data.slice(r * k, (r + 1) * k);
    if (r === root) continue;
    n++;
    held[r] = piece;
    steps.push({
      round: n,
      held: held.map((h) => (h ? [...h] : null)),
      messages: [{ from: root, to: r, data: piece }],
      note: `Root sends block ${r} (${JSON.stringify(piece)}) to rank ${r}.`
    });
  }
  held[root] = data.slice(root * k, (root + 1) * k);
  steps.push({
    round: n + 1,
    held: held.map((h) => (h ? [...h] : null)),
    messages: [],
    note: `Root keeps its own block ${root} (${JSON.stringify(held[root])}). Every rank now has its slice.`
  });
  return finish(steps);
}

/** mpiGather(ranks int 1..16, root int, values array of length ranks (one item per rank)) -> [{ round, held: (array|null)[], messages, collected: array, note, done }] | { error } */
export function mpiGather(ranks, root, values) {
  const err = checkRanks(ranks, root);
  if (err) return { error: err };
  if (!Array.isArray(values) || values.length !== ranks) return { error: `Values must be an array with one item per rank (${ranks}).` };
  const collected = new Array(ranks).fill(null);
  collected[root] = values[root];
  const held = values.map((v) => [v]);
  const steps = [{ round: 0, held: held.map((h) => [...h]), messages: [], collected: [...collected], note: `Each rank holds its own value. Root rank ${root} will collect them in rank order.` }];
  let n = 0;
  for (let r = 0; r < ranks; r++) {
    if (r === root) continue;
    n++;
    collected[r] = values[r];
    steps.push({
      round: n,
      held: held.map((h) => [...h]),
      messages: [{ from: r, to: root, data: values[r] }],
      collected: [...collected],
      note: `Rank ${r} sends ${JSON.stringify(values[r])} to root; it is stored at position ${r}.`
    });
  }
  return finish(steps);
}

const OPS = {
  sum: (a, b) => a + b,
  prod: (a, b) => a * b,
  max: (a, b) => Math.max(a, b),
  min: (a, b) => Math.min(a, b)
};

/** mpiReduce(ranks int 1..16, root int, values number[] of length ranks, op 'sum'|'prod'|'max'|'min') -> [{ round, partial: (number|null)[], messages: [{from,to,data}], result, note, done }] | { error } (binomial tree) */
export function mpiReduce(ranks, root, values, op = 'sum') {
  const err = checkRanks(ranks, root);
  if (err) return { error: err };
  if (!OPS[op]) return { error: "Operation must be 'sum', 'prod', 'max' or 'min'." };
  if (!Array.isArray(values) || values.length !== ranks || values.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    return { error: `Values must be an array of ${ranks} numbers, one per rank.` };
  }
  const partial = [...values];
  const steps = [{ round: 0, partial: [...partial], messages: [], result: null, note: `Each rank holds its own value. Pairs will combine with ${op} up a tree to root rank ${root}.` }];
  let n = 0;
  for (let gap = 1; gap < ranks; gap *= 2) {
    n++;
    const messages = [];
    for (let v = gap; v < ranks; v += 2 * gap) {
      const from = toReal(v, root, ranks);
      const to = toReal(v - gap, root, ranks);
      messages.push({ from, to, data: partial[from] });
    }
    for (const m of messages) {
      partial[m.to] = OPS[op](partial[m.to], m.data);
      partial[m.from] = null;
    }
    steps.push({
      round: n,
      partial: [...partial],
      messages,
      result: null,
      note: `Round ${n}: ${messages.map((m) => `rank ${m.from} sends ${m.data} to rank ${m.to}`).join('; ')}. Receivers combine with ${op}.`
    });
  }
  const result = partial[root];
  const lastStep = steps[steps.length - 1];
  lastStep.result = result;
  lastStep.note += ` Root rank ${root} now holds the final ${op} = ${result}.`;
  return finish(steps);
}
