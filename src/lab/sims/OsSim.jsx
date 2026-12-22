import React, { useState } from 'react';
import { readSimInput, useLinkRun, useShareSimInput, useSimInput } from './simInputs.js';
import { AlertTriangle, Cpu, Layers, Play, Plus, Trash2 } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { fcfs, fifo, lru, optimal, priority, roundRobin, sjf, srtf } from './os.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT = 'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const CPU_ALGOS = [
  { id: 'fcfs', label: 'FCFS', hint: 'Non-preemptive · Earliest arrival first' },
  { id: 'sjf', label: 'SJF', hint: 'Non-preemptive · Shortest burst first' },
  { id: 'srtf', label: 'SRTF', hint: 'Preemptive · Shortest remaining time' },
  { id: 'priority', label: 'Priority', hint: 'Non-preemptive · Lower number = higher priority' },
  { id: 'roundRobin', label: 'Round Robin', hint: 'Preemptive · Fixed time quantum FIFO' }
];

const CPU_PRESETS = [
  {
    id: 'silberschatz-srtf',
    label: 'Silberschatz Classic',
    quantum: '3',
    rows: [
      { id: 'P1', arrival: '0', burst: '8', priority: '3' },
      { id: 'P2', arrival: '1', burst: '4', priority: '1' },
      { id: 'P3', arrival: '2', burst: '9', priority: '4' },
      { id: 'P4', arrival: '3', burst: '5', priority: '2' }
    ]
  },
  {
    id: 'priority-set',
    label: 'Priority Batch',
    quantum: '4',
    rows: [
      { id: 'P1', arrival: '0', burst: '10', priority: '3' },
      { id: 'P2', arrival: '0', burst: '1', priority: '1' },
      { id: 'P3', arrival: '0', burst: '2', priority: '4' },
      { id: 'P4', arrival: '0', burst: '1', priority: '5' },
      { id: 'P5', arrival: '0', burst: '5', priority: '2' }
    ]
  },
  {
    id: 'rr-staggered',
    label: 'RR Staggered',
    quantum: '2',
    rows: [
      { id: 'P1', arrival: '0', burst: '5', priority: '2' },
      { id: 'P2', arrival: '1', burst: '3', priority: '1' },
      { id: 'P3', arrival: '2', burst: '1', priority: '3' }
    ]
  },
  {
    id: 'idle-gap',
    label: 'CPU Idle Gap',
    quantum: '2',
    rows: [
      { id: 'P1', arrival: '0', burst: '3', priority: '2' },
      { id: 'P2', arrival: '6', burst: '4', priority: '1' },
      { id: 'P3', arrival: '7', burst: '2', priority: '3' }
    ]
  }
];

const PAGE_ALGOS = [
  { id: 'fifo', label: 'FIFO', hint: 'Evicts the oldest loaded page' },
  { id: 'lru', label: 'LRU', hint: 'Evicts the least recently used page' },
  { id: 'optimal', label: 'Optimal', hint: 'Evicts the page unused longest in the future' }
];

const PAGE_PRESETS = [
  {
    id: 'silberschatz-20',
    label: 'Silberschatz 20-Ref',
    refs: '7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1',
    frames: '3'
  },
  {
    id: 'belady',
    label: 'Belady Anomaly',
    refs: '1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5',
    frames: '3'
  },
  {
    id: 'locality',
    label: 'Working Set',
    refs: '1, 2, 3, 2, 1, 4, 5, 4, 2, 1, 3, 2',
    frames: '3'
  }
];

const PROC_PALETTE = [
  { bg: 'bg-[#102D69]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#F5B700]', text: 'text-[#111111]' },
  { bg: 'bg-[#165B33]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#991B1B]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#204B99]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#78350F]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#4C1D95]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#0F766E]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#334155]', text: 'text-[#F6F2EB]' },
  { bg: 'bg-[#B45309]', text: 'text-[#F6F2EB]' }
];

function formatNum(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function parseStrictInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

function validateAndRunCpu(rows, algo, quantumRaw) {
  if (rows.length === 0) {
    return { error: 'Add at least one process before simulating.' };
  }
  const seen = new Set();
  const parsed = [];
  let burstSum = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const id = String(row.id ?? '').trim();
    if (!id) return { error: `Row ${i + 1}: process ID cannot be empty.` };
    if (id.toUpperCase() === 'IDLE') return { error: 'Process ID "IDLE" is reserved.' };
    if (seen.has(id)) return { error: `Duplicate process ID "${id}".` };
    seen.add(id);

    const arrival = parseStrictInt(row.arrival);
    if (arrival === null || arrival < 0 || arrival > 500) {
      return { error: `${id}: arrival time must be an integer between 0 and 500.` };
    }
    const burst = parseStrictInt(row.burst);
    if (burst === null || burst < 1 || burst > 100) {
      return { error: `${id}: burst time must be an integer between 1 and 100.` };
    }
    const prio = parseStrictInt(row.priority);
    if (prio === null || prio < -999 || prio > 999) {
      return { error: `${id}: priority must be an integer between -999 and 999.` };
    }
    burstSum += burst;
    parsed.push({ id, arrival, burst, priority: prio });
  }

  if (burstSum > 300) {
    return { error: 'Total burst time across all processes cannot exceed 300 units.' };
  }

  let quantum = 2;
  if (algo === 'roundRobin') {
    quantum = parseStrictInt(quantumRaw);
    if (quantum === null || quantum < 1 || quantum > 50) {
      return { error: 'Time quantum must be an integer between 1 and 50.' };
    }
  }

  const runners = { fcfs, sjf, srtf, priority };
  const result = algo === 'roundRobin' ? roundRobin(parsed, quantum) : runners[algo](parsed);
  return { result, processes: parsed };
}

function validateAndRunPages(refsRaw, framesRaw, algo) {
  const tokens = String(refsRaw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { error: 'Enter at least one non-negative integer page reference.' };
  }
  if (tokens.length > 40) {
    return { error: 'Reference string is capped at 40 entries for readable visualization.' };
  }

  const refs = [];
  for (let i = 0; i < tokens.length; i++) {
    const val = parseStrictInt(tokens[i]);
    if (val === null || val < 0 || val > 999) {
      return { error: `Token "${tokens[i]}" at position ${i + 1} must be an integer from 0 to 999.` };
    }
    refs.push(val);
  }

  const frameCount = parseStrictInt(framesRaw);
  if (frameCount === null || frameCount < 1 || frameCount > 10) {
    return { error: 'Frame count must be an integer between 1 and 10.' };
  }

  const runners = { fifo, lru, optimal };
  const result = runners[algo](refs, frameCount);
  return { result, refs, frameCount };
}

// Process table as text for shared links: "P1,0,8,3; P2,1,4,1" (id, arrival, burst, priority).
const rowsToText = (rows) => rows.map((r) => [r.id, r.arrival, r.burst, r.priority].join(',')).join('; ');
function textToRows(text) {
  const rows = String(text)
    .split(';')
    .map((part) => part.split(',').map((x) => x.trim()))
    .filter((cells) => cells.length === 4 && cells[0])
    .map(([id, arrival, burst, priority]) => ({ id, arrival, burst, priority }));
  return rows.length > 0 && rows.length <= 12 ? rows : null;
}
const DEFAULT_PROCS = rowsToText(CPU_PRESETS[0].rows);

function CpuSchedulingPanel() {
  const [algo, setAlgo] = useSimInput('cpu_algo', 'srtf', CPU_ALGOS.map((a) => a.id));
  const [rows, setRows] = useState(() => textToRows(readSimInput('cpu_procs', DEFAULT_PROCS)) || CPU_PRESETS[0].rows);
  const [quantum, setQuantum] = useSimInput('cpu_quantum', CPU_PRESETS[0].quantum);
  useShareSimInput('cpu_procs', rowsToText(rows), DEFAULT_PROCS);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const init = validateAndRunCpu(CPU_PRESETS[0].rows, 'srtf', CPU_PRESETS[0].quantum);
    return { ...init, algo: 'srtf', runId: 1 };
  });

  const activeAlgoMeta = CPU_ALGOS.find((a) => a.id === algo) || CPU_ALGOS[0];

  function runWith(nextRows, nextAlgo, nextQuantum) {
    const out = validateAndRunCpu(nextRows, nextAlgo, nextQuantum);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, algo: nextAlgo, runId: prev.runId + 1 }));
  }

  useLinkRun('cpu', () => runWith(rows, algo, quantum));
  function applyPreset(preset) {
    setRows(preset.rows.map((r) => ({ ...r })));
    setQuantum(preset.quantum);
    runWith(preset.rows, algo, preset.quantum);
  }

  function selectAlgo(nextAlgo) {
    setAlgo(nextAlgo);
    runWith(rows, nextAlgo, quantum);
  }

  function updateRow(idx, field, value) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  }

  function addRow() {
    if (rows.length >= 10) return;
    const existing = new Set(rows.map((r) => r.id.trim()));
    let num = rows.length + 1;
    while (existing.has(`P${num}`)) num += 1;
    setRows((prev) => [...prev, { id: `P${num}`, arrival: '0', burst: '3', priority: '1' }]);
  }

  function removeRow(idx) {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  }

  const colorFor = {};
  sim.processes.forEach((p, idx) => {
    colorFor[p.id] = PROC_PALETTE[idx % PROC_PALETTE.length];
  });

  const { stats, steps } = sim.result;

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {CPU_ALGOS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => selectAlgo(a.id)}
                className={`${BTN} ${algo === a.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {a.label}
              </button>
            ))}
          </div>
          <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75">
            {activeAlgoMeta.hint}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {CPU_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                <th className="py-1.5 pr-2">Process ID</th>
                <th className="py-1.5 px-2">Arrival</th>
                <th className="py-1.5 px-2">Burst</th>
                <th className="py-1.5 px-2">
                  Priority {algo === 'priority' ? '(active)' : ''}
                </th>
                <th className="py-1.5 pl-2 text-right">Remove</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx} className="border-b border-[#111111]/20">
                  <td className="py-1.5 pr-2 w-28">
                    <input
                      type="text"
                      value={row.id}
                      onChange={(e) => updateRow(idx, 'id', e.target.value)}
                      aria-label={`Process ${idx + 1} ID`}
                      className={INPUT}
                    />
                  </td>
                  <td className="py-1.5 px-2 w-28">
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={row.arrival}
                      onChange={(e) => updateRow(idx, 'arrival', e.target.value)}
                      aria-label={`Process ${idx + 1} arrival`}
                      className={INPUT}
                    />
                  </td>
                  <td className="py-1.5 px-2 w-28">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={row.burst}
                      onChange={(e) => updateRow(idx, 'burst', e.target.value)}
                      aria-label={`Process ${idx + 1} burst`}
                      className={INPUT}
                    />
                  </td>
                  <td className="py-1.5 px-2 w-32">
                    <input
                      type="number"
                      value={row.priority}
                      onChange={(e) => updateRow(idx, 'priority', e.target.value)}
                      aria-label={`Process ${idx + 1} priority`}
                      className={INPUT}
                    />
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      disabled={rows.length <= 1}
                      aria-label={`Remove process ${row.id || idx + 1}`}
                      className={`${BTN} bg-[#E6DED4] hover:bg-[#FEE2E2] px-2 py-1.5`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-3">
          <button
            type="button"
            onClick={addRow}
            disabled={rows.length >= 10}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}
          >
            <Plus className="w-3.5 h-3.5" /> Add Process
          </button>

          {algo === 'roundRobin' && (
            <label className="w-36">
              <span className={LABEL}>Time Quantum</span>
              <input
                type="number"
                min={1}
                max={50}
                value={quantum}
                onChange={(e) => setQuantum(e.target.value)}
                aria-label="Time quantum"
                className={INPUT}
              />
            </label>
          )}

          <span className="flex-1" />

          <button
            type="button"
            onClick={() => runWith(rows, algo, quantum)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Simulate
          </button>
        </div>

        {error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Execution Trace & Gantt Chart ({CPU_ALGOS.find((a) => a.id === sim.algo)?.label})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={steps}
          render={(step) => {
            const total = Math.max(1, stats.totalTime);
            const remainingFrac = Math.max(0, ((total - step.time) / total) * 100);
            return (
              <div className="space-y-3">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.event}</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-mono text-xs font-bold">
                      t = {step.time} / {stats.totalTime}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase ${
                        step.idle ? 'bg-[#DCD2C6] text-[#111111]' : 'bg-[#F5B700] text-[#111111]'
                      }`}
                    >
                      CPU: {step.idle ? 'IDLE' : step.running}
                    </span>
                  </div>
                </div>

                <div>
                  <span className={LABEL}>Gantt Timeline</span>
                  <div className="flex h-11 w-full rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] overflow-hidden">
                    {step.gantt.map((seg, idx) => {
                      const pct = ((seg.end - seg.start) / total) * 100;
                      const style = seg.idle
                        ? { bg: 'bg-[#DCD2C6]', text: 'text-[#111111]' }
                        : colorFor[seg.id] || PROC_PALETTE[0];
                      return (
                        <div
                          key={`${seg.id}-${seg.start}-${idx}`}
                          style={{ width: `${pct}%` }}
                          title={`${seg.id}: ${seg.start} -> ${seg.end}`}
                          className={`flex flex-col items-center justify-center border-r-2 border-[#111111] ${style.bg} ${style.text} font-mono text-[11px] font-bold leading-tight overflow-hidden px-0.5`}
                        >
                          <span className="truncate">{seg.id}</span>
                          <span className="text-[9px] opacity-85 truncate">
                            {seg.start}–{seg.end}
                          </span>
                        </div>
                      );
                    })}
                    {remainingFrac > 0 && (
                      <div
                        style={{ width: `${remainingFrac}%` }}
                        className="bg-[#E6DED4] opacity-50"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className={WELL}>
                    <span className={LABEL}>Ready Queue at t = {step.time}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {step.readyQueue.length > 0 ? (
                        step.readyQueue.map((id) => {
                          const style = colorFor[id] || PROC_PALETTE[0];
                          return (
                            <span
                              key={id}
                              className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${style.bg} ${style.text}`}
                            >
                              {id} ({step.remaining[id]}u)
                            </span>
                          );
                        })
                      ) : (
                        <span className="font-mono text-xs text-[#111111]/60">(empty)</span>
                      )}
                    </div>
                  </div>
                  <div className={WELL}>
                    <span className={LABEL}>Completed Processes</span>
                    <div className="flex flex-wrap gap-1.5">
                      {step.completed.length > 0 ? (
                        step.completed.map((id) => (
                          <span
                            key={id}
                            className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-mono text-xs font-bold"
                          >
                            {id}
                          </span>
                        ))
                      ) : (
                        <span className="font-mono text-xs text-[#111111]/60">(none yet)</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          }}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-4">
          {[
            ['Avg Waiting', formatNum(stats.avgWaiting)],
            ['Avg Turnaround', formatNum(stats.avgTurnaround)],
            ['Avg Response', formatNum(stats.avgResponse)],
            ['CPU Util', `${formatNum(stats.cpuUtilization)}%`],
            ['Makespan', String(stats.totalTime)],
            ['Switches', String(stats.contextSwitches)]
          ].map(([k, v]) => (
            <div key={k} className={`${WELL} text-center`}>
              <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">{k}</div>
              <div className="font-heading text-2xl font-bold leading-tight">{v}</div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b-2 border-[#111111] font-tech uppercase tracking-wider text-[#102D69]">
                <th className="py-1.5 pr-3">Process</th>
                <th className="py-1.5 px-2">Arrival</th>
                <th className="py-1.5 px-2">Burst</th>
                <th className="py-1.5 px-2">Priority</th>
                <th className="py-1.5 px-2">Start</th>
                <th className="py-1.5 px-2">Completion</th>
                <th className="py-1.5 px-2">Turnaround</th>
                <th className="py-1.5 px-2">Waiting</th>
                <th className="py-1.5 pl-2">Response</th>
              </tr>
            </thead>
            <tbody>
              {stats.perProcess.map((p) => (
                <tr key={p.id} className="border-b border-[#111111]/20">
                  <td className="py-1.5 pr-3 font-bold">{p.id}</td>
                  <td className="py-1.5 px-2">{p.arrival}</td>
                  <td className="py-1.5 px-2">{p.burst}</td>
                  <td className="py-1.5 px-2">{p.priority}</td>
                  <td className="py-1.5 px-2">{p.start}</td>
                  <td className="py-1.5 px-2">{p.completion}</td>
                  <td className="py-1.5 px-2 font-bold">{p.turnaround}</td>
                  <td className="py-1.5 px-2 font-bold">{p.waiting}</td>
                  <td className="py-1.5 pl-2">{p.response}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function PageReplacementPanel() {
  const [algo, setAlgo] = useSimInput('page_algo', 'lru', PAGE_ALGOS.map((a) => a.id));
  const [refsText, setRefsText] = useSimInput('page_refs', PAGE_PRESETS[0].refs);
  const [framesText, setFramesText] = useSimInput('page_frames', PAGE_PRESETS[0].frames);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const init = validateAndRunPages(PAGE_PRESETS[0].refs, PAGE_PRESETS[0].frames, 'lru');
    return { ...init, algo: 'lru', runId: 1 };
  });

  const activeMeta = PAGE_ALGOS.find((a) => a.id === algo) || PAGE_ALGOS[0];

  function runWith(nextRefs, nextFrames, nextAlgo) {
    const out = validateAndRunPages(nextRefs, nextFrames, nextAlgo);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, algo: nextAlgo, runId: prev.runId + 1 }));
  }

  useLinkRun('page', () => runWith(refsText, framesText, algo));
  function applyPreset(preset) {
    setRefsText(preset.refs);
    setFramesText(preset.frames);
    runWith(preset.refs, preset.frames, algo);
  }

  function selectAlgo(nextAlgo) {
    setAlgo(nextAlgo);
    runWith(refsText, framesText, nextAlgo);
  }

  const { result, frameCount } = sim;

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {PAGE_ALGOS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => selectAlgo(a.id)}
                className={`${BTN} ${algo === a.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {a.label}
              </button>
            ))}
          </div>
          <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75">
            {activeMeta.hint}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {PAGE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <label className="sm:col-span-3">
            <span className={LABEL}>Reference String (comma or space separated integers)</span>
            <input
              type="text"
              value={refsText}
              onChange={(e) => setRefsText(e.target.value)}
              aria-label="Page reference string"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Frames (1–10)</span>
            <input
              type="number"
              min={1}
              max={10}
              value={framesText}
              onChange={(e) => setFramesText(e.target.value)}
              aria-label="Frame count"
              className={INPUT}
            />
          </label>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => runWith(refsText, framesText, algo)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Simulate
          </button>
        </div>

        {error && (
          <div role="alert" className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Frame Table Playback ({PAGE_ALGOS.find((a) => a.id === sim.algo)?.label})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={result.steps}
          render={(step, idx) => {
            const visibleSteps = result.steps.slice(0, idx + 1);
            return (
              <div className="space-y-3">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.reason}</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-mono text-xs font-bold">
                      Faults: {step.faultsSoFar} · Hits: {step.hitsSoFar}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase ${
                        step.fault ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#102D69] text-[#F6F2EB]'
                      }`}
                    >
                      {step.fault ? 'Page Fault' : 'Page Hit'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {step.frames.map((val, slot) => {
                    const active = slot === step.replacedSlot;
                    return (
                      <div
                        key={slot}
                        className={`w-24 rounded-[2px] border-2 border-[#111111] p-2 text-center shadow-print-sm ${
                          active
                            ? step.fault
                              ? 'bg-[#F5B700]'
                              : 'bg-[#102D69] text-[#F6F2EB]'
                            : 'bg-[#F6F2EB]'
                        }`}
                      >
                        <div className="font-tech text-[10px] font-bold uppercase tracking-wider opacity-80">
                          Frame {slot}
                        </div>
                        <div className="font-heading text-2xl font-bold leading-none mt-0.5">
                          {val === null ? '—' : val}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="overflow-x-auto">
                  <table className="border-collapse font-mono text-xs">
                    <thead>
                      <tr>
                        <th className="p-1.5 border-2 border-[#111111] bg-[#E6DED4] font-tech uppercase text-left">
                          Ref
                        </th>
                        {visibleSteps.map((s) => (
                          <th
                            key={s.index}
                            className={`min-w-9 p-1.5 border-2 border-[#111111] text-center ${
                              s.index === idx ? 'bg-[#F5B700]' : 'bg-[#E6DED4]'
                            }`}
                          >
                            {s.ref}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: frameCount }, (_, slot) => (
                        <tr key={slot}>
                          <td className="p-1.5 border-2 border-[#111111] bg-[#E6DED4] font-tech font-bold uppercase">
                            F{slot}
                          </td>
                          {visibleSteps.map((s) => {
                            const highlight = s.index === idx && s.replacedSlot === slot;
                            return (
                              <td
                                key={s.index}
                                className={`p-1.5 border-2 border-[#111111] text-center ${
                                  highlight
                                    ? s.fault
                                      ? 'bg-[#F5B700] font-bold'
                                      : 'bg-[#102D69] text-[#F6F2EB] font-bold'
                                    : 'bg-[#F6F2EB]'
                                }`}
                              >
                                {s.frames[slot] === null ? '·' : s.frames[slot]}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      <tr>
                        <td className="p-1.5 border-2 border-[#111111] bg-[#E6DED4] font-tech font-bold uppercase">
                          Result
                        </td>
                        {visibleSteps.map((s) => (
                          <td
                            key={s.index}
                            className={`p-1.5 border-2 border-[#111111] text-center font-bold ${
                              s.fault ? 'bg-[#FEE2E2] text-[#991B1B]' : 'bg-[#DCFCE7] text-[#166534]'
                            }`}
                          >
                            {s.fault ? 'F' : 'H'}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            ['References', String(result.steps.length)],
            ['Page Faults', String(result.faults)],
            ['Page Hits', String(result.hits)],
            ['Fault Ratio', `${formatNum(result.faultRatio)}%`],
            ['Hit Ratio', `${formatNum(result.hitRatio)}%`]
          ].map(([k, v]) => (
            <div key={k} className={`${WELL} text-center`}>
              <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">{k}</div>
              <div className="font-heading text-2xl font-bold leading-tight">{v}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function OsSim() {
  const [section, setSection] = useSimInput('section', 'cpu', ['cpu', 'pages']);

  return (
    <section className="space-y-4">
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
              Operating Systems Simulator
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
              BCS303 / 1BCS304
            </span>
          </div>
          <p className="font-sans text-xs text-[#111111]/80 mt-1">
            Interactive CPU process scheduling and virtual memory page replacement visualizer.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSection('cpu')}
            className={`${BTN} ${section === 'cpu' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Cpu className="w-3.5 h-3.5" /> CPU Scheduling
          </button>
          <button
            type="button"
            onClick={() => setSection('pages')}
            className={`${BTN} ${section === 'pages' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Layers className="w-3.5 h-3.5" /> Page Replacement
          </button>
        </div>
      </div>

      {section === 'cpu' ? <CpuSchedulingPanel /> : <PageReplacementPanel />}
    </section>
  );
}
