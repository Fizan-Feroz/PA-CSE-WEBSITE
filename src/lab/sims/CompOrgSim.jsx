import React, { useState } from 'react';
import { useLinkRun, useSimForm, useSimInput } from './simInputs.js';
import { AlertTriangle, Cpu, Divide, Layers, Play, Workflow, X } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { boothMultiply, cacheSim, pipelineSim, restoringDivide } from './comporg.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const PRESET_BTN = `${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`;

const FEATURES = [
  { id: 'cache', label: 'Cache Mapping', hint: 'Direct · Set-Assoc · Fully Assoc', icon: Layers },
  { id: 'booth', label: "Booth's Multiply", hint: "Signed two's complement", icon: Cpu },
  { id: 'divide', label: 'Restoring Division', hint: 'Unsigned A / Q / M registers', icon: Divide },
  { id: 'pipeline', label: 'Pipeline Hazards', hint: '5-stage IF·ID·EX·MEM·WB', icon: Workflow }
];

function parseStrictInt(raw) {
  const s = String(raw ?? '').trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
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

function NoteBanner({ step, bad = false }) {
  return (
    <div
      role="status"
      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold break-words ${
        bad ? 'bg-[#FEE2E2] text-[#991B1B]' : step.done ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#DCD2C6] text-[#111111]'
      }`}
    >
      {step.note}
    </div>
  );
}

function PresetRow({ presets, onPick, children }) {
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
      <div className="font-heading text-2xl font-bold leading-tight break-words">{v}</div>
    </div>
  );
}

function Field({ label, value, onChange, aria, className = '', type = 'text' }) {
  return (
    <label className={className}>
      <span className={LABEL}>{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={aria}
        className={INPUT}
        spellCheck={false}
      />
    </label>
  );
}

function RunButton({ onClick, children = 'Run' }) {
  return (
    <button type="button" onClick={onClick} className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
      <Play className="w-3.5 h-3.5" /> {children}
    </button>
  );
}

// ============================================================================
// 1. CACHE
// ============================================================================

const CACHE_PRESETS = [
  { id: 'direct', label: 'Direct-Mapped (conflicts)', addresses: '0, 8, 0, 6, 8, 0, 6, 8', blocks: '4', blockSize: '1', ways: '1', bits: '8' },
  { id: 'twoway', label: '2-Way LRU', addresses: '0, 4, 8, 0, 12, 4, 0, 8', blocks: '4', blockSize: '1', ways: '2', bits: '8' },
  { id: 'full', label: 'Fully Associative', addresses: '1, 2, 3, 4, 5, 1, 2, 6, 3', blocks: '4', blockSize: '1', ways: 'full', bits: '8' },
  { id: 'block', label: 'Block Size 4 (spatial)', addresses: '0, 1, 2, 3, 4, 5, 16, 0', blocks: '4', blockSize: '4', ways: '1', bits: '8' }
];

function runCache(f) {
  const addresses = f.addresses.split(/[\s,]+/).filter(Boolean);
  const blocks = parseStrictInt(f.blocks);
  const blockSize = parseStrictInt(f.blockSize);
  const bits = parseStrictInt(f.bits);
  const ways = f.ways.trim().toLowerCase() === 'full' ? 'full' : parseStrictInt(f.ways);
  if (blocks === null || blockSize === null || bits === null || ways === null) {
    return { error: 'Blocks, block size, ways (number or "full") and address bits must be valid.' };
  }
  const res = cacheSim({ addresses, blocks, blockSize, ways, addressBits: bits });
  return res.error ? { error: res.error } : { steps: res };
}

function CachePanel() {
  const [form, setForm] = useSimForm('cache', CACHE_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runCache(CACHE_PRESETS[0]), runId: 1 }));
  const set = (k) => (v) => setForm((p) => ({ ...p, [k]: v }));

  function go(f) {
    const r = runCache(f);
    if (r.error) return setError(r.error);
    setError('');
    setSim((p) => ({ steps: r.steps, runId: p.runId + 1 }));
  }

  useLinkRun('cache', () => go(form));
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={CACHE_PRESETS}
          onPick={(p) => {
            setForm(p);
            go(p);
          }}
        />
        <div className="mt-4 grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
          <Field className="col-span-2 md:col-span-4" label="Addresses (decimal or 0x…)" value={form.addresses} onChange={set('addresses')} aria="Cache addresses" />
          <Field className="md:col-span-2" label="Blocks (2^n)" value={form.blocks} onChange={set('blocks')} aria="Cache blocks" />
          <Field className="md:col-span-2" label="Block size (2^n)" value={form.blockSize} onChange={set('blockSize')} aria="Block size" />
          <Field className="md:col-span-2" label="Ways (1/2/4/full)" value={form.ways} onChange={set('ways')} aria="Cache ways" />
          <Field className="md:col-span-1" label="Addr bits" value={form.bits} onChange={set('bits')} aria="Address bits" />
          <div className="col-span-2 md:col-span-1">
            <RunButton onClick={() => go(form)} />
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      {sim.steps && (
        <div className={CARD}>
          <StepPlayer
            key={sim.runId}
            steps={sim.steps}
            render={(step) => {
              const b = step.binary;
              const parts = [
                ['TAG', b.slice(0, step.tagBits), step.tag, 'bg-[#102D69] text-[#F6F2EB]'],
                ['INDEX', b.slice(step.tagBits, step.tagBits + step.indexBits), step.index, 'bg-[#F5B700] text-[#111111]'],
                ['OFFSET', b.slice(step.tagBits + step.indexBits), step.offset, 'bg-[#F6F2EB] text-[#111111]']
              ];
              const total = step.hits + step.misses;
              return (
                <div className="space-y-3">
                  <div className={WELL}>
                    <span className={LABEL}>
                      Address {step.address} ({step.kind}) split
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {parts.map(([name, bits, val, cls]) => (
                        <div key={name} className={`rounded-[2px] border-2 border-[#111111] px-2 py-1 text-center ${cls}`}>
                          <div className="font-tech text-[10px] font-bold uppercase">
                            {name} ({bits.length} bit{bits.length === 1 ? '' : 's'})
                          </div>
                          <div className="font-mono text-sm font-bold">{bits || '—'}</div>
                          <div className="font-mono text-[10px]">= {val}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <Stat k="This access" v={step.hit ? 'HIT' : 'MISS'} />
                    <Stat k="Hits / Misses" v={`${step.hits} / ${step.misses}`} />
                    <Stat k="Hit rate" v={`${Math.round((step.hits / total) * 100)}%`} />
                  </div>

                  <div className={`${WELL} overflow-x-auto`}>
                    <span className={LABEL}>Cache contents (left = LRU, right = MRU)</span>
                    <table className="w-full border-collapse font-mono text-[11px]">
                      <thead>
                        <tr className="bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                          <th className="border-2 border-[#111111] p-1.5 text-left">Set</th>
                          {step.sets[0].lines.map((_, k) => (
                            <th key={k} className="border-2 border-[#111111] p-1.5 text-left">
                              Line {k}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {step.sets.map((s) => (
                          <tr key={s.index} className={s.index === step.index ? 'bg-[#F5B700]/50 font-bold' : 'bg-[#F6F2EB]'}>
                            <td className="border-2 border-[#111111] p-1.5">{s.index}</td>
                            {s.lines.map((l, k) => (
                              <td key={k} className="border-2 border-[#111111] p-1.5 whitespace-nowrap">
                                {l ? `tag ${l.tag} · blk ${l.block}` : '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <NoteBanner step={step} bad={!step.hit} />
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
// 2. BOOTH
// ============================================================================

const BOOTH_PRESETS = [
  { id: 'a', label: '7 × 3 (4-bit)', a: '7', b: '3', bits: '4' },
  { id: 'b', label: '−5 × 4', a: '-5', b: '4', bits: '4' },
  { id: 'c', label: '−6 × −7', a: '-6', b: '-7', bits: '4' },
  { id: 'd', label: '−8 × −8 (edge)', a: '-8', b: '-8', bits: '4' },
  { id: 'e', label: '25 × −13 (6-bit)', a: '25', b: '-13', bits: '6' }
];

function BoothPanel() {
  const [form, setForm] = useSimForm('booth', BOOTH_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ steps: boothMultiply(7, 3, 4), runId: 1 }));
  const set = (k) => (v) => setForm((p) => ({ ...p, [k]: v }));

  function go(f) {
    const a = parseStrictInt(f.a);
    const b = parseStrictInt(f.b);
    const bits = parseStrictInt(f.bits);
    if (a === null || b === null || bits === null) return setError('Multiplicand, multiplier and bit width must be integers.');
    const r = boothMultiply(a, b, bits);
    if (r.error) return setError(r.error);
    setError('');
    setSim((p) => ({ steps: r, runId: p.runId + 1 }));
  }

  useLinkRun('booth', () => go(form));
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={BOOTH_PRESETS}
          onPick={(p) => {
            setForm(p);
            go(p);
          }}
        />
        <div className="mt-4 grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
          <Field className="md:col-span-3" label="Multiplicand M" value={form.a} onChange={set('a')} aria="Multiplicand" />
          <Field className="md:col-span-3" label="Multiplier Q" value={form.b} onChange={set('b')} aria="Multiplier" />
          <Field className="md:col-span-3" label="Bits n (2–16)" value={form.bits} onChange={set('bits')} aria="Bit width" />
          <div className="md:col-span-3">
            <RunButton onClick={() => go(form)} />
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const rows = sim.steps.slice(0, idx + 1);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <Stat k="A" v={<span className="font-mono text-lg">{step.A}</span>} />
                  <Stat k="Q" v={<span className="font-mono text-lg">{step.Q}</span>} />
                  <Stat k="Q-1" v={step.Qm1} />
                  <Stat k="M" v={<span className="font-mono text-lg">{step.M}</span>} />
                </div>
                <div className={`${WELL} overflow-x-auto`}>
                  <table className="w-full border-collapse font-mono text-[11px]">
                    <thead>
                      <tr className="bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                        {['Step', 'A', 'Q', 'Q-1', 'Action'].map((h) => (
                          <th key={h} className="border-2 border-[#111111] p-1.5 text-left">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i} className={i === idx ? 'bg-[#F5B700]/50 font-bold' : 'bg-[#F6F2EB]'}>
                          <td className="border-2 border-[#111111] p-1.5">{r.step}</td>
                          <td className="border-2 border-[#111111] p-1.5">{r.A}</td>
                          <td className="border-2 border-[#111111] p-1.5">{r.Q}</td>
                          <td className="border-2 border-[#111111] p-1.5">{r.Qm1}</td>
                          <td className="border-2 border-[#111111] p-1.5 whitespace-nowrap">{r.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {step.product !== undefined && (
                  <div className="rounded-[2px] border-2 border-[#111111] bg-[#F5B700] px-3 py-2 font-heading text-2xl font-bold">
                    Product = {step.product}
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
// 3. DIVISION
// ============================================================================

const DIV_PRESETS = [
  { id: 'a', label: '11 ÷ 3 (4-bit)', a: '11', b: '3', bits: '4' },
  { id: 'b', label: '15 ÷ 4', a: '15', b: '4', bits: '4' },
  { id: 'c', label: '7 ÷ 7', a: '7', b: '7', bits: '4' },
  { id: 'd', label: '100 ÷ 9 (8-bit)', a: '100', b: '9', bits: '8' }
];

function DividePanel() {
  const [form, setForm] = useSimForm('div', DIV_PRESETS[0]);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ steps: restoringDivide(11, 3, 4), runId: 1 }));
  const set = (k) => (v) => setForm((p) => ({ ...p, [k]: v }));

  function go(f) {
    const a = parseStrictInt(f.a);
    const b = parseStrictInt(f.b);
    const bits = parseStrictInt(f.bits);
    if (a === null || b === null || bits === null) return setError('Dividend, divisor and bit width must be integers.');
    const r = restoringDivide(a, b, bits);
    if (r.error) return setError(r.error);
    setError('');
    setSim((p) => ({ steps: r, runId: p.runId + 1 }));
  }

  useLinkRun('div', () => go(form));
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={DIV_PRESETS}
          onPick={(p) => {
            setForm(p);
            go(p);
          }}
        />
        <div className="mt-4 grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
          <Field className="md:col-span-3" label="Dividend Q" value={form.a} onChange={set('a')} aria="Dividend" />
          <Field className="md:col-span-3" label="Divisor M" value={form.b} onChange={set('b')} aria="Divisor" />
          <Field className="md:col-span-3" label="Bits n (2–16)" value={form.bits} onChange={set('bits')} aria="Division bit width" />
          <div className="md:col-span-3">
            <RunButton onClick={() => go(form)} />
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const rows = sim.steps.slice(0, idx + 1);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <Stat k="A (remainder)" v={<span className="font-mono text-lg break-all">{step.A}</span>} />
                  <Stat k="Q (quotient)" v={<span className="font-mono text-lg break-all">{step.Q}</span>} />
                  <Stat k="M (divisor)" v={<span className="font-mono text-lg break-all">{step.M}</span>} />
                </div>
                <div className={`${WELL} overflow-x-auto`}>
                  <table className="w-full border-collapse font-mono text-[11px]">
                    <thead>
                      <tr className="bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                        {['Step', 'A', 'Q', 'Action'].map((h) => (
                          <th key={h} className="border-2 border-[#111111] p-1.5 text-left">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i} className={i === idx ? 'bg-[#F5B700]/50 font-bold' : 'bg-[#F6F2EB]'}>
                          <td className="border-2 border-[#111111] p-1.5">{r.step}</td>
                          <td className="border-2 border-[#111111] p-1.5">{r.A}</td>
                          <td className="border-2 border-[#111111] p-1.5">{r.Q}</td>
                          <td className="border-2 border-[#111111] p-1.5 whitespace-nowrap">{r.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {step.quotient !== undefined && (
                  <div className="rounded-[2px] border-2 border-[#111111] bg-[#F5B700] px-3 py-2 font-heading text-2xl font-bold">
                    Quotient = {step.quotient} · Remainder = {step.remainder}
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
// 4. PIPELINE
// ============================================================================

const PIPE_PRESETS = [
  { id: 'raw', label: 'RAW chain (no fwd)', text: 'add r1, r2, r3\nsub r4, r1, r5\nand r6, r1, r7\nor r8, r1, r9', fwd: false },
  { id: 'fwd', label: 'Same chain (forwarding)', text: 'add r1, r2, r3\nsub r4, r1, r5\nand r6, r1, r7\nor r8, r1, r9', fwd: true },
  { id: 'load', label: 'Load-use (fwd)', text: 'lw r1, 0(r2)\nadd r3, r1, r4\nsw r3, 4(r2)', fwd: true },
  { id: 'indep', label: 'Independent', text: 'add r1, r2, r3\nsub r4, r5, r6\nand r7, r8, r9', fwd: false }
];

const STAGE_CLS = {
  IF: 'bg-[#F6F2EB]',
  ID: 'bg-[#F5B700]',
  EX: 'bg-[#102D69] text-[#F6F2EB]',
  MEM: 'bg-[#DCD2C6]',
  WB: 'bg-[#F6F2EB]'
};

function runPipe(text, fwd) {
  const instructions = text.split('\n').map((s) => s.trim()).filter(Boolean);
  const r = pipelineSim({ instructions, forwarding: fwd });
  return r.error ? { error: r.error } : { steps: r };
}

function PipelinePanel() {
  const [text, setText] = useSimInput('pipe_text', PIPE_PRESETS[0].text);
  const [fwd, setFwd] = useSimInput('pipe_fwd', PIPE_PRESETS[0].fwd);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ ...runPipe(PIPE_PRESETS[0].text, false), runId: 1 }));

  function go(t = text, f = fwd) {
    const r = runPipe(t, f);
    if (r.error) return setError(r.error);
    setError('');
    setSim((p) => ({ steps: r.steps, runId: p.runId + 1 }));
  }

  useLinkRun('pipe', () => go());
  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetRow
          presets={PIPE_PRESETS}
          onPick={(p) => {
            setText(p.text);
            setFwd(p.fwd);
            go(p.text, p.fwd);
          }}
        />
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-7">
            <span className={LABEL}>Instructions (one per line, MIPS: add sub and or slt addi lw sw beq)</span>
            <textarea
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Pipeline instructions"
              className={`${INPUT} resize-y`}
              spellCheck={false}
            />
          </label>
          <div className="md:col-span-5 flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 font-tech text-xs font-bold uppercase cursor-pointer">
              <input type="checkbox" checked={fwd} onChange={(e) => setFwd(e.target.checked)} className="w-4 h-4 accent-[#102D69]" />
              Forwarding
            </label>
            <RunButton onClick={() => go()} />
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      {sim.steps && (
        <div className={CARD}>
          <StepPlayer
            key={sim.runId}
            steps={sim.steps}
            render={(step) => (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <Stat k="Cycle" v={`${step.cycle}/${step.totalCycles}`} />
                  <Stat k="Stalls so far" v={`${step.stallsSoFar}/${step.totalStalls}`} />
                  <Stat k="Hazards" v={step.hazards.length} />
                </div>
                <div className={`${WELL} overflow-x-auto`}>
                  <span className={LABEL}>Pipeline diagram (cycles 1–{step.cycle})</span>
                  <table className="border-collapse font-mono text-[11px]">
                    <thead>
                      <tr className="bg-[#DCD2C6] font-tech text-[#102D69]">
                        <th className="border-2 border-[#111111] p-1.5 text-left">Instruction</th>
                        {Array.from({ length: step.cycle }, (_, c) => (
                          <th key={c} className="border-2 border-[#111111] p-1.5 w-12">
                            {c + 1}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {step.timeline.map((t, i) => (
                        <tr key={i}>
                          <td className="border-2 border-[#111111] bg-[#F6F2EB] p-1.5 whitespace-nowrap font-bold">{t.instr}</td>
                          {Array.from({ length: step.cycle }, (_, c) => {
                            const s = t.cells[c] || '';
                            const prev = t.cells[c - 1];
                            const stall = s && s === prev && (s === 'ID' || s === 'IF');
                            return (
                              <td
                                key={c}
                                className={`border-2 border-[#111111] p-1.5 text-center font-bold ${
                                  stall ? 'bg-[#FEE2E2] text-[#991B1B]' : STAGE_CLS[s] || 'bg-[#E6DED4]'
                                } ${c + 1 === step.cycle && s ? 'outline outline-2 outline-[#111111]' : ''}`}
                              >
                                {s}
                                {stall ? '*' : ''}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 font-mono text-[10px] text-[#111111]/70">* red = stalled (bubble) cycle</p>
                </div>

                {step.hazards.length > 0 && (
                  <div className={WELL}>
                    <span className={LABEL}>RAW hazards detected</span>
                    <ul className="space-y-1 font-mono text-xs">
                      {step.hazards.map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <X className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#991B1B]" />
                          <span>
                            {step.timeline[h.consumer].instr} needs {h.reg} from {step.timeline[h.producer].instr}: {h.stalls} stall
                            {h.stalls === 1 ? '' : 's'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <NoteBanner step={step} />
              </div>
            )}
          />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// ENTRY
// ============================================================================

export default function CompOrgSim() {
  const [section, setSection] = useSimInput('section', 'cache', FEATURES.map((f) => f.id));
  const meta = FEATURES.find((f) => f.id === section) || FEATURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
                Computer Organization Simulator
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                BCS302 / BCS306
              </span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              Cache mapping, Booth multiplication, restoring division and pipeline hazards, one step at a time.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {meta.hint}
          </span>
        </div>
        <nav aria-label="Computer organization feature selector" className="flex flex-wrap gap-2 pt-3">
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

      {section === 'cache' && <CachePanel />}
      {section === 'booth' && <BoothPanel />}
      {section === 'divide' && <DividePanel />}
      {section === 'pipeline' && <PipelinePanel />}
    </section>
  );
}
