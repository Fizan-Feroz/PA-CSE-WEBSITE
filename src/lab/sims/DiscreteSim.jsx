import React, { useState } from 'react';
import { firstRun, useSimInput } from './simInputs.js';
import { AlertTriangle, Play } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  checkEquivalence,
  eulerTrail,
  hamiltonSearch,
  relationClosure,
  truthTable
} from './discrete.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const FEATURES = [
  { id: 'truth', label: 'Truth Table' },
  { id: 'equiv', label: 'Equivalence' },
  { id: 'closure', label: 'Relation Closure' },
  { id: 'euler', label: 'Euler Trail' },
  { id: 'hamilton', label: 'Hamilton Search' }
];

function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function NoteBanner({ step }) {
  return (
    <div
      role="status"
      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
        step.done ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#DCD2C6] text-[#111111]'
      }`}
    >
      {step.note}
    </div>
  );
}

function Presets({ items, onPick }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((p) => (
        <button
          key={p.label}
          type="button"
          className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700]`}
          onClick={() => onPick(p)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

const TF = (v) => (v ? 'T' : 'F');

// ----------------------------------------------------------------------------
// Truth table
// ----------------------------------------------------------------------------

const TRUTH_PRESETS = [
  { label: 'Tautology', a: 'p | !p' },
  { label: 'Contradiction', a: 'p & !p' },
  { label: 'Implication chain', a: '(p -> q) & (q -> r) -> (p -> r)' },
  { label: 'De Morgan', a: '!(p & q) <-> (!p | !q)' },
  { label: 'Contingent', a: 'p & q -> r' }
];

function TruthPanel() {
  const [text, setText] = useSimInput('truth_formula', TRUTH_PRESETS[2].a);
  const [result, setResult] = useState(() => firstRun(() => truthTable(text), () => truthTable(TRUTH_PRESETS[2].a)));

  function run(t) {
    setResult(truthTable(t));
  }

  return (
    <div className="space-y-3">
      <Presets items={TRUTH_PRESETS} onPick={(p) => { setText(p.a); run(p.a); }} />
      <div>
        <label className={LABEL} htmlFor="ds-truth">Formula (! & | ^ -&gt; &lt;-&gt; 0 1)</label>
        <div className="flex flex-wrap gap-2">
          <input
            id="ds-truth"
            className={`${INPUT} flex-1 min-w-48`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') run(text); }}
          />
          <button type="button" className={`${BTN} bg-[#102D69] text-white`} onClick={() => run(text)}>
            <Play className="w-3.5 h-3.5" /> Build
          </button>
        </div>
      </div>
      <ErrorBanner message={result.error} />
      {!result.error && (
        <>
          <div
            role="status"
            className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
              result.classification === 'tautology' ? 'bg-[#F5B700]' : 'bg-[#DCD2C6]'
            }`}
          >
            {result.note}
          </div>
          <div className={`${WELL} overflow-x-auto`}>
            <table className="font-mono text-xs border-collapse">
              <thead>
                <tr>
                  {result.vars.map((v) => (
                    <th key={v} className="border-2 border-[#111111] bg-[#102D69] text-white px-2 py-1">{v}</th>
                  ))}
                  {result.columns.map((c) => (
                    <th key={c} className="border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1 whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i}>
                    {result.vars.map((v) => (
                      <td key={v} className="border-2 border-[#111111] px-2 py-1 text-center">{TF(r.env[v])}</td>
                    ))}
                    {r.values.map((val, k) => (
                      <td
                        key={k}
                        className={`border-2 border-[#111111] px-2 py-1 text-center ${
                          k === r.values.length - 1 ? (val ? 'bg-[#F5B700] font-bold' : 'bg-[#FEE2E2] font-bold') : 'bg-[#F6F2EB]'
                        }`}
                      >
                        {TF(val)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Equivalence
// ----------------------------------------------------------------------------

const EQUIV_PRESETS = [
  { label: 'De Morgan', a: '!(p & q)', b: '!p | !q' },
  { label: 'Contrapositive', a: 'p -> q', b: '!q -> !p' },
  { label: 'Implication', a: 'p -> q', b: '!p | q' },
  { label: 'Not equivalent', a: 'p -> q', b: 'q -> p' }
];

function EquivPanel() {
  const [a, setA] = useSimInput('equiv_a', EQUIV_PRESETS[0].a);
  const [b, setB] = useSimInput('equiv_b', EQUIV_PRESETS[0].b);
  const [result, setResult] = useState(() =>
    firstRun(() => checkEquivalence(a, b), () => checkEquivalence(EQUIV_PRESETS[0].a, EQUIV_PRESETS[0].b))
  );

  return (
    <div className="space-y-3">
      <Presets items={EQUIV_PRESETS} onPick={(p) => { setA(p.a); setB(p.b); setResult(checkEquivalence(p.a, p.b)); }} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className={LABEL} htmlFor="ds-eq-a">Formula A</label>
          <input id="ds-eq-a" className={INPUT} value={a} onChange={(e) => setA(e.target.value)} />
        </div>
        <div>
          <label className={LABEL} htmlFor="ds-eq-b">Formula B</label>
          <input id="ds-eq-b" className={INPUT} value={b} onChange={(e) => setB(e.target.value)} />
        </div>
      </div>
      <button type="button" className={`${BTN} bg-[#102D69] text-white`} onClick={() => setResult(checkEquivalence(a, b))}>
        <Play className="w-3.5 h-3.5" /> Compare
      </button>
      <ErrorBanner message={result.error} />
      {!result.error && (
        <>
          <div
            role="status"
            className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
              result.equivalent ? 'bg-[#F5B700]' : 'bg-[#FEE2E2] text-[#991B1B]'
            }`}
          >
            {result.note}
          </div>
          <div className={`${WELL} overflow-x-auto`}>
            <table className="font-mono text-xs border-collapse">
              <thead>
                <tr>
                  {result.vars.map((v) => (
                    <th key={v} className="border-2 border-[#111111] bg-[#102D69] text-white px-2 py-1">{v}</th>
                  ))}
                  <th className="border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1">A</th>
                  <th className="border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1">B</th>
                  <th className="border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1">Same?</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i} className={r.same ? '' : 'bg-[#FEE2E2]'}>
                    {result.vars.map((v) => (
                      <td key={v} className="border-2 border-[#111111] px-2 py-1 text-center">{TF(r.env[v])}</td>
                    ))}
                    <td className="border-2 border-[#111111] px-2 py-1 text-center">{TF(r.a)}</td>
                    <td className="border-2 border-[#111111] px-2 py-1 text-center">{TF(r.b)}</td>
                    <td className="border-2 border-[#111111] px-2 py-1 text-center font-bold">{r.same ? '✓' : '✗'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Relation closure
// ----------------------------------------------------------------------------

const CLOSURE_PRESETS = [
  { label: 'Transitive chain', elems: 'a, b, c, d', pairs: 'a-b, b-c, c-d', kind: 'transitive' },
  { label: 'Reflexive', elems: '1, 2, 3', pairs: '1-2, 2-3', kind: 'reflexive' },
  { label: 'Symmetric', elems: 'x, y, z', pairs: 'x-y, y-z', kind: 'symmetric' },
  { label: 'Cycle (transitive)', elems: '1, 2, 3', pairs: '1-2, 2-3, 3-1', kind: 'transitive' }
];

function parseClosure(elemsRaw, pairsRaw, kind) {
  const elems = elemsRaw.split(/[\s,]+/).filter(Boolean);
  const pairs = [];
  for (const tok of pairsRaw.split(/[\s,;]+/).filter(Boolean)) {
    const parts = tok.split('-');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { error: `Write each pair as a-b (got "${tok}").` };
    }
    pairs.push(parts);
  }
  const steps = relationClosure(elems, pairs, kind);
  return Array.isArray(steps) ? { steps, elems } : steps;
}

function MatrixView({ elems, step }) {
  const added = new Set(step.added.map(([i, j]) => `${i},${j}`));
  return (
    <div className={`${WELL} overflow-x-auto`}>
      <table className="font-mono text-xs border-collapse">
        <thead>
          <tr>
            <th className="px-2 py-1" />
            {elems.map((e) => (
              <th key={e} className="border-2 border-[#111111] bg-[#102D69] text-white px-2 py-1">{e}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {step.matrix.map((row, i) => (
            <tr key={i}>
              <th
                className={`border-2 border-[#111111] px-2 py-1 ${
                  step.k === i ? 'bg-[#F5B700]' : 'bg-[#102D69] text-white'
                }`}
              >
                {elems[i]}
              </th>
              {row.map((v, j) => (
                <td
                  key={j}
                  className={`border-2 border-[#111111] px-2 py-1 text-center ${
                    added.has(`${i},${j}`)
                      ? 'bg-[#F5B700] font-bold'
                      : step.k === j
                        ? 'bg-[#DCD2C6]'
                        : v
                          ? 'bg-[#F6F2EB] font-bold'
                          : 'bg-[#F6F2EB] text-[#111111]/40'
                  }`}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ClosurePanel() {
  const first = CLOSURE_PRESETS[0];
  const [elems, setElems] = useSimInput('rel_elems', first.elems);
  const [pairs, setPairs] = useSimInput('rel_pairs', first.pairs);
  const [kind, setKind] = useSimInput('rel_kind', first.kind, ['reflexive', 'symmetric', 'transitive']);
  const [sim, setSim] = useState(() => ({
    ...firstRun(() => parseClosure(elems, pairs, kind), () => parseClosure(first.elems, first.pairs, first.kind)),
    runId: 0
  }));

  function run(e, p, k) {
    setSim((s) => ({ ...parseClosure(e, p, k), runId: s.runId + 1 }));
  }

  return (
    <div className="space-y-3">
      <Presets
        items={CLOSURE_PRESETS}
        onPick={(p) => { setElems(p.elems); setPairs(p.pairs); setKind(p.kind); run(p.elems, p.pairs, p.kind); }}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className={LABEL} htmlFor="ds-cl-e">Elements (max 12)</label>
          <input id="ds-cl-e" className={INPUT} value={elems} onChange={(e) => setElems(e.target.value)} />
        </div>
        <div>
          <label className={LABEL} htmlFor="ds-cl-p">Pairs (a-b, b-c)</label>
          <input id="ds-cl-p" className={INPUT} value={pairs} onChange={(e) => setPairs(e.target.value)} />
        </div>
        <div>
          <label className={LABEL} htmlFor="ds-cl-k">Closure</label>
          <select id="ds-cl-k" className={INPUT} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="reflexive">Reflexive</option>
            <option value="symmetric">Symmetric</option>
            <option value="transitive">Transitive (Warshall)</option>
          </select>
        </div>
      </div>
      <button type="button" className={`${BTN} bg-[#102D69] text-white`} onClick={() => run(elems, pairs, kind)}>
        <Play className="w-3.5 h-3.5" /> Compute
      </button>
      <ErrorBanner message={sim.error} />
      {sim.steps && (
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <NoteBanner step={step} />
              <MatrixView elems={sim.elems} step={step} />
            </div>
          )}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Graph helpers (Euler / Hamilton)
// ----------------------------------------------------------------------------

function parseGraph(nRaw, edgesRaw) {
  const n = Number(nRaw);
  if (!Number.isInteger(n) || n < 1 || n > 12) return { error: 'Vertex count must be a whole number from 1 to 12.' };
  const adj = Array.from({ length: n }, () => []);
  const edges = [];
  for (const tok of edgesRaw.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d+)-(\d+)$/.exec(tok);
    if (!m) return { error: `Write each edge as u-v with vertex numbers (got "${tok}").` };
    const u = Number(m[1]);
    const v = Number(m[2]);
    if (u >= n || v >= n) return { error: `Edge ${tok} uses a vertex outside 0 to ${n - 1}.` };
    if (u === v) return { error: 'Self-loops are not supported.' };
    if (adj[u].includes(v)) continue;
    adj[u].push(v);
    adj[v].push(u);
    edges.push([Math.min(u, v), Math.max(u, v)]);
  }
  return { n, adj, edges };
}

function GraphSvg({ n, edges, highlight = [], path = [], stack = [], oddVerts = [] }) {
  const R = 95;
  const C = 120;
  const pos = (i) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    return [C + R * Math.cos(a), C + R * Math.sin(a)];
  };
  const edgeKey = (u, v) => `${Math.min(u, v)}-${Math.max(u, v)}`;
  const hot = new Set(highlight.map(([u, v]) => edgeKey(u, v)));
  const onPath = new Set();
  for (let i = 0; i + 1 < path.length; i++) onPath.add(edgeKey(path[i], path[i + 1]));
  return (
    <svg viewBox="0 0 240 240" className="w-full max-w-[280px] mx-auto" role="img" aria-label="Graph diagram">
      {edges.map(([u, v]) => {
        const [x1, y1] = pos(u);
        const [x2, y2] = pos(v);
        const k = edgeKey(u, v);
        const lit = onPath.has(k) || hot.has(k);
        return (
          <line
            key={k}
            x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={lit ? '#102D69' : '#111111'}
            strokeWidth={lit ? 4 : 1.5}
            opacity={lit ? 1 : 0.55}
          />
        );
      })}
      {Array.from({ length: n }, (_, i) => {
        const [x, y] = pos(i);
        const inPath = path.includes(i) || stack.includes(i);
        const fill = oddVerts.includes(i) ? '#F5B700' : inPath ? '#102D69' : '#F6F2EB';
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={13} fill={fill} stroke="#111111" strokeWidth={2} />
            <text
              x={x} y={y + 4} textAnchor="middle"
              fontSize="12" fontFamily="monospace" fontWeight="bold"
              fill={fill === '#102D69' ? '#FFFFFF' : '#111111'}
            >
              {i}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const GRAPH_PRESETS = [
  { label: 'Euler circuit (square)', n: '4', edges: '0-1, 1-2, 2-3, 3-0' },
  { label: 'Euler path', n: '5', edges: '0-1, 1-2, 2-0, 2-3, 3-4' },
  { label: 'No Euler trail (K4)', n: '4', edges: '0-1, 0-2, 0-3, 1-2, 1-3, 2-3' },
  { label: 'Hamilton cycle (K4)', n: '4', edges: '0-1, 0-2, 0-3, 1-2, 1-3, 2-3' },
  { label: 'Path only', n: '5', edges: '0-1, 1-2, 2-3, 3-4' },
  { label: 'No Hamilton (star)', n: '5', edges: '0-1, 0-2, 0-3, 0-4' }
];

function GraphInputs({ n, setN, edges, setEdges, presets, onPreset, onRun, extra, runLabel }) {
  return (
    <>
      <Presets items={presets} onPick={onPreset} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <div>
          <label className={LABEL} htmlFor="ds-g-n">Vertices (1-12)</label>
          <input id="ds-g-n" className={INPUT} value={n} onChange={(e) => setN(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor="ds-g-e">Edges (u-v, 0-based)</label>
          <input id="ds-g-e" className={INPUT} value={edges} onChange={(e) => setEdges(e.target.value)} />
        </div>
        {extra}
      </div>
      <button type="button" className={`${BTN} bg-[#102D69] text-white`} onClick={onRun}>
        <Play className="w-3.5 h-3.5" /> {runLabel}
      </button>
    </>
  );
}

// ----------------------------------------------------------------------------
// Euler
// ----------------------------------------------------------------------------

function buildEuler(nRaw, edgesRaw) {
  const g = parseGraph(nRaw, edgesRaw);
  if (g.error) return g;
  const steps = eulerTrail(g.adj);
  return Array.isArray(steps) ? { steps, g } : steps;
}

function EulerPanel() {
  const first = GRAPH_PRESETS[0];
  const [n, setN] = useSimInput('euler_n', first.n);
  const [edges, setEdges] = useSimInput('euler_edges', first.edges);
  const [sim, setSim] = useState(() => ({
    ...firstRun(() => buildEuler(n, edges), () => buildEuler(first.n, first.edges)),
    runId: 0
  }));

  function run(nv, ev) {
    setSim((s) => ({ ...buildEuler(nv, ev), runId: s.runId + 1 }));
  }

  return (
    <div className="space-y-3">
      <GraphInputs
        n={n} setN={setN} edges={edges} setEdges={setEdges}
        presets={GRAPH_PRESETS.slice(0, 3)}
        onPreset={(p) => { setN(p.n); setEdges(p.edges); run(p.n, p.edges); }}
        onRun={() => run(n, edges)}
        runLabel="Find trail"
      />
      <ErrorBanner message={sim.error} />
      {sim.steps && (
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => {
            const trail = step.trail || [];
            const lit = [];
            for (let i = 0; i + 1 < trail.length; i++) lit.push([trail[i], trail[i + 1]]);
            return (
              <div className="space-y-3">
                <NoteBanner step={step} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                  <div className={WELL}>
                    <GraphSvg
                      n={sim.g.n}
                      edges={sim.g.edges}
                      highlight={lit}
                      stack={step.stack || []}
                      oddVerts={step.phase === 'degrees' ? step.odd : []}
                    />
                  </div>
                  <div className={`${WELL} space-y-2 font-mono text-xs`}>
                    {step.degrees && (
                      <div>
                        <span className={LABEL}>Degrees (odd = saffron)</span>
                        {step.degrees.map((d, v) => `${v}:${d}`).join('  ')}
                      </div>
                    )}
                    {step.stack && (
                      <div>
                        <span className={LABEL}>Stack</span>
                        {step.stack.length ? step.stack.join(' → ') : '(empty)'}
                      </div>
                    )}
                    {step.trail && (
                      <div>
                        <span className={LABEL}>Trail so far</span>
                        {step.trail.length ? step.trail.join(' → ') : '(none)'}
                      </div>
                    )}
                    {step.kind && <div className="font-bold">Result: Euler {step.kind}</div>}
                  </div>
                </div>
              </div>
            );
          }}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// Hamilton
// ----------------------------------------------------------------------------

function buildHamilton(nRaw, edgesRaw, mode) {
  const g = parseGraph(nRaw, edgesRaw);
  if (g.error) return g;
  const steps = hamiltonSearch(g.adj, mode);
  return Array.isArray(steps) ? { steps, g } : steps;
}

function HamiltonPanel() {
  const first = GRAPH_PRESETS[3];
  const [n, setN] = useSimInput('ham_n', first.n);
  const [edges, setEdges] = useSimInput('ham_edges', first.edges);
  const [mode, setMode] = useSimInput('ham_mode', 'cycle', ['cycle', 'path']);
  const [sim, setSim] = useState(() => ({
    ...firstRun(() => buildHamilton(n, edges, mode), () => buildHamilton(first.n, first.edges, 'cycle')),
    runId: 0
  }));

  function run(nv, ev, m) {
    setSim((s) => ({ ...buildHamilton(nv, ev, m), runId: s.runId + 1 }));
  }

  return (
    <div className="space-y-3">
      <GraphInputs
        n={n} setN={setN} edges={edges} setEdges={setEdges}
        presets={GRAPH_PRESETS.slice(3)}
        onPreset={(p) => { setN(p.n); setEdges(p.edges); run(p.n, p.edges, mode); }}
        onRun={() => run(n, edges, mode)}
        runLabel="Search"
        extra={(
          <div>
            <label className={LABEL} htmlFor="ds-h-m">Mode</label>
            <select id="ds-h-m" className={INPUT} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="cycle">Cycle</option>
              <option value="path">Path</option>
            </select>
          </div>
        )}
      />
      <ErrorBanner message={sim.error} />
      {sim.steps && (
        <StepPlayer
          key={sim.runId}
          delay={400}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <NoteBanner step={step} />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                <div className={WELL}>
                  <GraphSvg n={sim.g.n} edges={sim.g.edges} path={step.path} />
                </div>
                <div className={`${WELL} font-mono text-xs space-y-2`}>
                  <div>
                    <span className={LABEL}>Current path</span>
                    {step.path.length ? step.path.join(' → ') : '(none)'}
                  </div>
                  <div>
                    <span className={LABEL}>Action</span>
                    {step.action}
                  </div>
                </div>
              </div>
            </div>
          )}
        />
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------

export default function DiscreteSim() {
  const [feature, setFeature] = useSimInput('section', 'truth', FEATURES.map((f) => f.id));
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Discrete maths feature">
          {FEATURES.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={feature === f.id}
              onClick={() => setFeature(f.id)}
              className={`${BTN} ${feature === f.id ? 'bg-[#F5B700]' : 'bg-[#F6F2EB] hover:bg-[#DCD2C6]'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className={CARD}>
        {feature === 'truth' && <TruthPanel />}
        {feature === 'equiv' && <EquivPanel />}
        {feature === 'closure' && <ClosurePanel />}
        {feature === 'euler' && <EulerPanel />}
        {feature === 'hamilton' && <HamiltonPanel />}
      </div>
    </div>
  );
}
