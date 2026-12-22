import React, { useState } from 'react';
import { firstRun, useSimForm, useSimInput } from './simInputs.js';
import { AlertTriangle, Backpack, Crown, GitBranch, Network, Play, Route, Sigma, Table2 } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { floydWarshall, huffman, knapsack, lcs, nQueens, subsetSum, topoDfs, topoKahn } from './algo2.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const FEATURES = [
  { id: 'knapsack', label: '0/1 Knapsack', hint: 'Dynamic programming table', icon: Backpack },
  { id: 'lcs', label: 'LCS', hint: 'Longest common subsequence', icon: Table2 },
  { id: 'floyd', label: 'Floyd–Warshall', hint: 'All-pairs shortest paths', icon: Route },
  { id: 'queens', label: 'N-Queens', hint: 'Backtracking', icon: Crown },
  { id: 'subset', label: 'Subset Sum', hint: 'Backtracking with pruning', icon: Sigma },
  { id: 'huffman', label: 'Huffman', hint: 'Greedy prefix codes', icon: GitBranch },
  { id: 'topo', label: 'Topological Sort', hint: 'Kahn (BFS) and DFS', icon: Network }
];

// ---------- parsing helpers (each returns { value } or { error }) ----------

function parseIntList(raw, label) {
  const tokens = String(raw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0) return { error: `Enter at least one value for ${label}.` };
  const out = [];
  for (const t of tokens) {
    if (!/^-?\d+(\.\d+)?$/.test(t)) return { error: `"${t}" in ${label} is not a number.` };
    out.push(Number(t));
  }
  return { value: out };
}

function parseOneInt(raw, label) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return { error: `${label} must be a whole number.` };
  return { value: Number(s) };
}

function parseMatrix(raw) {
  const rows = String(raw ?? '').split('\n').map((r) => r.trim()).filter(Boolean);
  if (rows.length === 0) return { error: 'Enter the weight matrix, one row per line.' };
  const matrix = [];
  for (let i = 0; i < rows.length; i += 1) {
    const cells = rows[i].split(/[\s,]+/).filter(Boolean);
    const row = [];
    for (const c of cells) {
      if (/^(-|inf|infinity|∞|null)$/i.test(c)) row.push(null);
      else if (/^-?\d+(\.\d+)?$/.test(c)) row.push(Number(c));
      else return { error: `Row ${i + 1}: "${c}" is not a number (use "-" for no edge).` };
    }
    matrix.push(row);
  }
  return { value: matrix };
}

function parseEdges(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { value: [] };
  const edges = [];
  for (const part of text.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*(?:-|>|->|→|\s)\s*(\d+)$/);
    if (!m) return { error: `Edge "${part}" is not valid. Write it like 0-1 or 0>1.` };
    edges.push([Number(m[1]), Number(m[2])]);
  }
  return { value: edges };
}

function parseFreqs(raw) {
  const parts = String(raw ?? '').split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return { error: 'Enter symbol:frequency pairs, e.g. a:5, b:9.' };
  const out = [];
  for (const p of parts) {
    const m = p.match(/^(\S+?)\s*[:=]\s*(\d+(?:\.\d+)?)$/);
    if (!m) return { error: `"${p}" is not valid. Write it like a:5.` };
    out.push({ symbol: m[1], freq: Number(m[2]) });
  }
  return { value: out };
}

// ---------- shared pieces ----------

function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mt-3 flex items-start gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] px-3 py-2 font-sans text-xs font-bold"
    >
      <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
      <span>{message}</span>
    </div>
  );
}

function Note({ children }) {
  return (
    <p className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] border-l-8 border-l-[#102D69] px-3 py-2 font-sans text-xs sm:text-sm">
      {children}
    </p>
  );
}

// Generic panel: presets + text fields + Run button + StepPlayer.
// compute(values) returns steps array or { error }; render(step) draws one step.
// prefix names this panel's inputs in a shared link (see simInputs.js).
function Panel({ prefix, title, presets, fields, compute, render }) {
  const [values, setValues] = useSimForm(prefix, presets[0].values);
  const [run, setRun] = useState(() => {
    const first = (vals) => {
      const r = compute(vals);
      return { id: 0, used: vals, ...(Array.isArray(r) ? { steps: r, error: '' } : { steps: [], error: r.error }) };
    };
    return firstRun(() => first(values), () => first(presets[0].values));
  });

  function execute(vals) {
    const r = compute(vals);
    setRun((prev) =>
      Array.isArray(r)
        ? { id: prev.id + 1, used: vals, steps: r, error: '' }
        : { id: prev.id + 1, used: prev.used, steps: [], error: r.error }
    );
  }

  function applyPreset(p) {
    setValues(p.values);
    execute(p.values);
  }

  return (
    <>
      <div className={CARD}>
        <h3 className="font-heading text-xl font-bold uppercase tracking-wide mb-3">{title}</h3>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className={`${LABEL} mb-0`}>Presets</span>
          {presets.map((p) => (
            <button key={p.label} type="button" onClick={() => applyPreset(p)} className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fields.map((f) => (
            <div key={f.key} className={f.wide ? 'sm:col-span-2' : ''}>
              <label className={LABEL} htmlFor={`a2-${title}-${f.key}`}>{f.label}</label>
              {f.rows ? (
                <textarea
                  id={`a2-${title}-${f.key}`}
                  rows={f.rows}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className={INPUT}
                  spellCheck={false}
                />
              ) : (
                <input
                  id={`a2-${title}-${f.key}`}
                  value={values[f.key]}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className={INPUT}
                  spellCheck={false}
                />
              )}
              {f.help && <p className="font-sans text-[11px] text-[#111111]/70 mt-1">{f.help}</p>}
            </div>
          ))}
        </div>
        <div className="mt-3">
          <button type="button" onClick={() => execute(values)} className={`${BTN} bg-[#102D69] text-[#F6F2EB] hover:bg-[#F5B700] hover:text-[#111111]`}>
            <Play className="w-3.5 h-3.5" /> Run
          </button>
        </div>
        <ErrorBanner message={run.error} />
      </div>
      {run.steps.length > 0 && (
        <div className={CARD}>
          <StepPlayer
            key={run.id}
            steps={run.steps}
            render={(step) => (
              <div className="space-y-3">
                {render(step, run.used)}
                <Note>{step.note}</Note>
              </div>
            )}
          />
        </div>
      )}
    </>
  );
}

function Cell({ children, active, hit, head, className = '' }) {
  const bg = active ? 'bg-[#F5B700]' : hit ? 'bg-[#102D69] text-[#F6F2EB]' : head ? 'bg-[#E6DED4] text-[#102D69]' : 'bg-[#F6F2EB]';
  return (
    <td className={`border-2 border-[#111111] px-2 py-1 text-center font-mono text-xs font-bold min-w-9 ${bg} ${className}`}>
      {children}
    </td>
  );
}

// ---------- knapsack ----------

function KnapsackPanel() {
  return (
    <Panel
      prefix="knap"
      title="0/1 Knapsack"
      presets={[
        { label: 'Textbook', values: { w: '2 3 4 5', v: '3 4 5 6', cap: '5' } },
        { label: 'Four items', values: { w: '1 3 4 5', v: '1 4 5 7', cap: '7' } },
        { label: 'Tight', values: { w: '5 4 6 3', v: '10 40 30 50', cap: '10' } }
      ]}
      fields={[
        { key: 'w', label: 'Weights', help: 'Positive integers, up to 8 items.' },
        { key: 'v', label: 'Values', help: 'One value per item.' },
        { key: 'cap', label: 'Capacity', help: 'Integer 1 to 30.' }
      ]}
      compute={(vals) => {
        const w = parseIntList(vals.w, 'weights');
        if (w.error) return w;
        const v = parseIntList(vals.v, 'values');
        if (v.error) return v;
        const c = parseOneInt(vals.cap, 'Capacity');
        if (c.error) return c;
        return knapsack(w.value, v.value, c.value);
      }}
      render={(step) => (
        <div className="space-y-2">
          <div className={`${WELL} overflow-x-auto`}>
            <table className="border-collapse mx-auto">
              <tbody>
                <tr>
                  <Cell head>i \ w</Cell>
                  {step.table[0].map((_, w) => <Cell key={w} head>{w}</Cell>)}
                </tr>
                {step.table.map((row, i) => (
                  <tr key={i}>
                    <Cell head>{i}</Cell>
                    {row.map((val, w) => {
                      const active = step.cell && step.cell[0] === i && step.cell[1] === w;
                      return <Cell key={w} active={active}>{val}</Cell>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {step.best !== undefined && (
            <p className="font-mono text-xs font-bold">
              Best value = {step.best} · items chosen: {step.chosen.length ? step.chosen.join(', ') : 'none'}
            </p>
          )}
        </div>
      )}
    />
  );
}

// ---------- LCS ----------

function LcsPanel() {
  return (
    <Panel
      prefix="lcs"
      title="Longest Common Subsequence"
      presets={[
        { label: 'ABCBDAB', values: { a: 'ABCBDAB', b: 'BDCABA' } },
        { label: 'AGGTAB', values: { a: 'AGGTAB', b: 'GXTXAYB' } },
        { label: 'No match', values: { a: 'ABC', b: 'XYZ' } }
      ]}
      fields={[
        { key: 'a', label: 'String X', help: 'Up to 12 characters.' },
        { key: 'b', label: 'String Y', help: 'Up to 12 characters.' }
      ]}
      compute={(vals) => lcs(vals.a.trim(), vals.b.trim())}
      render={(step, used) => <LcsTable step={step} xs={used.a.trim()} ys={used.b.trim()} />}
    />
  );
}

function LcsTable({ step, xs, ys }) {
  const onPath = (i, j) => step.path.some(([pi, pj]) => pi === i && pj === j);
  return (
    <div className="space-y-2">
      <div className={`${WELL} overflow-x-auto`}>
        <table className="border-collapse mx-auto">
          <tbody>
            <tr>
              <Cell head>·</Cell>
              <Cell head>0</Cell>
              {[...ys].map((ch, j) => <Cell key={j} head>{ch}</Cell>)}
            </tr>
            {step.table.map((row, i) => (
              <tr key={i}>
                <Cell head>{i === 0 ? '0' : xs[i - 1]}</Cell>
                {row.map((val, j) => {
                  const active = step.cell && step.cell[0] === i && step.cell[1] === j && step.path.length === 0;
                  return <Cell key={j} active={active} hit={onPath(i, j)}>{val}</Cell>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {step.path.length > 0 && <p className="font-mono text-xs font-bold">LCS = "{step.lcs}" (length {step.lcs.length})</p>}
    </div>
  );
}

// ---------- Floyd–Warshall ----------

function FloydPanel() {
  return (
    <Panel
      prefix="floyd"
      title="Floyd–Warshall"
      presets={[
        { label: '4 vertices', values: { m: '0 3 - 7\n8 0 2 -\n5 - 0 1\n2 - - 0' } },
        { label: '3 vertices', values: { m: '0 4 11\n6 0 2\n3 - 0' } },
        { label: 'Disconnected', values: { m: '0 1 -\n- 0 -\n- - 0' } }
      ]}
      fields={[
        { key: 'm', label: 'Weight matrix', rows: 5, wide: true, help: 'One row per line, up to 8 vertices. Use "-" for no edge. Diagonal is treated as 0.' }
      ]}
      compute={(vals) => {
        const m = parseMatrix(vals.m);
        if (m.error) return m;
        return floydWarshall(m.value);
      }}
      render={(step) => (
        <div className={`${WELL} overflow-x-auto`}>
          <p className={LABEL}>{step.k === null ? 'D⁰' : `D after allowing vertex ${step.k}`}</p>
          <table className="border-collapse mx-auto">
            <tbody>
              <tr>
                <Cell head>·</Cell>
                {step.matrix.map((_, j) => <Cell key={j} head>{j}</Cell>)}
              </tr>
              {step.matrix.map((row, i) => (
                <tr key={i}>
                  <Cell head>{i}</Cell>
                  {row.map((val, j) => {
                    const changed = step.changed.some(([ci, cj]) => ci === i && cj === j);
                    const pivot = step.k !== null && (i === step.k || j === step.k);
                    return (
                      <Cell key={j} active={changed} className={pivot && !changed ? 'bg-[#E6DED4]' : ''}>
                        {val === null ? '∞' : val}
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    />
  );
}

// ---------- N-Queens ----------

function QueensPanel() {
  return (
    <Panel
      prefix="queens"
      title="N-Queens Backtracking"
      presets={[
        { label: 'N = 4', values: { n: '4' } },
        { label: 'N = 6', values: { n: '6' } },
        { label: 'N = 8', values: { n: '8' } },
        { label: 'N = 3 (none)', values: { n: '3' } }
      ]}
      fields={[{ key: 'n', label: 'Board size N', help: 'Integer 1 to 8. Stops at the first solution.' }]}
      compute={(vals) => {
        const n = parseOneInt(vals.n, 'N');
        if (n.error) return n;
        return nQueens(n.value);
      }}
      render={(step, used) => <QueensBoard step={step} n={Number(used.n)} />}
    />
  );
}

const EVENT_COLOR = { place: 'bg-[#F5B700]', conflict: 'bg-[#C0392B] text-[#F6F2EB]', backtrack: 'bg-[#102D69] text-[#F6F2EB]', solution: 'bg-[#F5B700]' };

function QueensBoard({ step, n }) {
  const cell = n > 6 ? 'w-8 h-8 sm:w-10 sm:h-10' : 'w-10 h-10 sm:w-12 sm:h-12';
  return (
    <div className={`${WELL} flex flex-col items-center gap-2`}>
      <div className="grid border-2 border-[#111111]" style={{ gridTemplateColumns: `repeat(${n}, auto)` }}>
        {Array.from({ length: n * n }, (_, idx) => {
          const r = Math.floor(idx / n);
          const c = idx % n;
          const queen = step.queens[r] === c;
          const marked = step.row === r && step.col === c;
          const dark = (r + c) % 2 === 1;
          const bg = marked && EVENT_COLOR[step.event] ? EVENT_COLOR[step.event] : dark ? 'bg-[#E6DED4]' : 'bg-[#F6F2EB]';
          return (
            <div key={idx} className={`${cell} ${bg} flex items-center justify-center text-lg sm:text-xl font-bold border border-[#111111]/30`}>
              {queen ? '♛' : marked && step.event === 'conflict' ? '✕' : ''}
            </div>
          );
        })}
      </div>
      <p className="font-mono text-xs font-bold uppercase">{step.event}</p>
    </div>
  );
}

// ---------- Subset sum ----------

function SubsetPanel() {
  return (
    <Panel
      prefix="subset"
      title="Subset Sum (Backtracking)"
      presets={[
        { label: '5 numbers', values: { nums: '3 5 6 7', target: '15' } },
        { label: 'Textbook', values: { nums: '5 10 12 13 15 18', target: '30' } },
        { label: 'No subset', values: { nums: '4 6 10', target: '5' } }
      ]}
      fields={[
        { key: 'nums', label: 'Numbers', help: 'Positive integers, 1 to 10 of them.' },
        { key: 'target', label: 'Target sum', help: 'Positive integer.' }
      ]}
      compute={(vals) => {
        const n = parseIntList(vals.nums, 'numbers');
        if (n.error) return n;
        const t = parseOneInt(vals.target, 'Target');
        if (t.error) return t;
        return subsetSum(n.value, t.value);
      }}
      render={(step) => (
        <div className={`${WELL} space-y-3`}>
          <div className="flex flex-wrap gap-2">
            {step.sorted.map((v, i) => {
              const inSet = i < step.index || (step.event === 'include' && i === step.index);
              const current = i === step.index && step.event !== 'none' && step.event !== 'solution';
              return (
                <span
                  key={i}
                  className={`min-w-10 px-2 py-1.5 text-center rounded-[2px] border-2 border-[#111111] font-mono text-sm font-bold ${
                    current ? 'bg-[#F5B700]' : inSet && step.chosen.includes(v) ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'
                  }`}
                >
                  {v}
                </span>
              );
            })}
          </div>
          <p className="font-mono text-xs font-bold">
            chosen = {'{'}{step.chosen.join(', ')}{'}'} · sum = {step.sum} · event = {step.event}
          </p>
        </div>
      )}
    />
  );
}

// ---------- Huffman ----------

function layoutTree(node, depth, nextX) {
  if (!node.left) {
    const x = nextX.v;
    nextX.v += 1;
    return { node, x, y: depth, kids: [] };
  }
  const l = layoutTree(node.left, depth + 1, nextX);
  const r = layoutTree(node.right, depth + 1, nextX);
  return { node, x: (l.x + r.x) / 2, y: depth, kids: [l, r] };
}

function flatten(t, nodes = [], edges = []) {
  nodes.push(t);
  t.kids.forEach((k, idx) => {
    edges.push({ from: t, to: k, bit: idx });
    flatten(k, nodes, edges);
  });
  return { nodes, edges };
}

function HuffmanSvg({ forest }) {
  const nextX = { v: 0 };
  const trees = forest.map((t) => layoutTree(t, 0, nextX));
  const all = { nodes: [], edges: [] };
  trees.forEach((t) => {
    const f = flatten(t);
    all.nodes.push(...f.nodes);
    all.edges.push(...f.edges);
  });
  const depth = Math.max(...all.nodes.map((n) => n.y));
  const sx = 52;
  const sy = 56;
  const w = Math.max(nextX.v, 1) * sx + 24;
  const h = (depth + 1) * sy + 28;
  const px = (x) => 12 + x * sx + sx / 2 - 12;
  const py = (y) => 22 + y * sy;
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label="Huffman forest" className="mx-auto max-w-none">
        {all.edges.map((e, i) => (
          <g key={i}>
            <line x1={px(e.from.x)} y1={py(e.from.y)} x2={px(e.to.x)} y2={py(e.to.y)} stroke="#111111" strokeWidth="2" />
            <text x={(px(e.from.x) + px(e.to.x)) / 2 + (e.bit ? 7 : -7)} y={(py(e.from.y) + py(e.to.y)) / 2} fontSize="10" fontWeight="700" fill="#102D69" textAnchor="middle">
              {e.bit}
            </text>
          </g>
        ))}
        {all.nodes.map((n, i) => {
          const leaf = n.node.symbol !== undefined;
          return (
            <g key={i}>
              <circle cx={px(n.x)} cy={py(n.y)} r="16" fill={leaf ? '#F5B700' : '#F6F2EB'} stroke="#111111" strokeWidth="2" />
              <text x={px(n.x)} y={py(n.y) + (leaf ? -1 : 4)} textAnchor="middle" fontSize="11" fontWeight="700" fill="#111111">
                {leaf ? n.node.symbol : n.node.freq}
              </text>
              {leaf && (
                <text x={px(n.x)} y={py(n.y) + 10} textAnchor="middle" fontSize="9" fontWeight="700" fill="#111111">
                  {n.node.freq}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function HuffmanPanel() {
  return (
    <Panel
      prefix="huff"
      title="Huffman Coding"
      presets={[
        { label: 'a–f', values: { f: 'a:5, b:9, c:12, d:13, e:16, f:45' } },
        { label: 'CLRS-lite', values: { f: 'A:15, B:6, C:7, D:12, E:25, F:4, G:6, H:1, I:15' } },
        { label: 'Two symbols', values: { f: 'x:3, y:7' } }
      ]}
      fields={[{ key: 'f', label: 'Symbol:frequency pairs', wide: true, help: 'Comma separated, 2 to 10 unique symbols, e.g. a:5, b:9.' }]}
      compute={(vals) => {
        const f = parseFreqs(vals.f);
        if (f.error) return f;
        return huffman(f.value);
      }}
      render={(step) => (
        <div className="space-y-3">
          <div className={WELL}>
            <HuffmanSvg forest={step.forest} />
          </div>
          {step.codes && (
            <div className={`${WELL} overflow-x-auto`}>
              <table className="border-collapse">
                <tbody>
                  <tr><Cell head>Symbol</Cell><Cell head>Code</Cell></tr>
                  {Object.entries(step.codes).map(([sym, code]) => (
                    <tr key={sym}><Cell>{sym}</Cell><Cell>{code}</Cell></tr>
                  ))}
                </tbody>
              </table>
              <p className="font-mono text-xs font-bold mt-2">Total weighted length = {step.totalBits} bits</p>
            </div>
          )}
        </div>
      )}
    />
  );
}

// ---------- Topological sort ----------

function GraphSvg({ n, edges, fill, label }) {
  const size = 260;
  const cx = size / 2;
  const r = n === 1 ? 0 : size / 2 - 32;
  const pos = Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    return [cx + r * Math.cos(a), cx + r * Math.sin(a)];
  });
  const R = 16;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[260px] mx-auto" role="img" aria-label="Directed graph">
      <defs>
        <marker id="a2-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="#111111" />
        </marker>
      </defs>
      {edges.map(([a, b], i) => {
        if (a === b) {
          return <circle key={i} cx={pos[a][0]} cy={pos[a][1] - R - 6} r="8" fill="none" stroke="#111111" strokeWidth="2" markerEnd="url(#a2-arrow)" />;
        }
        const [x1, y1] = pos[a];
        const [x2, y2] = pos[b];
        const d = Math.hypot(x2 - x1, y2 - y1) || 1;
        const ux = (x2 - x1) / d;
        const uy = (y2 - y1) / d;
        return (
          <line key={i} x1={x1 + ux * R} y1={y1 + uy * R} x2={x2 - ux * (R + 2)} y2={y2 - uy * (R + 2)} stroke="#111111" strokeWidth="2" markerEnd="url(#a2-arrow)" />
        );
      })}
      {pos.map(([x, y], v) => {
        const f = fill(v);
        return (
          <g key={v}>
            <circle cx={x} cy={y} r={R} fill={f.bg} stroke="#111111" strokeWidth="2" />
            <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill={f.fg}>{v}</text>
            {label && (
              <text x={x} y={y - R - 3} textAnchor="middle" fontSize="9" fontWeight="700" fill="#102D69">{label(v)}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

const TOPO_PRESETS = [
  { label: 'DAG', values: { n: '6', e: '5-2, 5-0, 4-0, 4-1, 2-3, 3-1', mode: 'kahn' } },
  { label: 'Courses', values: { n: '5', e: '0-1, 0-2, 1-3, 2-3, 3-4', mode: 'kahn' } },
  { label: 'Has cycle', values: { n: '4', e: '0-1, 1-2, 2-3, 3-1', mode: 'kahn' } }
];

function TopoPanel() {
  const [mode, setMode] = useSimInput('topo_mode', 'kahn', ['kahn', 'dfs']);
  return (
    <>
      <div className={`${CARD} flex flex-wrap items-center gap-2`}>
        <span className={`${LABEL} mb-0`}>Algorithm</span>
        {[['kahn', 'Kahn (in-degree)'], ['dfs', 'DFS finish order']].map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`${BTN} ${mode === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            {name}
          </button>
        ))}
      </div>
      <TopoRunner key={mode} mode={mode} />
    </>
  );
}

function TopoRunner({ mode }) {
  const kahn = mode === 'kahn';
  const compute = (vals) => {
    const n = parseOneInt(vals.n, 'Vertex count');
    if (n.error) return n;
    const e = parseEdges(vals.e);
    if (e.error) return e;
    return kahn ? topoKahn(n.value, e.value) : topoDfs(n.value, e.value);
  };
  return (
    <Panel
      prefix="topo"
      title={kahn ? "Topological Sort: Kahn's Algorithm" : 'Topological Sort: DFS'}
      presets={TOPO_PRESETS}
      fields={[
        { key: 'n', label: 'Vertices (0..n-1)', help: 'Integer 1 to 10.' },
        { key: 'e', label: 'Directed edges', help: 'Write from-to pairs separated by commas, e.g. 0-1, 1-2.' }
      ]}
      compute={compute}
      render={(step, used) => {
        const graph = { n: Number(used.n), edges: parseEdges(used.e).value };
        return kahn ? <KahnView step={step} graph={graph} /> : <DfsView step={step} graph={graph} />;
      }}
    />
  );
}

function Chips({ title, items, empty = 'empty' }) {
  return (
    <div>
      <span className={LABEL}>{title}</span>
      <div className="flex flex-wrap gap-1.5 min-h-8">
        {items.length === 0 && <span className="font-mono text-xs text-[#111111]/60">{empty}</span>}
        {items.map((v, i) => (
          <span key={i} className="min-w-8 px-2 py-1 text-center rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">{v}</span>
        ))}
      </div>
    </div>
  );
}

function KahnView({ step, graph }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className={WELL}>
        <GraphSvg
          n={graph.n}
          edges={graph.edges}
          label={(v) => `in ${step.indegree[v]}`}
          fill={(v) =>
            step.order.includes(v) ? { bg: '#102D69', fg: '#F6F2EB' } : step.queue.includes(v) ? { bg: '#F5B700', fg: '#111111' } : { bg: '#F6F2EB', fg: '#111111' }
          }
        />
      </div>
      <div className={`${WELL} space-y-3`}>
        <Chips title="Queue (in-degree 0)" items={step.queue} />
        <Chips title="Order so far" items={step.order} empty="none yet" />
        {step.cycle && <p className="font-mono text-xs font-bold text-[#C0392B]">Cycle detected: no valid order.</p>}
      </div>
    </div>
  );
}

function DfsView({ step, graph }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className={WELL}>
        <GraphSvg
          n={graph.n}
          edges={graph.edges}
          fill={(v) =>
            step.finished.includes(v) ? { bg: '#102D69', fg: '#F6F2EB' } : step.visiting.includes(v) ? { bg: '#F5B700', fg: '#111111' } : { bg: '#F6F2EB', fg: '#111111' }
          }
        />
        <p className="font-sans text-[11px] mt-1">White = unvisited · yellow = on the DFS stack · blue = finished</p>
      </div>
      <div className={`${WELL} space-y-3`}>
        <Chips title="Finish list" items={step.finished} empty="none yet" />
        <Chips title="Reverse finish (topological order)" items={step.order} empty="none yet" />
        {step.cycle && <p className="font-mono text-xs font-bold text-[#C0392B]">Cycle detected: no valid order.</p>}
      </div>
    </div>
  );
}

// ---------- entrypoint ----------

export default function Algo2Sim() {
  const [section, setSection] = useSimInput('section', 'knapsack', FEATURES.map((f) => f.id));
  const meta = FEATURES.find((f) => f.id === section) || FEATURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
                Algorithm Design Part 2
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                BCS401
              </span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              Dynamic programming, backtracking, greedy codes and graph orderings, one step at a time.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {meta.hint}
          </span>
        </div>
        <nav aria-label="Algorithm selector" className="flex flex-wrap gap-2 pt-3">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSection(item.id)}
                className={`${BTN} ${active ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {section === 'knapsack' && <KnapsackPanel key="knapsack" />}
      {section === 'lcs' && <LcsPanel key="lcs" />}
      {section === 'floyd' && <FloydPanel key="floyd" />}
      {section === 'queens' && <QueensPanel key="queens" />}
      {section === 'subset' && <SubsetPanel key="subset" />}
      {section === 'huffman' && <HuffmanPanel key="huffman" />}
      {section === 'topo' && <TopoPanel key="topo" />}
    </section>
  );
}
