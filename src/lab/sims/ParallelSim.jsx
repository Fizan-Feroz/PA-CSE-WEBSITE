import React, { useState } from 'react';
import { useLinkRun, useSimForm, useSimInput } from './simInputs.js';
import { AlertTriangle, Cpu, LineChart, Network, Play, Rows3 } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  amdahlSpeedup,
  gustafsonSpeedup,
  mpiBroadcast,
  mpiGather,
  mpiReduce,
  mpiScatter,
  ompSchedule,
  speedupCurves
} from './parallel.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const PRESET_BTN = `${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`;

const FEATURES = [
  { id: 'laws', label: 'Speedup Laws', hint: 'Amdahl · Gustafson', icon: LineChart },
  { id: 'omp', label: 'OpenMP Schedule', hint: 'static · dynamic · guided', icon: Rows3 },
  { id: 'mpi', label: 'MPI Collectives', hint: 'Bcast · Scatter · Gather · Reduce', icon: Network }
];

function parseStrictInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

function parseStrictNum(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function splitTokens(raw) {
  return String(raw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
}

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

function PresetRow({ presets, onPick }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
      <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">Presets:</span>
      {presets.map((p) => (
        <button key={p.id} type="button" onClick={() => onPick(p)} className={PRESET_BTN}>
          {p.label}
        </button>
      ))}
    </div>
  );
}

function Stat({ k, v }) {
  return (
    <div className={`${WELL} text-center`}>
      <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">{k}</div>
      <div className="font-heading text-2xl font-bold leading-tight break-words">{v}</div>
    </div>
  );
}

// ============================================================================
// 1. SPEEDUP LAWS
// ============================================================================

const LAW_PRESETS = [
  { id: 'p90', label: 'p = 0.90, n = 16', p: '0.9', n: '16', max: '64' },
  { id: 'p50', label: 'p = 0.50, n = 8', p: '0.5', n: '8', max: '64' },
  { id: 'p99', label: 'p = 0.99, n = 256', p: '0.99', n: '256', max: '256' },
  { id: 'p100', label: 'Fully Parallel (p = 1)', p: '1', n: '32', max: '64' }
];

function computeLaws(pText, nText, maxText) {
  const p = parseStrictNum(pText);
  const n = parseStrictInt(nText);
  const max = parseStrictInt(maxText);
  if (p === null) return { error: 'Parallel fraction must be a number between 0 and 1.' };
  if (n === null) return { error: 'Processors must be an integer >= 1.' };
  if (max === null) return { error: 'Max processors must be an integer from 1 to 1024.' };
  const a = amdahlSpeedup(p, n);
  if (a.error) return { error: a.error };
  const g = gustafsonSpeedup(p, n);
  if (g.error) return { error: g.error };
  const c = speedupCurves(p, max);
  if (c.error) return { error: c.error };
  return { p, n, a, g, c };
}

function CurveChart({ curves, n }) {
  const W = 360;
  const H = 240;
  const padL = 40;
  const padR = 12;
  const padT = 14;
  const padB = 34;
  const pts = curves.points;
  const maxN = pts[pts.length - 1].n;
  const maxY = Math.max(2, ...pts.map((q) => Math.max(q.amdahl, q.gustafson)));
  const sx = (x) => padL + (maxN === 1 ? 0 : ((x - 1) / (maxN - 1)) * (W - padL - padR));
  const sy = (y) => H - padB - (y / maxY) * (H - padT - padB);
  const path = (key) => pts.map((q, i) => `${i === 0 ? 'M' : 'L'}${sx(q.n).toFixed(1)},${sy(q[key]).toFixed(1)}`).join(' ');
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxY);
  const limit = Number.isFinite(curves.amdahlLimit) ? curves.amdahlLimit : null;
  const markN = Math.min(n, maxN);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      role="img"
      aria-label="Amdahl and Gustafson speedup curves"
    >
      {yTicks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} stroke="#111111" strokeOpacity="0.15" />
          <text x={padL - 4} y={sy(t) + 3} textAnchor="end" className="font-mono text-[9px] fill-[#111111]">
            {Number(t.toFixed(1))}
          </text>
        </g>
      ))}
      <line x1={padL} x2={padL} y1={padT} y2={H - padB} stroke="#111111" strokeWidth="2" />
      <line x1={padL} x2={W - padR} y1={H - padB} y2={H - padB} stroke="#111111" strokeWidth="2" />
      <text x={padL} y={H - padB + 12} textAnchor="middle" className="font-mono text-[9px] fill-[#111111]">1</text>
      <text x={W - padR} y={H - padB + 12} textAnchor="end" className="font-mono text-[9px] fill-[#111111]">{maxN}</text>
      <text x={(padL + W - padR) / 2} y={H - 6} textAnchor="middle" className="font-tech text-[10px] font-bold uppercase fill-[#102D69]">
        processors n
      </text>
      <text x={10} y={padT + 4} className="font-tech text-[10px] font-bold uppercase fill-[#102D69]">S</text>
      {limit !== null && limit <= maxY && (
        <g>
          <line x1={padL} x2={W - padR} y1={sy(limit)} y2={sy(limit)} stroke="#991B1B" strokeWidth="1.5" strokeDasharray="5 3" />
          <text x={W - padR - 2} y={sy(limit) - 3} textAnchor="end" className="font-mono text-[9px] font-bold fill-[#991B1B]">
            limit 1/(1-p) = {limit}
          </text>
        </g>
      )}
      <path d={path('gustafson')} fill="none" stroke="#F5B700" strokeWidth="3" />
      <path d={path('amdahl')} fill="none" stroke="#102D69" strokeWidth="3" />
      <line x1={sx(markN)} x2={sx(markN)} y1={padT} y2={H - padB} stroke="#111111" strokeWidth="1.5" strokeDasharray="2 3" />
      <text x={sx(markN)} y={padT + 8} textAnchor={markN > maxN / 2 ? 'end' : 'start'} className="font-mono text-[9px] font-bold fill-[#111111]">
        {markN > maxN / 2 ? '' : ' '}n={markN}
      </text>
    </svg>
  );
}

function LawsPanel() {
  const [pText, setPText] = useSimInput('laws_p', '0.9');
  const [nText, setNText] = useSimInput('laws_n', '16');
  const [maxText, setMaxText] = useSimInput('laws_max', '64');
  const result = computeLaws(pText, nText, maxText);

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={LAW_PRESETS}
          onPick={(p) => {
            setPText(p.p);
            setNText(p.n);
            setMaxText(p.max);
          }}
        />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label>
            <span className={LABEL}>Parallel fraction p (0–1)</span>
            <input type="text" value={pText} onChange={(e) => setPText(e.target.value)} aria-label="Parallel fraction" className={INPUT} />
          </label>
          <label>
            <span className={LABEL}>Processors n</span>
            <input type="text" value={nText} onChange={(e) => setNText(e.target.value)} aria-label="Processors" className={INPUT} />
          </label>
          <label>
            <span className={LABEL}>Chart up to n (1–1024)</span>
            <input type="text" value={maxText} onChange={(e) => setMaxText(e.target.value)} aria-label="Max processors" className={INPUT} />
          </label>
        </div>
        <ErrorBanner message={result.error} />
      </div>

      {!result.error && (
        <div className={`${CARD} space-y-3`}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
            <Stat k="Amdahl S" v={result.a.speedup} />
            <Stat k="Amdahl Eff." v={result.a.efficiency} />
            <Stat k="Gustafson S" v={result.g.speedup} />
            <Stat k="Gustafson Eff." v={result.g.efficiency} />
          </div>
          <CurveChart curves={result.c} n={result.n} />
          <div className="flex flex-wrap gap-3 font-tech text-[11px] font-bold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-5 h-1.5 bg-[#102D69] border border-[#111111]" /> Amdahl (fixed size)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-5 h-1.5 bg-[#F5B700] border border-[#111111]" /> Gustafson (scaled)
            </span>
          </div>
          <div className="rounded-[2px] border-2 border-[#111111] bg-[#DCD2C6] px-3 py-2 font-mono text-xs font-bold space-y-1.5">
            <div>{result.a.note}</div>
            <div>{result.g.note}</div>
            <div className="text-[#102D69]">{result.c.note}</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. OPENMP SCHEDULING
// ============================================================================

const THREAD_COLORS = ['#102D69', '#F5B700', '#8A2B1E', '#2F6B4F', '#6B4F9A', '#B5651D', '#1F7A8C', '#7A7A7A'];
const threadColor = (t) => THREAD_COLORS[t % THREAD_COLORS.length];
const threadText = (t) => (['#F5B700'].includes(threadColor(t)) ? '#111111' : '#F6F2EB');

const OMP_PRESETS = [
  { id: 'static-eq', label: 'Static, Equal Work', iterations: '16', threads: '4', kind: 'static', chunk: '', costs: '' },
  { id: 'static-skew', label: 'Static, Skewed Cost', iterations: '12', threads: '3', kind: 'static', chunk: '', costs: '1 1 1 1 2 2 2 2 4 4 4 4' },
  { id: 'dyn-skew', label: 'Dynamic, Skewed Cost', iterations: '12', threads: '3', kind: 'dynamic', chunk: '1', costs: '1 1 1 1 2 2 2 2 4 4 4 4' },
  { id: 'guided', label: 'Guided', iterations: '32', threads: '4', kind: 'guided', chunk: '2', costs: '' },
  { id: 'static-c2', label: 'Static, chunk 2', iterations: '16', threads: '4', kind: 'static', chunk: '2', costs: '' }
];

function runOmp(f) {
  const iterations = parseStrictInt(f.iterations);
  const threads = parseStrictInt(f.threads);
  if (iterations === null) return { error: 'Iterations must be an integer from 1 to 200.' };
  if (threads === null) return { error: 'Threads must be an integer from 1 to 16.' };
  let chunk;
  if (String(f.chunk).trim() !== '') {
    chunk = parseStrictInt(f.chunk);
    if (chunk === null) return { error: 'Chunk size must be an integer >= 1 (or leave blank for the default).' };
  }
  let costs;
  if (String(f.costs).trim() !== '') {
    const tokens = splitTokens(f.costs);
    costs = tokens.map(parseStrictNum);
    if (costs.some((c) => c === null)) return { error: 'Costs must be numbers separated by spaces or commas.' };
    if (costs.length !== iterations) return { error: `Costs list has ${costs.length} values but there are ${iterations} iterations.` };
  }
  const steps = ompSchedule(iterations, threads, f.kind, chunk, costs);
  if (steps.error) return { error: steps.error };
  return { steps, threads };
}

function OmpGantt({ step, threads }) {
  const total = Math.max(step.makespan, 1);
  const labelW = 34;
  const W = 420;
  const rowH = 24;
  const H = threads * rowH + 30;
  const plotW = W - labelW - 8;
  const sx = (t) => labelW + (t / total) * plotW;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Number((f * total).toFixed(1)));
  const latest = step.chunk;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      style={{ minWidth: 300 }}
      role="img"
      aria-label="Thread timeline"
    >
      {Array.from({ length: threads }, (_, t) => (
        <g key={t}>
          <text x={labelW - 4} y={t * rowH + 17} textAnchor="end" className="font-mono text-[10px] font-bold fill-[#102D69]">
            T{t}
          </text>
          <line x1={labelW} x2={W - 8} y1={t * rowH + rowH} y2={t * rowH + rowH} stroke="#111111" strokeOpacity="0.15" />
        </g>
      ))}
      {step.chunks.map((c, i) => {
        const isLatest = c === latest || (c.thread === latest.thread && c.start === latest.start && c.from === latest.from);
        const w = Math.max(sx(c.end) - sx(c.start), 1);
        return (
          <g key={i}>
            <rect
              x={sx(c.start)}
              y={c.thread * rowH + 3}
              width={w}
              height={rowH - 6}
              fill={threadColor(c.thread)}
              stroke={isLatest ? '#F5B700' : '#111111'}
              strokeWidth={isLatest ? 3 : 1.5}
              rx={2}
            />
            {w > 22 && (
              <text
                x={sx(c.start) + w / 2}
                y={c.thread * rowH + 16}
                textAnchor="middle"
                fill={threadText(c.thread)}
                className="font-mono text-[9px] font-bold"
              >
                {c.from === c.to ? c.from : `${c.from}-${c.to}`}
              </text>
            )}
          </g>
        );
      })}
      <line x1={labelW} x2={W - 8} y1={threads * rowH} y2={threads * rowH} stroke="#111111" strokeWidth="2" />
      {ticks.map((t, i) => (
        <text key={i} x={sx(t)} y={threads * rowH + 14} textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'} className="font-mono text-[9px] fill-[#111111]">
          {t}
        </text>
      ))}
    </svg>
  );
}

function OmpPanel() {
  const [form, setForm] = useSimForm('omp', OMP_PRESETS[2]);
  const [sim, setSim] = useState(() => ({ ...runOmp(OMP_PRESETS[2]), runId: 1 }));
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const run = (f = form) => setSim((prev) => ({ ...runOmp(f), runId: prev.runId + 1 }));

  useLinkRun('omp', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={OMP_PRESETS}
          onPick={(p) => {
            setForm(p);
            run(p);
          }}
        />
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label>
            <span className={LABEL}>Iterations (1–200)</span>
            <input type="text" value={form.iterations} onChange={(e) => set('iterations', e.target.value)} aria-label="Iterations" className={INPUT} />
          </label>
          <label>
            <span className={LABEL}>Threads (1–16)</span>
            <input type="text" value={form.threads} onChange={(e) => set('threads', e.target.value)} aria-label="Threads" className={INPUT} />
          </label>
          <label>
            <span className={LABEL}>Schedule</span>
            <select value={form.kind} onChange={(e) => set('kind', e.target.value)} aria-label="Schedule kind" className={INPUT}>
              <option value="static">static</option>
              <option value="dynamic">dynamic</option>
              <option value="guided">guided</option>
            </select>
          </label>
          <label>
            <span className={LABEL}>Chunk (blank = default)</span>
            <input type="text" value={form.chunk} onChange={(e) => set('chunk', e.target.value)} aria-label="Chunk size" className={INPUT} placeholder="auto" />
          </label>
        </div>
        <label className="block mt-3">
          <span className={LABEL}>Per-iteration cost (blank = 1 each; one value per iteration)</span>
          <input type="text" value={form.costs} onChange={(e) => set('costs', e.target.value)} aria-label="Iteration costs" className={INPUT} placeholder="e.g. 1 1 2 2 4 4" spellCheck={false} />
        </label>
        <div className="mt-3">
          <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
            <Play className="w-3.5 h-3.5" /> Run Schedule
          </button>
        </div>
        <ErrorBanner message={sim.error} />
      </div>

      {sim.steps && (
        <div className={CARD}>
          <StepPlayer
            key={sim.runId}
            steps={sim.steps}
            render={(step) => {
              const busy = step.threadTime;
              const total = busy.reduce((a, b) => a + b, 0);
              const balance = step.makespan > 0 ? total / (step.makespan * sim.threads) : 1;
              return (
                <div className="space-y-3">
                  <div className={`${WELL} overflow-x-auto`}>
                    <span className={LABEL}>Thread Timeline (time →)</span>
                    <OmpGantt step={step} threads={sim.threads} />
                  </div>
                  <div className={WELL}>
                    <span className={LABEL}>Iteration → Thread Owner</span>
                    <div className="flex flex-wrap gap-1">
                      {step.owner.map((o, i) => {
                        const inLatest = i >= step.chunk.from && i <= step.chunk.to;
                        return (
                          <span
                            key={i}
                            title={`iteration ${i}: ${o === null ? 'unassigned' : `thread ${o}`}`}
                            className={`min-w-8 px-1 py-0.5 rounded-[2px] border-2 text-center font-mono text-[10px] font-bold ${
                              inLatest ? 'border-[#F5B700] outline outline-2 outline-[#111111]' : 'border-[#111111]'
                            }`}
                            style={
                              o === null
                                ? { background: '#F6F2EB', color: '#11111166' }
                                : { background: threadColor(o), color: threadText(o) }
                            }
                          >
                            <div className="opacity-80">{i}</div>
                            <div>{o === null ? '·' : `T${o}`}</div>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                    <Stat k="Makespan" v={step.makespan} />
                    <Stat k="Busiest / Idlest" v={`${Math.max(...busy)} / ${Math.min(...busy)}`} />
                    <Stat k="Load Balance" v={`${Math.round(balance * 100)}%`} />
                  </div>
                  <NoteBanner step={step} />
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. MPI COLLECTIVES
// ============================================================================

const MPI_OPS = [
  { id: 'bcast', label: 'Bcast' },
  { id: 'scatter', label: 'Scatter' },
  { id: 'gather', label: 'Gather' },
  { id: 'reduce', label: 'Reduce' }
];

const MPI_PRESETS = [
  { id: 'bcast8', label: 'Bcast, 8 ranks', op: 'bcast', ranks: '8', root: '0', data: '42', reduceOp: 'sum' },
  { id: 'bcast-root3', label: 'Bcast, root 3 of 6', op: 'bcast', ranks: '6', root: '3', data: '7', reduceOp: 'sum' },
  { id: 'scatter4', label: 'Scatter, 4 ranks', op: 'scatter', ranks: '4', root: '0', data: '1 2 3 4 5 6 7 8', reduceOp: 'sum' },
  { id: 'gather4', label: 'Gather, 4 ranks', op: 'gather', ranks: '4', root: '0', data: '10 20 30 40', reduceOp: 'sum' },
  { id: 'reduce8', label: 'Reduce sum, 8 ranks', op: 'reduce', ranks: '8', root: '0', data: '1 2 3 4 5 6 7 8', reduceOp: 'sum' },
  { id: 'reduce-max', label: 'Reduce max, 5 ranks', op: 'reduce', ranks: '5', root: '2', data: '4 9 2 7 5', reduceOp: 'max' }
];

const DATA_HINT = {
  bcast: 'Value to broadcast (one token)',
  scatter: 'Root array (length must be a multiple of ranks)',
  gather: 'One value per rank, in rank order',
  reduce: 'One number per rank, in rank order'
};

const tokenValue = (t) => (parseStrictNum(t) !== null ? Number(t) : t);

function runMpi(f) {
  const ranks = parseStrictInt(f.ranks);
  const root = parseStrictInt(f.root);
  if (ranks === null) return { error: 'Ranks must be an integer from 1 to 16.' };
  if (root === null) return { error: 'Root must be an integer.' };
  const tokens = splitTokens(f.data);
  let steps;
  if (f.op === 'bcast') {
    if (tokens.length === 0) return { error: 'Broadcast value is required.' };
    if (tokens.length > 1) return { error: 'Broadcast takes a single value; use Scatter to split an array.' };
    steps = mpiBroadcast(ranks, root, tokenValue(tokens[0]));
  } else if (f.op === 'scatter') {
    steps = mpiScatter(ranks, root, tokens.map(tokenValue));
  } else if (f.op === 'gather') {
    steps = mpiGather(ranks, root, tokens.map(tokenValue));
  } else {
    const nums = tokens.map(parseStrictNum);
    if (nums.some((n) => n === null)) return { error: 'Reduce values must all be numbers.' };
    steps = mpiReduce(ranks, root, nums, f.reduceOp);
  }
  if (steps.error) return { error: steps.error };
  return { steps, ranks, root, op: f.op };
}

function cellText(v) {
  if (v === null || v === undefined) return '·';
  if (Array.isArray(v)) return v.length === 1 ? String(v[0]) : `[${v.join(',')}]`;
  return String(v);
}

function MpiDiagram({ step, ranks, root, op }) {
  const cx = 160;
  const cy = 150;
  const R = ranks === 1 ? 0 : 108;
  const boxW = ranks > 10 ? 38 : 48;
  const pos = Array.from({ length: ranks }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / ranks;
    return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) };
  });
  const cells = op === 'reduce' ? step.partial : step.held;
  const arrowId = `mpi-arrow-${op}`;
  return (
    <svg
      viewBox="0 0 320 300"
      className="w-full max-w-[360px] mx-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      role="img"
      aria-label="MPI ranks and messages"
    >
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#102D69" />
        </marker>
      </defs>
      {step.messages.map((m, i) => {
        const a = pos[m.from];
        const b = pos[m.to];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const trim = 20;
        return (
          <line
            key={i}
            x1={a.x + (dx / len) * trim}
            y1={a.y + (dy / len) * trim}
            x2={b.x - (dx / len) * trim}
            y2={b.y - (dy / len) * trim}
            stroke="#102D69"
            strokeWidth="2.5"
            markerEnd={`url(#${arrowId})`}
          />
        );
      })}
      {pos.map((p, i) => {
        const text = cellText(cells[i]);
        const empty = cells[i] === null || cells[i] === undefined;
        const receiving = step.messages.some((m) => m.to === i);
        const fill = receiving ? '#F5B700' : empty ? '#E6DED4' : '#102D69';
        const textFill = receiving || empty ? '#111111' : '#F6F2EB';
        return (
          <g key={i}>
            <rect x={p.x - boxW / 2} y={p.y - 16} width={boxW} height={32} rx={2} fill={fill} stroke="#111111" strokeWidth={i === root ? 3.5 : 2} />
            <text x={p.x} y={p.y - 4} textAnchor="middle" fill={textFill} className="font-mono text-[8px] font-bold" opacity="0.8">
              {i === root ? `P${i}★` : `P${i}`}
            </text>
            <text x={p.x} y={p.y + 9} textAnchor="middle" fill={textFill} className="font-mono text-[10px] font-bold">
              {text.length > 7 ? `${text.slice(0, 6)}…` : text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function MpiPanel() {
  const [form, setForm] = useSimForm('mpi', MPI_PRESETS[0]);
  const [sim, setSim] = useState(() => ({ ...runMpi(MPI_PRESETS[0]), runId: 1 }));
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const run = (f = form) => setSim((prev) => ({ ...runMpi(f), runId: prev.runId + 1 }));

  useLinkRun('mpi', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={MPI_PRESETS}
          onPick={(p) => {
            setForm(p);
            run(p);
          }}
        />
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="MPI operation">
          {MPI_OPS.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={form.op === o.id}
              onClick={() => set('op', o.id)}
              className={`${BTN} ${form.op === o.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
            >
              MPI_{o.label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label>
            <span className={LABEL}>Ranks (1–16)</span>
            <input type="text" value={form.ranks} onChange={(e) => set('ranks', e.target.value)} aria-label="Ranks" className={INPUT} />
          </label>
          <label>
            <span className={LABEL}>Root rank</span>
            <input type="text" value={form.root} onChange={(e) => set('root', e.target.value)} aria-label="Root rank" className={INPUT} />
          </label>
          {form.op === 'reduce' && (
            <label>
              <span className={LABEL}>Operation</span>
              <select value={form.reduceOp} onChange={(e) => set('reduceOp', e.target.value)} aria-label="Reduce operation" className={INPUT}>
                <option value="sum">MPI_SUM</option>
                <option value="prod">MPI_PROD</option>
                <option value="max">MPI_MAX</option>
                <option value="min">MPI_MIN</option>
              </select>
            </label>
          )}
        </div>
        <label className="block mt-3">
          <span className={LABEL}>{DATA_HINT[form.op]}</span>
          <input type="text" value={form.data} onChange={(e) => set('data', e.target.value)} aria-label="MPI data" className={INPUT} spellCheck={false} />
        </label>
        <div className="mt-3">
          <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
            <Play className="w-3.5 h-3.5" /> Run MPI_{MPI_OPS.find((o) => o.id === form.op).label}
          </button>
        </div>
        <ErrorBanner message={sim.error} />
      </div>

      {sim.steps && (
        <div className={CARD}>
          <StepPlayer
            key={sim.runId}
            steps={sim.steps}
            render={(step) => {
              const cells = sim.op === 'reduce' ? step.partial : step.held;
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                    <div className={`${WELL} md:col-span-6`}>
                      <MpiDiagram step={step} ranks={sim.ranks} root={sim.root} op={sim.op} />
                      <p className="mt-2 font-mono text-[10px] text-[#111111]/70 text-center">
                        ★ = root · gold box = receiving this step · arrows = messages
                      </p>
                    </div>
                    <div className="md:col-span-6 space-y-3">
                      <div className={`${WELL} overflow-x-auto`}>
                        <span className={LABEL}>Per-Rank Memory</span>
                        <table className="w-full border-collapse text-left font-mono text-[11px]">
                          <thead>
                            <tr className="border-b-2 border-[#111111] font-tech uppercase text-[#102D69]">
                              <th className="p-1">Rank</th>
                              <th className="p-1">{sim.op === 'reduce' ? 'Partial' : 'Holds'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {cells.map((c, i) => (
                              <tr key={i} className={`border-b border-[#111111]/20 ${step.messages.some((m) => m.to === i) ? 'bg-[#F5B700]/45 font-bold' : ''}`}>
                                <td className="p-1">{i === sim.root ? `${i} (root)` : i}</td>
                                <td className="p-1 break-all">{c === null ? '—' : Array.isArray(c) ? `[${c.join(', ')}]` : String(c)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {sim.op === 'gather' && (
                        <div className={WELL}>
                          <span className={LABEL}>Root Receive Buffer</span>
                          <div className="flex flex-wrap gap-1.5">
                            {step.collected.map((v, i) => (
                              <span
                                key={i}
                                className={`min-w-10 px-2 py-0.5 rounded-[2px] border-2 border-[#111111] text-center font-mono text-xs font-bold ${
                                  v === null ? 'bg-[#F6F2EB] text-[#111111]/45' : 'bg-[#102D69] text-[#F6F2EB]'
                                }`}
                              >
                                {v === null ? '—' : String(v)}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {sim.op === 'reduce' && (
                        <Stat k={`Result at root ${sim.root}`} v={step.result === null ? '—' : step.result} />
                      )}
                    </div>
                  </div>
                  <NoteBanner step={step} />
                </div>
              );
            }}
          />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// MAIN ENTRYPOINT
// ============================================================================

export default function ParallelSim() {
  const [section, setSection] = useSimInput('section', 'laws', FEATURES.map((f) => f.id));
  const meta = FEATURES.find((f) => f.id === section) || FEATURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
                Parallel Computing Simulator
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                BCS702
              </span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              Speedup laws, OpenMP loop scheduling and MPI collective communication, step by step.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            <Cpu className="w-3.5 h-3.5" /> {meta.hint}
          </span>
        </div>
        <nav aria-label="Parallel computing feature selector" className="flex flex-wrap gap-2 pt-3">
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

      {section === 'laws' && <LawsPanel />}
      {section === 'omp' && <OmpPanel />}
      {section === 'mpi' && <MpiPanel />}
    </section>
  );
}
