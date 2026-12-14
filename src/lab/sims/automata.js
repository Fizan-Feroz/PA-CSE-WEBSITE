function compareIds(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

const EPSILON_KEYS = new Set(['', 'ε', 'eps', 'epsilon']);

function isEpsilonSymbol(sym) {
  if (sym === null || sym === undefined) return true;
  return EPSILON_KEYS.has(String(sym).trim().toLowerCase()) || String(sym).trim() === 'ε';
}

function toTargetList(raw) {
  if (raw === null || raw === undefined) return [];
  if (raw instanceof Set || Array.isArray(raw)) {
    return [...raw].map(String).filter((s) => s.length > 0);
  }
  const str = String(raw).trim();
  return str.length > 0 ? [str] : [];
}

function parseAutomaton(spec) {
  if (!spec || typeof spec !== 'object') {
    throw new Error('Automaton definition is required');
  }
  const startRaw = spec.start ?? spec.initial ?? spec.startState;
  if (startRaw === undefined || startRaw === null || String(startRaw).trim() === '') {
    throw new Error('Automaton must define a start state');
  }
  const start = String(startRaw).trim();

  const acceptRaw = spec.accept ?? spec.accepting ?? spec.finals ?? spec.acceptStates ?? [];
  const acceptSet = new Set([...acceptRaw].map((s) => String(s).trim()).filter(Boolean));

  const deltaMap = new Map();
  const epsMap = new Map();

  function addEdge(from, symbol, to) {
    if (!from || !to) return;
    if (isEpsilonSymbol(symbol)) {
      if (!epsMap.has(from)) epsMap.set(from, new Set());
      epsMap.get(from).add(to);
    } else {
      const key = String(symbol);
      if (!deltaMap.has(from)) deltaMap.set(from, new Map());
      const symMap = deltaMap.get(from);
      if (!symMap.has(key)) symMap.set(key, new Set());
      symMap.get(key).add(to);
    }
  }

  const rawTransitions = spec.transitions ?? {};
  if (Array.isArray(rawTransitions)) {
    for (const row of rawTransitions) {
      if (!row) continue;
      const from = String(row.from ?? row.state ?? row.source ?? '').trim();
      const sym = row.symbol ?? row.input ?? row.char ?? '';
      const targets = toTargetList(row.to ?? row.next ?? row.target);
      for (const to of targets) addEdge(from, sym, to);
    }
  } else {
    for (const [fromRaw, bySym] of Object.entries(rawTransitions)) {
      const from = String(fromRaw).trim();
      if (!bySym || typeof bySym !== 'object') continue;
      for (const [sym, rawTargets] of Object.entries(bySym)) {
        for (const to of toTargetList(rawTargets)) {
          addEdge(from, sym, to);
        }
      }
    }
  }

  return { start, acceptSet, deltaMap, epsMap };
}

function epsilonClosure(seedStates, epsMap) {
  const closure = new Set(seedStates);
  const queue = [...seedStates];
  const epsEdges = [];

  while (queue.length > 0) {
    const s = queue.shift();
    const targets = epsMap.get(s);
    if (!targets) continue;
    const sortedTargets = [...targets].sort(compareIds);
    for (const next of sortedTargets) {
      if (!closure.has(next)) {
        closure.add(next);
        queue.push(next);
        epsEdges.push({ from: s, symbol: 'ε', to: next });
      }
    }
  }

  return {
    states: [...closure].sort(compareIds),
    epsEdges
  };
}

function formatSet(list) {
  return list.length > 0 ? `{${list.join(', ')}}` : '∅';
}

export function simulate(dfaOrNfa, input = '') {
  const { start, acceptSet, deltaMap, epsMap } = parseAutomaton(dfaOrNfa);
  const tokens = Array.isArray(input) ? input.map(String) : Array.from(String(input ?? ''));
  const fullInput = tokens.join('');

  const init = epsilonClosure([start], epsMap);
  let activeStates = init.states;
  const steps = [];

  const initAccepting = activeStates.some((s) => acceptSet.has(s));
  steps.push({
    stepIndex: 0,
    inputIndex: -1,
    symbol: null,
    consumed: '',
    remaining: fullInput,
    previousStates: [start],
    moveStates: [start],
    activeStates,
    transitions: init.epsEdges,
    isAcceptingNow: initAccepting,
    done: tokens.length === 0,
    accepted: tokens.length === 0 ? initAccepting : null,
    note:
      init.epsEdges.length > 0
        ? `Start at ${start}; ε-closure -> ${formatSet(activeStates)}`
        : `Start at ${start}; active ${formatSet(activeStates)}`
  });

  for (let i = 0; i < tokens.length; i += 1) {
    const ch = tokens[i];
    const before = activeStates;
    const movedSet = new Set();
    const directEdges = [];

    for (const state of before) {
      const targets = deltaMap.get(state)?.get(ch);
      if (!targets) continue;
      for (const to of [...targets].sort(compareIds)) {
        movedSet.add(to);
        directEdges.push({ from: state, symbol: ch, to });
      }
    }

    const moveStates = [...movedSet].sort(compareIds);
    const closed = epsilonClosure(moveStates, epsMap);
    activeStates = closed.states;

    const isLast = i === tokens.length - 1;
    const isAcceptingNow = activeStates.some((s) => acceptSet.has(s));

    let note;
    if (moveStates.length === 0) {
      note = `Read '${ch}': no transition from ${formatSet(before)} -> ∅`;
    } else if (closed.epsEdges.length > 0) {
      note = `Read '${ch}': ${formatSet(before)} -> ${formatSet(moveStates)}; ε-closure -> ${formatSet(activeStates)}`;
    } else {
      note = `Read '${ch}': ${formatSet(before)} -> ${formatSet(activeStates)}`;
    }

    steps.push({
      stepIndex: i + 1,
      inputIndex: i,
      symbol: ch,
      consumed: tokens.slice(0, i + 1).join(''),
      remaining: tokens.slice(i + 1).join(''),
      previousStates: before,
      moveStates,
      activeStates,
      transitions: [...directEdges, ...closed.epsEdges],
      isAcceptingNow,
      done: isLast,
      accepted: isLast ? isAcceptingNow : null,
      note
    });
  }

  const accepted = activeStates.some((s) => acceptSet.has(s));
  return { steps, accepted };
}
