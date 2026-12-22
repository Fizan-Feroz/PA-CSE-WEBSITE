import React, { useId, useMemo } from 'react';
import { useSimInput } from './simInputs.js';
import { AlertTriangle, Binary, BookOpen, Cpu, GitBranch, Layers, Network, Regex } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  EPS,
  cfgDerive,
  minimizeDfa,
  nfaAccepts,
  nfaToDfa,
  regexToNfa,
  runPda,
  runTm,
  tapeText,
  TM_PRESETS
} from './automata2.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT = 'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

// ---------------------------------------------------------------------------
// Text parsing helpers (turn the editable text boxes into engine inputs)
// ---------------------------------------------------------------------------

const splitList = (s) => String(s || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const isEpsTok = (s) => s === EPS || s === 'eps' || s === '-';
const lines = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

function parseNfaText(text, start, accept) {
  const delta = {};
  const states = [];
  const alphabet = [];
  const addState = (q) => { if (!states.includes(q)) states.push(q); };
  for (const line of lines(text)) {
    const tok = line.split(/\s+/);
    if (tok.length !== 3) return { error: `Bad line "${line}". Use: from symbol target1,target2 (ε for an empty move).` };
    const [from, symRaw, targetRaw] = tok;
    const sym = isEpsTok(symRaw) ? EPS : symRaw;
    if (sym !== EPS && sym.length !== 1) return { error: `Symbol "${symRaw}" must be a single character or ε.` };
    const targets = targetRaw.split(',').filter(Boolean);
    if (!targets.length) return { error: `Line "${line}" has no target state.` };
    addState(from);
    targets.forEach(addState);
    if (sym !== EPS && !alphabet.includes(sym)) alphabet.push(sym);
    delta[from] = delta[from] || {};
    delta[from][sym] = [...new Set([...(delta[from][sym] || []), ...targets])];
  }
  const st = String(start || '').trim();
  const acc = splitList(accept);
  if (st) addState(st);
  acc.forEach(addState);
  if (!states.length) return { error: 'Enter at least one transition line.' };
  if (!st) return { error: 'Enter a start state.' };
  if (!alphabet.length) return { error: 'The NFA needs at least one non-ε symbol.' };
  return { states, alphabet: alphabet.sort(), start: st, accept: acc, delta };
}

function parseDfaText(text, start, accept) {
  const delta = {};
  const states = [];
  const alphabet = [];
  const addState = (q) => { if (!states.includes(q)) states.push(q); };
  for (const line of lines(text)) {
    const tok = line.split(/\s+/);
    if (tok.length !== 3) return { error: `Bad line "${line}". Use: from symbol target (one target only).` };
    const [from, sym, to] = tok;
    if (sym.length !== 1) return { error: `Symbol "${sym}" must be a single character.` };
    addState(from);
    addState(to);
    if (!alphabet.includes(sym)) alphabet.push(sym);
    delta[from] = delta[from] || {};
    if (delta[from][sym] && delta[from][sym] !== to) return { error: `State ${from} has two different moves on ${sym}; a DFA allows only one.` };
    delta[from][sym] = to;
  }
  const st = String(start || '').trim();
  const acc = splitList(accept);
  if (st) addState(st);
  acc.forEach(addState);
  if (!states.length) return { error: 'Enter at least one transition line.' };
  if (!st) return { error: 'Enter a start state.' };
  return { states, alphabet: alphabet.sort(), start: st, accept: acc, delta };
}

function parsePdaText(text, start, accept, mode) {
  const transitions = [];
  const states = [];
  const addState = (q) => { if (!states.includes(q)) states.push(q); };
  for (const line of lines(text)) {
    const tok = line.split(/\s+/);
    if (tok.length !== 5) return { error: `Bad line "${line}". Use: from read pop to push (use - for ε).` };
    const [from, read, pop, to, push] = tok;
    if (!isEpsTok(read) && read.length !== 1) return { error: `Read symbol "${read}" must be one character or -.` };
    if (!isEpsTok(pop) && pop.length !== 1) return { error: `Pop symbol "${pop}" must be one character or -.` };
    addState(from);
    addState(to);
    transitions.push({ from, read: isEpsTok(read) ? '' : read, pop: isEpsTok(pop) ? '' : pop, to, push: isEpsTok(push) ? '' : push });
  }
  const st = String(start || '').trim();
  const acc = splitList(accept);
  if (st) addState(st);
  acc.forEach(addState);
  if (!transitions.length) return { error: 'Enter at least one transition line.' };
  if (!st) return { error: 'Enter a start state.' };
  return { states, start: st, startStack: 'Z', accept: mode === 'final' ? acc : [], mode, transitions };
}

function parseTmText(text, start, accept, blank) {
  const transitions = [];
  for (const line of lines(text)) {
    const tok = line.split(/\s+/);
    if (tok.length !== 5) return { error: `Bad line "${line}". Use: from read to write move (move is L, R or S).` };
    const [from, read, to, write, move] = tok;
    if (read.length !== 1 || write.length !== 1) return { error: `Read and write symbols in "${line}" must be one character.` };
    if (!['L', 'R', 'S'].includes(move)) return { error: `Move "${move}" must be L, R or S.` };
    transitions.push({ from, read, to, write, move });
  }
  const st = String(start || '').trim();
  if (!transitions.length) return { error: 'Enter at least one transition line.' };
  if (!st) return { error: 'Enter a start state.' };
  return { blank: String(blank || '_').charAt(0) || '_', start: st, accept: splitList(accept), transitions };
}

// ---------------------------------------------------------------------------
// Small shared pieces
// ---------------------------------------------------------------------------

function ErrorBox({ message }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] p-3 font-sans text-xs font-bold">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
      <span className="break-words min-w-0">{message}</span>
    </div>
  );
}

function Note({ children }) {
  return <div className={`${WELL} font-sans text-xs leading-relaxed`}>{children}</div>;
}

function Verdict({ ok, children }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${ok ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F5B700]'}`}>
      {children}
    </span>
  );
}

function PresetSelect({ presets, value, onChange }) {
  return (
    <div>
      <label className={LABEL}>Preset</label>
      <select className={INPUT} value={value} onChange={(e) => onChange(e.target.value)}>
        {presets.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className={LABEL}>{label}</label>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// SVG automaton diagram (states on a circle, grouped labelled edges)
// ---------------------------------------------------------------------------

function AutomatonSvg({ states, start, accept, edges, active = [], target = null }) {
  const n = states.length;
  const maxLen = Math.max(1, ...states.map((s) => s.length));
  const r = Math.min(30, Math.max(18, maxLen * 4.4 + 8));
  const ring = n <= 1 ? 0 : Math.max(60, n * (r * 0.9 + 6));
  const pad = r + 60;
  const size = 2 * ring + 2 * pad;
  const cx = size / 2;
  const cy = size / 2;
  const pos = {};
  states.forEach((s, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(n, 1);
    pos[s] = { x: cx + ring * Math.cos(ang), y: cy + ring * Math.sin(ang) };
  });
  const groups = new Map();
  for (const e of edges) {
    if (!pos[e.from] || !pos[e.to]) continue;
    const k = `${e.from}\u0001${e.to}`;
    if (!groups.has(k)) groups.set(k, { from: e.from, to: e.to, syms: [] });
    const g = groups.get(k);
    if (!g.syms.includes(e.symbol)) g.syms.push(e.symbol);
  }
  const has = (a, b) => groups.has(`${a}\u0001${b}`);
  const outward = (p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy);
    return len < 1 ? { x: 0, y: -1 } : { x: dx / len, y: dy / len };
  };
  const rot = (u, a) => ({ x: u.x * Math.cos(a) - u.y * Math.sin(a), y: u.x * Math.sin(a) + u.y * Math.cos(a) });
  const paths = [];
  for (const g of groups.values()) {
    const label = g.syms.join(',');
    const a = pos[g.from];
    const b = pos[g.to];
    if (g.from === g.to) {
      const u = outward(a);
      const s = rot(u, -0.55);
      const e = rot(u, 0.55);
      const p1 = { x: a.x + s.x * r, y: a.y + s.y * r };
      const p2 = { x: a.x + e.x * r, y: a.y + e.y * r };
      const c1 = { x: a.x + s.x * (r + 40), y: a.y + s.y * (r + 40) };
      const c2 = { x: a.x + e.x * (r + 40), y: a.y + e.y * (r + 40) };
      paths.push({ key: `${g.from}-${g.to}`, d: `M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`, lx: a.x + u.x * (r + 34), ly: a.y + u.y * (r + 34), label });
    } else {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const nx = -uy;
      const ny = ux;
      const off = has(g.to, g.from) ? 22 : 0;
      const mx = (a.x + b.x) / 2 + nx * off;
      const my = (a.y + b.y) / 2 + ny * off;
      // aim the ends at the control point so the curve leaves/enters the circles cleanly
      const sa = Math.hypot(mx - a.x, my - a.y) || 1;
      const sb = Math.hypot(mx - b.x, my - b.y) || 1;
      const p1 = { x: a.x + ((mx - a.x) / sa) * r, y: a.y + ((my - a.y) / sa) * r };
      const p2 = { x: b.x + ((mx - b.x) / sb) * (r + 3), y: b.y + ((my - b.y) / sb) * (r + 3) };
      paths.push({ key: `${g.from}-${g.to}`, d: `M${p1.x},${p1.y} Q${mx},${my} ${p2.x},${p2.y}`, lx: (a.x + b.x) / 2 + nx * (off * 0.5 + 9), ly: (a.y + b.y) / 2 + ny * (off * 0.5 + 9) + 3, label });
    }
  }
  const startPos = pos[start];
  const su = startPos ? outward(startPos) : { x: 0, y: -1 };
  const id = `arr${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <div className="overflow-x-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-auto mx-auto block" style={{ minWidth: 280, maxWidth: 560 }} role="img" aria-label="Automaton diagram">
        <defs>
          <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#111111" />
          </marker>
        </defs>
        {startPos && (
          <line
            x1={startPos.x - su.x * (r + 26)} y1={startPos.y - su.y * (r + 26)}
            x2={startPos.x - su.x * (r + 1)} y2={startPos.y - su.y * (r + 1)}
            stroke="#111111" strokeWidth="2" markerEnd={`url(#${id})`}
          />
        )}
        {paths.map((p) => (
          <g key={p.key}>
            <path d={p.d} fill="none" stroke="#111111" strokeWidth="1.8" markerEnd={`url(#${id})`} />
            <text x={p.lx} y={p.ly} textAnchor="middle" fontSize="12" fontFamily="monospace" fontWeight="700" fill="#102D69" stroke="#F6F2EB" strokeWidth="3" paintOrder="stroke">{p.label}</text>
          </g>
        ))}
        {states.map((s) => {
          const p = pos[s];
          const isAct = active.includes(s);
          const isTgt = target === s;
          const fill = isTgt ? '#102D69' : isAct ? '#F5B700' : '#E6DED4';
          return (
            <g key={s}>
              <circle cx={p.x} cy={p.y} r={r} fill={fill} stroke="#111111" strokeWidth="2.2" />
              {accept.includes(s) && <circle cx={p.x} cy={p.y} r={r - 5} fill="none" stroke={isTgt ? '#F6F2EB' : '#111111'} strokeWidth="1.8" />}
              <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={s.length > 4 ? 9 : 12} fontFamily="monospace" fontWeight="700" fill={isTgt ? '#F6F2EB' : '#111111'}>{s}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function edgesFromDelta(delta) {
  const out = [];
  for (const [from, row] of Object.entries(delta || {})) {
    for (const [symbol, tg] of Object.entries(row)) {
      for (const to of Array.isArray(tg) ? tg : [tg]) out.push({ from, symbol, to });
    }
  }
  return out;
}

function AutomatonFromSpec({ auto, active, target }) {
  return <AutomatonSvg states={auto.states} start={auto.start} accept={auto.accept} edges={edgesFromDelta(auto.delta)} active={active} target={target} />;
}

// ---------------------------------------------------------------------------
// 1. NFA -> DFA (subset construction)
// ---------------------------------------------------------------------------

const NFA_PRESETS = [
  { id: 'end01', label: 'Strings ending in 01', text: 'q0 0 q0,q1\nq0 1 q0\nq1 1 q2', start: 'q0', accept: 'q2', test: '1101' },
  { id: 'eps', label: 'ε-NFA for a*b*c*', text: 'q0 a q0\nq0 ε q1\nq1 b q1\nq1 ε q2\nq2 c q2', start: 'q0', accept: 'q2', test: 'aabcc' },
  { id: 'aba', label: 'Contains substring aba', text: 'q0 a q0,q1\nq0 b q0\nq1 b q2\nq2 a q3\nq3 a q3\nq3 b q3', start: 'q0', accept: 'q3', test: 'bbabab' }
];

function NfaDfaPanel() {
  const [pid, setPid] = useSimInput('nfa_preset', NFA_PRESETS[0].id, NFA_PRESETS.map((p) => p.id));
  const [text, setText] = useSimInput('nfa_text', NFA_PRESETS[0].text);
  const [start, setStart] = useSimInput('nfa_start', NFA_PRESETS[0].start);
  const [accept, setAccept] = useSimInput('nfa_accept', NFA_PRESETS[0].accept);
  const [test, setTest] = useSimInput('nfa_test', NFA_PRESETS[0].test);

  function pick(id) {
    const p = NFA_PRESETS.find((x) => x.id === id);
    setPid(id); setText(p.text); setStart(p.start); setAccept(p.accept); setTest(p.test);
  }

  const nfa = useMemo(() => parseNfaText(text, start, accept), [text, start, accept]);
  const steps = useMemo(() => (nfa.error ? null : nfaToDfa(nfa)), [nfa]);
  const accepts = useMemo(() => (nfa.error ? null : nfaAccepts(nfa, test)), [nfa, test]);
  const err = nfa.error || (steps && steps.error);
  const alphabet = nfa.error ? [] : nfa.alphabet;

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <PresetSelect presets={NFA_PRESETS} value={pid} onChange={pick} />
          <Field label="Start state"><input className={INPUT} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Accept states (comma separated)"><input className={INPUT} value={accept} onChange={(e) => setAccept(e.target.value)} /></Field>
        </div>
        <Field label="Transitions: from symbol targets (ε = empty move)">
          <textarea className={`${INPUT} min-h-28`} rows={6} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </Field>
        {err && <ErrorBox message={err} />}
      </div>

      {!err && (
        <>
          <div className={`${CARD} space-y-2`}>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
              <Field label="Test string on the NFA (simulates ε-moves)">
                <input className={INPUT} value={test} onChange={(e) => setTest(e.target.value)} />
              </Field>
              <div>
                {accepts && accepts.error ? <ErrorBox message={accepts.error} /> : <Verdict ok={accepts === true}>{accepts === true ? 'NFA accepts' : 'NFA rejects'}</Verdict>}
              </div>
            </div>
          </div>
          <div className={CARD}>
            <StepPlayer
              key={`${text}|${start}|${accept}`}
              steps={steps}
              render={(step) => {
                const cur = step.dfaStates.find((s) => s.name === step.current);
                return (
                  <div className="space-y-3">
                    <Note>{step.note}</Note>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div>
                        <div className={LABEL}>NFA (highlighted = current DFA state)</div>
                        <AutomatonFromSpec auto={nfa} active={cur ? cur.set : []} />
                      </div>
                      <div className="space-y-2 min-w-0">
                        <div className={LABEL}>DFA transition table (built so far)</div>
                        <div className="overflow-x-auto">
                          <table className="w-full border-2 border-[#111111] font-mono text-xs bg-[#F6F2EB]">
                            <thead>
                              <tr className="bg-[#102D69] text-[#F6F2EB]">
                                <th className="p-1.5 text-left">DFA state</th>
                                <th className="p-1.5 text-left">NFA subset</th>
                                {alphabet.map((a) => <th key={a} className="p-1.5 text-left">{a}</th>)}
                              </tr>
                            </thead>
                            <tbody>
                              {step.dfaStates.map((s) => (
                                <tr key={s.name} className={`border-t-2 border-[#111111] ${s.name === step.current ? 'bg-[#F5B700]' : ''}`}>
                                  <td className="p-1.5 font-bold">{s.name === (steps[steps.length - 1].dfa || {}).start ? '→ ' : ''}{s.accepting ? '* ' : ''}{s.name}</td>
                                  <td className="p-1.5">{s.set.length ? `{${s.set.join(',')}}` : '∅'}</td>
                                  {alphabet.map((a) => {
                                    const v = step.table[s.name] && step.table[s.name][a];
                                    const hot = s.name === step.current && a === step.symbol;
                                    return <td key={a} className={`p-1.5 ${hot ? 'bg-[#102D69] text-[#F6F2EB] font-bold' : ''}`}>{v || ''}</td>;
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="font-sans text-[11px]">→ start, * accepting.</p>
                      </div>
                    </div>
                    {step.dfa && (
                      <div>
                        <div className={LABEL}>Resulting DFA</div>
                        <AutomatonFromSpec auto={step.dfa} />
                      </div>
                    )}
                  </div>
                );
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. DFA minimisation (table filling)
// ---------------------------------------------------------------------------

const DFA_PRESETS = [
  { id: 'hu', label: '6-state textbook DFA', text: 'a 0 b\na 1 c\nb 0 a\nb 1 d\nc 0 e\nc 1 f\nd 0 e\nd 1 f\ne 0 e\ne 1 f\nf 0 f\nf 1 f', start: 'a', accept: 'c,d,e' },
  { id: 'ab', label: 'Ends in ab (duplicate + unreachable state)', text: 's0 a s1\ns0 b s3\ns1 a s1\ns1 b s2\ns2 a s1\ns2 b s3\ns3 a s1\ns3 b s0\nx a s1\nx b s0', start: 's0', accept: 's2' },
  { id: 'par', label: 'Already minimal (even number of a)', text: 'e a o\ne b e\no a e\no b o', start: 'e', accept: 'e' }
];

function MinimizePanel() {
  const [pid, setPid] = useSimInput('min_preset', DFA_PRESETS[0].id, DFA_PRESETS.map((p) => p.id));
  const [text, setText] = useSimInput('min_text', DFA_PRESETS[0].text);
  const [start, setStart] = useSimInput('min_start', DFA_PRESETS[0].start);
  const [accept, setAccept] = useSimInput('min_accept', DFA_PRESETS[0].accept);

  function pick(id) {
    const p = DFA_PRESETS.find((x) => x.id === id);
    setPid(id); setText(p.text); setStart(p.start); setAccept(p.accept);
  }

  const dfa = useMemo(() => parseDfaText(text, start, accept), [text, start, accept]);
  const steps = useMemo(() => (dfa.error ? null : minimizeDfa(dfa)), [dfa]);
  const err = dfa.error || (steps && steps.error);

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <PresetSelect presets={DFA_PRESETS} value={pid} onChange={pick} />
          <Field label="Start state"><input className={INPUT} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Accept states (comma separated)"><input className={INPUT} value={accept} onChange={(e) => setAccept(e.target.value)} /></Field>
        </div>
        <Field label="Transitions: from symbol target (the DFA must be complete)">
          <textarea className={`${INPUT} min-h-28`} rows={7} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </Field>
        {err && <ErrorBox message={err} />}
      </div>

      {!err && (
        <div className={CARD}>
          <StepPlayer
            key={`${text}|${start}|${accept}`}
            steps={steps}
            render={(step) => {
              const order = [];
              const seen = new Set();
              for (const p of step.pairs) for (const s of [p.p, p.q]) if (!seen.has(s)) { seen.add(s); order.push(s); }
              const find = (a, b) => step.pairs.find((x) => (x.p === a && x.q === b) || (x.p === b && x.q === a));
              const finalStep = step.dfa ? step : null;
              return (
                <div className="space-y-3">
                  <Note>{step.note}</Note>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <div className={LABEL}>Distinguishability table (✗ = distinguishable, round shown)</div>
                      {order.length < 2 ? (
                        <p className="font-sans text-xs">Only one reachable state, nothing to compare.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="border-2 border-[#111111] font-mono text-xs bg-[#F6F2EB]">
                            <tbody>
                              {order.slice(1).map((rowState, i) => (
                                <tr key={rowState} className="border-t-2 border-[#111111] first:border-t-0">
                                  <th className="p-1.5 bg-[#102D69] text-[#F6F2EB] text-left">{rowState}</th>
                                  {order.slice(0, i + 1).map((colState) => {
                                    const c = find(rowState, colState);
                                    return (
                                      <td
                                        key={colState}
                                        title={c && c.reason ? c.reason : 'equivalent so far'}
                                        className={`p-1.5 w-9 h-9 text-center border-l-2 border-[#111111] ${c && c.marked ? 'bg-[#F5B700] font-bold' : ''}`}
                                      >
                                        {c && c.marked ? '✗' : ''}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                              <tr className="border-t-2 border-[#111111]">
                                <td className="p-1.5" />
                                {order.slice(0, -1).map((s) => <th key={s} className="p-1.5 bg-[#102D69] text-[#F6F2EB] border-l-2 border-[#111111]">{s}</th>)}
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      )}
                      <ul className="mt-2 space-y-0.5 font-mono text-[11px]">
                        {step.pairs.filter((p) => p.marked).map((p) => (
                          <li key={`${p.p}|${p.q}`}>({p.p},{p.q}) ✗ {p.reason}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-2">
                      <div className={LABEL}>Original DFA</div>
                      <AutomatonFromSpec auto={dfa} />
                    </div>
                  </div>
                  {finalStep && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        {finalStep.groups.map((g) => <Verdict key={g.join(',')} ok>{`{${g.join(', ')}}`}</Verdict>)}
                      </div>
                      <div className={LABEL}>Minimal DFA ({finalStep.dfa.states.length} states)</div>
                      <AutomatonFromSpec auto={finalStep.dfa} />
                    </div>
                  )}
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Regex -> NFA (Thompson)
// ---------------------------------------------------------------------------

const REGEX_PRESETS = [
  { id: 'abb', label: '(a|b)*abb', re: '(a|b)*abb', tests: 'aabb, abab, babb' },
  { id: 'opt', label: 'a(b|c)*', re: 'a(b|c)*', tests: 'abcb, a, bc' },
  { id: 'plus', label: '(ab)+c?', re: '(ab)+c?', tests: 'abab, ababc, c' },
  { id: 'bad', label: 'Invalid: a|*b (shows the error)', re: 'a|*b', tests: 'ab' }
];

function RegexPanel() {
  const [pid, setPid] = useSimInput('regex_preset', REGEX_PRESETS[0].id, REGEX_PRESETS.map((p) => p.id));
  const [re, setRe] = useSimInput('regex_re', REGEX_PRESETS[0].re);
  const [tests, setTests] = useSimInput('regex_tests', REGEX_PRESETS[0].tests);

  function pick(id) {
    const p = REGEX_PRESETS.find((x) => x.id === id);
    setPid(id); setRe(p.re); setTests(p.tests);
  }

  const steps = useMemo(() => regexToNfa(re.trim()), [re]);
  const err = steps.error;
  const finalNfa = !err ? steps[steps.length - 1].nfa : null;
  const results = finalNfa ? splitList(tests).map((t) => ({ t, ok: nfaAccepts(finalNfa, t) })) : [];

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <PresetSelect presets={REGEX_PRESETS} value={pid} onChange={pick} />
          <Field label="Regular expression (| union, * + ? repeat, ( ) group, ε empty)">
            <input className={INPUT} value={re} onChange={(e) => setRe(e.target.value)} spellCheck={false} />
          </Field>
        </div>
        {err && <ErrorBox message={err} />}
      </div>

      {!err && (
        <div className={CARD}>
          <StepPlayer
            key={re}
            steps={steps}
            render={(step) => {
              const states = [...new Set(step.transitions.flatMap((t) => [t.from, t.to]))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
              const nfa = step.nfa;
              return (
                <div className="space-y-3">
                  <Note>
                    {step.token ? <span className="font-mono font-bold mr-2">token {step.token}</span> : null}
                    {step.note}
                  </Note>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={LABEL + ' mb-0'}>Fragments on stack:</span>
                    {step.fragments.map((f, i) => <Verdict key={`${f}${i}`} ok={false}>{f}</Verdict>)}
                  </div>
                  <AutomatonSvg
                    states={states}
                    start={nfa ? nfa.start : (step.fragments[step.fragments.length - 1] || '').replace(/^\[(\w+)→.*$/, '$1')}
                    accept={nfa ? nfa.accept : []}
                    edges={step.transitions}
                  />
                  {nfa && (
                    <div className={`${WELL} space-y-2`}>
                      <div className={LABEL}>Try strings (comma or space separated)</div>
                      <input className={INPUT} value={tests} onChange={(e) => setTests(e.target.value)} />
                      <div className="flex flex-wrap gap-2">
                        {results.map(({ t, ok }) => <Verdict key={t} ok={ok === true}>{t}: {ok === true ? 'accepted' : 'rejected'}</Verdict>)}
                      </div>
                    </div>
                  )}
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Pushdown automaton
// ---------------------------------------------------------------------------

const PDA_PRESETS = [
  {
    id: 'anbn', label: 'a^n b^n (final state)', mode: 'final', start: 'q0', accept: 'q2', input: 'aabb',
    text: 'q0 a Z q0 AZ\nq0 a A q0 AA\nq0 b A q1 -\nq1 b A q1 -\nq1 - Z q2 Z\nq0 - Z q2 Z'
  },
  {
    id: 'anbn-empty', label: 'a^n b^n (empty stack)', mode: 'empty', start: 'q0', accept: '', input: 'aaabbb',
    text: 'q0 a Z q0 AZ\nq0 a A q0 AA\nq0 b A q1 -\nq1 b A q1 -\nq1 - Z q1 -'
  },
  {
    id: 'wcw', label: 'w c wᴿ palindromes', mode: 'final', start: 'q0', accept: 'q2', input: 'abcba',
    text: 'q0 a Z q0 AZ\nq0 b Z q0 BZ\nq0 a A q0 AA\nq0 a B q0 AB\nq0 b A q0 BA\nq0 b B q0 BB\nq0 c A q1 A\nq0 c B q1 B\nq0 c Z q1 Z\nq1 a A q1 -\nq1 b B q1 -\nq1 - Z q2 Z'
  }
];

function PdaPanel() {
  const [pid, setPid] = useSimInput('pda_preset', PDA_PRESETS[0].id, PDA_PRESETS.map((p) => p.id));
  const [text, setText] = useSimInput('pda_text', PDA_PRESETS[0].text);
  const [start, setStart] = useSimInput('pda_start', PDA_PRESETS[0].start);
  const [accept, setAccept] = useSimInput('pda_accept', PDA_PRESETS[0].accept);
  const [mode, setMode] = useSimInput('pda_mode', PDA_PRESETS[0].mode, ['final', 'empty']);
  const [input, setInput] = useSimInput('pda_input', PDA_PRESETS[0].input);

  function pick(id) {
    const p = PDA_PRESETS.find((x) => x.id === id);
    setPid(id); setText(p.text); setStart(p.start); setAccept(p.accept); setMode(p.mode); setInput(p.input);
  }

  const pda = useMemo(() => parsePdaText(text, start, accept, mode), [text, start, accept, mode]);
  const steps = useMemo(() => (pda.error ? null : runPda(pda, input)), [pda, input]);
  const err = pda.error || (steps && steps.error);

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <PresetSelect presets={PDA_PRESETS} value={pid} onChange={pick} />
          <Field label="Start state"><input className={INPUT} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Accept by">
            <select className={INPUT} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="final">Final state</option>
              <option value="empty">Empty stack</option>
            </select>
          </Field>
          <Field label="Accept states">
            <input className={INPUT} value={accept} onChange={(e) => setAccept(e.target.value)} disabled={mode === 'empty'} />
          </Field>
        </div>
        <Field label="Transitions: from read pop to push (- = ε, stack top is the first push letter, bottom marker Z)">
          <textarea className={`${INPUT} min-h-28`} rows={7} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </Field>
        <Field label="Input string"><input className={INPUT} value={input} onChange={(e) => setInput(e.target.value)} /></Field>
        {err && <ErrorBox message={err} />}
      </div>

      {!err && (
        <div className={CARD}>
          <StepPlayer
            key={`${text}|${start}|${accept}|${mode}|${input}`}
            steps={steps}
            render={(step) => {
              const consumed = input.slice(0, input.length - step.remaining.length);
              return (
                <div className="space-y-3">
                  <Note>{step.note}</Note>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
                    <div className="space-y-3 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={LABEL + ' mb-0'}>State</span>
                        <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-sm font-bold">{step.state}</span>
                        {step.done && <Verdict ok={step.accepted}>{step.accepted ? 'ACCEPTED' : 'REJECTED'}</Verdict>}
                      </div>
                      <div>
                        <div className={LABEL}>Input tape (read / unread)</div>
                        <div className="font-mono text-base break-all">
                          <span className="bg-[#102D69] text-[#F6F2EB] px-0.5">{consumed || '·'}</span>
                          <span className="border-b-4 border-[#F5B700]">{step.remaining || (consumed ? "" : EPS)}</span>
                        </div>
                      </div>
                      <div>
                        <div className={LABEL}>Rule applied</div>
                        <div className="font-mono text-xs break-words">{step.rule || '(initial configuration)'}</div>
                      </div>
                    </div>
                    <div>
                      <div className={LABEL}>Stack (top)</div>
                      <div className="flex flex-col w-20 border-2 border-[#111111] bg-[#F6F2EB] min-h-12">
                        {step.stack.length === 0 && <div className="p-2 text-center font-mono text-xs">empty</div>}
                        {step.stack.map((c, i) => (
                          <div key={i} className={`p-1.5 text-center font-mono text-sm font-bold ${i > 0 ? 'border-t-2 border-[#111111]' : 'bg-[#F5B700]'}`}>{c}</div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}


// ---------------------------------------------------------------------------
// 5. Turing machine
// ---------------------------------------------------------------------------

const tmText = (m) => m.transitions.map((t) => `${t.from} ${t.read} ${t.to} ${t.write} ${t.move}`).join('\n');
const TM_UI_PRESETS = [
  { id: 'anbn', label: 'a^n b^n (mark X / Y)', text: tmText(TM_PRESETS.anbn), start: 'q0', accept: 'qa', input: 'aabb' },
  { id: 'inc', label: 'Binary increment', text: tmText(TM_PRESETS.binaryIncrement), start: 'q0', accept: 'qa', input: '1011' },
  { id: 'flip', label: 'Flip every bit (0 <-> 1)', text: 'q0 0 q0 1 R\nq0 1 q0 0 R\nq0 _ qa _ S', start: 'q0', accept: 'qa', input: '10110' }
];

function TmPanel() {
  const [pid, setPid] = useSimInput('tm_preset', TM_UI_PRESETS[0].id, TM_UI_PRESETS.map((p) => p.id));
  const [text, setText] = useSimInput('tm_text', TM_UI_PRESETS[0].text);
  const [start, setStart] = useSimInput('tm_start', TM_UI_PRESETS[0].start);
  const [accept, setAccept] = useSimInput('tm_accept', TM_UI_PRESETS[0].accept);
  const [input, setInput] = useSimInput('tm_input', TM_UI_PRESETS[0].input);
  const [limit, setLimit] = useSimInput('tm_limit', '500');

  function pick(id) {
    const p = TM_UI_PRESETS.find((x) => x.id === id);
    setPid(id); setText(p.text); setStart(p.start); setAccept(p.accept); setInput(p.input);
  }

  const machine = useMemo(() => parseTmText(text, start, accept, '_'), [text, start, accept]);
  const max = Math.max(1, Math.min(5000, Number(limit) || 500));
  const steps = useMemo(() => (machine.error ? null : runTm(machine, input, max)), [machine, input, max]);
  const err = machine.error || (steps && steps.error);

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <PresetSelect presets={TM_UI_PRESETS} value={pid} onChange={pick} />
          <Field label="Start state"><input className={INPUT} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Accept states"><input className={INPUT} value={accept} onChange={(e) => setAccept(e.target.value)} /></Field>
          <Field label="Step limit"><input className={INPUT} inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} /></Field>
        </div>
        <Field label="Transitions: from read to write move (L, R or S; blank is _)">
          <textarea className={`${INPUT} min-h-28`} rows={7} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </Field>
        <Field label="Input (no _ characters)"><input className={INPUT} value={input} onChange={(e) => setInput(e.target.value)} /></Field>
        {err && <ErrorBox message={err} />}
      </div>

      {!err && (
        <div className={CARD}>
          <StepPlayer
            key={`${text}|${start}|${accept}|${input}|${max}`}
            steps={steps}
            delay={450}
            render={(step) => (
              <div className="space-y-3">
                <Note>{step.note}</Note>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={LABEL + ' mb-0'}>State</span>
                  <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-sm font-bold">{step.state}</span>
                  {step.halted && <Verdict ok={step.accepted}>{step.accepted ? 'ACCEPTED' : 'HALTED'}</Verdict>}
                </div>
                <div className="overflow-x-auto pb-1">
                  <div className="flex w-max">
                    {step.tape.map((c, i) => (
                      <div key={i} className="flex flex-col items-center">
                        <div className={`w-9 h-9 flex items-center justify-center border-2 border-[#111111] -ml-[2px] first:ml-0 font-mono text-sm font-bold ${i === step.head ? 'bg-[#F5B700]' : 'bg-[#F6F2EB]'}`}>{c}</div>
                        <div className="font-mono text-[10px] h-4">{i === step.head ? '▲' : ''}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="font-mono text-xs break-words">{step.rule || '(initial configuration)'}</div>
                {step.halted && <div className="font-mono text-xs">Tape content: <b>{tapeText(step) || '(blank)'}</b></div>}
              </div>
            )}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Context-free grammar derivation + parse tree
// ---------------------------------------------------------------------------

const CFG_PRESETS = [
  { id: 'anbn', label: 'S → aSb | ε  (a^n b^n)', text: 'S -> aSb | ε', target: 'aaabbb' },
  { id: 'expr', label: 'Expressions E → E+T | T', text: 'E -> E+T | T\nT -> T*F | F\nF -> (E) | i', target: 'i+i*i' },
  { id: 'pal', label: 'Palindromes over {a,b}', text: 'S -> aSa | bSb | a | b | ε', target: 'abbaabba' }
];

function layoutTree(root) {
  let leaf = 0;
  let maxDepth = 0;
  const place = (n, d) => {
    maxDepth = Math.max(maxDepth, d);
    if (!n.children.length) return { n, x: leaf++, y: d, kids: [] };
    const kids = n.children.map((c) => place(c, d + 1));
    return { n, x: (kids[0].x + kids[kids.length - 1].x) / 2, y: d, kids };
  };
  const t = place(root, 0);
  return { t, leaves: Math.max(leaf, 1), depth: maxDepth };
}

function ParseTreeSvg({ tree }) {
  const { t, leaves, depth } = layoutTree(tree);
  const DX = 38;
  const DY = 46;
  const w = leaves * DX + 24;
  const h = (depth + 1) * DY + 20;
  const lines2 = [];
  const nodes = [];
  const walk = (node, path) => {
    const px = node.x * DX + DX / 2 + 12;
    const py = node.y * DY + 26;
    nodes.push({ key: path, x: px, y: py, label: node.n.symbol, leaf: node.kids.length === 0 });
    node.kids.forEach((k, i) => {
      lines2.push({ key: `${path}.${i}`, x1: px, y1: py, x2: k.x * DX + DX / 2 + 12, y2: k.y * DY + 26 });
      walk(k, `${path}.${i}`);
    });
  };
  walk(t, 'r');
  return (
    <div className="overflow-x-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} className="block mx-auto" style={{ maxWidth: 'none' }} role="img" aria-label="Parse tree">
        {lines2.map((l) => <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#111111" strokeWidth="1.6" />)}
        {nodes.map((nd) => (
          <g key={nd.key}>
            <circle cx={nd.x} cy={nd.y} r="14" fill={nd.leaf ? '#F5B700' : '#E6DED4'} stroke="#111111" strokeWidth="2" />
            <text x={nd.x} y={nd.y + 4} textAnchor="middle" fontSize="13" fontFamily="monospace" fontWeight="700" fill="#111111">{nd.label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function CfgPanel() {
  const [pid, setPid] = useSimInput('cfg_preset', CFG_PRESETS[0].id, CFG_PRESETS.map((p) => p.id));
  const [text, setText] = useSimInput('cfg_text', CFG_PRESETS[0].text);
  const [target, setTarget] = useSimInput('cfg_target', CFG_PRESETS[0].target);
  const [mode, setMode] = useSimInput('cfg_mode', 'leftmost', ['leftmost', 'rightmost']);

  function pick(id) {
    const p = CFG_PRESETS.find((x) => x.id === id);
    setPid(id); setText(p.text); setTarget(p.target);
  }

  const steps = useMemo(() => cfgDerive(text, target.trim() === EPS ? '' : target.trim(), mode), [text, target, mode]);
  const err = steps.error;

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <PresetSelect presets={CFG_PRESETS} value={pid} onChange={pick} />
          <Field label="String to derive (ε for empty)"><input className={INPUT} value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
          <Field label="Derivation">
            <select className={INPUT} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="leftmost">Leftmost</option>
              <option value="rightmost">Rightmost</option>
            </select>
          </Field>
        </div>
        <Field label="Grammar: one production per line, uppercase = variable, first line = start (-> or →, | between alternatives)">
          <textarea className={`${INPUT} min-h-20`} rows={4} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </Field>
        {err && <ErrorBox message={err} />}
      </div>

      {!err && (
        <div className={CARD}>
          <StepPlayer
            key={`${text}|${target}|${mode}`}
            steps={steps}
            render={(step, idx) => (
              <div className="space-y-3">
                <Note>{step.note}</Note>
                <div className="font-mono text-sm break-all">
                  {steps.slice(0, idx + 1).map((s, i) => (
                    <span key={i} className={i === idx ? 'font-bold bg-[#F5B700] px-1' : 'text-[#111111]/70'}>
                      {i > 0 ? ' ⇒ ' : ''}{s.form}
                    </span>
                  ))}
                </div>
                {step.rule && <div className="font-mono text-xs">Rule used: {step.rule}</div>}
                {step.tree && (
                  <div className="space-y-1">
                    <div className={LABEL}>Parse tree (leaves read left to right give the string)</div>
                    <ParseTreeSvg tree={step.tree} />
                  </div>
                )}
              </div>
            )}
          />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Root component
// ---------------------------------------------------------------------------

const TABS = [
  { id: 'nfa', label: 'NFA → DFA', Icon: GitBranch, Panel: NfaDfaPanel },
  { id: 'min', label: 'Minimise DFA', Icon: Layers, Panel: MinimizePanel },
  { id: 'regex', label: 'Regex → NFA', Icon: Regex, Panel: RegexPanel },
  { id: 'pda', label: 'PDA', Icon: Network, Panel: PdaPanel },
  { id: 'tm', label: 'Turing Machine', Icon: Cpu, Panel: TmPanel },
  { id: 'cfg', label: 'CFG & Parse Tree', Icon: BookOpen, Panel: CfgPanel }
];

export default function Automata2Sim() {
  const [section, setSection] = useSimInput('section', 'nfa', TABS.map((t) => t.id));
  const active = TABS.find((t) => t.id === section) || TABS[0];
  const Panel = active.Panel;

  return (
    <section className="space-y-4">
      <div className={`${CARD} space-y-3`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">Automata Part 2 Simulator</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
              <Binary className="w-3 h-3" /> VTU BCS503
            </span>
          </div>
          <p className="font-sans text-xs text-[#111111]/80 mt-1">
            Subset construction, DFA minimisation, Thompson&apos;s construction, pushdown automata, Turing machines and context-free derivations, one step at a time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`${BTN} ${section === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>
      <Panel />
    </section>
  );
}
