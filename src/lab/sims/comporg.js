// Pure Computer Organization simulation engines (VTU BCS302/BCS306).
// Every exported function is pure (never mutates inputs). Stepwise functions
// return [{ ...state, note: 'plain-English explanation', done: boolean }] or
// { error: 'text' } for bad input; they never throw.

const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isPow2 = (v) => isInt(v) && v > 0 && (v & (v - 1)) === 0;
const log2 = (v) => Math.round(Math.log2(v));
const bin = (v, bits) => (v >>> 0).toString(2).padStart(bits, '0').slice(-bits);

function markLastDone(steps) {
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

function parseAddress(a) {
  if (isInt(a) && a >= 0) return a;
  if (typeof a === 'string' && /^\s*(0x[0-9a-f]+|\d+)\s*$/i.test(a)) return Number(a.trim());
  return null;
}

// ============================================================================
// 1. CACHE MAPPING
// ============================================================================

/**
 * cacheSim({ addresses: (number|string)[], blocks: pow2, blockSize: pow2 (bytes/words per block),
 *   ways: 1 (direct) | pow2 | 'full', addressBits?: number (default 16) })
 * -> [{ address, binary, tag, index, offset, tagBits, indexBits, offsetBits, hit, evicted,
 *       sets: [{ index, lines: ({tag, block}|null)[] }] (lines ordered LRU -> MRU), hits, misses, note, done }] | { error }
 */
export function cacheSim(cfg) {
  if (!cfg || typeof cfg !== 'object') return { error: 'Cache config must be an object.' };
  const { addresses, blocks, blockSize, ways } = cfg;
  const addressBits = cfg.addressBits ?? 16;
  if (!Array.isArray(addresses) || addresses.length === 0) return { error: 'Provide at least one address.' };
  if (!isPow2(blocks) || blocks > 1024) return { error: 'Number of blocks must be a power of 2 (max 1024).' };
  if (!isPow2(blockSize) || blockSize > 1024) return { error: 'Block size must be a power of 2 (max 1024).' };
  if (!isInt(addressBits) || addressBits < 4 || addressBits > 32) return { error: 'Address bits must be an integer from 4 to 32.' };
  const assoc = ways === 'full' ? blocks : ways;
  if (!isPow2(assoc) || assoc > blocks) return { error: 'Ways must be 1, a power of 2 not above the block count, or "full".' };
  const sets = blocks / assoc;
  const offsetBits = log2(blockSize);
  const indexBits = log2(sets);
  const tagBits = addressBits - offsetBits - indexBits;
  if (tagBits < 0) return { error: 'Address is too narrow for this cache geometry.' };

  const parsed = [];
  for (const a of addresses) {
    const v = parseAddress(a);
    if (v === null) return { error: `Invalid address: ${String(a)}.` };
    if (v >= 2 ** addressBits) return { error: `Address ${v} does not fit in ${addressBits} bits.` };
    parsed.push(v);
  }

  const state = Array.from({ length: sets }, () => []); // each: [{tag, block}] LRU -> MRU
  const snapshot = () =>
    state.map((lines, index) => ({
      index,
      lines: Array.from({ length: assoc }, (_, k) => (lines[k] ? { ...lines[k] } : null)),
    }));
  const kind = assoc === 1 ? 'direct-mapped' : assoc === blocks ? 'fully associative' : `${assoc}-way set-associative`;
  let hits = 0;
  let misses = 0;
  const steps = [];
  for (const address of parsed) {
    const block = Math.floor(address / blockSize);
    const offset = address % blockSize;
    const index = block % sets;
    const tag = Math.floor(block / sets);
    const set = state[index];
    const pos = set.findIndex((l) => l.tag === tag);
    let hit = false;
    let evicted = null;
    let note;
    const where = sets === 1 ? 'the single set' : `set ${index}`;
    if (pos >= 0) {
      hit = true;
      hits++;
      set.push(set.splice(pos, 1)[0]);
      note = `Address ${address}: block ${block} -> ${where}, tag ${tag}. Tag found: HIT.`;
    } else {
      misses++;
      if (set.length >= assoc) {
        evicted = set.shift();
        note = `Address ${address}: block ${block} -> ${where}, tag ${tag}. Not present: MISS. ${assoc === 1 ? 'Replaces' : 'Evicts least-recently-used'} block ${evicted.block} (tag ${evicted.tag}).`;
      } else {
        note = `Address ${address}: block ${block} -> ${where}, tag ${tag}. Not present: MISS. Loaded into an empty line.`;
      }
      set.push({ tag, block });
    }
    steps.push({
      kind,
      address,
      binary: bin(address, addressBits),
      tag,
      index,
      offset,
      tagBits,
      indexBits,
      offsetBits,
      hit,
      evicted: evicted ? { ...evicted } : null,
      sets: snapshot(),
      hits,
      misses,
      note,
    });
  }
  return markLastDone(steps);
}

// ============================================================================
// 2. BOOTH'S MULTIPLICATION
// ============================================================================

/**
 * boothMultiply(multiplicand: int, multiplier: int, bits: 2..16)
 * -> [{ step, A, Q, Qm1 (bit strings/number), M, action, product?, note, done }] | { error }
 * First row is the initialisation; last row has A:Q = signed 2n-bit product (`product`).
 */
export function boothMultiply(multiplicand, multiplier, bits = 4) {
  if (!isInt(bits) || bits < 2 || bits > 16) return { error: 'Bit width must be an integer from 2 to 16.' };
  if (!isInt(multiplicand) || !isInt(multiplier)) return { error: 'Multiplicand and multiplier must be integers.' };
  const lo = -(2 ** (bits - 1));
  const hi = 2 ** (bits - 1) - 1;
  if (multiplicand < lo || multiplicand > hi || multiplier < lo || multiplier > hi) {
    return { error: `Both numbers must fit in ${bits}-bit two's complement (${lo} to ${hi}).` };
  }
  const mask = (1 << bits) - 1;
  const M = multiplicand & mask;
  let A = 0; // signed value, always within n-bit range between steps
  let Q = multiplier & mask;
  let Qm1 = 0;
  const steps = [
    { step: 0, A: bin(A, bits), Q: bin(Q, bits), Qm1, M: bin(M, bits), action: 'init',
      note: `Initialise: A = 0, Q = multiplier (${bin(Q, bits)}), Q-1 = 0, M = multiplicand (${bin(M, bits)}).` },
  ];
  for (let i = 1; i <= bits; i++) {
    const pair = `${Q & 1}${Qm1}`;
    let action = 'shift only';
    let verb = 'no add/subtract';
    let ext = A; // (n+1)-bit working value so -(-2^(n-1)) cannot overflow
    if (pair === '10') { ext = A - multiplicand; action = 'A = A - M'; verb = 'A = A - M'; }
    else if (pair === '01') { ext = A + multiplicand; action = 'A = A + M'; verb = 'A = A + M'; }
    const newQm1 = Q & 1;
    Q = ((Q >> 1) | ((ext & 1) << (bits - 1))) & mask;
    A = ext >> 1; // arithmetic shift right keeps the sign
    Qm1 = newQm1;
    steps.push({
      step: i, A: bin(A, bits), Q: bin(Q, bits), Qm1, M: bin(M, bits), action,
      note: `Q0,Q-1 = ${pair}: ${verb}, then arithmetic shift right of A,Q,Q-1.`,
    });
  }
  const raw = ((A & mask) << bits) | Q;
  const product = raw >= 2 ** (2 * bits - 1) ? raw - 2 ** (2 * bits) : raw;
  const last = steps[steps.length - 1];
  last.product = product;
  last.note += ` Result A:Q = ${last.A}${last.Q} = ${product}.`;
  return markLastDone(steps);
}

// ============================================================================
// 3. RESTORING DIVISION
// ============================================================================

/**
 * restoringDivide(dividend: int >= 0, divisor: int > 0, bits: 2..16)
 * -> [{ step, A, Q, M, action, restored?, quotient?, remainder?, note, done }] | { error }
 * Unsigned n-bit restoring division; last row carries quotient (in Q) and remainder (in A).
 */
export function restoringDivide(dividend, divisor, bits = 4) {
  if (!isInt(bits) || bits < 2 || bits > 16) return { error: 'Bit width must be an integer from 2 to 16.' };
  if (!isInt(dividend) || !isInt(divisor)) return { error: 'Dividend and divisor must be integers.' };
  if (divisor === 0) return { error: 'Divisor cannot be zero.' };
  if (dividend < 0 || divisor < 0) return { error: 'Restoring division here works on non-negative numbers.' };
  const max = 2 ** bits - 1;
  if (dividend > max || divisor > max) return { error: `Both numbers must fit in ${bits} unsigned bits (0 to ${max}).` };
  let A = 0;
  let Q = dividend;
  const M = divisor;
  const steps = [
    { step: 0, A: bin(A, bits + 1), Q: bin(Q, bits), M: bin(M, bits), action: 'init',
      note: `Initialise: A = 0, Q = dividend (${bin(Q, bits)}), M = divisor (${bin(M, bits)}).` },
  ];
  for (let i = 1; i <= bits; i++) {
    A = A * 2 + ((Q >> (bits - 1)) & 1);
    Q = (Q << 1) & max;
    const trial = A - M;
    let restored;
    let action;
    if (trial < 0) { restored = true; Q |= 0; action = 'A < 0: restore A, Q0 = 0'; }
    else { restored = false; A = trial; Q |= 1; action = 'A >= 0: keep A, Q0 = 1'; }
    steps.push({
      step: i, A: bin(A, bits + 1), Q: bin(Q, bits), M: bin(M, bits), action, restored,
      note: `Shift A,Q left, A = A - M gives ${trial}. ${trial < 0 ? `Negative, so restore A to ${A} and set Q0 = 0.` : 'Non-negative, so keep it and set Q0 = 1.'}`,
    });
  }
  const last = steps[steps.length - 1];
  last.quotient = Q;
  last.remainder = A;
  last.note += ` Quotient = ${Q}, remainder = ${A}.`;
  return markLastDone(steps);
}

// ============================================================================
// 4. 5-STAGE PIPELINE HAZARDS
// ============================================================================

const STAGES = ['IF', 'ID', 'EX', 'MEM', 'WB'];

/** parseInstruction(text) -> { text, op, dest: string|null, srcs: string[] } | { error } (MIPS-style: add/sub/and/or/slt, addi, lw, sw, beq/bne) */
export function parseInstruction(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'Instruction cannot be empty.' };
  const t = text.trim();
  const m = t.match(/^([a-z]+)\s+(.*)$/i);
  if (!m) return { error: `Cannot parse instruction: ${t}` };
  const op = m[1].toLowerCase();
  const args = m[2].split(',').map((s) => s.trim());
  const reg = (s) => (/^\$?[a-z]\w*$/i.test(s) ? s.replace('$', '').toLowerCase() : null);
  const isZero = (r) => r === 'r0' || r === 'zero' || r === '0';
  const clean = (list) => list.filter((r) => r && !isZero(r));
  const mem = (s) => { const x = s.match(/^-?\d*\(\s*\$?(\w+)\s*\)$/); return x ? x[1].toLowerCase() : null; };
  if (['add', 'sub', 'and', 'or', 'slt', 'xor', 'mul'].includes(op) && args.length === 3) {
    const [d, a, b] = args.map(reg);
    if (d && a && b) return { text: t, op, dest: isZero(d) ? null : d, srcs: clean([a, b]) };
  } else if (['addi', 'andi', 'ori', 'slti'].includes(op) && args.length === 3) {
    const [d, a] = [reg(args[0]), reg(args[1])];
    if (d && a && /^-?\d+$/.test(args[2])) return { text: t, op, dest: isZero(d) ? null : d, srcs: clean([a]) };
  } else if (op === 'lw' && args.length === 2) {
    const d = reg(args[0]); const b = mem(args[1]);
    if (d && b) return { text: t, op, dest: isZero(d) ? null : d, srcs: clean([b]) };
  } else if (op === 'sw' && args.length === 2) {
    const s = reg(args[0]); const b = mem(args[1]);
    if (s && b) return { text: t, op, dest: null, srcs: clean([s, b]) };
  } else if (['beq', 'bne'].includes(op) && args.length === 3) {
    const [a, b] = [reg(args[0]), reg(args[1])];
    if (a && b) return { text: t, op, dest: null, srcs: clean([a, b]) };
  }
  return { error: `Cannot parse instruction: ${t}` };
}

/**
 * pipelineSim({ instructions: string[], forwarding: boolean })
 * -> [{ cycle, occupancy: [{ index, instr, stage, stalled }], stallsSoFar, hazards, timeline, totalCycles, totalStalls, note, done }] | { error }
 * timeline[i] = { instr, cells: string[] (index = cycle-1; '' idle, stage name, or stage name repeated while stalled), stalls }.
 * hazards = [{ consumer, producer, reg, type: 'RAW', stalls }]. Register file writes in first half of WB, reads in second half of ID. Branches are not modelled (no control hazard).
 */
export function pipelineSim(cfg) {
  if (!cfg || !Array.isArray(cfg.instructions) || cfg.instructions.length === 0) return { error: 'Provide at least one instruction.' };
  if (cfg.instructions.length > 30) return { error: 'At most 30 instructions.' };
  const fwd = Boolean(cfg.forwarding);
  const ins = [];
  for (const t of cfg.instructions) {
    const p = parseInstruction(t);
    if (p.error) return { error: p.error };
    ins.push(p);
  }
  const rec = []; // per-instruction timing
  const hazards = [];
  for (let i = 0; i < ins.length; i++) {
    const fetchStart = i === 0 ? 1 : rec[i - 1].idStart;
    const idStart = Math.max(fetchStart + 1, i === 0 ? 0 : rec[i - 1].idEnd + 1);
    let ready = idStart;
    for (const reg of ins[i].srcs) {
      let j = i - 1;
      while (j >= 0 && ins[j].dest !== reg) j--;
      if (j < 0) continue;
      const p = rec[j];
      // Without forwarding: ID may share the producer's WB cycle. With forwarding: only a load-use costs a bubble.
      const need = fwd ? (ins[j].op === 'lw' ? p.idEnd + 2 : 0) : p.idEnd + 3;
      if (need > idStart) hazards.push({ consumer: i, producer: j, reg, type: 'RAW', stalls: Math.max(0, need - idStart) });
      ready = Math.max(ready, need);
    }
    rec.push({ fetchStart, idStart, idEnd: ready });
  }
  const timeline = ins.map((x, i) => {
    const r = rec[i];
    const cells = [];
    const set = (c, v) => { cells[c - 1] = v; };
    for (let c = r.fetchStart; c < r.idStart; c++) set(c, 'IF');
    for (let c = r.idStart; c <= r.idEnd; c++) set(c, 'ID');
    set(r.idEnd + 1, 'EX'); set(r.idEnd + 2, 'MEM'); set(r.idEnd + 3, 'WB');
    for (let c = 0; c < cells.length; c++) if (!cells[c]) cells[c] = '';
    return { instr: x.text, cells, stalls: r.idEnd - r.idStart };
  });
  const totalCycles = rec[rec.length - 1].idEnd + 3;
  const totalStalls = timeline.reduce((s, t) => s + t.stalls, 0);
  const steps = [];
  for (let cycle = 1; cycle <= totalCycles; cycle++) {
    const occupancy = [];
    const notes = [];
    timeline.forEach((t, index) => {
      const stage = t.cells[cycle - 1];
      if (!stage) return;
      const stalled = (stage === 'ID' && cycle < rec[index].idEnd) || (stage === 'IF' && rec[index].idStart - rec[index].fetchStart > 1);
      occupancy.push({ index, instr: t.instr, stage, stalled });
      if (stage === 'ID' && cycle < rec[index].idEnd) {
        const h = hazards.find((x) => x.consumer === index);
        notes.push(`${t.instr} waits in ID${h ? ` (RAW on ${h.reg} from "${ins[h.producer].text}")` : ''}.`);
      }
    });
    const stallsSoFar = timeline.reduce((s, t, i) => s + Math.max(0, Math.min(cycle, rec[i].idEnd) - rec[i].idStart), 0);
    steps.push({
      cycle, occupancy, stallsSoFar, hazards, timeline, totalCycles, totalStalls,
      note: `Cycle ${cycle}: ${occupancy.map((o) => `${o.stage}${o.stalled ? '*' : ''}:${o.instr}`).join(' | ')}.${notes.length ? ' ' + notes.join(' ') : ''}`,
    });
  }
  return markLastDone(steps);
}

export const PIPELINE_STAGES = STAGES;
