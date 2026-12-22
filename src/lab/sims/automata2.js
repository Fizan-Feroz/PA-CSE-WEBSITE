// Pure step-by-step Automata & Formal Languages engines, part 2 (VTU BCS503).
// Nothing here mutates its input. Stepwise functions return
// [{ ...state, note: 'plain-English explanation', done: boolean }];
// bad input returns { error: 'text' } instead of throwing.
//
// Shared shapes:
//   NFA = { states: string[], alphabet: string[], start: string, accept: string[],
//           delta: { [state]: { [symbolOrEPS]: string[] } } }   (EPS = 'ε')
//   DFA = { states, alphabet, start, accept, delta: { [state]: { [symbol]: string } } }

export const EPS = 'ε';

const fail = (error) => ({ error });
const isEps = (s) => s === EPS || s === '' || s === 'eps';
const sortSet = (arr, order) => [...new Set(arr)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
const setName = (set) => (set.length ? `{${set.join(',')}}` : '∅');

function checkNfa(nfa) {
  if (!nfa || typeof nfa !== 'object') return 'NFA must be an object.';
  const { states, alphabet, start, accept, delta } = nfa;
  if (!Array.isArray(states) || !states.length) return 'NFA needs a non-empty states array.';
  if (!Array.isArray(alphabet) || !alphabet.length) return 'NFA needs a non-empty alphabet array.';
  if (!states.includes(start)) return `Start state "${start}" is not in states.`;
  if (!Array.isArray(accept) || accept.some((s) => !states.includes(s))) return 'Accept states must all be in states.';
  if (!delta || typeof delta !== 'object') return 'NFA needs a delta object.';
  for (const [q, row] of Object.entries(delta)) {
    if (!states.includes(q)) return `delta mentions unknown state "${q}".`;
    for (const [sym, targets] of Object.entries(row || {})) {
      if (!isEps(sym) && !alphabet.includes(sym)) return `delta uses symbol "${sym}" outside the alphabet.`;
      if (!Array.isArray(targets) || targets.some((t) => !states.includes(t))) return `delta[${q}][${sym}] must list known states.`;
    }
  }
  return null;
}

function targetsOf(nfa, q, sym) {
  const row = (nfa.delta && nfa.delta[q]) || {};
  const out = [];
  for (const [k, v] of Object.entries(row)) {
    if (sym === EPS ? isEps(k) : k === sym) out.push(...v);
  }
  return out;
}

function closure(nfa, set) {
  const seen = new Set(set);
  const stack = [...set];
  while (stack.length) {
    const q = stack.pop();
    for (const t of targetsOf(nfa, q, EPS)) {
      if (!seen.has(t)) { seen.add(t); stack.push(t); }
    }
  }
  return sortSet([...seen], nfa.states);
}

/** nfaAccepts(nfa: NFA, input: string) -> boolean | {error}. Helper: simulates the NFA (with ε-moves). */
export function nfaAccepts(nfa, input) {
  const err = checkNfa(nfa);
  if (err) return fail(err);
  let cur = closure(nfa, [nfa.start]);
  for (const ch of String(input ?? '')) {
    if (!nfa.alphabet.includes(ch)) return false;
    cur = closure(nfa, cur.flatMap((q) => targetsOf(nfa, q, ch)));
  }
  return cur.some((q) => nfa.accept.includes(q));
}

// ---------------------------------------------------------------- NFA -> DFA

function dfaLabel(i) {
  return i < 26 ? String.fromCharCode(65 + i) : `S${i}`;
}

/**
 * nfaToDfa(nfa: NFA) -> steps [{ dfaStates:[{name,set,accepting}], table:{name:{sym:name}}, current, symbol,
 *   target, note, done }]; the last step also has `dfa: DFA` (∅ dead state included if reached).
 */
export function nfaToDfa(nfa) {
  const err = checkNfa(nfa);
  if (err) return fail(err);
  const sets = []; // {name,set}
  const key = (set) => set.join('\u0001');
  const byKey = new Map();
  const table = {};
  const snapshot = () => ({
    dfaStates: sets.map((s) => ({ name: s.name, set: [...s.set], accepting: s.set.some((q) => nfa.accept.includes(q)) })),
    table: JSON.parse(JSON.stringify(table))
  });
  const steps = [];
  const add = (set) => {
    const k = key(set);
    if (byKey.has(k)) return byKey.get(k);
    const entry = { name: set.length ? dfaLabel(sets.filter((s) => s.set.length).length) : '∅', set };
    sets.push(entry);
    byKey.set(k, entry);
    return entry;
  };
  const startSet = closure(nfa, [nfa.start]);
  const startEntry = add(startSet);
  steps.push({
    ...snapshot(), current: startEntry.name, symbol: null, target: null,
    note: `Start state of the DFA is the ε-closure of ${nfa.start} = ${setName(startSet)}, named ${startEntry.name}.`
  });
  for (let i = 0; i < sets.length; i++) {
    const cur = sets[i];
    table[cur.name] = {};
    for (const a of nfa.alphabet) {
      const moved = sortSet(cur.set.flatMap((q) => targetsOf(nfa, q, a)), nfa.states);
      const next = closure(nfa, moved);
      const isNew = !byKey.has(key(next));
      const tgt = add(next);
      table[cur.name][a] = tgt.name;
      steps.push({
        ...snapshot(), current: cur.name, symbol: a, target: tgt.name,
        note: `δ(${setName(cur.set)}, ${a}): move gives ${setName(moved)}, ε-closure ${setName(next)} = ${tgt.name}${isNew ? ' (new DFA state)' : ' (already known)'}.`
      });
    }
  }
  const dfa = {
    states: sets.map((s) => s.name),
    alphabet: [...nfa.alphabet],
    start: startEntry.name,
    accept: sets.filter((s) => s.set.some((q) => nfa.accept.includes(q))).map((s) => s.name),
    delta: JSON.parse(JSON.stringify(table))
  };
  steps.push({ ...snapshot(), current: null, symbol: null, target: null, dfa,
    note: `No new subsets appear. The DFA has ${dfa.states.length} state(s); accepting: ${dfa.accept.join(', ') || 'none'} (any subset containing an NFA accept state).` });
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

// ------------------------------------------------------------- DFA minimise

function checkDfa(dfa) {
  if (!dfa || typeof dfa !== 'object') return 'DFA must be an object.';
  const { states, alphabet, start, accept, delta } = dfa;
  if (!Array.isArray(states) || !states.length) return 'DFA needs a non-empty states array.';
  if (!Array.isArray(alphabet) || !alphabet.length) return 'DFA needs a non-empty alphabet array.';
  if (!states.includes(start)) return `Start state "${start}" is not in states.`;
  if (!Array.isArray(accept) || accept.some((s) => !states.includes(s))) return 'Accept states must all be in states.';
  for (const q of states) {
    for (const a of alphabet) {
      const t = delta && delta[q] && delta[q][a];
      if (!states.includes(t)) return `DFA must be complete: δ(${q}, ${a}) is missing or unknown.`;
    }
  }
  return null;
}

/**
 * minimizeDfa(dfa: DFA) -> steps [{ pairs:[[p,q,marked,reason]], marked:[[p,q]], round, groups, note, done }];
 * table-filling algorithm. Last step has `groups` (equivalence classes) and `dfa: DFA` (minimal, states named like "a,e").
 */
export function minimizeDfa(dfa) {
  const err = checkDfa(dfa);
  if (err) return fail(err);
  // 1. drop unreachable states
  const reach = new Set([dfa.start]);
  const queue = [dfa.start];
  while (queue.length) {
    const q = queue.shift();
    for (const a of dfa.alphabet) {
      const t = dfa.delta[q][a];
      if (!reach.has(t)) { reach.add(t); queue.push(t); }
    }
  }
  const states = dfa.states.filter((q) => reach.has(q));
  const removed = dfa.states.filter((q) => !reach.has(q));
  const acc = (q) => dfa.accept.includes(q);
  const pairs = [];
  for (let i = 0; i < states.length; i++) for (let j = i + 1; j < states.length; j++) pairs.push([states[i], states[j]]);
  const marked = new Map(); // "p|q" -> reason
  const pk = (p, q) => (states.indexOf(p) < states.indexOf(q) ? `${p}|${q}` : `${q}|${p}`);
  const snap = (round, note) => ({
    round,
    pairs: pairs.map(([p, q]) => ({ p, q, marked: marked.has(pk(p, q)), reason: marked.get(pk(p, q)) || null })),
    marked: pairs.filter(([p, q]) => marked.has(pk(p, q))).map(([p, q]) => [p, q]),
    removed: [...removed],
    note
  });
  const steps = [];
  steps.push(snap(0, removed.length
    ? `Unreachable state(s) ${removed.join(', ')} removed first. Table has ${pairs.length} pair(s) to compare.`
    : `All states are reachable. Table has ${pairs.length} pair(s) to compare.`));
  for (const [p, q] of pairs) if (acc(p) !== acc(q)) marked.set(pk(p, q), 'one accepting, one not (distinguished by ε)');
  steps.push(snap(1, `Round 1: mark every pair where exactly one state is accepting (${marked.size} marked).`));
  let round = 1;
  for (;;) {
    const newly = [];
    for (const [p, q] of pairs) {
      if (marked.has(pk(p, q))) continue;
      for (const a of dfa.alphabet) {
        const x = dfa.delta[p][a];
        const y = dfa.delta[q][a];
        if (x !== y && marked.has(pk(x, y))) { newly.push([p, q, `on ${a} goes to marked pair (${x}, ${y})`]); break; }
      }
    }
    if (!newly.length) break;
    round++;
    for (const [p, q, why] of newly) marked.set(pk(p, q), why);
    steps.push(snap(round, `Round ${round}: marked ${newly.map(([p, q]) => `(${p},${q})`).join(' ')} because their successors are already distinguishable.`));
  }
  // groups = unmarked pairs are equivalent
  const groups = [];
  for (const q of states) {
    const g = groups.find((grp) => !marked.has(pk(grp[0], q)));
    if (g) g.push(q); else groups.push([q]);
  }
  const nameOf = (q) => groups.find((g) => g.includes(q)).join(',');
  const min = {
    states: groups.map((g) => g.join(',')),
    alphabet: [...dfa.alphabet],
    start: nameOf(dfa.start),
    accept: groups.filter((g) => acc(g[0])).map((g) => g.join(',')),
    delta: {}
  };
  for (const g of groups) {
    min.delta[g.join(',')] = {};
    for (const a of dfa.alphabet) min.delta[g.join(',')][a] = nameOf(dfa.delta[g[0]][a]);
  }
  steps.push({ ...snap(round, `No more pairs can be marked. Unmarked pairs are equivalent, giving ${groups.length} class(es): ${groups.map((g) => `{${g.join(',')}}`).join(' ')}.`), groups, dfa: min });
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

// --------------------------------------------------------- regex -> NFA

function regexToPostfix(re) {
  const prec = { '|': 1, '.': 2 };
  const out = [];
  const ops = [];
  let prev = null; // 'operand' | 'open' | 'op' | null
  const pushOp = (op) => {
    while (ops.length && ops[ops.length - 1] !== '(' && prec[ops[ops.length - 1]] >= prec[op]) out.push(ops.pop());
    ops.push(op);
  };
  for (const ch of re) {
    if (ch === '(') {
      if (prev === 'operand') pushOp('.');
      ops.push('('); prev = 'open';
    } else if (ch === ')') {
      if (prev === 'open' || prev === 'op' || prev === null) return fail('Regex has an empty group or a missing operand before ")".');
      while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
      if (!ops.length) return fail('Regex has an unmatched ")".');
      ops.pop(); prev = 'operand';
    } else if (ch === '|') {
      if (prev !== 'operand') return fail('Regex "|" needs an operand on its left.');
      pushOp('|'); prev = 'op';
    } else if (ch === '*' || ch === '+' || ch === '?') {
      if (prev !== 'operand') return fail(`Regex "${ch}" has nothing to repeat.`);
      out.push(ch);
    } else {
      if (prev === 'operand') pushOp('.');
      out.push(ch === 'ε' ? { eps: true } : { lit: ch }); prev = 'operand';
    }
  }
  if (prev === 'op') return fail('Regex ends with a dangling "|".');
  while (ops.length) {
    const o = ops.pop();
    if (o === '(') return fail('Regex has an unmatched "(".');
    out.push(o);
  }
  return out;
}

/**
 * regexToNfa(regex: string) -> steps [{ token, fragments, nfa?, note, done }]; Thompson construction over
 * | (union) * + ? and implicit concatenation, ε is the letter ε. Last step has `nfa: NFA` (states q0..qn).
 */
export function regexToNfa(regex) {
  if (typeof regex !== 'string' || !regex.length) return fail('Enter a non-empty regular expression.');
  const post = regexToPostfix(regex);
  if (post.error) return post;
  let n = 0;
  const trans = []; // [from, sym, to]
  const alphabet = new Set();
  const fresh = () => `q${n++}`;
  const stack = [];
  const steps = [];
  const view = (f) => `[${f.start}→${f.end}]`;
  for (const tok of post) {
    let note;
    if (typeof tok === 'object') {
      const s = fresh(); const e = fresh();
      if (tok.eps) { trans.push([s, EPS, e]); note = `ε: ${s} -ε-> ${e}.`; }
      else { trans.push([s, tok.lit, e]); alphabet.add(tok.lit); note = `Symbol ${tok.lit}: ${s} -${tok.lit}-> ${e}.`; }
      stack.push({ start: s, end: e });
    } else if (tok === '.') {
      const b = stack.pop(); const a = stack.pop();
      trans.push([a.end, EPS, b.start]);
      stack.push({ start: a.start, end: b.end });
      note = `Concatenate: ${a.end} -ε-> ${b.start}.`;
    } else if (tok === '|') {
      const b = stack.pop(); const a = stack.pop();
      const s = fresh(); const e = fresh();
      trans.push([s, EPS, a.start], [s, EPS, b.start], [a.end, EPS, e], [b.end, EPS, e]);
      stack.push({ start: s, end: e });
      note = `Union: new start ${s} branches by ε to ${a.start} and ${b.start}; both ends go by ε to new accept ${e}.`;
    } else {
      const a = stack.pop();
      const s = fresh(); const e = fresh();
      trans.push([s, EPS, a.start], [a.end, EPS, e]);
      if (tok === '*' || tok === '?') trans.push([s, EPS, e]);
      if (tok === '*' || tok === '+') trans.push([a.end, EPS, a.start]);
      stack.push({ start: s, end: e });
      note = tok === '*' ? `Star: new ${s}/${e} with ε loop back and ε skip.`
        : tok === '+' ? `Plus: new ${s}/${e} with ε loop back (at least one pass).`
          : `Optional: new ${s}/${e} with an ε skip.`;
    }
    steps.push({ token: typeof tok === 'object' ? (tok.eps ? EPS : tok.lit) : tok, fragments: stack.map(view), transitions: trans.map(([f, s, t]) => ({ from: f, symbol: s, to: t })), note });
  }
  const frag = stack[0];
  const states = Array.from({ length: n }, (_, i) => `q${i}`);
  const delta = {};
  for (const [f, s, t] of trans) {
    delta[f] = delta[f] || {};
    delta[f][s] = [...(delta[f][s] || []), t];
  }
  const nfa = { states, alphabet: [...alphabet].sort(), start: frag.start, accept: [frag.end], delta };
  steps.push({ token: null, fragments: [view(frag)], transitions: trans.map(([f, s, t]) => ({ from: f, symbol: s, to: t })), nfa,
    note: `Done: NFA with ${n} states, start ${frag.start}, accept ${frag.end}.` });
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

// ------------------------------------------------------------------- PDA

/**
 * runPda(pda, input: string, opts?: {maxConfigs}) -> steps [{ state, pos, remaining, stack, rule, accepted, note, done }]
 * pda = { states, start, startStack:'Z', accept:[], mode:'final'|'empty',
 *   transitions:[{ from, read:'a'|'' , pop:'A'|'' , to, push:'AZ'|'' }] } (stack string: top is the FIRST char; '' = ε).
 * Searches all nondeterministic choices (breadth-first) and returns the trace of the shortest accepting run, else a
 * rejection trace of the furthest-reaching run.
 */
export function runPda(pda, input, opts = {}) {
  if (!pda || typeof pda !== 'object') return fail('PDA must be an object.');
  const { states, start, accept = [], transitions, mode = 'final' } = pda;
  const startStack = pda.startStack ?? 'Z';
  if (!Array.isArray(states) || !states.includes(start)) return fail('PDA needs states including its start state.');
  if (!Array.isArray(transitions)) return fail('PDA needs a transitions array.');
  if (mode !== 'final' && mode !== 'empty') return fail('PDA mode must be "final" or "empty".');
  if (accept.some((s) => !states.includes(s))) return fail('PDA accept states must be in states.');
  for (const t of transitions) {
    if (!states.includes(t.from) || !states.includes(t.to)) return fail(`Transition ${JSON.stringify(t)} uses an unknown state.`);
    if ((t.read ?? '').length > 1 || (t.pop ?? '').length > 1) return fail('Transition read/pop must be at most one symbol.');
  }
  const str = String(input ?? '');
  const max = opts.maxConfigs ?? 20000;
  const isAcc = (c) => (mode === 'final' ? accept.includes(c.state) && c.pos === str.length : c.pos === str.length && c.stack === '');
  const root = { state: start, pos: 0, stack: startStack, rule: null, parent: null };
  const seen = new Set([`${start}|0|${startStack}`]);
  const queue = [root];
  let found = null;
  let best = root;
  let explored = 0;
  while (queue.length && explored < max) {
    const c = queue.shift();
    explored++;
    if (c.pos > best.pos || (c.pos === best.pos && explored === 1)) best = c;
    if (isAcc(c)) { found = c; break; }
    for (const t of transitions) {
      if (t.from !== c.state) continue;
      const rd = t.read ?? '';
      const pp = t.pop ?? '';
      if (rd && str[c.pos] !== rd) continue;
      if (pp && c.stack[0] !== pp) continue;
      const next = { state: t.to, pos: c.pos + (rd ? 1 : 0), stack: (t.push ?? '') + c.stack.slice(pp ? 1 : 0), rule: t, parent: c };
      if (next.stack.length > str.length + 12) continue; // runaway-stack guard for ε-push loops
      const k = `${next.state}|${next.pos}|${next.stack}`;
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push(next);
    }
  }
  const finalNode = found || best;
  const path = [];
  for (let c = finalNode; c; c = c.parent) path.unshift(c);
  const fmt = (t) => `δ(${t.from}, ${t.read || EPS}, ${t.pop || EPS}) → (${t.to}, ${t.push || EPS})`;
  const steps = path.map((c, i) => ({
    state: c.state, pos: c.pos, remaining: str.slice(c.pos), stack: c.stack.split(''), rule: c.rule ? fmt(c.rule) : null,
    accepted: false,
    note: i === 0 ? `Start in ${c.state} with stack ${c.stack} (top first) and input "${str}".`
      : `Apply ${fmt(c.rule)}: now in ${c.state}, stack ${c.stack || EPS}, unread "${str.slice(c.pos)}".`
  }));
  const last = steps[steps.length - 1];
  last.accepted = Boolean(found);
  last.note += found
    ? ` Input consumed and ${mode === 'final' ? `${last.state} is an accepting state` : 'stack is empty'}: ACCEPTED.`
    : explored >= max ? ' Search limit reached: REJECTED (no accepting run found).' : ' No run reaches acceptance: REJECTED.';
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

// ----------------------------------------------------------- Turing machine

/** TM_PRESETS: { anbn, binaryIncrement } machines usable with runTm. */
export const TM_PRESETS = {
  anbn: {
    name: 'a^n b^n', blank: '_', start: 'q0', accept: ['qa'],
    transitions: [
      { from: 'q0', read: 'a', to: 'q1', write: 'X', move: 'R' },
      { from: 'q0', read: 'Y', to: 'q3', write: 'Y', move: 'R' },
      { from: 'q0', read: '_', to: 'qa', write: '_', move: 'R' },
      { from: 'q1', read: 'a', to: 'q1', write: 'a', move: 'R' },
      { from: 'q1', read: 'Y', to: 'q1', write: 'Y', move: 'R' },
      { from: 'q1', read: 'b', to: 'q2', write: 'Y', move: 'L' },
      { from: 'q2', read: 'a', to: 'q2', write: 'a', move: 'L' },
      { from: 'q2', read: 'Y', to: 'q2', write: 'Y', move: 'L' },
      { from: 'q2', read: 'X', to: 'q0', write: 'X', move: 'R' },
      { from: 'q3', read: 'Y', to: 'q3', write: 'Y', move: 'R' },
      { from: 'q3', read: '_', to: 'qa', write: '_', move: 'R' }
    ]
  },
  binaryIncrement: {
    name: 'binary increment', blank: '_', start: 'q0', accept: ['qa'],
    transitions: [
      { from: 'q0', read: '0', to: 'q0', write: '0', move: 'R' },
      { from: 'q0', read: '1', to: 'q0', write: '1', move: 'R' },
      { from: 'q0', read: '_', to: 'q1', write: '_', move: 'L' },
      { from: 'q1', read: '1', to: 'q1', write: '0', move: 'L' },
      { from: 'q1', read: '0', to: 'qa', write: '1', move: 'S' },
      { from: 'q1', read: '_', to: 'qa', write: '1', move: 'S' }
    ]
  }
};

/**
 * runTm(machine | 'anbn' | 'binaryIncrement', input: string, maxSteps = 500) -> steps
 * [{ state, tape:string[], head, rule, halted, accepted, note, done }]. machine = { blank, start, accept:[],
 * transitions:[{from, read, to, write, move:'L'|'R'|'S'}] }; no matching transition = halt and reject.
 */
export function runTm(machine, input, maxSteps = 500) {
  const m = typeof machine === 'string' ? TM_PRESETS[machine] : machine;
  if (!m) return fail('Unknown Turing machine preset.');
  if (!Array.isArray(m.transitions) || !m.start) return fail('Turing machine needs start and transitions.');
  const blank = m.blank ?? '_';
  const str = String(input ?? '');
  if ([...str].includes(blank)) return fail(`Input must not contain the blank symbol "${blank}".`);
  if (m.transitions.some((t) => !['L', 'R', 'S'].includes(t.move))) return fail('Moves must be L, R or S.');
  let tape = str ? [...str] : [blank];
  let head = 0;
  let state = m.start;
  const steps = [];
  const push = (rule, halted, accepted, note) =>
    steps.push({ state, tape: [...tape], head, rule: rule ? `δ(${rule.from}, ${rule.read}) = (${rule.to}, ${rule.write}, ${rule.move})` : null, halted, accepted, note });
  push(null, false, false, `Start in ${state} with the head on the first cell.`);
  for (let i = 0; i < maxSteps; i++) {
    if (m.accept.includes(state)) { steps[steps.length - 1].halted = true; steps[steps.length - 1].accepted = true; steps[steps.length - 1].note += ' Accept state reached: ACCEPTED.'; break; }
    const sym = tape[head];
    const t = m.transitions.find((x) => x.from === state && x.read === sym);
    if (!t) { steps[steps.length - 1].halted = true; steps[steps.length - 1].note += ` No move for (${state}, ${sym}): HALT and REJECT.`; break; }
    tape[head] = t.write;
    state = t.to;
    if (t.move === 'R') head++;
    else if (t.move === 'L') head--;
    if (head < 0) { tape = [blank, ...tape]; head = 0; }
    if (head >= tape.length) tape.push(blank);
    push(t, false, false, `Read ${sym} in ${t.from}: write ${t.write}, move ${t.move}, go to ${t.to}.`);
    if (i === maxSteps - 1) { steps[steps.length - 1].halted = true; steps[steps.length - 1].note += ' Step limit reached: stopped (possible infinite loop).'; }
  }
  if (!steps[steps.length - 1].halted && m.accept.includes(state)) {
    steps[steps.length - 1].halted = true; steps[steps.length - 1].accepted = true; steps[steps.length - 1].note += ' Accept state reached: ACCEPTED.';
  }
  return steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
}

/** tapeText(step) -> trimmed tape string without surrounding blanks (helper for display/tests). */
export function tapeText(step, blank = '_') {
  return step.tape.join('').replace(new RegExp(`^${blank}+|${blank}+$`, 'g'), '');
}

// --------------------------------------------------------------------- CFG

/** parseGrammar(text: string) -> { start, rules:{S:['aSb','']} } | {error}. Lines "S -> aSb | ε"; uppercase letters are variables. */
export function parseGrammar(text) {
  if (typeof text !== 'string' || !text.trim()) return fail('Enter at least one production.');
  const rules = {};
  let start = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([A-Z])\s*(?:->|→)\s*(.*)$/);
    if (!m) return fail(`Bad production "${line}". Use the form S -> aSb | ε.`);
    start = start || m[1];
    const alts = m[2].split('|').map((s) => s.replace(/\s+/g, '')).map((s) => (s === EPS || s === 'eps' ? '' : s));
    rules[m[1]] = [...(rules[m[1]] || []), ...alts];
  }
  return { start, rules };
}

/**
 * cfgDerive(grammar: {start, rules}|string, target: string, mode='leftmost'|'rightmost', opts?: {maxNodes})
 * -> steps [{ form, rule, pos, note, done }]; first step is the start symbol, the last has `tree`
 * ({ symbol, children[] }) and `derived: true`. If the string is not derivable (within the search bound) returns {error}.
 */
export function cfgDerive(grammar, target, mode = 'leftmost', opts = {}) {
  const g = typeof grammar === 'string' ? parseGrammar(grammar) : grammar;
  if (!g || g.error) return g || fail('Grammar missing.');
  if (!g.start || !g.rules || !g.rules[g.start]) return fail('Grammar needs a start symbol with productions.');
  if (mode !== 'leftmost' && mode !== 'rightmost') return fail('Mode must be "leftmost" or "rightmost".');
  const str = String(target ?? '');
  const isVar = (c) => /[A-Z]/.test(c);
  const maxNodes = opts.maxNodes ?? 60000;
  const maxLen = str.length * 2 + 8;
  const left = mode === 'leftmost';
  const start = { form: g.start, parent: null, rule: null, pos: -1 };
  const seen = new Set([g.start]);
  const queue = [start];
  let goal = null;
  let visited = 0;
  while (queue.length && visited < maxNodes) {
    const node = queue.shift();
    visited++;
    if (node.form === str) { goal = node; break; }
    const chars = [...node.form];
    const pos = left ? chars.findIndex(isVar) : chars.map(isVar).lastIndexOf(true);
    if (pos < 0) continue;
    for (const alt of g.rules[chars[pos]] || []) {
      const form = chars.slice(0, pos).join('') + alt + chars.slice(pos + 1).join('');
      if (seen.has(form) || form.length > maxLen) continue;
      const terms = [...form].filter((c) => !isVar(c));
      if (terms.length > str.length) continue;
      // fixed terminal edge must match the target (prefix for leftmost, suffix for rightmost)
      const edge = [];
      if (left) for (const c of form) { if (isVar(c)) break; edge.push(c); } else for (const c of [...form].reverse()) { if (isVar(c)) break; edge.unshift(c); }
      const e = edge.join('');
      if (left ? !str.startsWith(e) : !str.endsWith(e)) continue;
      seen.add(form);
      queue.push({ form, parent: node, rule: `${chars[pos]} → ${alt || EPS}`, lhs: chars[pos], alt, pos });
    }
  }
  if (!goal) return fail(`"${str}" could not be derived from ${g.start} (not in the language, or search limit reached).`);
  const path = [];
  for (let n = goal; n; n = n.parent) path.unshift(n);
  // build parse tree by replaying expansions over a leaf list parallel to the sentential form
  const root = { symbol: g.start, children: [] };
  let leaves = [root];
  const steps = path.map((n, i) => {
    if (i > 0) {
      const kids = n.alt ? [...n.alt].map((c) => ({ symbol: c, children: [] })) : [{ symbol: EPS, children: [] }];
      const target = leaves[n.pos];
      target.children = kids;
      leaves = [...leaves.slice(0, n.pos), ...(n.alt ? kids : []), ...leaves.slice(n.pos + 1)];
    }
    return {
      form: n.form || EPS, rule: n.rule, pos: n.pos,
      note: i === 0 ? `Start with the start symbol ${g.start}.`
        : `Expand the ${left ? 'leftmost' : 'rightmost'} variable ${n.lhs} using ${n.rule}: ${n.form || EPS}.`
    };
  });
  const out = steps.map((s, i) => ({ ...s, done: i === steps.length - 1 }));
  const last = out[out.length - 1];
  last.derived = true;
  last.tree = JSON.parse(JSON.stringify(root));
  last.note += ` Derivation complete: ${str || EPS} is in the language.`;
  return out;
}

/** treeYield(tree) -> string of leaf symbols left to right (ε omitted). Helper to check a parse tree. */
export function treeYield(tree) {
  if (!tree.children.length) return tree.symbol === EPS ? '' : tree.symbol;
  return tree.children.map(treeYield).join('');
}
