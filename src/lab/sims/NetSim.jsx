import React, { useState } from 'react';
import { useLinkRun, useSimInput } from './simInputs.js';
import { Activity, AlertTriangle, Binary, Network, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { crc, distanceVector, leakyBucket, verifyCrc } from './net.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT = 'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const CRC_PRESETS = [
  { id: 'tanenbaum', label: 'Tanenbaum (x^4+x+1)', data: '1101011011', poly: '10011' },
  { id: 'forouzan', label: 'Forouzan (x^3+x^2+1)', data: '100100', poly: '1101' },
  { id: 'crc8', label: 'CRC-8 Simple', data: '11010011101100', poly: '100000111' }
];

const BUCKET_PRESETS = [
  { id: 'bursty', label: 'Bursty Overflow', arrivals: '4, 6, 2, 0, 5', capacity: '5', rate: '3' },
  { id: 'double-burst', label: 'Double Burst Drain', arrivals: '5, 5', capacity: '5', rate: '2' },
  { id: 'smooth', label: 'Smooth Traffic', arrivals: '2, 3, 2, 3, 2', capacity: '6', rate: '3' }
];

const DV_PRESETS = [
  {
    id: '4-node',
    label: '4-Router Multi-Hop',
    nodes: 'A, B, C, D',
    links: [
      { from: 'A', to: 'B', cost: '1' },
      { from: 'B', to: 'C', cost: '2' },
      { from: 'C', to: 'D', cost: '3' },
      { from: 'A', to: 'D', cost: '10' },
      { from: 'A', to: 'C', cost: '6' }
    ]
  },
  {
    id: '5-node',
    label: '5-Router Diamond',
    nodes: 'A, B, C, D, E',
    links: [
      { from: 'A', to: 'B', cost: '2' },
      { from: 'A', to: 'C', cost: '5' },
      { from: 'B', to: 'C', cost: '1' },
      { from: 'B', to: 'D', cost: '4' },
      { from: 'C', to: 'D', cost: '2' },
      { from: 'C', to: 'E', cost: '7' },
      { from: 'D', to: 'E', cost: '1' }
    ]
  },
  {
    id: 'triangle',
    label: 'Triangle Shortcut',
    nodes: 'X, Y, Z',
    links: [
      { from: 'X', to: 'Y', cost: '1' },
      { from: 'Y', to: 'Z', cost: '1' },
      { from: 'X', to: 'Z', cost: '7' }
    ]
  }
];

function parseStrictInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

function formatPoly(polyBits) {
  const deg = polyBits.length - 1;
  const terms = [];
  for (let i = 0; i < polyBits.length; i++) {
    if (polyBits[i] !== '1') continue;
    const power = deg - i;
    if (power === 0) terms.push('1');
    else if (power === 1) terms.push('x');
    else terms.push(`x^${power}`);
  }
  return terms.join(' + ') || '0';
}

function validateAndRunCrc(dataRaw, polyRaw) {
  const dataBits = String(dataRaw ?? '').trim();
  const polyBits = String(polyRaw ?? '').trim();

  if (!/^[01]{1,64}$/.test(dataBits)) {
    return { error: 'Data bits must be 1 to 64 binary digits ("0" or "1").' };
  }
  if (!/^[01]{2,20}$/.test(polyBits)) {
    return { error: 'Generator polynomial must be 2 to 20 binary digits ("0" or "1").' };
  }
  if (polyBits[0] !== '1') {
    return { error: 'Generator polynomial must start with "1".' };
  }
  return { result: crc(dataBits, polyBits) };
}

function validateAndRunBucket(arrivalsRaw, capacityRaw, rateRaw) {
  const tokens = String(arrivalsRaw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { error: 'Enter at least one arrival packet count per tick.' };
  }
  if (tokens.length > 30) {
    return { error: 'Arrivals list is capped at 30 ticks for readable stepping.' };
  }

  const arrivals = [];
  for (let i = 0; i < tokens.length; i++) {
    const val = parseStrictInt(tokens[i]);
    if (val === null || val < 0 || val > 1000) {
      return { error: `Arrival "${tokens[i]}" at tick ${i} must be an integer from 0 to 1000.` };
    }
    arrivals.push(val);
  }

  const capacity = parseStrictInt(capacityRaw);
  if (capacity === null || capacity < 1 || capacity > 1000) {
    return { error: 'Bucket capacity must be an integer between 1 and 1000.' };
  }

  const rate = parseStrictInt(rateRaw);
  if (rate === null || rate < 1 || rate > 1000) {
    return { error: 'Output leak rate must be an integer between 1 and 1000.' };
  }

  return { result: leakyBucket(arrivals, capacity, rate) };
}

function validateAndRunDv(nodesRaw, linksRows) {
  const rawTokens = String(nodesRaw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);

  if (rawTokens.length < 2 || rawTokens.length > 8) {
    return { error: 'Enter between 2 and 8 router node IDs (comma or space separated).' };
  }

  const seenNodes = new Set();
  const nodes = [];
  for (const tok of rawTokens) {
    if (tok.length > 8) {
      return { error: `Node "${tok}" must be 8 characters or shorter.` };
    }
    if (seenNodes.has(tok)) {
      return { error: `Duplicate node "${tok}".` };
    }
    seenNodes.add(tok);
    nodes.push(tok);
  }

  const seenEdges = new Set();
  const links = [];
  for (let i = 0; i < linksRows.length; i++) {
    const row = linksRows[i];
    const from = String(row.from ?? '').trim();
    const to = String(row.to ?? '').trim();
    const cost = parseStrictInt(row.cost);

    if (!seenNodes.has(from) || !seenNodes.has(to)) {
      return { error: `Link ${i + 1}: "${from || '?'}" and "${to || '?'}" must be valid nodes.` };
    }
    if (from === to) {
      return { error: `Link ${i + 1}: self-loop on "${from}" is not allowed.` };
    }
    if (cost === null || cost < 1 || cost > 999) {
      return { error: `Link (${from}-${to}): cost must be an integer between 1 and 999.` };
    }
    const edgeKey = [from, to].sort().join('\u0000');
    if (seenEdges.has(edgeKey)) {
      return { error: `Duplicate undirected link between "${from}" and "${to}".` };
    }
    seenEdges.add(edgeKey);
    links.push({ from, to, cost });
  }

  return { result: distanceVector(nodes, links) };
}

function CrcPanel() {
  const [dataText, setDataText] = useSimInput('crc_data', CRC_PRESETS[0].data);
  const [polyText, setPolyText] = useSimInput('crc_poly', CRC_PRESETS[0].poly);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const init = validateAndRunCrc(CRC_PRESETS[0].data, CRC_PRESETS[0].poly);
    return { ...init, runId: 1, rxBits: init.result.codeword };
  });

  function runWith(nextData, nextPoly) {
    const out = validateAndRunCrc(nextData, nextPoly);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, runId: prev.runId + 1, rxBits: out.result.codeword }));
  }

  useLinkRun('crc', () => runWith(dataText, polyText));
  function applyPreset(preset) {
    setDataText(preset.data);
    setPolyText(preset.poly);
    runWith(preset.data, preset.poly);
  }

  function toggleBit(idx) {
    setSim((prev) => {
      const chars = prev.rxBits.split('');
      chars[idx] = chars[idx] === '1' ? '0' : '1';
      return { ...prev, rxBits: chars.join('') };
    });
  }

  const { result, rxBits } = sim;
  const rxCheck = verifyCrc(rxBits, result.polyBits);

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {CRC_PRESETS.map((p) => (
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

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>
            <span className={LABEL}>Data Bits (binary, 1–64 bits)</span>
            <input
              type="text"
              value={dataText}
              onChange={(e) => setDataText(e.target.value)}
              aria-label="CRC data bits"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Generator Polynomial (binary, starts with 1)</span>
            <input
              type="text"
              value={polyText}
              onChange={(e) => setPolyText(e.target.value)}
              aria-label="CRC generator polynomial"
              className={INPUT}
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs text-[#111111]/80">
            Active generator: G(x) = {/^[01]{2,}$/.test(polyText.trim()) ? formatPoly(polyText.trim()) : '—'}
          </span>
          <button
            type="button"
            onClick={() => runWith(dataText, polyText)}
            className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
          >
            <Play className="w-3.5 h-3.5" /> Compute CRC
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
          Modulo-2 Long Division Trace (Degree r = {result.degree})
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={result.steps}
          render={(step) => {
            const polyLen = result.polyBits.length;
            return (
              <div className="space-y-3">
                <div className={`${WELL} overflow-x-auto`}>
                  <span className={LABEL}>Augmented Frame Tape ({result.dataBits} + {result.degree} zero bits)</span>
                  <div className="inline-flex gap-1 font-mono text-xs font-bold">
                    {result.augmented.split('').map((bit, i) => {
                      const inWindow = i >= step.position && i < step.position + polyLen;
                      const isPad = i >= result.dataBits.length;
                      return (
                        <span
                          key={i}
                          className={`w-6 h-7 inline-flex items-center justify-center rounded-[2px] border-2 border-[#111111] ${
                            inWindow
                              ? 'bg-[#F5B700] text-[#111111]'
                              : isPad
                                ? 'bg-[#DCD2C6] text-[#111111]/75'
                                : 'bg-[#F6F2EB] text-[#111111]'
                          }`}
                        >
                          {bit}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className={`${WELL} font-mono text-xs space-y-1.5`}>
                    <div className="font-tech font-bold uppercase text-[#102D69]">
                      Step {step.index + 1} · Position {step.position}
                    </div>
                    <div className="flex justify-between">
                      <span>Current Window:</span>
                      <span className="font-bold">{step.window}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>XOR Divisor ({step.xorApplied ? 'poly' : 'zero'}):</span>
                      <span className="font-bold text-[#102D69]">{step.divisor}</span>
                    </div>
                    <div className="flex justify-between border-t-2 border-[#111111] pt-1">
                      <span>XOR Result:</span>
                      <span className="font-bold">{step.xorResult}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Next Window / Remainder:</span>
                      <span className="font-bold bg-[#F5B700] px-1.5 rounded-[2px] border border-[#111111]">
                        {step.nextWindow}
                      </span>
                    </div>
                  </div>

                  <div className={`${WELL} space-y-2`}>
                    <div className="font-tech text-xs font-bold uppercase text-[#102D69]">
                      Decision & Quotient Progress
                    </div>
                    <p className="font-sans text-xs">
                      Leading bit of window is <strong className="font-mono">{step.window[0]}</strong>, so quotient bit is{' '}
                      <strong className="font-mono">{step.quotientBit}</strong> and we XOR with{' '}
                      <strong className="font-mono">{step.divisor}</strong>.
                    </p>
                    <div>
                      <span className={LABEL}>Quotient Built So Far</span>
                      <div className="font-mono text-sm font-bold tracking-widest bg-[#F6F2EB] px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111]">
                        {step.quotientSoFar}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          }}
        />
      </div>

      <div className={CARD}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <div className={WELL}>
            <span className={LABEL}>FCS Remainder ({result.degree} bits)</span>
            <div className="font-mono text-lg font-bold">{result.remainder}</div>
          </div>
          <div className={WELL}>
            <span className={LABEL}>Division Quotient</span>
            <div className="font-mono text-lg font-bold break-all">{result.quotient}</div>
          </div>
          <div className={WELL}>
            <span className={LABEL}>Transmitted Frame</span>
            <div className="font-mono text-lg font-bold break-all">{result.codeword}</div>
          </div>
        </div>

        <div className={WELL}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
              Receiver Syndrome Check (Click any bit to flip and test error detection)
            </span>
            <button
              type="button"
              onClick={() => setSim((prev) => ({ ...prev, rxBits: prev.result.codeword }))}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2`}
            >
              <RotateCcw className="w-3 h-3" /> Reset Frame
            </button>
          </div>

          <div className="flex flex-wrap gap-1 mb-3">
            {rxBits.split('').map((bit, idx) => {
              const flipped = bit !== result.codeword[idx];
              const isFcs = idx >= result.dataBits.length;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleBit(idx)}
                  title={`Flip bit ${idx}`}
                  className={`w-7 h-8 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold cursor-pointer ${
                    flipped
                      ? 'bg-[#F5B700] text-[#111111]'
                      : isFcs
                        ? 'bg-[#102D69] text-[#F6F2EB]'
                        : 'bg-[#F6F2EB] text-[#111111]'
                  }`}
                >
                  {bit}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <span>
              Receiver Syndrome: <strong>{rxCheck.syndrome}</strong>
            </span>
            <span
              className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-tech font-bold uppercase ${
                rxCheck.valid ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEE2E2] text-[#991B1B]'
              }`}
            >
              {rxCheck.valid ? 'Valid Frame (No Error)' : 'Non-Zero Syndrome (Error Detected)'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function LeakyBucketPanel() {
  const [arrivalsText, setArrivalsText] = useSimInput('bucket_arrivals', BUCKET_PRESETS[0].arrivals);
  const [capacityText, setCapacityText] = useSimInput('bucket_capacity', BUCKET_PRESETS[0].capacity);
  const [rateText, setRateText] = useSimInput('bucket_rate', BUCKET_PRESETS[0].rate);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const p = BUCKET_PRESETS[0];
    return { ...validateAndRunBucket(p.arrivals, p.capacity, p.rate), runId: 1 };
  });

  function runWith(nextArr, nextCap, nextRate) {
    const out = validateAndRunBucket(nextArr, nextCap, nextRate);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, runId: prev.runId + 1 }));
  }

  useLinkRun('bucket', () => runWith(arrivalsText, capacityText, rateText));
  function applyPreset(preset) {
    setArrivalsText(preset.arrivals);
    setCapacityText(preset.capacity);
    setRateText(preset.rate);
    runWith(preset.arrivals, preset.capacity, preset.rate);
  }

  const { result } = sim;
  const dropRate = result.totalArrived > 0 ? (result.totalDropped / result.totalArrived) * 100 : 0;

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {BUCKET_PRESETS.map((p) => (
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
          <label className="sm:col-span-2">
            <span className={LABEL}>Incoming Packets per Tick (comma/space separated)</span>
            <input
              type="text"
              value={arrivalsText}
              onChange={(e) => setArrivalsText(e.target.value)}
              aria-label="Arrivals per tick"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Bucket Capacity</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={capacityText}
              onChange={(e) => setCapacityText(e.target.value)}
              aria-label="Bucket capacity"
              className={INPUT}
            />
          </label>
          <label>
            <span className={LABEL}>Leak Rate / Tick</span>
            <input
              type="number"
              min={1}
              max={1000}
              value={rateText}
              onChange={(e) => setRateText(e.target.value)}
              aria-label="Output leak rate"
              className={INPUT}
            />
          </label>
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => runWith(arrivalsText, capacityText, rateText)}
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
          Bucket Shaping Playback (Capacity {result.capacity} · Constant Leak {result.rate}/tick)
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={result.steps}
          render={(step, idx) => {
            const fillPctBefore = Math.min(100, (step.beforeDrain / step.capacity) * 100);
            const fillPctAfter = Math.min(100, (step.afterDrain / step.capacity) * 100);
            const history = result.steps.slice(0, idx + 1);

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
                  <div className={`${WELL} flex flex-col justify-between`}>
                    <div className="font-tech text-xs font-bold uppercase text-[#102D69]">
                      1. Arrival · Tick {step.tick} ({step.draining ? 'Drain Phase' : 'Ingress'})
                    </div>
                    <div className="font-mono text-xs space-y-1 mt-2">
                      <div>Incoming: <strong>{step.incoming}</strong></div>
                      <div>Accepted: <strong className="text-[#102D69]">{step.accepted}</strong></div>
                      <div>
                        Dropped (Overflow):{' '}
                        <strong className={step.dropped > 0 ? 'text-[#991B1B]' : ''}>
                          {step.dropped}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className={`${WELL} flex flex-col items-center justify-between`}>
                    <div className="font-tech text-xs font-bold uppercase text-[#102D69]">
                      2. Bucket Level (Cap {step.capacity})
                    </div>
                    <div className="relative w-32 h-32 mt-2 rounded-[2px] border-2 border-t-0 border-[#111111] bg-[#F6F2EB] overflow-hidden flex flex-col justify-end">
                      <div
                        style={{ height: `${fillPctBefore}%` }}
                        className="w-full bg-[#F5B700]/45 border-t-2 border-dashed border-[#111111] absolute bottom-0 left-0"
                        title={`Before leak: ${step.beforeDrain}`}
                      />
                      <div
                        style={{ height: `${fillPctAfter}%` }}
                        className="w-full bg-[#102D69] border-t-2 border-[#111111] relative z-10 transition-all"
                        title={`After leak: ${step.afterDrain}`}
                      />
                    </div>
                    <div className="font-mono text-[11px] font-bold mt-2 text-center">
                      Before leak: {step.beforeDrain} → Remaining: {step.afterDrain}
                    </div>
                  </div>

                  <div className={`${WELL} flex flex-col justify-between`}>
                    <div className="font-tech text-xs font-bold uppercase text-[#102D69]">
                      3. Constant Outflow
                    </div>
                    <div className="font-mono text-xs space-y-1 mt-2">
                      <div>Max Leak Rate: <strong>{step.rate}</strong> / tick</div>
                      <div>Transmitted This Tick: <strong className="text-[#102D69]">{step.sent}</strong></div>
                      <div>Cumulative Sent: <strong>{step.totalSent}</strong></div>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left font-mono text-xs">
                    <thead>
                      <tr className="border-b-2 border-[#111111] font-tech uppercase tracking-wider text-[#102D69]">
                        <th className="py-1.5 pr-2">Tick</th>
                        <th className="py-1.5 px-2">Phase</th>
                        <th className="py-1.5 px-2">Incoming</th>
                        <th className="py-1.5 px-2">Accepted</th>
                        <th className="py-1.5 px-2">Dropped</th>
                        <th className="py-1.5 px-2">In Bucket</th>
                        <th className="py-1.5 px-2">Leaked</th>
                        <th className="py-1.5 pl-2">Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((h) => (
                        <tr
                          key={h.tick}
                          className={`border-b border-[#111111]/20 ${h.tick === step.tick ? 'bg-[#F5B700]/40 font-bold' : ''}`}
                        >
                          <td className="py-1.5 pr-2">{h.tick}</td>
                          <td className="py-1.5 px-2">{h.draining ? 'Drain' : 'Ingress'}</td>
                          <td className="py-1.5 px-2">{h.incoming}</td>
                          <td className="py-1.5 px-2">{h.accepted}</td>
                          <td className={`py-1.5 px-2 ${h.dropped > 0 ? 'text-[#991B1B] font-bold' : ''}`}>
                            {h.dropped}
                          </td>
                          <td className="py-1.5 px-2">{h.beforeDrain}</td>
                          <td className="py-1.5 px-2">{h.sent}</td>
                          <td className="py-1.5 pl-2">{h.afterDrain}</td>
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
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            ['Total Arrived', String(result.totalArrived)],
            ['Accepted', String(result.totalAccepted)],
            ['Dropped', String(result.totalDropped)],
            ['Total Sent', String(result.totalSent)],
            ['Drop Rate', `${Number.isInteger(dropRate) ? dropRate : dropRate.toFixed(1)}%`]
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

function TopologyDiagram({ nodes, links, updates }) {
  const width = 420;
  const height = 220;
  const cx = width / 2;
  const cy = height / 2;
  const radius = 78;

  const coords = {};
  nodes.forEach((id, idx) => {
    const angle = (2 * Math.PI * idx) / nodes.length - Math.PI / 2;
    coords[id] = {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle)
    };
  });

  const activeEdges = new Set(
    updates.map((u) => [u.node, u.via].filter(Boolean).sort().join('\u0000'))
  );
  const updatedNodes = new Set(updates.map((u) => u.node));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full max-w-md mx-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      role="img"
      aria-label="Router network topology"
    >
      {links.map((link, idx) => {
        const a = coords[link.from];
        const b = coords[link.to];
        if (!a || !b) return null;
        const key = [link.from, link.to].sort().join('\u0000');
        const hot = activeEdges.has(key);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        return (
          <g key={`${link.from}-${link.to}-${idx}`}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={hot ? '#102D69' : '#111111'}
              strokeWidth={hot ? 3.5 : 2}
            />
            <rect
              x={mx - 12}
              y={my - 9}
              width={24}
              height={18}
              rx={2}
              fill={hot ? '#F5B700' : '#E6DED4'}
              stroke="#111111"
              strokeWidth={1.5}
            />
            <text
              x={mx}
              y={my + 4}
              textAnchor="middle"
              fontSize="10"
              fontWeight="bold"
              fontFamily="monospace"
              fill="#111111"
            >
              {link.cost}
            </text>
          </g>
        );
      })}
      {nodes.map((id) => {
        const pos = coords[id];
        const hot = updatedNodes.has(id);
        return (
          <g key={id}>
            <rect
              x={pos.x - 18}
              y={pos.y - 14}
              width={36}
              height={28}
              rx={2}
              fill={hot ? '#F5B700' : '#102D69'}
              stroke="#111111"
              strokeWidth={2}
            />
            <text
              x={pos.x}
              y={pos.y + 4}
              textAnchor="middle"
              fontSize="12"
              fontWeight="bold"
              fontFamily="monospace"
              fill={hot ? '#111111' : '#F6F2EB'}
            >
              {id}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function DistanceVectorPanel() {
  const [nodesText, setNodesText] = useState(DV_PRESETS[0].nodes);
  const [linkRows, setLinkRows] = useState(DV_PRESETS[0].links);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const p = DV_PRESETS[0];
    return { ...validateAndRunDv(p.nodes, p.links), runId: 1 };
  });

  function runWith(nextNodes, nextLinks) {
    const out = validateAndRunDv(nextNodes, nextLinks);
    if (out.error) {
      setError(out.error);
      return;
    }
    setError('');
    setSim((prev) => ({ ...out, runId: prev.runId + 1 }));
  }

  function applyPreset(preset) {
    setNodesText(preset.nodes);
    setLinkRows(preset.links.map((l) => ({ ...l })));
    runWith(preset.nodes, preset.links);
  }

  function updateLink(idx, field, val) {
    setLinkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  }

  function addLink() {
    if (linkRows.length >= 20) return;
    const nodeList = nodesText.trim().split(/[\s,]+/).filter(Boolean);
    const from = nodeList[0] || 'A';
    const to = nodeList[1] || 'B';
    setLinkRows((prev) => [...prev, { from, to, cost: '1' }]);
  }

  function removeLink(idx) {
    setLinkRows((prev) => prev.filter((_, i) => i !== idx));
  }

  const { result } = sim;

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {DV_PRESETS.map((p) => (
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

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className={LABEL}>Router Nodes (2–8 names, comma or space separated)</span>
            <input
              type="text"
              value={nodesText}
              onChange={(e) => setNodesText(e.target.value)}
              aria-label="Router nodes"
              className={INPUT}
            />
          </label>

          <div>
            <span className={LABEL}>Undirected Links (From · To · Cost)</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {linkRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-1.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-1.5">
                  <input
                    type="text"
                    value={row.from}
                    onChange={(e) => updateLink(idx, 'from', e.target.value)}
                    aria-label={`Link ${idx + 1} from`}
                    placeholder="From"
                    className={`${INPUT} w-16`}
                  />
                  <span className="font-mono text-xs font-bold">↔</span>
                  <input
                    type="text"
                    value={row.to}
                    onChange={(e) => updateLink(idx, 'to', e.target.value)}
                    aria-label={`Link ${idx + 1} to`}
                    placeholder="To"
                    className={`${INPUT} w-16`}
                  />
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={row.cost}
                    onChange={(e) => updateLink(idx, 'cost', e.target.value)}
                    aria-label={`Link ${idx + 1} cost`}
                    placeholder="Cost"
                    className={`${INPUT} w-16`}
                  />
                  <button
                    type="button"
                    onClick={() => removeLink(idx)}
                    aria-label={`Remove link ${idx + 1}`}
                    className={`${BTN} bg-[#F6F2EB] hover:bg-[#FEE2E2] px-2 py-1.5`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={addLink}
              disabled={linkRows.length >= 20}
              className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}
            >
              <Plus className="w-3.5 h-3.5" /> Add Link
            </button>
            <button
              type="button"
              onClick={() => runWith(nodesText, linkRows)}
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
            >
              <Play className="w-3.5 h-3.5" /> Run Bellman-Ford
            </button>
          </div>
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
          Routing Table Convergence ({result.rounds} rounds)
        </h3>
        <StepPlayer
          key={sim.runId}
          steps={result.steps}
          render={(step) => {
            const changedSet = new Set(step.updates.map((u) => `${u.node}->${u.dest}`));
            return (
              <div className="space-y-4">
                <div className={`${WELL} flex flex-wrap items-center justify-between gap-2`}>
                  <span className="font-mono text-xs font-bold">{step.summary}</span>
                  <span
                    className={`px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase ${
                      step.converged ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F5B700] text-[#111111]'
                    }`}
                  >
                    {step.converged ? 'Converged' : `Round ${step.round}`}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  <TopologyDiagram nodes={result.nodes} links={result.links} updates={step.updates} />
                  <div className={WELL}>
                    <span className={LABEL}>Bellman-Ford Relaxations in Round {step.round}</span>
                    {step.updates.length > 0 ? (
                      <ul className="space-y-1 font-mono text-xs">
                        {step.updates.map((u, idx) => (
                          <li key={idx}>
                            <strong>{u.node}</strong> → <strong>{u.dest}</strong>:{' '}
                            {u.oldCost === Infinity ? '∞' : u.oldCost} →{' '}
                            <span className="px-1 bg-[#F5B700] border border-[#111111] font-bold">
                              {u.newCost}
                            </span>{' '}
                            via <strong>{u.via}</strong>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="font-mono text-xs text-[#111111]/70">
                        {step.round === 0
                          ? 'Initial direct link table loaded. Step forward to exchange vectors.'
                          : 'No cost improvements found; routing tables have converged.'}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {result.nodes.map((node) => (
                    <div key={node} className={WELL}>
                      <div className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] mb-2">
                        Router {node} Table
                      </div>
                      <table className="w-full border-collapse font-mono text-xs">
                        <thead>
                          <tr className="border-b-2 border-[#111111] text-left">
                            <th className="py-1">Dest</th>
                            <th className="py-1">Cost</th>
                            <th className="py-1">Next</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.nodes.map((dest) => {
                            const entry = step.tables[node][dest];
                            const changed = changedSet.has(`${node}->${dest}`);
                            return (
                              <tr
                                key={dest}
                                className={`border-b border-[#111111]/20 ${changed ? 'bg-[#F5B700] font-bold' : ''}`}
                              >
                                <td className="py-1">{dest}</td>
                                <td className="py-1">{entry.cost === Infinity ? '∞' : entry.cost}</td>
                                <td className="py-1">{entry.nextHop ?? '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

export default function NetSim() {
  const [section, setSection] = useSimInput('section', 'crc', ['crc', 'bucket', 'dv']);

  return (
    <section className="space-y-4">
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
              Computer Networks Simulator
            </h2>
            <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
              BCS502 / 1BCS403
            </span>
          </div>
          <p className="font-sans text-xs text-[#111111]/80 mt-1">
            Interactive CRC error detection, leaky bucket traffic shaping, and distance vector routing visualizer.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSection('crc')}
            className={`${BTN} ${section === 'crc' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Binary className="w-3.5 h-3.5" /> CRC
          </button>
          <button
            type="button"
            onClick={() => setSection('bucket')}
            className={`${BTN} ${section === 'bucket' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Activity className="w-3.5 h-3.5" /> Leaky Bucket
          </button>
          <button
            type="button"
            onClick={() => setSection('dv')}
            className={`${BTN} ${section === 'dv' ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
          >
            <Network className="w-3.5 h-3.5" /> Distance Vector
          </button>
        </div>
      </div>

      {section === 'crc' && <CrcPanel />}
      {section === 'bucket' && <LeakyBucketPanel />}
      {section === 'dv' && <DistanceVectorPanel />}
    </section>
  );
}
