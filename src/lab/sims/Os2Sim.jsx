import React, { useState } from 'react';
import { useLinkRun, useSimInput } from './simInputs.js';
import {
  AlertTriangle,
  HardDrive,
  Layers,
  Lock,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  bankerRequest,
  bankerSafety,
  bestFit,
  diskCscan,
  diskFcfs,
  diskLook,
  diskScan,
  diskSstf,
  firstFit,
  producerConsumer,
  worstFit
} from './os2.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT = 'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const BANKER_PRESETS = [
  {
    id: 'silberschatz-safe',
    label: 'Silberschatz Safe + P1 Req',
    mode: 'request',
    numResources: 3,
    available: ['3', '3', '2'],
    reqProc: 1,
    reqVec: ['1', '0', '2'],
    rows: [
      { id: 'P0', alloc: ['0', '1', '0'], max: ['7', '5', '3'] },
      { id: 'P1', alloc: ['2', '0', '0'], max: ['3', '2', '2'] },
      { id: 'P2', alloc: ['3', '0', '2'], max: ['9', '0', '2'] },
      { id: 'P3', alloc: ['2', '1', '1'], max: ['2', '2', '2'] },
      { id: 'P4', alloc: ['0', '0', '2'], max: ['4', '3', '3'] }
    ]
  },
  {
    id: 'unsafe-req',
    label: 'Unsafe Request (P0 -> 0,2,0)',
    mode: 'request',
    numResources: 3,
    available: ['2', '3', '0'],
    reqProc: 0,
    reqVec: ['0', '2', '0'],
    rows: [
      { id: 'P0', alloc: ['0', '1', '0'], max: ['7', '5', '3'] },
      { id: 'P1', alloc: ['3', '0', '2'], max: ['3', '2', '2'] },
      { id: 'P2', alloc: ['3', '0', '2'], max: ['9', '0', '2'] },
      { id: 'P3', alloc: ['2', '1', '1'], max: ['2', '2', '2'] },
      { id: 'P4', alloc: ['0', '0', '2'], max: ['4', '3', '3'] }
    ]
  },
  {
    id: 'unsafe-state',
    label: 'Unsafe Deadlock State',
    mode: 'safety',
    numResources: 3,
    available: ['0', '0', '1'],
    reqProc: 0,
    reqVec: ['0', '0', '1'],
    rows: [
      { id: 'P0', alloc: ['1', '0', '1'], max: ['3', '2', '2'] },
      { id: 'P1', alloc: ['1', '1', '0'], max: ['2', '3', '1'] },
      { id: 'P2', alloc: ['0', '1', '1'], max: ['2', '2', '2'] }
    ]
  }
];

const MEMORY_ALGOS = [
  { id: 'first', label: 'First Fit', hint: 'Allocates the first free block large enough' },
  { id: 'best', label: 'Best Fit', hint: 'Allocates the smallest sufficient free block' },
  { id: 'worst', label: 'Worst Fit', hint: 'Allocates the largest available free block' }
];

const MEMORY_PRESETS = [
  {
    id: 'silberschatz-mem',
    label: 'Silberschatz Classic',
    blocks: '100, 500, 200, 300, 600',
    processes: '212, 417, 112, 426'
  },
  {
    id: 'external-frag',
    label: 'External Fragmentation',
    blocks: '100, 200, 200, 150',
    processes: '90, 180, 250'
  },
  {
    id: 'tight-mix',
    label: '5-Block Mix',
    blocks: '256, 512, 128, 384, 640',
    processes: '120, 250, 380, 490, 100'
  }
];

const DISK_ALGOS = [
  { id: 'fcfs', label: 'FCFS', hint: 'Serves requests strictly in arrival order', usesDir: false },
  { id: 'sstf', label: 'SSTF', hint: 'Always jumps to the closest pending cylinder', usesDir: false },
  { id: 'scan', label: 'SCAN', hint: 'Elevator sweep to disk end, then reverses', usesDir: true },
  { id: 'cscan', label: 'C-SCAN', hint: 'One-way sweep to end, resets to opposite boundary', usesDir: true },
  { id: 'look', label: 'LOOK', hint: 'Sweeps only to furthest request in direction, then reverses', usesDir: true }
];

const DISK_PRESETS = [
  {
    id: 'silberschatz-disk',
    label: 'Silberschatz (Head 53)',
    requests: '98, 183, 37, 122, 14, 124, 65, 67',
    head: '53',
    maxCylinder: '199',
    direction: 'down'
  },
  {
    id: 'vtu-sweep',
    label: 'VTU Exam (Head 50)',
    requests: '82, 170, 43, 140, 24, 16, 190',
    head: '50',
    maxCylinder: '199',
    direction: 'up'
  },
  {
    id: 'clustered',
    label: 'Clustered (Head 100)',
    requests: '25, 95, 105, 110, 180, 12, 155',
    head: '100',
    maxCylinder: '199',
    direction: 'up'
  }
];

const PRODCON_PRESETS = [
  {
    id: 'normal-flow',
    label: 'Normal Interleaved',
    capacity: '3',
    ops: 'P, P, C, P, C, C'
  },
  {
    id: 'full-wakeup',
    label: 'Buffer Full Block & Wakeup',
    capacity: '2',
    ops: 'P, P, P, C'
  },
  {
    id: 'empty-wakeup',
    label: 'Empty Underflow & Wakeup',
    capacity: '3',
    ops: 'C, P, P, C'
  },
  {
    id: 'overflow-block',
    label: 'Overflow Blocked End',
    capacity: '2',
    ops: 'P, P, P, P'
  }
];

function parseStrictInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

function formatNum(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function resizeVec(vec, len) {
  return Array.from({ length: len }, (_, i) => (vec[i] !== undefined ? vec[i] : '0'));
}

function validateAndRunBanker(mode, numResources, rows, availableRaw, reqProc, reqVecRaw) {
  if (rows.length === 0) {
    return { error: 'Add at least one process.' };
  }

  const resNames = Array.from({ length: numResources }, (_, j) => String.fromCharCode(65 + j));
  const seenNames = new Set();
  const processNames = [];
  const allocation = [];
  const max = [];

  for (let i = 0; i < rows.length; i += 1) {
    const pName = String(rows[i].id ?? '').trim();
    if (!pName) return { error: `Row ${i + 1}: process name cannot be empty.` };
    if (seenNames.has(pName)) return { error: `Duplicate process name "${pName}".` };
    seenNames.add(pName);
    processNames.push(pName);

    const allocRow = [];
    const maxRow = [];
    for (let j = 0; j < numResources; j += 1) {
      const aVal = parseStrictInt(rows[i].alloc[j]);
      if (aVal === null || aVal < 0 || aVal > 999) {
        return { error: `${pName} Allocation[${resNames[j]}] must be an integer from 0 to 999.` };
      }
      const mVal = parseStrictInt(rows[i].max[j]);
      if (mVal === null || mVal < 0 || mVal > 999) {
        return { error: `${pName} Max[${resNames[j]}] must be an integer from 0 to 999.` };
      }
      if (aVal > mVal) {
        return { error: `${pName}[${resNames[j]}]: Allocation (${aVal}) cannot exceed Max (${mVal}).` };
      }
      allocRow.push(aVal);
      maxRow.push(mVal);
    }
    allocation.push(allocRow);
    max.push(maxRow);
  }

  const available = [];
  for (let j = 0; j < numResources; j += 1) {
    const v = parseStrictInt(availableRaw[j]);
    if (v === null || v < 0 || v > 999) {
      return { error: `Available[${resNames[j]}] must be an integer from 0 to 999.` };
    }
    available.push(v);
  }

  const input = { allocation, max, available, processNames, resourceNames: resNames };

  if (mode === 'request') {
    if (reqProc < 0 || reqProc >= rows.length) {
      return { error: 'Select a valid requesting process.' };
    }
    const request = [];
    for (let j = 0; j < numResources; j += 1) {
      const rv = parseStrictInt(reqVecRaw[j]);
      if (rv === null || rv < 0 || rv > 999) {
        return { error: `Request[${resNames[j]}] must be an integer from 0 to 999.` };
      }
      request.push(rv);
    }
    return { steps: bankerRequest(input, reqProc, request), mode };
  }

  return { steps: bankerSafety(input), mode };
}

function validateAndRunMemory(blocksRaw, processesRaw, algo, mode) {
  const bTokens = String(blocksRaw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (bTokens.length === 0 || bTokens.length > 12) {
    return { error: 'Enter between 1 and 12 memory partition sizes (KB).' };
  }
  const blocks = [];
  for (let i = 0; i < bTokens.length; i += 1) {
    const v = parseStrictInt(bTokens[i]);
    if (v === null || v < 1 || v > 100000) {
      return { error: `Partition #${i + 1} ("${bTokens[i]}") must be an integer from 1 to 100000.` };
    }
    blocks.push(v);
  }

  const pTokens = String(processesRaw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (pTokens.length === 0 || pTokens.length > 12) {
    return { error: 'Enter between 1 and 12 process request sizes (KB).' };
  }
  const processes = [];
  for (let i = 0; i < pTokens.length; i += 1) {
    const v = parseStrictInt(pTokens[i]);
    if (v === null || v < 1 || v > 100000) {
      return { error: `Process #${i + 1} ("${pTokens[i]}") must be an integer from 1 to 100000.` };
    }
    processes.push(v);
  }

  const runners = { first: firstFit, best: bestFit, worst: worstFit };
  return { steps: runners[algo](blocks, processes, { mode }) };
}

function validateAndRunDisk(requestsRaw, headRaw, maxCylRaw, algo, direction) {
  const maxCylinder = parseStrictInt(maxCylRaw);
  if (maxCylinder === null || maxCylinder < 10 || maxCylinder > 9999) {
    return { error: 'Max cylinder must be an integer between 10 and 9999.' };
  }
  const head = parseStrictInt(headRaw);
  if (head === null || head < 0 || head > maxCylinder) {
    return { error: `Initial head must be an integer between 0 and ${maxCylinder}.` };
  }

  const tokens = String(requestsRaw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 25) {
    return { error: 'Enter between 1 and 25 disk cylinder requests.' };
  }
  const requests = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const c = parseStrictInt(tokens[i]);
    if (c === null || c < 0 || c > maxCylinder) {
      return { error: `Request #${i + 1} ("${tokens[i]}") must be an integer between 0 and ${maxCylinder}.` };
    }
    requests.push(c);
  }

  const runners = {
    fcfs: diskFcfs,
    sstf: diskSstf,
    scan: diskScan,
    cscan: diskCscan,
    look: diskLook
  };
  return { steps: runners[algo](requests, head, { maxCylinder, direction }) };
}

function validateAndRunProdCon(capacityRaw, opsRaw) {
  const capacity = parseStrictInt(capacityRaw);
  if (capacity === null || capacity < 1 || capacity > 8) {
    return { error: 'Buffer capacity must be an integer between 1 and 8.' };
  }

  const tokens = String(opsRaw ?? '').trim().split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 20) {
    return { error: 'Enter between 1 and 20 operations (P for Produce, C for Consume).' };
  }

  const ops = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const up = tokens[i].toUpperCase();
    if (up === 'P' || up === 'PRODUCE') {
      ops.push('P');
    } else if (up === 'C' || up === 'CONSUME') {
      ops.push('C');
    } else {
      return { error: `Invalid operation "${tokens[i]}" at position ${i + 1}. Use P or C.` };
    }
  }

  return { steps: producerConsumer(capacity, ops) };
}

function ErrorBanner({ error }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span>{error}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel 1: Banker's Algorithm
// ---------------------------------------------------------------------------

function BankersPanel() {
  const initPreset = BANKER_PRESETS[0];
  const [mode, setMode] = useState(initPreset.mode);
  const [numResources, setNumResources] = useState(initPreset.numResources);
  const [rows, setRows] = useState(initPreset.rows);
  const [available, setAvailable] = useState(initPreset.available);
  const [reqProc, setReqProc] = useState(initPreset.reqProc);
  const [reqVec, setReqVec] = useState(initPreset.reqVec);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const out = validateAndRunBanker(
      initPreset.mode,
      initPreset.numResources,
      initPreset.rows,
      initPreset.available,
      initPreset.reqProc,
      initPreset.reqVec
    );
    return { ...out, runId: 1 };
  });

  function runWith(nextMode, nextResCount, nextRows, nextAvail, nextReqProc, nextReqVec) {
    const out = validateAndRunBanker(nextMode, nextResCount, nextRows, nextAvail, nextReqProc, nextReqVec);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, runId: prev.runId + 1 }));
  }

  function applyPreset(preset) {
    const clonedRows = preset.rows.map((r) => ({ id: r.id, alloc: [...r.alloc], max: [...r.max] }));
    setMode(preset.mode);
    setNumResources(preset.numResources);
    setRows(clonedRows);
    setAvailable([...preset.available]);
    setReqProc(preset.reqProc);
    setReqVec([...preset.reqVec]);
    runWith(preset.mode, preset.numResources, clonedRows, preset.available, preset.reqProc, preset.reqVec);
  }

  function changeResourceCount(nextCount) {
    const clamped = Math.max(2, Math.min(5, nextCount));
    const nextRows = rows.map((r) => ({
      ...r,
      alloc: resizeVec(r.alloc, clamped),
      max: resizeVec(r.max, clamped)
    }));
    const nextAvail = resizeVec(available, clamped);
    const nextReq = resizeVec(reqVec, clamped);
    setNumResources(clamped);
    setRows(nextRows);
    setAvailable(nextAvail);
    setReqVec(nextReq);
  }

  function updateCell(rowIdx, matrix, resIdx, val) {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== rowIdx) return r;
        const copy = [...r[matrix]];
        copy[resIdx] = val;
        return { ...r, [matrix]: copy };
      })
    );
  }

  function addProcess() {
    if (rows.length >= 8) return;
    const existing = new Set(rows.map((r) => r.id.trim()));
    let num = rows.length;
    while (existing.has(`P${num}`)) num += 1;
    const zeros = Array(numResources).fill('0');
    const ones = Array(numResources).fill('1');
    setRows((prev) => [...prev, { id: `P${num}`, alloc: zeros, max: ones }]);
  }

  function removeProcess(idx) {
    if (rows.length <= 1) return;
    const nextRows = rows.filter((_, i) => i !== idx);
    setRows(nextRows);
    if (reqProc >= nextRows.length) setReqProc(nextRows.length - 1);
  }

  const resLabels = Array.from({ length: numResources }, (_, j) => String.fromCharCode(65 + j));
  const finalStep = sim.steps[sim.steps.length - 1];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'safety', label: 'Safety Check' },
              { id: 'request', label: 'Resource Request' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  runWith(m.id, numResources, rows, available, reqProc, reqVec);
                }}
                className={`${BTN} ${mode === m.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Resources:
            </span>
            {[2, 3, 4].map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => changeResourceCount(cnt)}
                className={`${BTN} py-1 px-2.5 ${
                  numResources === cnt ? 'bg-[#F5B700]' : 'bg-[#F6F2EB] hover:bg-[#DCD2C6]'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {BANKER_PRESETS.map((p) => (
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
                <th className="py-1.5 pr-2">Process</th>
                <th className="py-1.5 px-2">Allocation ({resLabels.join(' · ')})</th>
                <th className="py-1.5 px-2">Max ({resLabels.join(' · ')})</th>
                <th className="py-1.5 pl-2 text-right">Remove</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-[#111111]/20">
                  <td className="py-1.5 pr-2 w-24">
                    <input
                      type="text"
                      value={row.id}
                      onChange={(e) =>
                        setRows((prev) => prev.map((r, i) => (i === rIdx ? { ...r, id: e.target.value } : r)))
                      }
                      aria-label={`Process ${rIdx + 1} name`}
                      className={INPUT}
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <div className="flex gap-1.5">
                      {resLabels.map((rl, j) => (
                        <input
                          key={rl}
                          type="number"
                          min={0}
                          max={999}
                          value={row.alloc[j] ?? '0'}
                          onChange={(e) => updateCell(rIdx, 'alloc', j, e.target.value)}
                          aria-label={`${row.id} allocation ${rl}`}
                          className={`${INPUT} w-14 text-center`}
                        />
                      ))}
                    </div>
                  </td>
                  <td className="py-1.5 px-2">
                    <div className="flex gap-1.5">
                      {resLabels.map((rl, j) => (
                        <input
                          key={rl}
                          type="number"
                          min={0}
                          max={999}
                          value={row.max[j] ?? '0'}
                          onChange={(e) => updateCell(rIdx, 'max', j, e.target.value)}
                          aria-label={`${row.id} max ${rl}`}
                          className={`${INPUT} w-14 text-center`}
                        />
                      ))}
                    </div>
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeProcess(rIdx)}
                      disabled={rows.length <= 1}
                      aria-label={`Remove ${row.id}`}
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

        <div className="mt-3 flex flex-wrap items-end gap-4">
          <button
            type="button"
            onClick={addProcess}
            disabled={rows.length >= 8}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}
          >
            <Plus className="w-3.5 h-3.5" /> Add Process
          </button>

          <div>
            <span className={LABEL}>Available ({resLabels.join(', ')})</span>
            <div className="flex gap-1.5">
              {resLabels.map((rl, j) => (
                <input
                  key={rl}
                  type="number"
                  min={0}
                  max={999}
                  value={available[j] ?? '0'}
                  onChange={(e) =>
                    setAvailable((prev) => prev.map((v, idx) => (idx === j ? e.target.value : v)))
                  }
                  aria-label={`Available ${rl}`}
                  className={`${INPUT} w-14 text-center`}
                />
              ))}
            </div>
          </div>

          {mode === 'request' && (
            <div className="flex flex-wrap items-end gap-2">
              <label>
                <span className={LABEL}>Requesting Process</span>
                <select
                  value={reqProc}
                  onChange={(e) => setReqProc(Number(e.target.value))}
                  aria-label="Requesting process"
                  className={INPUT}
                >
                  {rows.map((r, idx) => (
                    <option key={idx} value={idx}>
                      {r.id || `P${idx}`}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <span className={LABEL}>Request ({resLabels.join(', ')})</span>
                <div className="flex gap-1.5">
                  {resLabels.map((rl, j) => (
                    <input
                      key={rl}
                      type="number"
                      min={0}
                      max={999}
                      value={reqVec[j] ?? '0'}
                      onChange={(e) =>
                        setReqVec((prev) => prev.map((v, idx) => (idx === j ? e.target.value : v)))
                      }
                      aria-label={`Request ${rl}`}
                      className={`${INPUT} w-14 text-center`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          <span className="flex-1" />

          <button
            type="button"
            onClick={() => runWith(mode, numResources, rows, available, reqProc, reqVec)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Run Banker&apos;s
          </button>
        </div>

        <ErrorBanner error={error} />
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Safety &amp; Request Trace ({sim.mode === 'request' ? 'Resource-Request' : 'Safety Algorithm'})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => {
            let statusLabel = 'CHECKING';
            let statusCls = 'bg-[#F5B700] text-[#111111]';
            if (step.done) {
              if (step.granted === true || step.safe === true) {
                statusLabel = step.granted === true ? 'GRANTED · SAFE' : 'SAFE STATE';
                statusCls = 'bg-[#DCFCE7] text-[#166534]';
              } else {
                statusLabel = step.granted === false ? 'DENIED' : 'UNSAFE';
                statusCls = 'bg-[#FEE2E2] text-[#991B1B]';
              }
            }

            return (
              <div className="space-y-3">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.note}</span>
                  <span
                    className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase ${statusCls}`}
                  >
                    {statusLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className={WELL}>
                    <span className={LABEL}>Work Vector (Available Pool)</span>
                    <div className="flex flex-wrap gap-2">
                      {step.resourceNames.map((rn, j) => (
                        <div
                          key={rn}
                          className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-mono text-xs font-bold"
                        >
                          {rn}: {step.work[j]}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className={WELL}>
                    <span className={LABEL}>Safe Sequence So Far</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {step.safeSequence.length > 0 ? (
                        step.safeSequence.map((pid, idx) => (
                          <span
                            key={`${pid}-${idx}`}
                            className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-mono text-xs font-bold"
                          >
                            {pid}
                          </span>
                        ))
                      ) : (
                        <span className="font-mono text-xs text-[#111111]/60">(none yet)</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-mono text-xs text-left">
                    <thead>
                      <tr className="border-b-2 border-[#111111] font-tech uppercase tracking-wider text-[#102D69]">
                        <th className="p-2 border-2 border-[#111111] bg-[#E6DED4]">Process</th>
                        <th className="p-2 border-2 border-[#111111] bg-[#E6DED4]">
                          Allocation ({step.resourceNames.join(' ')})
                        </th>
                        <th className="p-2 border-2 border-[#111111] bg-[#E6DED4]">
                          Max ({step.resourceNames.join(' ')})
                        </th>
                        <th className="p-2 border-2 border-[#111111] bg-[#E6DED4]">
                          Need = Max - Alloc
                        </th>
                        <th className="p-2 border-2 border-[#111111] bg-[#E6DED4]">Finish</th>
                      </tr>
                    </thead>
                    <tbody>
                      {step.processNames.map((pName, i) => {
                        const isChecked = step.checkingProcess === i;
                        const finished = step.finish[i];
                        let rowBg = 'bg-[#F6F2EB]';
                        if (isChecked && step.canAllocate === true) rowBg = 'bg-[#F5B700] font-bold';
                        else if (isChecked && step.canAllocate === false) rowBg = 'bg-[#FEE2E2]';
                        else if (finished) rowBg = 'bg-[#DCFCE7]';
                        return (
                          <tr key={pName} className={rowBg}>
                            <td className="p-2 border-2 border-[#111111] font-bold">{pName}</td>
                            <td className="p-2 border-2 border-[#111111]">{step.allocation[i].join('  ')}</td>
                            <td className="p-2 border-2 border-[#111111]">{step.max[i].join('  ')}</td>
                            <td className="p-2 border-2 border-[#111111] font-bold">{step.need[i].join('  ')}</td>
                            <td className="p-2 border-2 border-[#111111] uppercase font-tech font-bold">
                              {finished ? 'True' : 'False'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className={`${WELL} text-center`}>
            <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Final Verdict
            </div>
            <div className="font-heading text-2xl font-bold leading-tight uppercase">
              {sim.mode === 'request'
                ? finalStep.granted
                  ? 'Request Granted'
                  : 'Request Denied'
                : finalStep.safe
                  ? 'Safe State'
                  : 'Unsafe State'}
            </div>
          </div>
          <div className={`${WELL} text-center`}>
            <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Safe Sequence
            </div>
            <div className="font-mono text-sm font-bold leading-tight mt-1">
              {finalStep.safeSequence.length === finalStep.processNames.length
                ? `<${finalStep.safeSequence.join(', ')}>`
                : 'None (Unsafe / Blocked)'}
            </div>
          </div>
          <div className={`${WELL} text-center`}>
            <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Total Resources ({finalStep.resourceNames.join(', ')})
            </div>
            <div className="font-mono text-sm font-bold leading-tight mt-1">
              [{finalStep.total.join(', ')}]
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel 2: Memory Allocation (First Fit, Best Fit, Worst Fit)
// ---------------------------------------------------------------------------

function MemoryPanel() {
  const [algo, setAlgo] = useSimInput('mem_algo', 'best', MEMORY_ALGOS.map((a) => a.id));
  const [mode, setMode] = useSimInput('mem_mode', 'fixed', ['fixed', 'dynamic']);
  const [blocksText, setBlocksText] = useSimInput('mem_blocks', MEMORY_PRESETS[0].blocks);
  const [procsText, setProcsText] = useSimInput('mem_procs', MEMORY_PRESETS[0].processes);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const out = validateAndRunMemory(MEMORY_PRESETS[0].blocks, MEMORY_PRESETS[0].processes, 'best', 'fixed');
    return { ...out, algo: 'best', mode: 'fixed', runId: 1 };
  });

  function runWith(nextBlocks, nextProcs, nextAlgo, nextMode) {
    const out = validateAndRunMemory(nextBlocks, nextProcs, nextAlgo, nextMode);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, algo: nextAlgo, mode: nextMode, runId: prev.runId + 1 }));
  }

  useLinkRun('mem', () => runWith(blocksText, procsText, algo, mode));
  function applyPreset(preset) {
    setBlocksText(preset.blocks);
    setProcsText(preset.processes);
    runWith(preset.blocks, preset.processes, algo, mode);
  }

  const activeMeta = MEMORY_ALGOS.find((a) => a.id === algo) || MEMORY_ALGOS[0];
  const finalStep = sim.steps[sim.steps.length - 1];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {MEMORY_ALGOS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setAlgo(a.id);
                  runWith(blocksText, procsText, a.id, mode);
                }}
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Presets:
            </span>
            {MEMORY_PRESETS.map((p) => (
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

          <div className="flex items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Partitioning:
            </span>
            {[
              { id: 'fixed', label: 'Fixed (Internal Frag)' },
              { id: 'dynamic', label: 'Dynamic (Split Holes)' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  runWith(blocksText, procsText, algo, m.id);
                }}
                className={`${BTN} py-1 px-2.5 ${
                  mode === m.id ? 'bg-[#F5B700]' : 'bg-[#E6DED4] hover:bg-[#DCD2C6]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <label>
            <span className={LABEL}>Memory Partitions / Holes (KB, comma or space separated)</span>
            <input
              type="text"
              value={blocksText}
              onChange={(e) => setBlocksText(e.target.value)}
              aria-label="Memory partition sizes"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Process Sizes (KB, comma or space separated)</span>
            <input
              type="text"
              value={procsText}
              onChange={(e) => setProcsText(e.target.value)}
              aria-label="Process sizes"
              className={INPUT}
            />
          </label>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => runWith(blocksText, procsText, algo, mode)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Allocate Memory
          </button>
        </div>

        <ErrorBanner error={error} />
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Memory Map &amp; Fragmentation Trace ({MEMORY_ALGOS.find((a) => a.id === sim.algo)?.label})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                <span className="font-mono text-xs font-bold">{step.note}</span>
                <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-mono text-xs font-bold">
                  Int Frag: {step.internalFragmentation} KB · Ext Frag: {step.externalFragmentation} KB
                </span>
              </div>

              <div>
                <span className={LABEL}>Contiguous Memory Blocks ({step.totalMemory} KB Total)</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                  {step.blocks.map((blk, idx) => {
                    const isActive = idx === step.chosenBlockIndex;
                    const usedPct = blk.free ? 0 : Math.round((blk.requestedSize / blk.size) * 100);
                    return (
                      <div
                        key={`${blk.id}-${idx}`}
                        className={`rounded-[2px] border-2 border-[#111111] p-2 shadow-print-sm ${
                          isActive ? 'bg-[#F5B700]' : blk.free ? 'bg-[#F6F2EB]' : 'bg-[#DCD2C6]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-tech text-[11px] font-bold uppercase">
                          <span>{blk.id}</span>
                          <span>{blk.size} KB</span>
                        </div>
                        <div className="mt-1.5 h-5 w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] flex overflow-hidden">
                          {!blk.free && (
                            <div
                              style={{ width: `${usedPct}%` }}
                              className="bg-[#102D69] text-[#F6F2EB] font-mono text-[10px] font-bold flex items-center justify-center truncate px-1"
                            >
                              {blk.processId}
                            </div>
                          )}
                          {!blk.free && blk.internalFrag > 0 && (
                            <div
                              style={{ width: `${100 - usedPct}%` }}
                              className="bg-[#F5B700] text-[#111111] font-mono text-[9px] font-bold flex items-center justify-center truncate"
                              title={`Internal fragmentation: ${blk.internalFrag} KB`}
                            >
                              {blk.internalFrag}
                            </div>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-[11px]">
                          {blk.free
                            ? 'FREE HOLE'
                            : `${blk.processId}: ${blk.requestedSize} KB${
                                blk.internalFrag > 0 ? ` (waste ${blk.internalFrag})` : ''
                              }`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {step.allocations.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-mono text-xs text-left">
                    <thead>
                      <tr className="border-b-2 border-[#111111] font-tech uppercase tracking-wider text-[#102D69]">
                        <th className="py-1.5 pr-3">Process</th>
                        <th className="py-1.5 px-2">Size (KB)</th>
                        <th className="py-1.5 px-2">Block</th>
                        <th className="py-1.5 px-2">Block Size</th>
                        <th className="py-1.5 px-2">Internal Frag</th>
                        <th className="py-1.5 pl-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {step.allocations.map((a) => (
                        <tr key={a.id} className="border-b border-[#111111]/20">
                          <td className="py-1.5 pr-3 font-bold">{a.id}</td>
                          <td className="py-1.5 px-2">{a.size}</td>
                          <td className="py-1.5 px-2">{a.allocated ? a.blockId : '—'}</td>
                          <td className="py-1.5 px-2">{a.allocated ? `${a.blockSize} KB` : '—'}</td>
                          <td className="py-1.5 px-2">{a.allocated ? `${a.internalFrag} KB` : '—'}</td>
                          <td className="py-1.5 pl-2">
                            <span
                              className={`px-1.5 py-0.5 rounded-[2px] border border-[#111111] font-tech text-[10px] font-bold uppercase ${
                                a.allocated ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEE2E2] text-[#991B1B]'
                              }`}
                            >
                              {a.allocated ? 'Allocated' : 'Not Allocated'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            ['Allocated', `${finalStep.allocations.filter((a) => a.allocated).length}/${finalStep.allocations.length}`],
            ['Used Memory', `${finalStep.usedMemory} KB`],
            ['Free Holes', `${finalStep.freeMemory} KB`],
            ['Internal Frag', `${finalStep.internalFragmentation} KB`],
            ['External Frag', `${finalStep.externalFragmentation} KB`],
            ['Largest Hole', `${finalStep.largestFreeHole} KB`]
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

// ---------------------------------------------------------------------------
// Panel 3: Disk Scheduling + Head-Movement SVG Chart
// ---------------------------------------------------------------------------

function DiskMovementSvg({ step, fullPath }) {
  const width = 680;
  const padX = 44;
  const topY = 38;
  const stepCount = Math.max(1, fullPath.length - 1);
  const rowGap = Math.min(34, Math.max(18, Math.floor(250 / stepCount)));
  const height = topY + stepCount * rowGap + 28;
  const usableW = width - padX * 2;
  const maxC = step.maxCylinder;
  const minC = step.minCylinder;
  const span = Math.max(1, maxC - minC);

  const xOf = (cyl) => padX + ((cyl - minC) / span) * usableW;
  const yOf = (idx) => topY + idx * rowGap;

  const activeCount = step.path.length;
  const guideValues = [...new Set([minC, step.head, maxC])];

  return (
    <div className={WELL}>
      <span className={LABEL}>Head Movement Chart (Cylinders {minC}–{maxC})</span>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
        role="img"
        aria-label="Disk head movement trajectory chart"
      >
        <line x1={padX} y1={topY - 12} x2={width - padX} y2={topY - 12} stroke="#111111" strokeWidth="2" />

        {guideValues.map((cyl) => {
          const x = xOf(cyl);
          return (
            <g key={cyl}>
              <line
                x1={x}
                y1={topY - 16}
                x2={x}
                y2={height - 14}
                stroke="#111111"
                strokeOpacity="0.18"
                strokeDasharray="4 3"
              />
              <text
                x={x}
                y={topY - 20}
                textAnchor="middle"
                fontSize="11"
                fontWeight="bold"
                fontFamily="monospace"
                fill="#102D69"
              >
                {cyl}
              </text>
            </g>
          );
        })}

        {fullPath.slice(0, -1).map((cyl, idx) => {
          const x1 = xOf(cyl);
          const y1 = yOf(idx);
          const x2 = xOf(fullPath[idx + 1]);
          const y2 = yOf(idx + 1);
          const visited = idx + 1 < activeCount;
          const isWrap =
            step.algorithm === 'cscan' &&
            ((cyl === maxC && fullPath[idx + 1] === minC) || (cyl === minC && fullPath[idx + 1] === maxC));

          return (
            <line
              key={`seg-${idx}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={visited ? (isWrap ? '#991B1B' : '#102D69') : '#111111'}
              strokeOpacity={visited ? 1 : 0.16}
              strokeWidth={visited ? 2.5 : 1.5}
              strokeDasharray={isWrap || !visited ? '5 4' : undefined}
            />
          );
        })}

        {step.path.map((cyl, idx) => {
          const cx = xOf(cyl);
          const cy = yOf(idx);
          const isCurrent = idx === activeCount - 1;
          const alignLeft = cx > width - 85;
          return (
            <g key={`pt-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={isCurrent ? 6 : 4.5}
                fill={isCurrent ? '#F5B700' : idx === 0 ? '#F6F2EB' : '#102D69'}
                stroke="#111111"
                strokeWidth="2"
              />
              <text
                x={alignLeft ? cx - 9 : cx + 9}
                y={cy + 4}
                textAnchor={alignLeft ? 'end' : 'start'}
                fontSize="11"
                fontWeight="bold"
                fontFamily="monospace"
                fill="#111111"
              >
                {cyl}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function DiskPanel() {
  const initPreset = DISK_PRESETS[0];
  const [algo, setAlgo] = useSimInput('disk_algo', 'sstf', DISK_ALGOS.map((a) => a.id));
  const [direction, setDirection] = useSimInput('disk_direction', initPreset.direction, ['up', 'down']);
  const [requestsText, setRequestsText] = useSimInput('disk_requests', initPreset.requests);
  const [headText, setHeadText] = useSimInput('disk_head', initPreset.head);
  const [maxCylText, setMaxCylText] = useSimInput('disk_maxCylinder', initPreset.maxCylinder);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const out = validateAndRunDisk(
      initPreset.requests,
      initPreset.head,
      initPreset.maxCylinder,
      'sstf',
      initPreset.direction
    );
    return { ...out, algo: 'sstf', runId: 1 };
  });

  function runWith(nextReq, nextHead, nextMax, nextAlgo, nextDir) {
    const out = validateAndRunDisk(nextReq, nextHead, nextMax, nextAlgo, nextDir);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, algo: nextAlgo, runId: prev.runId + 1 }));
  }

  useLinkRun('disk', () => runWith(requestsText, headText, maxCylText, algo, direction));
  function applyPreset(preset) {
    setRequestsText(preset.requests);
    setHeadText(preset.head);
    setMaxCylText(preset.maxCylinder);
    setDirection(preset.direction);
    runWith(preset.requests, preset.head, preset.maxCylinder, algo, preset.direction);
  }

  const activeMeta = DISK_ALGOS.find((a) => a.id === algo) || DISK_ALGOS[0];
  const finalStep = sim.steps[sim.steps.length - 1];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {DISK_ALGOS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setAlgo(a.id);
                  runWith(requestsText, headText, maxCylText, a.id, direction);
                }}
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Presets:
            </span>
            {DISK_PRESETS.map((p) => (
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

          <div className="flex items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Direction:
            </span>
            {[
              { id: 'up', label: 'Up (High)' },
              { id: 'down', label: 'Down (0)' }
            ].map((d) => (
              <button
                key={d.id}
                type="button"
                disabled={!activeMeta.usesDir}
                onClick={() => {
                  setDirection(d.id);
                  runWith(requestsText, headText, maxCylText, algo, d.id);
                }}
                className={`${BTN} py-1 px-2.5 ${
                  direction === d.id && activeMeta.usesDir ? 'bg-[#F5B700]' : 'bg-[#E6DED4] hover:bg-[#DCD2C6]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <label className="sm:col-span-4">
            <span className={LABEL}>Cylinder Request Queue (comma or space separated)</span>
            <input
              type="text"
              value={requestsText}
              onChange={(e) => setRequestsText(e.target.value)}
              aria-label="Disk request queue"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Initial Head</span>
            <input
              type="number"
              min={0}
              max={9999}
              value={headText}
              onChange={(e) => setHeadText(e.target.value)}
              aria-label="Initial disk head"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Max Cylinder</span>
            <input
              type="number"
              min={10}
              max={9999}
              value={maxCylText}
              onChange={(e) => setMaxCylText(e.target.value)}
              aria-label="Maximum cylinder"
              className={INPUT}
            />
          </label>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => runWith(requestsText, headText, maxCylText, algo, direction)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Schedule Disk
          </button>
        </div>

        <ErrorBanner error={error} />
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Disk Head Trajectory ({DISK_ALGOS.find((a) => a.id === sim.algo)?.label})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                <span className="font-mono text-xs font-bold">{step.note}</span>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                    Head: {step.currentHead}
                  </span>
                  <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-mono text-xs font-bold">
                    Total Seek: {step.totalSeek}
                  </span>
                </div>
              </div>

              <DiskMovementSvg step={step} fullPath={finalStep.path} />

              <div className={WELL}>
                <span className={LABEL}>Head Path Sequence</span>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-bold">
                  {step.path.map((cyl, idx) => (
                    <React.Fragment key={`seq-${idx}`}>
                      {idx > 0 && <span className="text-[#111111]/60">→</span>}
                      <span
                        className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] ${
                          idx === step.path.length - 1
                            ? 'bg-[#F5B700]'
                            : idx === 0
                              ? 'bg-[#F6F2EB]'
                              : 'bg-[#102D69] text-[#F6F2EB]'
                        }`}
                      >
                        {cyl}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
          )}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            ['Total Seek', `${finalStep.totalSeek} cyl`],
            ['Average Seek', `${formatNum(finalStep.avgSeek)} cyl`],
            ['Requests Served', String(finalStep.servedOrder.length)],
            sim.algo === 'cscan'
              ? ['Seek Excl. Wrap', `${finalStep.seekWithoutWrap} cyl`]
              : ['Direction', finalStep.direction.toUpperCase()]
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

// ---------------------------------------------------------------------------
// Panel 4: Producer-Consumer with Semaphores
// ---------------------------------------------------------------------------

function ProducerConsumerPanel() {
  const initPreset = PRODCON_PRESETS[0];
  const [capacityText, setCapacityText] = useSimInput('pc_capacity', initPreset.capacity);
  const [opsText, setOpsText] = useSimInput('pc_ops', initPreset.ops);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const out = validateAndRunProdCon(initPreset.capacity, initPreset.ops);
    return { ...out, runId: 1 };
  });

  function runWith(nextCap, nextOps) {
    const out = validateAndRunProdCon(nextCap, nextOps);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, runId: prev.runId + 1 }));
  }

  useLinkRun('pc', () => runWith(capacityText, opsText));
  function applyPreset(preset) {
    setCapacityText(preset.capacity);
    setOpsText(preset.ops);
    runWith(preset.capacity, preset.ops);
  }

  function appendOp(token) {
    const existing = opsText.trim();
    const next = existing ? `${existing}, ${token}` : token;
    setOpsText(next);
  }

  const finalStep = sim.steps[sim.steps.length - 1];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {PRODCON_PRESETS.map((p) => (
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

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <label>
            <span className={LABEL}>Buffer Capacity (1–8)</span>
            <input
              type="number"
              min={1}
              max={8}
              value={capacityText}
              onChange={(e) => setCapacityText(e.target.value)}
              aria-label="Buffer capacity"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-4">
            <span className={LABEL}>Operations Sequence (P = Produce, C = Consume, max 20)</span>
            <input
              type="text"
              value={opsText}
              onChange={(e) => setOpsText(e.target.value)}
              aria-label="Producer consumer operations"
              className={INPUT}
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => appendOp('P')}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}
          >
            <Plus className="w-3.5 h-3.5" /> Add Produce (P)
          </button>
          <button
            type="button"
            onClick={() => appendOp('C')}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}
          >
            <Plus className="w-3.5 h-3.5" /> Add Consume (C)
          </button>
          <button
            type="button"
            onClick={() => setOpsText('')}
            className={`${BTN} bg-[#F6F2EB] hover:bg-[#FEE2E2]`}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Clear
          </button>

          <span className="flex-1" />

          <button
            type="button"
            onClick={() => runWith(capacityText, opsText)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Simulate Trace
          </button>
        </div>

        <ErrorBanner error={error} />
      </div>

      <div className={CARD}>
        <h3 className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-3">
          Semaphore Trace (mutex / empty / full)
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const history = sim.steps.slice(0, idx + 1);
            return (
              <div className="space-y-3">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.note}</span>
                  <span
                    className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold uppercase ${
                      step.blocked
                        ? 'bg-[#FEE2E2] text-[#991B1B]'
                        : step.mutex === 0
                          ? 'bg-[#F5B700] text-[#111111]'
                          : 'bg-[#102D69] text-[#F6F2EB]'
                    }`}
                  >
                    {step.semaphoreOp}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {[
                    {
                      name: 'mutex',
                      val: step.mutex,
                      desc: step.mutex === 0 ? 'LOCKED (In Critical Section)' : 'UNLOCKED',
                      hot: step.mutex === 0
                    },
                    {
                      name: 'empty',
                      val: step.empty,
                      desc: step.empty === 0 ? 'BUFFER FULL' : `${step.empty} free slot(s)`,
                      hot: step.empty === 0
                    },
                    {
                      name: 'full',
                      val: step.full,
                      desc: step.full === 0 ? 'BUFFER EMPTY' : `${step.full} filled slot(s)`,
                      hot: step.full === 0
                    }
                  ].map((sem) => (
                    <div
                      key={sem.name}
                      className={`rounded-[2px] border-2 border-[#111111] p-3 text-center shadow-print-sm ${
                        sem.hot ? 'bg-[#F5B700]' : 'bg-[#F6F2EB]'
                      }`}
                    >
                      <div className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                        Semaphore: {sem.name}
                      </div>
                      <div className="font-heading text-3xl font-bold leading-none my-1">{sem.val}</div>
                      <div className="font-mono text-[11px]">{sem.desc}</div>
                    </div>
                  ))}
                </div>

                <div className={WELL}>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className={LABEL}>Circular Bounded Buffer (Capacity {step.capacity})</span>
                    <span className="font-mono text-xs font-bold">
                      in = {step.inPtr} · out = {step.outPtr} · count = {step.count}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {step.buffer.map((slot, sIdx) => {
                      const isIn = sIdx === step.inPtr;
                      const isOut = sIdx === step.outPtr;
                      return (
                        <div
                          key={sIdx}
                          className={`rounded-[2px] border-2 border-[#111111] p-2 text-center ${
                            slot ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono text-[10px] opacity-85">
                            <span>Slot {sIdx}</span>
                            <span>
                              {isIn ? 'IN ' : ''}
                              {isOut ? 'OUT' : ''}
                            </span>
                          </div>
                          <div className="font-mono text-sm font-bold mt-1">
                            {slot ? slot.item : '— empty —'}
                          </div>
                          {slot && <div className="font-mono text-[10px] opacity-80">by {slot.producer}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className={WELL}>
                    <span className={LABEL}>Blocked Waiting Queues</span>
                    <div className="font-mono text-xs space-y-1">
                      <div>
                        <strong>On empty:</strong>{' '}
                        {step.blockedOnEmpty.length > 0 ? step.blockedOnEmpty.join(', ') : '(none)'}
                      </div>
                      <div>
                        <strong>On full:</strong>{' '}
                        {step.blockedOnFull.length > 0 ? step.blockedOnFull.join(', ') : '(none)'}
                      </div>
                    </div>
                  </div>
                  <div className={WELL}>
                    <span className={LABEL}>Produced / Consumed Log</span>
                    <div className="font-mono text-xs space-y-1">
                      <div>
                        <strong>Produced ({step.producedCount}):</strong>{' '}
                        {step.producedItems.length > 0 ? step.producedItems.join(', ') : '(none)'}
                      </div>
                      <div>
                        <strong>Consumed ({step.consumedCount}):</strong>{' '}
                        {step.consumedItems.length > 0 ? step.consumedItems.join(', ') : '(none)'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-56 overflow-y-auto border-2 border-[#111111] rounded-[2px]">
                  <table className="w-full border-collapse font-mono text-xs text-left">
                    <thead>
                      <tr className="border-b-2 border-[#111111] bg-[#E6DED4] font-tech uppercase tracking-wider text-[#102D69]">
                        <th className="p-1.5">#</th>
                        <th className="p-1.5">Actor</th>
                        <th className="p-1.5">Semaphore Step</th>
                        <th className="p-1.5 text-center">mutex</th>
                        <th className="p-1.5 text-center">empty</th>
                        <th className="p-1.5 text-center">full</th>
                        <th className="p-1.5 text-center">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((h, hIdx) => (
                        <tr
                          key={hIdx}
                          className={`border-b border-[#111111]/20 ${
                            hIdx === idx
                              ? h.blocked
                                ? 'bg-[#FEE2E2] font-bold'
                                : 'bg-[#F5B700] font-bold'
                              : 'bg-[#F6F2EB]'
                          }`}
                        >
                          <td className="p-1.5">{hIdx + 1}</td>
                          <td className="p-1.5">{h.activeActor ?? 'SYS'}</td>
                          <td className="p-1.5">{h.semaphoreOp}</td>
                          <td className="p-1.5 text-center">{h.mutex}</td>
                          <td className="p-1.5 text-center">{h.empty}</td>
                          <td className="p-1.5 text-center">{h.full}</td>
                          <td className="p-1.5 text-center">{h.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            ['Produced', String(finalStep.producedCount)],
            ['Consumed', String(finalStep.consumedCount)],
            ['Final (m/e/f)', `${finalStep.mutex} / ${finalStep.empty} / ${finalStep.full}`],
            ['Still Blocked', String(finalStep.blockedOnEmpty.length + finalStep.blockedOnFull.length)]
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

// ---------------------------------------------------------------------------
// Root Component (No Props)
// ---------------------------------------------------------------------------

export default function Os2Sim() {
  const [section, setSection] = useSimInput('section', 'banker', ['banker', 'memory', 'disk', 'prodcon']);

  const tabs = [
    { id: 'banker', label: "Banker's Algorithm", Icon: ShieldCheck },
    { id: 'memory', label: 'Memory Allocation', Icon: Layers },
    { id: 'disk', label: 'Disk Scheduling', Icon: HardDrive },
    { id: 'prodcon', label: 'Producer-Consumer', Icon: Lock }
  ];

  return (
    <section className="space-y-4">
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
              OS Part 2 Simulator
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
              VTU BCS303
            </span>
          </div>
          <p className="font-sans text-xs text-[#111111]/80 mt-1">
            Deadlock avoidance (Banker&apos;s), contiguous memory allocation, disk arm scheduling, and semaphore synchronization.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map(({ id, label, Icon }) => (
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

      {section === 'banker' && <BankersPanel />}
      {section === 'memory' && <MemoryPanel />}
      {section === 'disk' && <DiskPanel />}
      {section === 'prodcon' && <ProducerConsumerPanel />}
    </section>
  );
}
