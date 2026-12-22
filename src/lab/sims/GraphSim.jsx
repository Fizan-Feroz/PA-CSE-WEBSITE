import React, { useMemo, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { bfs, dfs, dijkstra, kruskal, prim } from './graph.js';
import { readSimInput, useLinkRun, useShareSimInput, useSimInput } from './simInputs.js';

const BUTTON =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const CELL_INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1 font-mono text-xs outline-none focus:bg-white';

const ALGORITHMS = [
  { id: 'bfs', label: 'BFS', needsStart: true, supportsDirected: true, desc: 'Breadth-First Traversal (Queue)' },
  { id: 'dfs', label: 'DFS', needsStart: true, supportsDirected: true, desc: 'Depth-First Traversal (Stack)' },
  { id: 'dijkstra', label: 'Dijkstra', needsStart: true, supportsDirected: true, desc: 'Single-Source Shortest Path' },
  { id: 'prim', label: "Prim's MST", needsStart: true, supportsDirected: false, desc: 'Greedy Minimum Spanning Tree' },
  { id: 'kruskal', label: "Kruskal's MST", needsStart: false, supportsDirected: false, desc: 'Union-Find Minimum Spanning Tree' }
];

const PRESETS = [
  {
    id: 'classic',
    label: '6-Node Network',
    directed: false,
    start: 'A',
    edges: [
      { u: 'A', v: 'B', w: 4 },
      { u: 'A', v: 'C', w: 2 },
      { u: 'B', v: 'C', w: 1 },
      { u: 'B', v: 'D', w: 5 },
      { u: 'C', v: 'D', w: 8 },
      { u: 'C', v: 'E', w: 10 },
      { u: 'D', v: 'E', w: 2 },
      { u: 'D', v: 'F', w: 6 },
      { u: 'E', v: 'F', w: 3 }
    ]
  },
  {
    id: 'diamond',
    label: 'Weighted Diamond',
    directed: false,
    start: 'S',
    edges: [
      { u: 'S', v: 'A', w: 3 },
      { u: 'S', v: 'B', w: 7 },
      { u: 'A', v: 'B', w: 2 },
      { u: 'A', v: 'T', w: 8 },
      { u: 'B', v: 'T', w: 1 }
    ]
  },
  {
    id: 'directed-dag',
    label: 'Directed DAG',
    directed: true,
    start: '0',
    edges: [
      { u: '0', v: '1', w: 2 },
      { u: '0', v: '2', w: 6 },
      { u: '1', v: '2', w: 3 },
      { u: '1', v: '3', w: 7 },
      { u: '2', v: '3', w: 1 },
      { u: '2', v: '4', w: 5 },
      { u: '3', v: '4', w: 2 }
    ]
  }
];

function nextEdgeRows(edges) {
  return edges.map((e, i) => ({ key: `row-${i}-${e.u}-${e.v}`, u: String(e.u), v: String(e.v), w: String(e.w) }));
}

function validateEdges(rows, algoId) {
  if (rows.length === 0) return { error: 'Add at least one edge to simulate.' };
  const parsed = [];
  for (let i = 0; i < rows.length; i += 1) {
    const u = rows[i].u.trim();
    const v = rows[i].v.trim();
    const w = Number(rows[i].w.trim() === '' ? '1' : rows[i].w.trim());
    if (!u || !v) return { error: `Row ${i + 1}: both From and To nodes are required.` };
    if (!Number.isFinite(w)) return { error: `Row ${i + 1}: weight must be a finite number.` };
    if (algoId === 'dijkstra' && w < 0) {
      return { error: `Row ${i + 1}: Dijkstra requires non-negative weights (found ${w}).` };
    }
    parsed.push({ u, v, w });
  }
  return { edges: parsed, error: '' };
}

function collectNodes(edges) {
  const set = new Set();
  for (const e of edges) {
    if (e.u.trim()) set.add(e.u.trim());
    if (e.v.trim()) set.add(e.v.trim());
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function computePositions(nodes) {
  const cx = 280;
  const cy = 168;
  const n = nodes.length;
  const pos = {};
  if (n === 1) {
    pos[nodes[0]] = { x: cx, y: cy };
    return pos;
  }
  if (n === 2) {
    pos[nodes[0]] = { x: 160, y: cy };
    pos[nodes[1]] = { x: 400, y: cy };
    return pos;
  }
  const rx = n <= 5 ? 155 : 185;
  const ry = n <= 5 ? 112 : 122;
  for (let i = 0; i < n; i += 1) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
    pos[nodes[i]] = {
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle)
    };
  }
  return pos;
}

function edgeKey(e) {
  return `${e.id ?? ''}:${e.u}->${e.v}`;
}

// Edge list as text for shared links: "A-B:4, A-C:2" (from-to:weight).
const rowsToText = (rows) => rows.map((r) => `${r.u.trim()}-${r.v.trim()}:${r.w.trim()}`).join(', ');
function textToRows(text) {
  const rows = String(text)
    .split(',')
    .map((part) => /^\s*([^-:,\s]+)\s*-\s*([^-:,\s]+)\s*:\s*([^,\s]*)\s*$/.exec(part))
    .filter(Boolean)
    .map(([, u, v, w], i) => ({ key: `link-${i}-${u}-${v}`, u, v, w }));
  return rows.length > 0 && rows.length <= 30 ? rows : null;
}
const DEFAULT_EDGES = rowsToText(nextEdgeRows(PRESETS[0].edges));

export default function GraphSim() {
  const [algoId, setAlgoId] = useSimInput('graph_algo', 'bfs', ALGORITHMS.map((a) => a.id));
  const [directed, setDirected] = useSimInput('graph_directed', false);
  const [rows, setRows] = useState(() => textToRows(readSimInput('graph_edges', DEFAULT_EDGES)) || nextEdgeRows(PRESETS[0].edges));
  const [activeEdges, setActiveEdges] = useState(PRESETS[0].edges);
  const [startNode, setStartNode] = useSimInput('graph_start', PRESETS[0].start);
  useShareSimInput('graph_edges', rowsToText(rows), DEFAULT_EDGES);
  const [activeStart, setActiveStart] = useState(PRESETS[0].start);
  const [error, setError] = useState('');
  const [runId, setRunId] = useState(1);
  const [rowCounter, setRowCounter] = useState(PRESETS[0].edges.length);

  const algo = ALGORITHMS.find((a) => a.id === algoId) || ALGORITHMS[0];
  const availableNodes = useMemo(() => collectNodes(rows), [rows]);

  const effectiveStart = availableNodes.includes(startNode) ? startNode : (availableNodes[0] ?? '');

  const states = useMemo(() => {
    const graphInput = { edges: activeEdges, directed: algo.supportsDirected ? directed : false };
    try {
      if (algoId === 'bfs') return bfs(graphInput, activeStart);
      if (algoId === 'dfs') return dfs(graphInput, activeStart);
      if (algoId === 'dijkstra') return dijkstra(graphInput, activeStart);
      if (algoId === 'prim') return prim(graphInput, activeStart);
      return kruskal(graphInput);
    } catch (err) {
      return [
        {
          algorithm: algoId,
          nodes: [],
          edges: [],
          directed: false,
          currentNode: null,
          activeEdge: null,
          visited: [],
          order: [],
          frontier: [],
          distances: {},
          parent: {},
          treeEdges: [],
          rejectedEdges: [],
          totalWeight: 0,
          note: err.message,
          done: true
        }
      ];
    }
  }, [activeEdges, activeStart, algo.supportsDirected, algoId, directed]);

  function runWith(nextAlgo = algoId, nextRows = rows, nextStart = effectiveStart, nextDirected = directed) {
    const check = validateEdges(nextRows, nextAlgo);
    if (check.error) {
      setError(check.error);
      return;
    }
    setError('');
    setAlgoId(nextAlgo);
    setDirected(nextDirected);
    setActiveEdges(check.edges);
    const nodes = collectNodes(check.edges);
    const resolvedStart = nodes.includes(nextStart) ? nextStart : (nodes[0] ?? '');
    setStartNode(resolvedStart);
    setActiveStart(resolvedStart);
    setRunId((id) => id + 1);
  }

  useLinkRun('graph', () => runWith());

  function applyPreset(preset) {
    const freshRows = preset.edges.map((e, i) => ({
      key: `preset-${preset.id}-${i}-${rowCounter}`,
      u: String(e.u),
      v: String(e.v),
      w: String(e.w)
    }));
    setRowCounter((c) => c + freshRows.length + 1);
    setRows(freshRows);
    runWith(algoId, freshRows, preset.start, preset.directed);
  }

  function updateRow(idx, field, val) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  }

  function addRow() {
    const fallbackU = availableNodes[0] ?? 'A';
    const fallbackV = availableNodes[1] ?? 'B';
    const newRow = { key: `custom-${rowCounter}`, u: fallbackU, v: fallbackV, w: '1' };
    setRowCounter((c) => c + 1);
    const next = [...rows, newRow];
    setRows(next);
    runWith(algoId, next, effectiveStart, directed);
  }

  function removeRow(idx) {
    const next = rows.filter((_, i) => i !== idx);
    setRows(next);
    if (next.length > 0) {
      runWith(algoId, next, effectiveStart, directed);
    } else {
      setError('Add at least one edge to simulate.');
    }
  }

  return (
    <section className="space-y-4">
      <header className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-mono text-[11px] font-bold">
              BCS304
            </span>
            <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] text-[#111111] font-mono text-[11px] font-bold">
              BCS401
            </span>
            <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75">
              Graphs, Shortest Paths &amp; Spanning Trees
            </span>
          </div>
          <h2 className="font-heading text-3xl font-bold uppercase leading-none tracking-tight">
            Graph Algorithms Simulator
          </h2>
        </div>
        <div className="font-mono text-xs px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4]">
          {algo.desc}
        </div>
      </header>

      <div className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Graph algorithm selector">
            {ALGORITHMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => runWith(item.id, rows, effectiveStart, directed)}
                className={`${BUTTON} ${
                  item.id === algoId ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Presets:
            </span>
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className={`${BUTTON} bg-[#DCD2C6] text-[11px] py-1`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runWith();
            }}
            className="lg:col-span-5 space-y-3 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3"
          >
            <div className="flex flex-wrap items-end justify-between gap-2">
              {algo.needsStart ? (
                <label className="w-32">
                  <span className={LABEL}>Start Node</span>
                  <select
                    value={effectiveStart}
                    onChange={(e) => runWith(algoId, rows, e.target.value, directed)}
                    className={CELL_INPUT}
                  >
                    {availableNodes.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="font-tech text-[11px] font-bold uppercase text-[#102D69]">
                  Global Edge Sort (No Start Node)
                </div>
              )}

              <label className="inline-flex items-center gap-2 font-tech text-xs font-bold uppercase cursor-pointer">
                <input
                  type="checkbox"
                  checked={algo.supportsDirected ? directed : false}
                  disabled={!algo.supportsDirected}
                  onChange={(e) => runWith(algoId, rows, effectiveStart, e.target.checked)}
                  className="w-4 h-4 accent-[#102D69]"
                />
                <span>{algo.supportsDirected ? 'Directed' : 'Undirected (MST)'}</span>
              </label>

              <button type="submit" className={`${BUTTON} bg-[#F5B700]`}>
                <Play className="w-3.5 h-3.5" /> Simulate
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className={LABEL}>Editable Edge List (From · To · Weight)</span>
                <button type="button" onClick={addRow} className={`${BUTTON} bg-[#F6F2EB] py-1 text-[11px]`}>
                  <Plus className="w-3 h-3" /> Add Edge
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {rows.map((row, idx) => (
                  <div key={row.key} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      value={row.u}
                      aria-label={`Edge ${idx + 1} from`}
                      onChange={(e) => updateRow(idx, 'u', e.target.value)}
                      className={`${CELL_INPUT} col-span-4`}
                      placeholder="From"
                      spellCheck={false}
                    />
                    <input
                      type="text"
                      value={row.v}
                      aria-label={`Edge ${idx + 1} to`}
                      onChange={(e) => updateRow(idx, 'v', e.target.value)}
                      className={`${CELL_INPUT} col-span-4`}
                      placeholder="To"
                      spellCheck={false}
                    />
                    <input
                      type="text"
                      value={row.w}
                      aria-label={`Edge ${idx + 1} weight`}
                      onChange={(e) => updateRow(idx, 'w', e.target.value)}
                      className={`${CELL_INPUT} col-span-3`}
                      placeholder="W"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      aria-label={`Delete edge ${idx + 1}`}
                      className="col-span-1 h-7 flex items-center justify-center rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] hover:bg-[#991B1B] hover:text-white cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-[2px] border-2 border-[#991B1B] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs text-[#991B1B]">
                {error}
              </p>
            )}
          </form>

          <div className="lg:col-span-7">
            <StepPlayer
              key={runId}
              steps={states}
              delay={750}
              render={(step) => {
                const pos = computePositions(step.nodes);
                const treeKeys = new Set(step.treeEdges.map(edgeKey));
                const rejectedKeys = new Set(step.rejectedEdges.map(edgeKey));
                const activeKey = step.activeEdge ? edgeKey(step.activeEdge) : null;
                const visitedSet = new Set(step.visited);
                const frontierSet = new Set(step.frontier);

                const pairCounts = new Map();
                for (const e of step.edges) {
                  const pair = e.u < e.v ? `${e.u}::${e.v}` : `${e.v}::${e.u}`;
                  pairCounts.set(pair, (pairCounts.get(pair) ?? 0) + 1);
                }

                return (
                  <div className="space-y-3">
                    <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2">
                      <svg viewBox="0 0 560 340" className="w-full h-auto block" role="img" aria-label="Graph diagram">
                        <defs>
                          <marker id="graph-arrow-ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 1 L 10 5 L 0 9 z" fill="#111111" />
                          </marker>
                          <marker id="graph-arrow-cobalt" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 1 L 10 5 L 0 9 z" fill="#102D69" />
                          </marker>
                          <marker id="graph-arrow-saffron" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5B700" />
                          </marker>
                        </defs>

                        {step.edges.map((e, i) => {
                          const p1 = pos[e.u];
                          const p2 = pos[e.v];
                          if (!p1 || !p2) return null;

                          const key = edgeKey(e);
                          const isActive = key === activeKey;
                          const isTree = treeKeys.has(key);
                          const isRejected = rejectedKeys.has(key);

                          let stroke = '#111111';
                          let strokeWidth = 2;
                          let dash;
                          let marker = step.directed ? 'url(#graph-arrow-ink)' : undefined;

                          if (isRejected) {
                            stroke = '#991B1B';
                            strokeWidth = 2;
                            dash = '5 4';
                          }
                          if (isTree) {
                            stroke = '#102D69';
                            strokeWidth = 3.5;
                            marker = step.directed ? 'url(#graph-arrow-cobalt)' : undefined;
                          }
                          if (isActive) {
                            stroke = '#F5B700';
                            strokeWidth = 5;
                            dash = undefined;
                            marker = step.directed ? 'url(#graph-arrow-saffron)' : undefined;
                          }

                          if (e.u === e.v) {
                            const lx = p1.x;
                            const ly = p1.y - 42;
                            return (
                              <g key={e.id ?? i}>
                                <path
                                  d={`M ${p1.x - 10} ${p1.y - 18} C ${p1.x - 24} ${p1.y - 54}, ${p1.x + 24} ${p1.y - 54}, ${p1.x + 10} ${p1.y - 18}`}
                                  fill="none"
                                  stroke={stroke}
                                  strokeWidth={strokeWidth}
                                  strokeDasharray={dash}
                                  markerEnd={marker}
                                />
                                <rect x={lx - 11} y={ly - 9} width={22} height={16} rx={2} fill="#F6F2EB" stroke="#111111" strokeWidth="1.5" />
                                <text x={lx} y={ly + 3} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]">
                                  {e.w}
                                </text>
                              </g>
                            );
                          }

                          const dx = p2.x - p1.x;
                          const dy = p2.y - p1.y;
                          const dist = Math.hypot(dx, dy) || 1;
                          const ux = dx / dist;
                          const uy = dy / dist;
                          const pad = 22;
                          const sx = p1.x + ux * pad;
                          const sy = p1.y + uy * pad;
                          const ex = p2.x - ux * (step.directed ? pad + 4 : pad);
                          const ey = p2.y - uy * (step.directed ? pad + 4 : pad);

                          const pair = e.u < e.v ? `${e.u}::${e.v}` : `${e.v}::${e.u}`;
                          const curve = (pairCounts.get(pair) ?? 1) > 1 ? 26 : 0;
                          const nx = -uy;
                          const ny = ux;
                          const cxCtrl = (sx + ex) / 2 + nx * curve;
                          const cyCtrl = (sy + ey) / 2 + ny * curve;
                          const labelX = 0.25 * sx + 0.5 * cxCtrl + 0.25 * ex;
                          const labelY = 0.25 * sy + 0.5 * cyCtrl + 0.25 * ey;

                          return (
                            <g key={e.id ?? i}>
                              <path
                                d={curve ? `M ${sx} ${sy} Q ${cxCtrl} ${cyCtrl} ${ex} ${ey}` : `M ${sx} ${sy} L ${ex} ${ey}`}
                                fill="none"
                                stroke={stroke}
                                strokeWidth={strokeWidth}
                                strokeDasharray={dash}
                                markerEnd={marker}
                              />
                              <rect
                                x={labelX - 11}
                                y={labelY - 8}
                                width={22}
                                height={16}
                                rx={2}
                                fill={isActive ? '#F5B700' : '#F6F2EB'}
                                stroke="#111111"
                                strokeWidth="1.5"
                              />
                              <text x={labelX} y={labelY + 3.5} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#111111]">
                                {e.w}
                              </text>
                            </g>
                          );
                        })}

                        {step.nodes.map((node) => {
                          const p = pos[node];
                          if (!p) return null;
                          const isCurrent = step.currentNode === node;
                          const isVisited = visitedSet.has(node);
                          const isFrontier = frontierSet.has(node);

                          let fill = '#F6F2EB';
                          let textFill = '#111111';
                          if (isVisited) {
                            fill = '#102D69';
                            textFill = '#F6F2EB';
                          }
                          if (isCurrent) {
                            fill = '#F5B700';
                            textFill = '#111111';
                          }

                          const distVal = step.distances?.[node];
                          const showDist = distVal !== undefined;

                          return (
                            <g key={node}>
                              {isFrontier && !isCurrent && (
                                <circle cx={p.x} cy={p.y} r={25} fill="none" stroke="#102D69" strokeWidth="2" strokeDasharray="3 2" />
                              )}
                              <circle cx={p.x} cy={p.y} r={21} fill={fill} stroke="#111111" strokeWidth="2.5" />
                              <text
                                x={p.x}
                                y={p.y + 4}
                                textAnchor="middle"
                                fill={textFill}
                                className="font-mono text-xs font-bold"
                              >
                                {node}
                              </text>
                              {showDist && (
                                <g transform={`translate(${p.x}, ${p.y + 32})`}>
                                  <rect x={-16} y={-8} width={32} height={15} rx={2} fill="#F6F2EB" stroke="#111111" strokeWidth="1.5" />
                                  <text x={0} y={3} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#102D69]">
                                    {distVal === Infinity ? '∞' : distVal}
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2.5">
                        <span className={LABEL}>
                          {algoId === 'bfs' && 'Queue'}
                          {algoId === 'dfs' && 'Stack'}
                          {algoId === 'dijkstra' && 'Settled Order'}
                          {(algoId === 'prim' || algoId === 'kruskal') && 'Selected MST Edges'}
                        </span>
                        {(algoId === 'bfs' || algoId === 'dfs') && (
                          <p className="font-mono font-bold">
                            [{step.frontier.length > 0 ? step.frontier.join(', ') : 'empty'}]
                          </p>
                        )}
                        {algoId === 'dijkstra' && (
                          <p className="font-mono font-bold">
                            {step.order.length > 0 ? step.order.join(' -> ') : 'none yet'}
                          </p>
                        )}
                        {(algoId === 'prim' || algoId === 'kruskal') && (
                          <p className="font-mono font-bold">
                            {step.treeEdges.length > 0
                              ? step.treeEdges.map((e) => `(${e.u}-${e.v}:${e.w})`).join(' ')
                              : 'none yet'}
                          </p>
                        )}
                      </div>

                      <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2.5">
                        <span className={LABEL}>
                          {algoId === 'prim' || algoId === 'kruskal' ? 'Total MST Weight' : 'Visited Order'}
                        </span>
                        {algoId === 'prim' || algoId === 'kruskal' ? (
                          <p className="font-mono font-bold text-sm">{step.totalWeight}</p>
                        ) : (
                          <p className="font-mono font-bold">
                            {step.order.length > 0 ? step.order.join(' -> ') : 'none yet'}
                          </p>
                        )}
                      </div>
                    </div>

                    <div
                      role="status"
                      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
                        step.done ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#DCD2C6] text-[#111111]'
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
      </div>
    </section>
  );
}
