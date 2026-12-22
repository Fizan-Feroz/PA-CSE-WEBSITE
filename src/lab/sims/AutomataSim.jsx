import React, { useMemo, useState } from 'react';
import { useSimInput } from './simInputs.js';
import { Play, Plus, Trash2 } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { simulate } from './automata.js';

const BUTTON =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1 font-mono text-xs outline-none focus:bg-white';

const PRESETS = [
  {
    id: 'dfa-ab',
    label: "DFA: Ends with 'ab'",
    states: ['q0', 'q1', 'q2'],
    alphabet: ['a', 'b'],
    start: 'q0',
    accept: ['q2'],
    sampleInput: 'aab',
    samples: ['aab', 'ab', 'aba', 'bb'],
    table: {
      q0: { a: 'q1', b: 'q0', 'ε': '' },
      q1: { a: 'q1', b: 'q2', 'ε': '' },
      q2: { a: 'q1', b: 'q0', 'ε': '' }
    }
  },
  {
    id: 'nfa-01',
    label: "NFA: Contains '01'",
    states: ['q0', 'q1', 'q2'],
    alphabet: ['0', '1'],
    start: 'q0',
    accept: ['q2'],
    sampleInput: '10010',
    samples: ['10010', '01', '1100', '0'],
    table: {
      q0: { '0': 'q0, q1', '1': 'q0', 'ε': '' },
      q1: { '0': '', '1': 'q2', 'ε': '' },
      q2: { '0': 'q2', '1': 'q2', 'ε': '' }
    }
  },
  {
    id: 'nfa-eps',
    label: 'NFA-ε: a*b*',
    states: ['q0', 'q1', 'q2'],
    alphabet: ['a', 'b'],
    start: 'q0',
    accept: ['q2'],
    sampleInput: 'aab',
    samples: ['aab', '', 'bbb', 'aba'],
    table: {
      q0: { a: 'q0', b: '', 'ε': 'q1' },
      q1: { a: '', b: 'q1', 'ε': 'q2' },
      q2: { a: '', b: '', 'ε': '' }
    }
  }
];

function parseTargets(cellText) {
  return String(cellText ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '-' && s !== '∅');
}

function parseAlphabet(text) {
  const parts = text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== 'ε');
  return [...new Set(parts)];
}

function buildMachine(states, alphabet, start, accept, table) {
  const transitions = {};
  for (const st of states) {
    transitions[st] = {};
    for (const sym of [...alphabet, 'ε']) {
      const targets = parseTargets(table[st]?.[sym]);
      if (targets.length > 0) transitions[st][sym] = targets;
    }
  }
  return { states, alphabet, start, accept, transitions };
}

function computePositions(states) {
  const cx = 280;
  const cy = 165;
  const n = states.length;
  const pos = {};
  if (n === 1) {
    pos[states[0]] = { x: cx, y: cy };
    return pos;
  }
  if (n === 2) {
    pos[states[0]] = { x: 165, y: cy };
    pos[states[1]] = { x: 395, y: cy };
    return pos;
  }
  const rx = n <= 4 ? 145 : 175;
  const ry = n <= 4 ? 95 : 108;
  for (let i = 0; i < n; i += 1) {
    const angle = Math.PI + (2 * Math.PI * i) / n;
    pos[states[i]] = {
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle)
    };
  }
  return pos;
}

function groupEdges(states, alphabet, table) {
  const byPair = new Map();
  const symbols = [...alphabet, 'ε'];
  for (const from of states) {
    for (const sym of symbols) {
      const targets = parseTargets(table[from]?.[sym]);
      for (const to of targets) {
        if (!states.includes(to)) continue;
        const key = `${from}=>${to}`;
        if (!byPair.has(key)) byPair.set(key, { from, to, symbols: [] });
        const entry = byPair.get(key);
        if (!entry.symbols.includes(sym)) entry.symbols.push(sym);
      }
    }
  }
  return [...byPair.values()];
}

export default function AutomataSim() {
  // A shared link can pick the machine (by preset) and the input string.
  const [presetId, setPresetId] = useSimInput('dfa_preset', PRESETS[0].id, PRESETS.map((p) => p.id));
  const [first] = useState(() => PRESETS.find((p) => p.id === presetId) || PRESETS[0]);
  const [states, setStates] = useState(first.states);
  const [alphabetText, setAlphabetText] = useState(first.alphabet.join(', '));
  const [alphabet, setAlphabet] = useState(first.alphabet);
  const [startState, setStartState] = useState(first.start);
  const [acceptStates, setAcceptStates] = useState(first.accept);
  const [table, setTable] = useState(first.table);
  const [inputText, setInputText] = useSimInput('dfa_input', first.sampleInput);
  const [activeInput, setActiveInput] = useState(inputText);
  const [newStateName, setNewStateName] = useState('');
  const [error, setError] = useState('');
  const [runId, setRunId] = useState(1);

  const activePreset = PRESETS.find((p) => p.id === presetId) || PRESETS[0];

  const simResult = useMemo(() => {
    const machine = buildMachine(states, alphabet, startState, acceptStates, table);
    return simulate(machine, activeInput);
  }, [acceptStates, activeInput, alphabet, startState, states, table]);

  const unknownTargets = useMemo(() => {
    const known = new Set(states);
    const bad = new Set();
    for (const st of states) {
      for (const sym of [...alphabet, 'ε']) {
        for (const t of parseTargets(table[st]?.[sym])) {
          if (!known.has(t)) bad.add(t);
        }
      }
    }
    return [...bad];
  }, [alphabet, states, table]);

  function loadPreset(preset) {
    setPresetId(preset.id);
    setStates([...preset.states]);
    setAlphabet([...preset.alphabet]);
    setAlphabetText(preset.alphabet.join(', '));
    setStartState(preset.start);
    setAcceptStates([...preset.accept]);
    setTable(JSON.parse(JSON.stringify(preset.table)));
    setInputText(preset.sampleInput);
    setActiveInput(preset.sampleInput);
    setError('');
    setRunId((id) => id + 1);
  }

  function applyAlphabet(text) {
    setAlphabetText(text);
    const parsed = parseAlphabet(text);
    if (parsed.length > 0) {
      setAlphabet(parsed);
      setRunId((id) => id + 1);
    }
  }

  function updateCell(state, sym, value) {
    setTable((prev) => ({
      ...prev,
      [state]: {
        ...(prev[state] ?? {}),
        [sym]: value
      }
    }));
  }

  function toggleAccept(state) {
    setAcceptStates((prev) =>
      prev.includes(state) ? prev.filter((s) => s !== state) : [...prev, state]
    );
    setRunId((id) => id + 1);
  }

  function addState() {
    let candidate = newStateName.trim();
    if (!candidate) {
      let idx = states.length;
      while (states.includes(`q${idx}`)) idx += 1;
      candidate = `q${idx}`;
    }
    if (states.includes(candidate)) {
      setError(`State '${candidate}' already exists.`);
      return;
    }
    setError('');
    setNewStateName('');
    setStates((prev) => [...prev, candidate]);
    setTable((prev) => ({ ...prev, [candidate]: {} }));
    setRunId((id) => id + 1);
  }

  function removeState(state) {
    if (states.length <= 1) {
      setError('Automaton must have at least one state.');
      return;
    }
    const remaining = states.filter((s) => s !== state);
    setStates(remaining);
    setAcceptStates((prev) => prev.filter((s) => s !== state));
    if (startState === state) setStartState(remaining[0]);
    setTable((prev) => {
      const next = { ...prev };
      delete next[state];
      return next;
    });
    setError('');
    setRunId((id) => id + 1);
  }

  function runSimulation(nextStr = inputText) {
    const parsedAlpha = parseAlphabet(alphabetText);
    if (parsedAlpha.length === 0) {
      setError('Enter at least one alphabet symbol (e.g. a, b).');
      return;
    }
    setError('');
    setAlphabet(parsedAlpha);
    setActiveInput(nextStr);
    setRunId((id) => id + 1);
  }

  const edges = useMemo(() => groupEdges(states, alphabet, table), [alphabet, states, table]);
  const positions = useMemo(() => computePositions(states), [states]);

  return (
    <section className="space-y-4">
      <header className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-mono text-[11px] font-bold">
              BCS503
            </span>
            <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75">
              Theory of Computation · Finite Automata with ε-Moves
            </span>
          </div>
          <h2 className="font-heading text-3xl font-bold uppercase leading-none tracking-tight">
            DFA / NFA-ε Simulator
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => loadPreset(p)}
              className={`${BUTTON} text-[11px] py-1 ${
                p.id === presetId ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#DCD2C6] hover:bg-[#F5B700]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSimulation();
            }}
            className="space-y-2"
          >
            <span className={LABEL}>Input String (leave empty for ε)</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="e.g. aab"
                spellCheck={false}
                className={INPUT}
              />
              <button type="submit" className={`${BUTTON} bg-[#F5B700] shrink-0`}>
                <Play className="w-3.5 h-3.5" /> Test
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-tech text-[10px] font-bold uppercase text-[#111111]/70">
                Try:
              </span>
              {activePreset.samples.map((sample) => (
                <button
                  key={sample || 'empty'}
                  type="button"
                  onClick={() => {
                    setInputText(sample);
                    runSimulation(sample);
                  }}
                  className="px-2 py-0.5 rounded-[2px] border border-[#111111] bg-[#E6DED4] hover:bg-[#F5B700] font-mono text-[11px] cursor-pointer"
                >
                  {sample === '' ? 'ε (empty)' : sample}
                </button>
              ))}
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t-2 border-[#111111]/15">
            <label>
              <span className={LABEL}>Alphabet (comma separated)</span>
              <input
                type="text"
                value={alphabetText}
                onChange={(e) => applyAlphabet(e.target.value)}
                spellCheck={false}
                className={INPUT}
              />
            </label>
            <div>
              <span className={LABEL}>Add State</span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newStateName}
                  onChange={(e) => setNewStateName(e.target.value)}
                  placeholder="q3"
                  spellCheck={false}
                  className={INPUT}
                />
                <button type="button" onClick={addState} className={`${BUTTON} bg-[#E6DED4] shrink-0`}>
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </div>
          </div>

          <div>
            <span className={LABEL}>Transition Table δ(q, sym) — comma-separate NFA targets</span>
            <div className="overflow-x-auto rounded-[2px] border-2 border-[#111111] bg-[#E6DED4]">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#DCD2C6] border-b-2 border-[#111111] font-tech uppercase">
                    <th className="p-1.5 text-left border-r border-[#111111]">State</th>
                    <th className="p-1.5 text-center border-r border-[#111111]">Start</th>
                    <th className="p-1.5 text-center border-r border-[#111111]">Accept</th>
                    {[...alphabet, 'ε'].map((sym) => (
                      <th key={sym} className="p-1.5 text-center border-r border-[#111111] font-mono">
                        {sym}
                      </th>
                    ))}
                    <th className="p-1.5 text-center">Del</th>
                  </tr>
                </thead>
                <tbody>
                  {states.map((st) => {
                    const isStart = startState === st;
                    const isAccept = acceptStates.includes(st);
                    return (
                      <tr key={st} className="border-b border-[#111111]/30 last:border-b-0 bg-[#F6F2EB]">
                        <td className="p-1.5 font-mono font-bold border-r border-[#111111]/30">
                          {isStart ? '→' : ''}
                          {st}
                        </td>
                        <td className="p-1.5 text-center border-r border-[#111111]/30">
                          <input
                            type="radio"
                            name="automata-start"
                            checked={isStart}
                            aria-label={`Set ${st} as start state`}
                            onChange={() => {
                              setStartState(st);
                              setRunId((id) => id + 1);
                            }}
                            className="accent-[#102D69] cursor-pointer"
                          />
                        </td>
                        <td className="p-1.5 text-center border-r border-[#111111]/30">
                          <input
                            type="checkbox"
                            checked={isAccept}
                            aria-label={`Toggle ${st} accepting`}
                            onChange={() => toggleAccept(st)}
                            className="accent-[#102D69] cursor-pointer"
                          />
                        </td>
                        {[...alphabet, 'ε'].map((sym) => (
                          <td key={sym} className="p-1 border-r border-[#111111]/30 min-w-14">
                            <input
                              type="text"
                              value={table[st]?.[sym] ?? ''}
                              aria-label={`Transition ${st} on ${sym}`}
                              onChange={(e) => updateCell(st, sym, e.target.value)}
                              onBlur={() => setRunId((id) => id + 1)}
                              placeholder="∅"
                              spellCheck={false}
                              className="w-full rounded-[2px] border border-[#111111]/40 bg-white px-1.5 py-0.5 font-mono text-[11px] outline-none focus:border-[#102D69]"
                            />
                          </td>
                        ))}
                        <td className="p-1 text-center">
                          <button
                            type="button"
                            onClick={() => removeState(st)}
                            aria-label={`Delete state ${st}`}
                            className="p-1 rounded-[2px] border border-[#111111] bg-[#E6DED4] hover:bg-[#991B1B] hover:text-white cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {unknownTargets.length > 0 && (
            <p className="rounded-[2px] border-2 border-[#F5B700] bg-[#E6DED4] px-2.5 py-1.5 font-mono text-[11px]">
              Note: target(s) {unknownTargets.join(', ')} are not in the state list and will not appear in the diagram.
            </p>
          )}

          {error && (
            <p role="alert" className="rounded-[2px] border-2 border-[#991B1B] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs text-[#991B1B]">
              {error}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4">
          <StepPlayer
            key={runId}
            steps={simResult.steps}
            delay={750}
            render={(step) => {
              const activeSet = new Set(step.activeStates);
              const firedPairs = new Set(step.transitions.map((t) => `${t.from}=>${t.to}`));
              const pairSet = new Set(edges.map((e) => `${e.from}=>${e.to}`));
              const tapeChars = Array.from(activeInput);

              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mr-1">
                        Tape:
                      </span>
                      {tapeChars.length === 0 ? (
                        <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-mono text-xs">
                          ε (empty string)
                        </span>
                      ) : (
                        tapeChars.map((ch, idx) => {
                          const isCurrent = idx === step.inputIndex;
                          const isConsumed = idx < step.inputIndex;
                          return (
                            <span
                              key={idx}
                              className={`w-7 h-7 inline-flex items-center justify-center rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${
                                isCurrent
                                  ? 'bg-[#F5B700] text-[#111111]'
                                  : isConsumed
                                    ? 'bg-[#DCD2C6] text-[#111111]/60'
                                    : 'bg-[#F6F2EB] text-[#111111]'
                              }`}
                            >
                              {ch}
                            </span>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-mono text-xs">
                        Active: <strong>{step.activeStates.length ? `{${step.activeStates.join(', ')}}` : '∅'}</strong>
                      </span>
                      {step.done && (
                        <span
                          className={`px-2.5 py-1 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider ${
                            simResult.accepted
                              ? 'bg-[#15803D] text-[#F6F2EB]'
                              : 'bg-[#991B1B] text-[#F6F2EB]'
                          }`}
                        >
                          {simResult.accepted ? 'Accepted' : 'Rejected'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2">
                    <svg viewBox="0 0 560 330" className="w-full h-auto block" role="img" aria-label="Automata state diagram">
                      <defs>
                        <marker id="auto-arrow-ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                          <path d="M 0 1 L 10 5 L 0 9 z" fill="#111111" />
                        </marker>
                        <marker id="auto-arrow-cobalt" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                          <path d="M 0 1 L 10 5 L 0 9 z" fill="#102D69" />
                        </marker>
                      </defs>

                      {positions[startState] && (
                        <g>
                          <line
                            x1={Math.max(18, positions[startState].x - 58)}
                            y1={positions[startState].y}
                            x2={positions[startState].x - 26}
                            y2={positions[startState].y}
                            stroke="#102D69"
                            strokeWidth="2.5"
                            markerEnd="url(#auto-arrow-cobalt)"
                          />
                          <text
                            x={Math.max(18, positions[startState].x - 58)}
                            y={positions[startState].y - 7}
                            className="font-tech text-[10px] font-bold uppercase fill-[#102D69]"
                          >
                            Start
                          </text>
                        </g>
                      )}

                      {edges.map((edge) => {
                        const p1 = positions[edge.from];
                        const p2 = positions[edge.to];
                        if (!p1 || !p2) return null;

                        const fired = firedPairs.has(`${edge.from}=>${edge.to}`);
                        const stroke = fired ? '#102D69' : '#111111';
                        const strokeWidth = fired ? 3.5 : 2;
                        const marker = fired ? 'url(#auto-arrow-cobalt)' : 'url(#auto-arrow-ink)';
                        const labelText = edge.symbols.join(', ');
                        const pillW = Math.max(22, labelText.length * 7 + 10);

                        if (edge.from === edge.to) {
                          const ox = p1.x - 280;
                          const oy = p1.y - 165;
                          const oLen = Math.hypot(ox, oy) || 1;
                          const ux = ox === 0 && oy === 0 ? 0 : ox / oLen;
                          const uy = ox === 0 && oy === 0 ? -1 : oy / oLen;
                          const tx = -uy;
                          const ty = ux;

                          const sx = p1.x + ux * 18 + tx * 12;
                          const sy = p1.y + uy * 18 + ty * 12;
                          const ex = p1.x + ux * 20 - tx * 12;
                          const ey = p1.y + uy * 20 - ty * 12;
                          const c1x = p1.x + ux * 58 + tx * 28;
                          const c1y = p1.y + uy * 58 + ty * 28;
                          const c2x = p1.x + ux * 58 - tx * 28;
                          const c2y = p1.y + uy * 58 - ty * 28;
                          const lx = p1.x + ux * 54;
                          const ly = p1.y + uy * 54;

                          return (
                            <g key={`${edge.from}-${edge.to}`}>
                              <path
                                d={`M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}`}
                                fill="none"
                                stroke={stroke}
                                strokeWidth={strokeWidth}
                                markerEnd={marker}
                              />
                              <rect
                                x={lx - pillW / 2}
                                y={ly - 9}
                                width={pillW}
                                height={17}
                                rx={2}
                                fill={fired ? '#F5B700' : '#F6F2EB'}
                                stroke="#111111"
                                strokeWidth="1.5"
                              />
                              <text x={lx} y={ly + 3} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]">
                                {labelText}
                              </text>
                            </g>
                          );
                        }

                        const dx = p2.x - p1.x;
                        const dy = p2.y - p1.y;
                        const dist = Math.hypot(dx, dy) || 1;
                        const ux = dx / dist;
                        const uy = dy / dist;
                        const pad = 24;
                        const sx = p1.x + ux * pad;
                        const sy = p1.y + uy * pad;
                        const ex = p2.x - ux * (pad + 4);
                        const ey = p2.y - uy * (pad + 4);

                        const hasReverse = pairSet.has(`${edge.to}=>${edge.from}`);
                        const curve = hasReverse ? 28 : 0;
                        const nx = -uy;
                        const ny = ux;
                        const cxCtrl = (sx + ex) / 2 + nx * curve;
                        const cyCtrl = (sy + ey) / 2 + ny * curve;
                        const lx = 0.25 * sx + 0.5 * cxCtrl + 0.25 * ex;
                        const ly = 0.25 * sy + 0.5 * cyCtrl + 0.25 * ey;

                        return (
                          <g key={`${edge.from}-${edge.to}`}>
                            <path
                              d={curve ? `M ${sx} ${sy} Q ${cxCtrl} ${cyCtrl} ${ex} ${ey}` : `M ${sx} ${sy} L ${ex} ${ey}`}
                              fill="none"
                              stroke={stroke}
                              strokeWidth={strokeWidth}
                              markerEnd={marker}
                            />
                            <rect
                              x={lx - pillW / 2}
                              y={ly - 9}
                              width={pillW}
                              height={17}
                              rx={2}
                              fill={fired ? '#F5B700' : '#F6F2EB'}
                              stroke="#111111"
                              strokeWidth="1.5"
                            />
                            <text x={lx} y={ly + 3} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]">
                              {labelText}
                            </text>
                          </g>
                        );
                      })}

                      {states.map((st) => {
                        const p = positions[st];
                        if (!p) return null;
                        const isActive = activeSet.has(st);
                        const isAccept = acceptStates.includes(st);
                        const isAcceptedFinal = step.done && simResult.accepted && isActive && isAccept;

                        let fill = '#F6F2EB';
                        let textFill = '#111111';
                        if (isActive) {
                          fill = isAcceptedFinal ? '#15803D' : '#F5B700';
                          textFill = isAcceptedFinal ? '#F6F2EB' : '#111111';
                        }

                        return (
                          <g key={st}>
                            <circle cx={p.x} cy={p.y} r={23} fill={fill} stroke="#111111" strokeWidth="2.5" />
                            {isAccept && (
                              <circle cx={p.x} cy={p.y} r={18} fill="none" stroke={isAcceptedFinal ? '#F6F2EB' : '#111111'} strokeWidth="2" />
                            )}
                            <text x={p.x} y={p.y + 4} textAnchor="middle" fill={textFill} className="font-mono text-xs font-bold">
                              {st}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div
                    role="status"
                    className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
                      step.done
                        ? simResult.accepted
                          ? 'bg-[#15803D] text-[#F6F2EB]'
                          : 'bg-[#991B1B] text-[#F6F2EB]'
                        : 'bg-[#DCD2C6] text-[#111111]'
                    }`}
                  >
                    {step.note}
                  </div>
                </div>
              );
            }}
          />
        </div>
      </div>
    </section>
  );
}
