import { Fragment, useState } from 'react';
import { useLinkRun, useSimForm, useSimInput } from './simInputs.js';
import { AlertTriangle, Binary, Calculator, GitBranch, Layers, Play, RotateCcw, Search } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { id3, kmeans, knn, linearRegression, perceptron } from './ml.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const PRESET_BTN = `${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`;

const FEATURES = [
  { id: 'kmeans', label: 'K-Means', hint: 'Clustering · Assign & Update', icon: Layers },
  { id: 'knn', label: 'KNN', hint: 'Distances · Neighbours · Vote', icon: Search },
  { id: 'perceptron', label: 'Perceptron', hint: 'Step Activation · Weight Updates', icon: Binary },
  { id: 'linreg', label: 'Linear Regression', hint: 'Gradient Descent · MSE', icon: Calculator },
  { id: 'id3', label: 'ID3 Tree', hint: 'Entropy · Information Gain', icon: GitBranch }
];

const PALETTE = ['#102D69', '#F5B700', '#991B1B', '#0E7C86', '#6B4F2A', '#111111', '#5B8C2A', '#B45309'];
const NEUTRAL = '#DCD2C6';

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

function parseLines(text) {
  return String(text ?? '')
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split(/[\s,]+/).filter(Boolean));
}

function toNum(token) {
  const s = String(token).trim();
  return s === '' ? NaN : Number(s);
}

function parseNumRows(text, label) {
  const rows = parseLines(text);
  if (rows.length === 0) return { error: `${label}: enter at least one row.` };
  const out = [];
  for (let i = 0; i < rows.length; i += 1) {
    const nums = rows[i].map(toNum);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `${label}: row ${i + 1} ("${rows[i].join(', ')}") must contain only numbers.` };
    }
    out.push(nums);
  }
  return { rows: out };
}

/** Rows whose last token is a text label: "x1, x2, label". */
function parseLabelledRows(text, label) {
  const rows = parseLines(text);
  if (rows.length === 0) return { error: `${label}: enter at least one row.` };
  const out = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].length < 2) return { error: `${label}: row ${i + 1} needs coordinates followed by a label.` };
    const lab = rows[i][rows[i].length - 1];
    const x = rows[i].slice(0, -1).map(toNum);
    if (x.some((v) => !Number.isFinite(v))) {
      return { error: `${label}: row ${i + 1} ("${rows[i].join(', ')}") needs numeric coordinates before the label.` };
    }
    out.push({ x, label: lab });
  }
  return { rows: out };
}

function parseInt10(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

function parseFloatStrict(raw) {
  const n = toNum(raw);
  return Number.isFinite(n) ? n : null;
}

const fmt = (v) => (v === null || v === undefined ? '—' : String(Math.round(v * 10000) / 10000));

// ---------------------------------------------------------------------------
// Shared UI pieces
// ---------------------------------------------------------------------------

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

function NoteBanner({ step, warn = false }) {
  return (
    <div
      role="status"
      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
        warn ? 'bg-[#FEE2E2] text-[#991B1B]' : step.done ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#DCD2C6] text-[#111111]'
      }`}
    >
      {step.note}
    </div>
  );
}

function PresetBar({ presets, onPick, children }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
      <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">Presets:</span>
      {presets.map((p) => (
        <button key={p.id} type="button" onClick={() => onPick(p)} className={PRESET_BTN}>
          {p.label}
        </button>
      ))}
      {children}
    </div>
  );
}

function Stat({ k, v }) {
  return (
    <div className={`${WELL} text-center`}>
      <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">{k}</div>
      <div className="font-heading text-xl font-bold leading-tight break-words">{v}</div>
    </div>
  );
}

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] font-bold">
      {items.map(([color, text]) => (
        <span key={text} className="inline-flex items-center gap-1">
          <span className="inline-block w-3 h-3 rounded-full border-2 border-[#111111]" style={{ background: color }} />
          {text}
        </span>
      ))}
    </div>
  );
}

/** Generic 2-D scatter canvas. `pts` fixes the axis range; children is a render function. */
function Plot({ pts, children, xLabel = 'x', yLabel = 'y', label = 'Scatter plot' }) {
  const W = 360;
  const H = 270;
  const L = 40;
  const R = 12;
  const T = 12;
  const B = 32;
  const all = pts.length ? pts : [[0, 0]];
  const span = (arr) => {
    let lo = Math.min(...arr);
    let hi = Math.max(...arr);
    if (!(hi > lo)) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.08;
    return [lo - pad, hi + pad];
  };
  const [x0, x1] = span(all.map((p) => p[0]));
  const [y0, y1] = span(all.map((p) => p[1]));
  const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const sy = (v) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [0, 1, 2, 3, 4];
  const tickLabel = (v) => String(Number(v.toPrecision(3)));
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      role="img"
      aria-label={label}
    >
      <defs>
        <clipPath id="ml-plot-clip">
          <rect x={L} y={T} width={W - L - R} height={H - T - B} />
        </clipPath>
      </defs>
      {ticks.map((i) => {
        const xv = x0 + ((x1 - x0) * i) / 4;
        const yv = y0 + ((y1 - y0) * i) / 4;
        return (
          <g key={i}>
            <line x1={sx(xv)} y1={T} x2={sx(xv)} y2={H - B} stroke="#111111" strokeOpacity="0.12" />
            <line x1={L} y1={sy(yv)} x2={W - R} y2={sy(yv)} stroke="#111111" strokeOpacity="0.12" />
            <text x={sx(xv)} y={H - B + 13} textAnchor="middle" fontSize="9" className="font-mono fill-[#111111]">
              {tickLabel(xv)}
            </text>
            <text x={L - 4} y={sy(yv) + 3} textAnchor="end" fontSize="9" className="font-mono fill-[#111111]">
              {tickLabel(yv)}
            </text>
          </g>
        );
      })}
      <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="none" stroke="#111111" strokeWidth="2" />
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize="10" className="font-tech font-bold fill-[#102D69]">
        {xLabel}
      </text>
      <text x={10} y={(T + H - B) / 2} textAnchor="middle" fontSize="10" transform={`rotate(-90 10 ${(T + H - B) / 2})`} className="font-tech font-bold fill-[#102D69]">
        {yLabel}
      </text>
      <g clipPath="url(#ml-plot-clip)">{children({ sx, sy, bounds: { x0, x1, y0, y1 } })}</g>
    </svg>
  );
}

const to2D = (v) => (v.length >= 2 ? [v[0], v[1]] : [v[0], 0]);

// ============================================================================
// 1. K-MEANS
// ============================================================================

const KMEANS_PRESETS = [
  { id: 'vtu1d', label: '1-D: 9 values, k=2', points: '2; 4; 10; 12; 3; 20; 30; 11; 25', k: '2', init: '2; 4', seed: '1' },
  {
    id: 'blobs',
    label: '2-D: 3 blobs, k=3',
    points: '1,1; 1.5,2; 2,1; 8,8; 8.5,9; 9,8; 1,9; 2,8.5; 1.5,9.5',
    k: '3',
    init: '',
    seed: '3'
  },
  { id: 'two', label: '2-D: 2 groups, k=2', points: '1,2; 2,1; 2,3; 3,2; 8,8; 9,7; 9,9; 10,8', k: '2', init: '1,2; 8,8', seed: '1' }
];

function runKmeans(cfg) {
  const pts = parseNumRows(cfg.points, 'Points');
  if (pts.error) return { error: pts.error };
  if (pts.rows[0].length > 2) return { error: 'Points: this view plots 1 or 2 coordinates per point.' };
  const k = parseInt10(cfg.k);
  if (k === null) return { error: 'k must be a whole number.' };
  const opts = {};
  if (cfg.init.trim()) {
    const init = parseNumRows(cfg.init, 'Initial centroids');
    if (init.error) return { error: init.error };
    opts.init = init.rows;
  } else {
    const seed = parseInt10(cfg.seed);
    if (seed === null || seed < 0) return { error: 'Seed must be a whole number, 0 or more.' };
    opts.seed = seed;
  }
  const steps = kmeans(pts.rows, k, opts);
  if (steps.error) return { error: steps.error };
  return { steps, points: pts.rows };
}

function KmeansPanel() {
  const [cfg, setCfg] = useSimForm('kmeans', KMEANS_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runKmeans(KMEANS_PRESETS[0]), runId: 1 }));

  function run(next = cfg) {
    const res = runKmeans(next);
    if (res.error) {
      setError(res.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...res, runId: prev.runId + 1 }));
  }
  const set = (key) => (e) => setCfg((c) => ({ ...c, [key]: e.target.value }));

  useLinkRun('kmeans', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar
          presets={KMEANS_PRESETS}
          onPick={(p) => {
            setCfg(p);
            run(p);
          }}
        />
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-6">
            <span className={LABEL}>Points (one per row or separated by ;)</span>
            <textarea rows={3} value={cfg.points} onChange={set('points')} aria-label="K-means points" className={INPUT} spellCheck={false} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>k</span>
            <input type="text" value={cfg.k} onChange={set('k')} aria-label="Number of clusters k" className={INPUT} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Seed</span>
            <input type="text" value={cfg.seed} onChange={set('seed')} aria-label="Random seed" className={INPUT} />
          </label>
          <label className="md:col-span-6">
            <span className={LABEL}>Initial centroids (optional, overrides seed)</span>
            <input type="text" value={cfg.init} onChange={set('init')} aria-label="Initial centroids" className={INPUT} spellCheck={false} />
          </label>
          <div className="md:col-span-6 flex gap-2">
            <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
              <Play className="w-3.5 h-3.5" /> Run K-Means
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => {
            const pts2 = sim.points.map(to2D);
            const dim1 = sim.points[0].length === 1;
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-7 space-y-2">
                    <Plot pts={[...pts2, ...step.centroids.map(to2D)]} xLabel={dim1 ? 'value' : 'x'} yLabel={dim1 ? '' : 'y'} label="K-means scatter plot">
                      {({ sx, sy }) => (
                        <>
                          {pts2.map(([x, y], i) => (
                            <circle
                              key={i}
                              cx={sx(x)}
                              cy={sy(y)}
                              r="5.5"
                              fill={step.assignments[i] < 0 ? NEUTRAL : PALETTE[step.assignments[i] % PALETTE.length]}
                              stroke="#111111"
                              strokeWidth="1.5"
                            />
                          ))}
                          {step.centroids.map((c, ci) => {
                            const [x, y] = to2D(c);
                            const cx = sx(x);
                            const cy = sy(y);
                            return (
                              <polygon
                                key={ci}
                                points={`${cx},${cy - 9} ${cx + 9},${cy} ${cx},${cy + 9} ${cx - 9},${cy}`}
                                fill={PALETTE[ci % PALETTE.length]}
                                stroke="#111111"
                                strokeWidth="2.5"
                              />
                            );
                          })}
                        </>
                      )}
                    </Plot>
                    <Legend
                      items={[
                        ...step.centroids.map((_, ci) => [PALETTE[ci % PALETTE.length], `Cluster ${ci + 1}`]),
                        [NEUTRAL, 'Unassigned']
                      ]}
                    />
                  </div>
                  <div className="md:col-span-5 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Stat k="Iteration" v={step.iteration} />
                      <Stat k="Changed" v={step.iteration === 0 ? '—' : step.moved ? 'Yes' : 'No'} />
                    </div>
                    <div className={`${WELL} overflow-x-auto`}>
                      <span className={LABEL}>Centroids & members</span>
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead>
                          <tr className="border-b-2 border-[#111111] font-tech uppercase text-[#102D69]">
                            <th className="p-1">Cluster</th>
                            <th className="p-1">Centroid</th>
                            <th className="p-1">Points</th>
                          </tr>
                        </thead>
                        <tbody>
                          {step.centroids.map((c, ci) => (
                            <tr key={ci} className="border-b border-[#111111]/20 align-top">
                              <td className="p-1 font-bold" style={{ color: ci === 1 ? '#8a6500' : PALETTE[ci % PALETTE.length] }}>
                                C{ci + 1}
                              </td>
                              <td className="p-1">({c.map(fmt).join(', ')})</td>
                              <td className="p-1">{step.clusters[ci].length ? step.clusters[ci].map((i) => `P${i + 1}`).join(' ') : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
                <NoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 2. KNN
// ============================================================================

const KNN_PRESETS = [
  {
    id: 'basic',
    label: 'Two classes, k=3',
    samples: '1,1,A; 2,1,A; 1,2,A; 6,5,B; 7,7,B; 6,7,B; 8,6,B',
    query: '3,3',
    k: '3'
  },
  {
    id: 'tie',
    label: 'Tie-break demo, k=4',
    samples: '1,1,Red; 2,2,Red; 3,1,Red; 5,5,Blue; 6,4,Blue; 7,6,Blue',
    query: '4,3',
    k: '4'
  },
  {
    id: 'three',
    label: 'Three classes, k=5',
    samples: '1,1,S; 1,2,S; 2,2,S; 5,5,M; 6,5,M; 5,6,M; 9,1,L; 9,2,L; 8,2,L',
    query: '5,4',
    k: '5'
  }
];

function runKnn(cfg) {
  const samples = parseLabelledRows(cfg.samples, 'Training samples');
  if (samples.error) return { error: samples.error };
  const q = parseNumRows(cfg.query, 'Query');
  if (q.error) return { error: q.error };
  if (q.rows.length !== 1) return { error: 'Query: enter exactly one point.' };
  const k = parseInt10(cfg.k);
  if (k === null) return { error: 'k must be a whole number.' };
  const steps = knn(samples.rows, q.rows[0], k);
  if (steps.error) return { error: steps.error };
  return { steps, samples: samples.rows, query: q.rows[0] };
}

function KnnPanel() {
  const [cfg, setCfg] = useSimForm('knn', KNN_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runKnn(KNN_PRESETS[0]), runId: 1 }));

  function run(next = cfg) {
    const res = runKnn(next);
    if (res.error) {
      setError(res.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...res, runId: prev.runId + 1 }));
  }
  const set = (key) => (e) => setCfg((c) => ({ ...c, [key]: e.target.value }));
  const labels = [...new Set(sim.samples.map((s) => s.label))].sort();
  const colorOf = (l) => PALETTE[labels.indexOf(l) % PALETTE.length];
  const plottable = sim.query.length <= 2;

  useLinkRun('knn', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar
          presets={KNN_PRESETS}
          onPick={(p) => {
            setCfg(p);
            run(p);
          }}
        />
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-7">
            <span className={LABEL}>Samples: coordinates then label (no spaces in labels)</span>
            <textarea rows={3} value={cfg.samples} onChange={set('samples')} aria-label="KNN training samples" className={INPUT} spellCheck={false} />
          </label>
          <label className="md:col-span-3">
            <span className={LABEL}>Query point</span>
            <input type="text" value={cfg.query} onChange={set('query')} aria-label="KNN query point" className={INPUT} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>k</span>
            <input type="text" value={cfg.k} onChange={set('k')} aria-label="KNN k" className={INPUT} />
          </label>
          <div className="md:col-span-12">
            <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
              <Play className="w-3.5 h-3.5" /> Classify
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => {
            const nearIdx = new Set(step.neighbours.map((n) => n.index));
            const rows = step.phase === 'distances' ? step.distances : [...step.distances].sort((a, b) => a.distance - b.distance || a.index - b.index);
            const q2 = to2D(sim.query);
            const voteEntries = Object.entries(step.votes);
            const maxVote = Math.max(1, ...voteEntries.map(([, c]) => c));
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-7 space-y-2">
                    {plottable ? (
                      <Plot pts={[...sim.samples.map((s) => to2D(s.x)), q2]} label="KNN scatter plot">
                        {({ sx, sy }) => (
                          <>
                            {step.phase !== 'distances' &&
                              step.neighbours.map((n) => {
                                const [x, y] = to2D(sim.samples[n.index].x);
                                return <line key={n.index} x1={sx(q2[0])} y1={sy(q2[1])} x2={sx(x)} y2={sy(y)} stroke="#111111" strokeWidth="1.5" strokeDasharray="4 3" />;
                              })}
                            {sim.samples.map((s, i) => {
                              const [x, y] = to2D(s.x);
                              return (
                                <g key={i}>
                                  {step.phase !== 'distances' && nearIdx.has(i) && <circle cx={sx(x)} cy={sy(y)} r="10" fill="none" stroke="#111111" strokeWidth="2.5" />}
                                  <circle cx={sx(x)} cy={sy(y)} r="5.5" fill={colorOf(s.label)} stroke="#111111" strokeWidth="1.5" />
                                </g>
                              );
                            })}
                            <polygon
                              points={`${sx(q2[0])},${sy(q2[1]) - 10} ${sx(q2[0]) + 10},${sy(q2[1])} ${sx(q2[0])},${sy(q2[1]) + 10} ${sx(q2[0]) - 10},${sy(q2[1])}`}
                              fill={step.predicted ? colorOf(step.predicted) : '#F6F2EB'}
                              stroke="#111111"
                              strokeWidth="3"
                            />
                          </>
                        )}
                      </Plot>
                    ) : (
                      <div className={`${WELL} font-mono text-xs font-bold`}>More than 2 coordinates: see the distance table (no plot).</div>
                    )}
                    <Legend items={[...labels.map((l) => [colorOf(l), l]), ['#F6F2EB', 'Query (diamond)']]} />
                  </div>
                  <div className="md:col-span-5 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Stat k="Phase" v={step.phase} />
                      <Stat k="Prediction" v={step.predicted ?? '—'} />
                    </div>
                    {voteEntries.length > 0 && (
                      <div className={WELL}>
                        <span className={LABEL}>Votes</span>
                        <div className="space-y-1">
                          {voteEntries.map(([l, c]) => (
                            <div key={l} className="flex items-center gap-2 font-mono text-xs font-bold">
                              <span className="w-14 truncate">{l}</span>
                              <div className="h-4 border-2 border-[#111111]" style={{ width: `${(c / maxVote) * 60}%`, background: colorOf(l) }} />
                              <span>{c}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="max-h-52 overflow-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]">
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead>
                          <tr className="border-b-2 border-[#111111] bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                            <th className="p-1.5">#</th>
                            <th className="p-1.5">Label</th>
                            <th className="p-1.5">Distance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((r) => (
                            <tr key={r.index} className={`border-b border-[#111111]/20 ${step.phase !== 'distances' && nearIdx.has(r.index) ? 'bg-[#F5B700]/50 font-bold' : ''}`}>
                              <td className="p-1.5">S{r.index + 1}</td>
                              <td className="p-1.5">{r.label}</td>
                              <td className="p-1.5">{fmt(r.distance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
                <NoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 3. PERCEPTRON
// ============================================================================

const PERCEPTRON_PRESETS = [
  { id: 'and', label: 'AND gate', samples: '0,0,0; 0,1,0; 1,0,0; 1,1,1', lr: '1', epochs: '20', w: '', b: '' },
  { id: 'or', label: 'OR gate', samples: '0,0,0; 0,1,1; 1,0,1; 1,1,1', lr: '0.5', epochs: '20', w: '0,0', b: '0' },
  { id: 'xor', label: 'XOR (never converges)', samples: '0,0,0; 0,1,1; 1,0,1; 1,1,0', lr: '1', epochs: '8', w: '', b: '' }
];

function runPerceptron(cfg) {
  const rows = parseNumRows(cfg.samples, 'Samples');
  if (rows.error) return { error: rows.error };
  if (rows.rows.some((r) => r.length < 2)) return { error: 'Samples: each row needs inputs followed by the target (0 or 1).' };
  const samples = rows.rows.map((r) => ({ x: r.slice(0, -1), y: r[r.length - 1] }));
  const lr = parseFloatStrict(cfg.lr);
  if (lr === null) return { error: 'Learning rate must be a number.' };
  const epochs = parseInt10(cfg.epochs);
  if (epochs === null) return { error: 'Epochs must be a whole number.' };
  const opts = { lr, epochs };
  if (cfg.w.trim()) {
    const w = parseNumRows(cfg.w, 'Initial weights');
    if (w.error) return { error: w.error };
    opts.w = w.rows[0];
  }
  if (cfg.b.trim()) {
    const b = parseFloatStrict(cfg.b);
    if (b === null) return { error: 'Initial bias must be a number.' };
    opts.b = b;
  }
  const steps = perceptron(samples, opts);
  if (steps.error) return { error: steps.error };
  return { steps, samples };
}

function PerceptronPanel() {
  const [cfg, setCfg] = useSimForm('perc', PERCEPTRON_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runPerceptron(PERCEPTRON_PRESETS[0]), runId: 1 }));

  function run(next = cfg) {
    const res = runPerceptron(next);
    if (res.error) {
      setError(res.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...res, runId: prev.runId + 1 }));
  }
  const set = (key) => (e) => setCfg((c) => ({ ...c, [key]: e.target.value }));
  const dim = sim.samples[0].x.length;

  useLinkRun('perc', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar
          presets={PERCEPTRON_PRESETS}
          onPick={(p) => {
            setCfg(p);
            run(p);
          }}
        />
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-6">
            <span className={LABEL}>Samples: inputs then target 0 or 1</span>
            <textarea rows={3} value={cfg.samples} onChange={set('samples')} aria-label="Perceptron samples" className={INPUT} spellCheck={false} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Learning rate</span>
            <input type="text" value={cfg.lr} onChange={set('lr')} aria-label="Learning rate" className={INPUT} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Epochs (1–200)</span>
            <input type="text" value={cfg.epochs} onChange={set('epochs')} aria-label="Epochs" className={INPUT} />
          </label>
          <label className="md:col-span-3">
            <span className={LABEL}>Initial weights (optional)</span>
            <input type="text" value={cfg.w} onChange={set('w')} aria-label="Initial weights" className={INPUT} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Initial bias</span>
            <input type="text" value={cfg.b} onChange={set('b')} aria-label="Initial bias" className={INPUT} />
          </label>
          <div className="md:col-span-7">
            <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
              <Play className="w-3.5 h-3.5" /> Train
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const history = sim.steps.slice(1, idx + 1);
            const cur = step.sample !== null ? sim.samples[step.sample] : null;
            const wrong = step.error !== null && step.error !== 0;
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-7 space-y-2">
                    {dim === 2 ? (
                      <Plot pts={sim.samples.map((s) => s.x)} xLabel="x1" yLabel="x2" label="Perceptron decision boundary">
                        {({ sx, sy, bounds }) => {
                          const [a, c] = step.weights;
                          let seg = null;
                          if (Math.abs(c) > 1e-12) seg = [[bounds.x0, -(a * bounds.x0 + step.bias) / c], [bounds.x1, -(a * bounds.x1 + step.bias) / c]];
                          else if (Math.abs(a) > 1e-12) seg = [[-step.bias / a, bounds.y0], [-step.bias / a, bounds.y1]];
                          return (
                            <>
                              {seg && <line x1={sx(seg[0][0])} y1={sy(seg[0][1])} x2={sx(seg[1][0])} y2={sy(seg[1][1])} stroke="#991B1B" strokeWidth="2.5" />}
                              {sim.samples.map((s, i) => (
                                <g key={i}>
                                  {i === step.sample && <circle cx={sx(s.x[0])} cy={sy(s.x[1])} r="11" fill="none" stroke="#111111" strokeWidth="2.5" />}
                                  <circle cx={sx(s.x[0])} cy={sy(s.x[1])} r="6" fill={s.y === 1 ? '#102D69' : '#F5B700'} stroke="#111111" strokeWidth="1.5" />
                                </g>
                              ))}
                            </>
                          );
                        }}
                      </Plot>
                    ) : (
                      <div className={`${WELL} font-mono text-xs font-bold`}>The boundary plot needs exactly 2 inputs; see the weight table.</div>
                    )}
                    <Legend items={[['#102D69', 'Target 1'], ['#F5B700', 'Target 0'], ['#991B1B', 'Boundary w·x + b = 0']]} />
                  </div>
                  <div className="md:col-span-5 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Stat k="Epoch" v={step.epoch} />
                      <Stat k="Errors in epoch" v={step.sample === null ? '—' : step.errorsInEpoch} />
                      <Stat k="Weights" v={`(${step.weights.map(fmt).join(', ')})`} />
                      <Stat k="Bias" v={fmt(step.bias)} />
                    </div>
                    {cur && (
                      <div className={`${WELL} font-mono text-xs font-bold space-y-0.5`}>
                        <div>x = ({step.x.join(', ')}), target = {step.target}</div>
                        <div>net = {fmt(step.net)} → output {step.output}</div>
                        <div className={wrong ? 'text-[#991B1B]' : ''}>error = {step.error}{wrong ? ' (update applied)' : ' (no update)'}</div>
                      </div>
                    )}
                  </div>
                </div>
                {history.length > 0 && (
                  <div className="max-h-44 overflow-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]">
                    <table className="w-full border-collapse text-left font-mono text-[11px]">
                      <thead>
                        <tr className="border-b-2 border-[#111111] bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                          <th className="p-1.5">Ep</th>
                          <th className="p-1.5">x</th>
                          <th className="p-1.5">Net</th>
                          <th className="p-1.5">Out/T</th>
                          <th className="p-1.5">w</th>
                          <th className="p-1.5">b</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.map((h, hi) => (
                          <tr key={hi} className={`border-b border-[#111111]/20 ${hi === history.length - 1 ? 'bg-[#F5B700]/50 font-bold' : ''} ${h.error ? 'text-[#991B1B]' : ''}`}>
                            <td className="p-1.5">{h.epoch}</td>
                            <td className="p-1.5">({h.x.join(',')})</td>
                            <td className="p-1.5">{fmt(h.net)}</td>
                            <td className="p-1.5">{h.output}/{h.target}</td>
                            <td className="p-1.5">({h.weights.map(fmt).join(',')})</td>
                            <td className="p-1.5">{fmt(h.bias)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <NoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 4. LINEAR REGRESSION
// ============================================================================

const LINREG_PRESETS = [
  { id: 'marks', label: 'Study hours vs marks', points: '1,35; 2,40; 3,50; 4,55; 5,65; 6,70', lr: '0.02', epochs: '100' },
  { id: 'exact', label: 'Exact line y = 2x + 1', points: '1,3; 2,5; 3,7; 4,9; 5,11', lr: '0.05', epochs: '100' },
  { id: 'diverge', label: 'Learning rate too large', points: '1,35; 2,40; 3,50; 4,55; 5,65; 6,70', lr: '0.3', epochs: '20' }
];

function runLinreg(cfg) {
  const pts = parseNumRows(cfg.points, 'Points');
  if (pts.error) return { error: pts.error };
  if (pts.rows.some((r) => r.length !== 2)) return { error: 'Points: every row must be "x, y".' };
  const lr = parseFloatStrict(cfg.lr);
  if (lr === null) return { error: 'Learning rate must be a number.' };
  const epochs = parseInt10(cfg.epochs);
  if (epochs === null) return { error: 'Epochs must be a whole number.' };
  const steps = linearRegression(pts.rows, { lr, epochs });
  if (steps.error) return { error: steps.error };
  return { steps, points: pts.rows };
}

function MseChart({ steps, upTo }) {
  const W = 360;
  const H = 110;
  const shown = steps.slice(0, upTo + 1).filter((s) => s.mse !== null);
  const maxMse = Math.max(1e-9, ...steps.filter((s) => s.mse !== null).map((s) => s.mse));
  const n = Math.max(1, steps.length - 1);
  const pts = shown.map((s) => `${12 + (s.epoch / n) * (W - 24)},${H - 14 - (s.mse / maxMse) * (H - 28)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]" role="img" aria-label="Mean squared error per epoch">
      <text x="14" y="11" fontSize="9" className="font-tech font-bold fill-[#102D69]">
        MSE per epoch (max {fmt(maxMse)})
      </text>
      <line x1="12" y1={H - 14} x2={W - 12} y2={H - 14} stroke="#111111" strokeWidth="1.5" />
      {shown.length > 1 && <polyline points={pts} fill="none" stroke="#102D69" strokeWidth="2.5" />}
      {shown.length > 0 && (
        <circle cx={pts.split(' ').pop().split(',')[0]} cy={pts.split(' ').pop().split(',')[1]} r="4.5" fill="#F5B700" stroke="#111111" strokeWidth="2" />
      )}
    </svg>
  );
}

function LinregPanel() {
  const [cfg, setCfg] = useSimForm('linreg', LINREG_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runLinreg(LINREG_PRESETS[0]), runId: 1 }));

  function run(next = cfg) {
    const res = runLinreg(next);
    if (res.error) {
      setError(res.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...res, runId: prev.runId + 1 }));
  }
  const set = (key) => (e) => setCfg((c) => ({ ...c, [key]: e.target.value }));

  useLinkRun('linreg', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar
          presets={LINREG_PRESETS}
          onPick={(p) => {
            setCfg(p);
            run(p);
          }}
        />
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-6">
            <span className={LABEL}>Points as "x, y" (one per row or separated by ;)</span>
            <textarea rows={3} value={cfg.points} onChange={set('points')} aria-label="Regression points" className={INPUT} spellCheck={false} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Learning rate</span>
            <input type="text" value={cfg.lr} onChange={set('lr')} aria-label="Learning rate" className={INPUT} />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Epochs (1–200)</span>
            <input type="text" value={cfg.epochs} onChange={set('epochs')} aria-label="Epochs" className={INPUT} />
          </label>
          <div className="md:col-span-2">
            <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB] w-full justify-center`}>
              <Play className="w-3.5 h-3.5" /> Fit
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const blown = step.w === null;
            const lastGood = [...sim.steps.slice(0, idx + 1)].reverse().find((s) => s.w !== null);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-7 space-y-2">
                    <Plot pts={sim.points} label="Regression scatter plot with fitted line">
                      {({ sx, sy, bounds }) => (
                        <>
                          {lastGood && (
                            <line
                              x1={sx(bounds.x0)}
                              y1={sy(lastGood.w * bounds.x0 + lastGood.b)}
                              x2={sx(bounds.x1)}
                              y2={sy(lastGood.w * bounds.x1 + lastGood.b)}
                              stroke={blown ? '#991B1B' : '#102D69'}
                              strokeWidth="2.5"
                            />
                          )}
                          {sim.points.map(([x, y], i) => (
                            <circle key={i} cx={sx(x)} cy={sy(y)} r="5" fill="#F5B700" stroke="#111111" strokeWidth="1.5" />
                          ))}
                        </>
                      )}
                    </Plot>
                    <MseChart steps={sim.steps} upTo={idx} />
                  </div>
                  <div className="md:col-span-5 space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <Stat k="Epoch" v={step.epoch} />
                      <Stat k="MSE" v={fmt(step.mse)} />
                      <Stat k="Slope w" v={fmt(step.w)} />
                      <Stat k="Intercept b" v={fmt(step.b)} />
                      <Stat k="∂L/∂w" v={fmt(step.gradW)} />
                      <Stat k="∂L/∂b" v={fmt(step.gradB)} />
                    </div>
                    <div className={`${WELL} font-mono text-[11px] font-bold`}>
                      Model: y = w·x + b · Loss: MSE = (1/n) Σ (w·x + b − y)²
                      <br />
                      Update: w ← w − lr·∂L/∂w, b ← b − lr·∂L/∂b
                    </div>
                  </div>
                </div>
                <NoteBanner step={step} warn={blown} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 5. ID3 DECISION TREE
// ============================================================================

const PLAY_TENNIS = `Outlook,Temperature,Humidity,Wind,PlayTennis
Sunny,Hot,High,Weak,No
Sunny,Hot,High,Strong,No
Overcast,Hot,High,Weak,Yes
Rain,Mild,High,Weak,Yes
Rain,Cool,Normal,Weak,Yes
Rain,Cool,Normal,Strong,No
Overcast,Cool,Normal,Strong,Yes
Sunny,Mild,High,Weak,No
Sunny,Cool,Normal,Weak,Yes
Rain,Mild,Normal,Weak,Yes
Sunny,Mild,Normal,Strong,Yes
Overcast,Mild,High,Strong,Yes
Overcast,Hot,Normal,Weak,Yes
Rain,Mild,High,Strong,No`;

const ID3_PRESETS = [
  { id: 'tennis', label: 'PlayTennis (14 rows)', csv: PLAY_TENNIS },
  {
    id: 'small',
    label: 'Small: Windy / Sunny',
    csv: `Sunny,Windy,Play
Yes,No,Yes
Yes,Yes,No
No,No,Yes
No,Yes,No
Yes,No,Yes
No,No,Yes`
  },
  {
    id: 'mixed',
    label: 'Impure leaf (majority vote)',
    csv: `Colour,Size,Fruit
Red,Small,Cherry
Red,Small,Cherry
Red,Small,Berry
Green,Large,Apple
Green,Large,Apple`
  }
];

function runId3(csv) {
  const lines = String(csv ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split(',').map((c) => c.trim()));
  if (lines.length < 2) return { error: 'Enter a header line and at least one data row (comma-separated).' };
  const header = lines[0];
  if (header.length < 2 || header.some((h) => !h)) return { error: 'Header needs at least 2 non-empty column names; the last column is the target.' };
  if (new Set(header).size !== header.length) return { error: 'Column names must be unique.' };
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].length !== header.length || lines[i].some((c) => !c)) {
      return { error: `Row ${i} must have ${header.length} non-empty comma-separated values.` };
    }
    rows.push(Object.fromEntries(header.map((h, c) => [h, lines[i][c]])));
  }
  const target = header[header.length - 1];
  const steps = id3(rows, header.slice(0, -1), target);
  if (steps.error) return { error: steps.error };
  return { steps, target };
}

function TreeNode({ node, path, label, reached, activeKey }) {
  const key = path.join('|');
  const isReached = reached.has(key);
  const isActive = key === activeKey;
  const body = node.leaf !== undefined ? `→ ${node.leaf}` : `[${node.attribute}?]`;
  return (
    <div className="space-y-1.5">
      <div
        className={`inline-block max-w-full break-words rounded-[2px] border-2 border-[#111111] px-2 py-1 font-mono text-xs font-bold ${
          isActive ? 'bg-[#F5B700] text-[#111111]' : isReached ? (node.leaf !== undefined ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]') : 'bg-[#DCD2C6] text-[#111111]/45 border-dashed'
        }`}
      >
        {label ? `${label} ` : ''}
        {body}
      </div>
      {node.branches && (
        <div className="ml-3 pl-3 border-l-2 border-[#111111] space-y-1.5">
          {Object.entries(node.branches).map(([v, sub]) => (
            <TreeNode key={v} node={sub} path={[...path, `${node.attribute}=${v}`]} label={`${node.attribute} = ${v}:`} reached={reached} activeKey={activeKey} />
          ))}
        </div>
      )}
    </div>
  );
}

function Id3Panel() {
  const [csv, setCsv] = useSimInput('id3_csv', ID3_PRESETS[0].csv);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runId3(ID3_PRESETS[0].csv), runId: 1 }));

  function run(text = csv) {
    const res = runId3(text);
    if (res.error) {
      setError(res.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...res, runId: prev.runId + 1 }));
  }
  const fullTree = sim.steps[sim.steps.length - 1].tree;

  useLinkRun('id3', () => run());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar
          presets={ID3_PRESETS}
          onPick={(p) => {
            setCsv(p.csv);
            run(p.csv);
          }}
        />
        <div className="mt-4 space-y-3">
          <label className="block">
            <span className={LABEL}>Table as CSV (first line = column names, last column = target)</span>
            <textarea rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} aria-label="ID3 training table" className={INPUT} spellCheck={false} />
          </label>
          <button type="button" onClick={() => run()} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
            <Play className="w-3.5 h-3.5" /> Build Tree
          </button>
          <button type="button" onClick={() => { setCsv(''); setError('Enter a header line and at least one data row (comma-separated).'); }} className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700] ml-2`}>
            <RotateCcw className="w-3.5 h-3.5" /> Clear
          </button>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const reached = new Set(sim.steps.slice(0, idx + 1).map((s) => s.path.join('|')));
            const maxGain = Math.max(1e-9, ...step.gains.map((g) => g.gain));
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className="md:col-span-6 space-y-3">
                    <div className="grid grid-cols-3 gap-2.5">
                      <Stat k="Rows" v={step.rows} />
                      <Stat k="Entropy" v={fmt(step.entropy)} />
                      <Stat k="Node" v={step.leaf !== null ? `Leaf: ${step.leaf}` : `Split: ${step.chosen}`} />
                    </div>
                    <div className={WELL}>
                      <span className={LABEL}>Path: {step.path.length ? step.path.join(' → ') : 'root'}</span>
                      {step.gains.length > 0 ? (
                        <div className="space-y-1.5 mt-1">
                          <div className="font-tech text-[11px] font-bold uppercase text-[#102D69]">Information gain per attribute</div>
                          {step.gains.map((g) => (
                            <div key={g.attribute} className="flex items-center gap-2 font-mono text-xs font-bold">
                              <span className="w-24 truncate shrink-0">{g.attribute}</span>
                              <div className={`h-4 border-2 border-[#111111] ${g.attribute === step.chosen ? 'bg-[#F5B700]' : 'bg-[#102D69]'}`} style={{ width: `${Math.max(2, (g.gain / maxGain) * 50)}%` }} />
                              <span>{fmt(g.gain)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="font-mono text-xs font-bold mt-1">No split needed: leaf node.</div>
                      )}
                    </div>
                  </div>
                  <div className="md:col-span-6">
                    <div className={`${WELL} overflow-x-auto`}>
                      <span className={LABEL}>Decision tree (target: {sim.target})</span>
                      <Fragment>
                        <TreeNode node={fullTree} path={[]} label="" reached={reached} activeKey={step.path.join('|')} />
                      </Fragment>
                    </div>
                  </div>
                </div>
                <NoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// MAIN SIMULATOR ENTRYPOINT
// ============================================================================

export default function MlSim() {
  const [section, setSection] = useSimInput('section', 'kmeans', FEATURES.map((f) => f.id));
  const activeMeta = FEATURES.find((f) => f.id === section) || FEATURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">Machine Learning Simulator</h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">BCS602</span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              Step through clustering, classification, neural and regression algorithms on your own data.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {activeMeta.hint}
          </span>
        </div>
        <nav aria-label="Machine learning algorithm selector" className="flex flex-wrap gap-2 pt-3">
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

      {section === 'kmeans' && <KmeansPanel />}
      {section === 'knn' && <KnnPanel />}
      {section === 'perceptron' && <PerceptronPanel />}
      {section === 'linreg' && <LinregPanel />}
      {section === 'id3' && <Id3Panel />}
    </section>
  );
}
