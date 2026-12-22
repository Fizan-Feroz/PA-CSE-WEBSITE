import React, { useMemo, useState } from 'react';
import { useLinkRun, useSimInput } from './simInputs.js';
import {
  AlertTriangle,
  ArrowRightLeft,
  Binary,
  Calculator,
  GitBranch,
  Hash,
  Layers,
  List,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2
} from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  avlInsert,
  avlRun,
  bstDelete,
  bstInsert,
  bstRun,
  bstTraverse,
  cqueueDequeue,
  cqueueEnqueue,
  cqueueRun,
  createCQueue,
  createHashTable,
  dllDeleteAt,
  dllDeleteEnd,
  dllDeleteFront,
  dllInsertAt,
  dllInsertEnd,
  dllInsertFront,
  dllRun,
  hashDelete,
  hashInsert,
  hashRun,
  hashSearch,
  heapBuild,
  heapExtract,
  heapInsert,
  heapRun,
  infixToPostfix,
  postfixEval,
  sllDeleteAt,
  sllDeleteEnd,
  sllDeleteFront,
  sllInsertAt,
  sllInsertEnd,
  sllInsertFront,
  sllRun,
  stackPop,
  stackPush,
  stackRun
} from './ds.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';

const STRUCTURES = [
  { id: 'stack', label: 'Stack', hint: 'LIFO · Push / Pop', icon: Layers },
  { id: 'cqueue', label: 'Circular Queue', hint: 'Ring Buffer · Enqueue / Dequeue', icon: ArrowRightLeft },
  { id: 'sll', label: 'Singly LL', hint: 'Head-to-Tail · Front / End / Pos', icon: List },
  { id: 'dll', label: 'Doubly LL', hint: 'Prev & Next · Front / End / Pos', icon: List },
  { id: 'bst', label: 'BST', hint: 'Insert / Delete / Traversals', icon: GitBranch },
  { id: 'avl', label: 'AVL Tree', hint: 'Self-Balancing · LL / RR / LR / RL', icon: GitBranch },
  { id: 'heap', label: 'Binary Heap', hint: 'Min & Max · Insert / Extract', icon: Binary },
  { id: 'hash', label: 'Hashing', hint: 'Chaining & Linear Probing', icon: Hash },
  { id: 'expr', label: 'Infix / Postfix', hint: 'Conversion & Stack Evaluation', icon: Calculator }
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

function parseNumList(raw, maxItems = 15) {
  const tokens = String(raw ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (tokens.length === 0) return { error: 'Enter at least one number.' };
  if (tokens.length > maxItems) {
    return { error: `Keep list to at most ${maxItems} values for readable tree layout.` };
  }
  const values = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const num = parseStrictNum(tokens[i]);
    if (num === null) {
      return { error: `Invalid number "${tokens[i]}" at position ${i + 1}.` };
    }
    values.push(num);
  }
  return { values };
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

function StepNoteBanner({ step }) {
  const isErr = Boolean(step.overflow || step.underflow || step.found === false);
  return (
    <div
      role="status"
      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold ${
        isErr
          ? 'bg-[#FEE2E2] text-[#991B1B]'
          : step.done
            ? 'bg-[#F5B700] text-[#111111]'
            : 'bg-[#DCD2C6] text-[#111111]'
      }`}
    >
      {step.note}
    </div>
  );
}

// ============================================================================
// 1. STACK PANEL
// ============================================================================

const STACK_PRESETS = [
  {
    id: 'overflow',
    label: 'Push/Pop + Overflow',
    capacity: 5,
    initial: [],
    ops: [
      { op: 'push', value: 10 },
      { op: 'push', value: 20 },
      { op: 'push', value: 30 },
      { op: 'pop' },
      { op: 'push', value: 40 },
      { op: 'push', value: 50 },
      { op: 'push', value: 60 },
      { op: 'push', value: 70 }
    ]
  },
  {
    id: 'underflow',
    label: 'Pop Underflow',
    capacity: 4,
    initial: [15],
    ops: [{ op: 'pop' }, { op: 'pop' }]
  }
];

function StackPanel() {
  const [capacityText, setCapacityText] = useState('5');
  const [valueText, setValueText] = useState('42');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const p = STACK_PRESETS[0];
    const steps = stackRun(p.ops, p.initial, p.capacity);
    const last = steps[steps.length - 1];
    return { steps, current: { items: last.items, capacity: last.capacity }, runId: 1 };
  });

  function applyOp(fn) {
    setError('');
    try {
      const steps = fn();
      const last = steps[steps.length - 1];
      setSim((prev) => ({
        steps,
        current: { items: last.items, capacity: last.capacity },
        runId: prev.runId + 1
      }));
    } catch (err) {
      setError(err.message);
    }
  }

  function handlePush() {
    const val = parseStrictNum(valueText);
    if (val === null) {
      setError('Enter a valid finite number to push.');
      return;
    }
    applyOp(() => stackPush(sim.current, val));
  }

  function handleResize(nextCapRaw) {
    setCapacityText(nextCapRaw);
    const cap = parseStrictInt(nextCapRaw);
    if (cap === null || cap < 1 || cap > 12) {
      setError('Stack capacity must be an integer between 1 and 12.');
      return;
    }
    if (cap < sim.current.items.length) {
      setError(`Cannot shrink capacity below current stack size (${sim.current.items.length}).`);
      return;
    }
    setError('');
    setSim((prev) => ({
      steps: stackRun([], prev.current.items, cap),
      current: { items: prev.current.items, capacity: cap },
      runId: prev.runId + 1
    }));
  }

  function applyPreset(preset) {
    setCapacityText(String(preset.capacity));
    applyOp(() => stackRun(preset.ops, preset.initial, preset.capacity));
  }

  function resetEmpty() {
    const cap = parseStrictInt(capacityText);
    if (cap === null || cap < 1 || cap > 12) {
      setError('Stack capacity must be an integer between 1 and 12.');
      return;
    }
    applyOp(() => stackRun([], [], cap));
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {STACK_PRESETS.map((p) => (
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

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="sm:col-span-3">
            <span className={LABEL}>Value</span>
            <input
              type="text"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              aria-label="Stack push value"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-2">
            <span className={LABEL}>Capacity (1–12)</span>
            <input
              type="number"
              min={1}
              max={12}
              value={capacityText}
              onChange={(e) => handleResize(e.target.value)}
              aria-label="Stack capacity"
              className={INPUT}
            />
          </label>
          <div className="sm:col-span-7 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePush}
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
            >
              <Plus className="w-3.5 h-3.5" /> Push
            </button>
            <button
              type="button"
              onClick={() => applyOp(() => stackPop(sim.current))}
              className={`${BTN} bg-[#102D69] text-[#F6F2EB] hover:bg-[#F5B700] hover:text-[#111111]`}
            >
              <Trash2 className="w-3.5 h-3.5" /> Pop
            </button>
            <button type="button" onClick={resetEmpty} className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}>
              <RotateCcw className="w-3.5 h-3.5" /> Clear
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
            const slots = Array.from({ length: step.capacity }, (_, i) => i).reverse();
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  <div className={`${WELL} md:col-span-7 flex flex-col items-center`}>
                    <span className={LABEL}>Stack Frame (Bottom = 0, Top = {step.top})</span>
                    <div className="w-full max-w-xs space-y-1.5 mt-1">
                      {slots.map((idx) => {
                        const filled = idx < step.items.length;
                        const isTop = idx === step.top;
                        const isActive = idx === step.activeIndex;
                        return (
                          <div key={idx} className="flex items-center gap-2">
                            <span className="w-10 font-mono text-[11px] font-bold text-[#102D69] text-right">
                              [{idx}]
                            </span>
                            <div
                              className={`flex-1 h-9 rounded-[2px] border-2 border-[#111111] px-3 flex items-center justify-between font-mono text-xs font-bold ${
                                isActive
                                  ? step.overflow
                                    ? 'bg-[#FEE2E2] text-[#991B1B]'
                                    : 'bg-[#F5B700] text-[#111111]'
                                  : filled
                                    ? 'bg-[#102D69] text-[#F6F2EB]'
                                    : 'bg-[#F6F2EB] text-[#111111]/40 border-dashed'
                              }`}
                            >
                              <span>{filled ? step.items[idx] : 'EMPTY'}</span>
                              {isTop && (
                                <span className="px-1.5 py-0.5 rounded-[2px] border border-[#111111] bg-[#F6F2EB] text-[#111111] font-tech text-[10px] uppercase">
                                  TOP
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="md:col-span-5 grid grid-cols-2 gap-2.5">
                    {[
                      ['TOP Pointer', String(step.top)],
                      ['Size / Cap', `${step.items.length} / ${step.capacity}`],
                      ['Top Value', step.top >= 0 ? String(step.items[step.top]) : '—'],
                      ['Last Popped', step.popped !== null ? String(step.popped) : '—']
                    ].map(([k, v]) => (
                      <div key={k} className={`${WELL} text-center`}>
                        <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
                          {k}
                        </div>
                        <div className="font-heading text-2xl font-bold leading-tight">{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <StepNoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 2. CIRCULAR QUEUE PANEL
// ============================================================================

const CQUEUE_PRESETS = [
  {
    id: 'wrap',
    label: 'Wrap-Around Demo',
    capacity: 5,
    ops: [
      { op: 'enqueue', value: 10 },
      { op: 'enqueue', value: 20 },
      { op: 'enqueue', value: 30 },
      { op: 'enqueue', value: 40 },
      { op: 'dequeue' },
      { op: 'dequeue' },
      { op: 'enqueue', value: 50 },
      { op: 'enqueue', value: 60 },
      { op: 'enqueue', value: 70 }
    ]
  },
  {
    id: 'full-empty',
    label: 'Full & Empty',
    capacity: 4,
    ops: [
      { op: 'enqueue', value: 5 },
      { op: 'enqueue', value: 15 },
      { op: 'enqueue', value: 25 },
      { op: 'enqueue', value: 35 },
      { op: 'enqueue', value: 45 },
      { op: 'dequeue' },
      { op: 'dequeue' },
      { op: 'dequeue' },
      { op: 'dequeue' },
      { op: 'dequeue' }
    ]
  }
];

function CircularQueueDiagram({ step }) {
  const n = step.capacity;
  const cx = 140;
  const cy = 120;
  const radius = 78;

  return (
    <svg
      viewBox="0 0 280 240"
      className="w-full max-w-[280px] mx-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      role="img"
      aria-label="Circular queue ring buffer"
    >
      <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#111111" strokeWidth="1.5" strokeDasharray="4 3" />
      <text x={cx} y={cy - 4} textAnchor="middle" className="font-tech text-[10px] font-bold uppercase fill-[#102D69]">
        F={step.front} · R={step.rear}
      </text>
      <text x={cx} y={cy + 12} textAnchor="middle" className="font-mono text-[11px] font-bold fill-[#111111]">
        Count: {step.count}/{n}
      </text>
      {step.slots.map((val, idx) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * idx) / n;
        const x = cx + radius * Math.cos(angle);
        const y = cy + radius * Math.sin(angle);
        const isFront = idx === step.front;
        const isRear = idx === step.rear;
        const isActive = idx === step.activeIndex;
        const filled = val !== null;

        let fill = '#E6DED4';
        let textFill = '#111111';
        if (filled) {
          fill = '#102D69';
          textFill = '#F6F2EB';
        }
        if (isActive) {
          fill = step.overflow || step.underflow ? '#FEE2E2' : '#F5B700';
          textFill = step.overflow || step.underflow ? '#991B1B' : '#111111';
        }

        const tag = isFront && isRear ? 'F/R' : isFront ? 'F' : isRear ? 'R' : '';
        return (
          <g key={idx}>
            <rect
              x={x - 21}
              y={y - 16}
              width={42}
              height={32}
              rx={2}
              fill={fill}
              stroke="#111111"
              strokeWidth="2"
            />
            <text x={x} y={y + 4} textAnchor="middle" fill={textFill} className="font-mono text-xs font-bold">
              {filled ? val : '·'}
            </text>
            <text
              x={x + Math.cos(angle) * 28}
              y={y + Math.sin(angle) * 24 + 3}
              textAnchor="middle"
              className="font-mono text-[9px] font-bold fill-[#102D69]"
            >
              [{idx}]{tag ? ` ${tag}` : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function CircularQueuePanel() {
  const [capacityText, setCapacityText] = useState('5');
  const [valueText, setValueText] = useState('70');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const p = CQUEUE_PRESETS[0];
    const steps = cqueueRun(p.ops, p.capacity);
    const last = steps[steps.length - 1];
    return {
      steps,
      current: {
        slots: last.slots,
        capacity: last.capacity,
        front: last.front,
        rear: last.rear,
        count: last.count
      },
      runId: 1
    };
  });

  function applyOp(fn) {
    setError('');
    try {
      const steps = fn();
      const last = steps[steps.length - 1];
      setSim((prev) => ({
        steps,
        current: {
          slots: last.slots,
          capacity: last.capacity,
          front: last.front,
          rear: last.rear,
          count: last.count
        },
        runId: prev.runId + 1
      }));
    } catch (err) {
      setError(err.message);
    }
  }

  function handleEnqueue() {
    const val = parseStrictNum(valueText);
    if (val === null) {
      setError('Enter a valid finite number to enqueue.');
      return;
    }
    applyOp(() => cqueueEnqueue(sim.current, val));
  }

  function applyPreset(preset) {
    setCapacityText(String(preset.capacity));
    applyOp(() => cqueueRun(preset.ops, preset.capacity));
  }

  function resetEmpty() {
    const cap = parseStrictInt(capacityText);
    if (cap === null || cap < 2 || cap > 10) {
      setError('Circular queue capacity must be an integer between 2 and 10.');
      return;
    }
    setError('');
    const fresh = createCQueue(cap);
    setSim((prev) => ({
      steps: cqueueRun([], cap),
      current: fresh,
      runId: prev.runId + 1
    }));
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {CQUEUE_PRESETS.map((p) => (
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

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="sm:col-span-3">
            <span className={LABEL}>Value</span>
            <input
              type="text"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              aria-label="Queue enqueue value"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-2">
            <span className={LABEL}>Capacity (2–10)</span>
            <input
              type="number"
              min={2}
              max={10}
              value={capacityText}
              onChange={(e) => setCapacityText(e.target.value)}
              aria-label="Circular queue capacity"
              className={INPUT}
            />
          </label>
          <div className="sm:col-span-7 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleEnqueue}
              className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}
            >
              <Plus className="w-3.5 h-3.5" /> Enqueue
            </button>
            <button
              type="button"
              onClick={() => applyOp(() => cqueueDequeue(sim.current))}
              className={`${BTN} bg-[#102D69] text-[#F6F2EB] hover:bg-[#F5B700] hover:text-[#111111]`}
            >
              <Trash2 className="w-3.5 h-3.5" /> Dequeue
            </button>
            <button type="button" onClick={resetEmpty} className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700]`}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset Size
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className={`${WELL} md:col-span-5`}>
                  <CircularQueueDiagram step={step} />
                </div>
                <div className="md:col-span-7 space-y-3">
                  <div className={WELL}>
                    <span className={LABEL}>Linear Array Mapping ((rear + 1) % {step.capacity})</span>
                    <div className="flex flex-wrap gap-2">
                      {step.slots.map((val, idx) => {
                        const isFront = idx === step.front;
                        const isRear = idx === step.rear;
                        const isActive = idx === step.activeIndex;
                        return (
                          <div
                            key={idx}
                            className={`w-16 rounded-[2px] border-2 border-[#111111] p-1.5 text-center ${
                              isActive
                                ? 'bg-[#F5B700] text-[#111111]'
                                : val !== null
                                  ? 'bg-[#102D69] text-[#F6F2EB]'
                                  : 'bg-[#F6F2EB] text-[#111111]/45'
                            }`}
                          >
                            <div className="font-mono text-[10px] opacity-80">[{idx}]</div>
                            <div className="font-mono text-sm font-bold">{val === null ? '—' : val}</div>
                            <div className="font-tech text-[10px] font-bold h-3.5">
                              {isFront && isRear ? 'F · R' : isFront ? 'FRONT' : isRear ? 'REAR' : ''}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ['Front', String(step.front)],
                      ['Rear', String(step.rear)],
                      ['Dequeued', step.dequeued !== null ? String(step.dequeued) : '—']
                    ].map(([k, v]) => (
                      <div key={k} className={`${WELL} text-center`}>
                        <div className="font-tech text-[11px] font-bold uppercase text-[#102D69]">{k}</div>
                        <div className="font-heading text-2xl font-bold leading-tight">{v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <StepNoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 3. LINKED LIST PANEL (Singly & Doubly)
// ============================================================================

const LL_PRESET_OPS = [
  { op: 'insertFront', value: 5 },
  { op: 'insertEnd', value: 40 },
  { op: 'insertAt', value: 25, pos: 4 },
  { op: 'deleteFront' },
  { op: 'deleteAt', pos: 3 },
  { op: 'deleteEnd' }
];

function LinkedListPanel({ kind }) {
  const isDll = kind === 'dll';
  const [valueText, setValueText] = useState('25');
  const [posText, setPosText] = useState('2');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const runner = isDll ? dllRun : sllRun;
    const steps = runner(LL_PRESET_OPS, [10, 20, 30]);
    const last = steps[steps.length - 1];
    return { steps, current: { kind, nodes: last.nodes }, runId: 1 };
  });

  function applyOp(fn) {
    setError('');
    try {
      const steps = fn();
      const last = steps[steps.length - 1];
      setSim((prev) => ({
        steps,
        current: { kind, nodes: last.nodes },
        runId: prev.runId + 1
      }));
    } catch (err) {
      setError(err.message);
    }
  }

  function runInsert(mode) {
    const val = parseStrictNum(valueText);
    if (val === null) {
      setError('Enter a valid finite number for node value.');
      return;
    }
    if (mode === 'front') return applyOp(() => (isDll ? dllInsertFront : sllInsertFront)(sim.current, val));
    if (mode === 'end') return applyOp(() => (isDll ? dllInsertEnd : sllInsertEnd)(sim.current, val));
    const pos = parseStrictInt(posText);
    if (pos === null) {
      setError('Position must be an integer.');
      return;
    }
    return applyOp(() => (isDll ? dllInsertAt : sllInsertAt)(sim.current, val, pos));
  }

  function runDelete(mode) {
    if (mode === 'front') return applyOp(() => (isDll ? dllDeleteFront : sllDeleteFront)(sim.current));
    if (mode === 'end') return applyOp(() => (isDll ? dllDeleteEnd : sllDeleteEnd)(sim.current));
    const pos = parseStrictInt(posText);
    if (pos === null) {
      setError('Position must be an integer.');
      return;
    }
    return applyOp(() => (isDll ? dllDeleteAt : sllDeleteAt)(sim.current, pos));
  }

  function loadPreset(initial, ops) {
    const runner = isDll ? dllRun : sllRun;
    applyOp(() => runner(ops, initial));
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          <button
            type="button"
            onClick={() => loadPreset([10, 20, 30], LL_PRESET_OPS)}
            className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
          >
            Front / End / Pos Sequence
          </button>
          <button
            type="button"
            onClick={() =>
              loadPreset([12, 24], [{ op: 'deleteFront' }, { op: 'deleteEnd' }, { op: 'deleteFront' }])
            }
            className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
          >
            Drain to Underflow
          </button>
          <button
            type="button"
            onClick={() => loadPreset([], [])}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700] py-1 px-2.5`}
          >
            <RotateCcw className="w-3 h-3" /> Empty List
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-2">
            <span className={LABEL}>Value</span>
            <input
              type="text"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              aria-label="Linked list node value"
              className={INPUT}
            />
          </label>
          <label className="md:col-span-2">
            <span className={LABEL}>Pos (1-based)</span>
            <input
              type="number"
              min={1}
              value={posText}
              onChange={(e) => setPosText(e.target.value)}
              aria-label="Linked list position"
              className={INPUT}
            />
          </label>
          <div className="md:col-span-8 flex flex-wrap gap-2">
            <button type="button" onClick={() => runInsert('front')} className={`${BTN} bg-[#F5B700]`}>
              + Front
            </button>
            <button type="button" onClick={() => runInsert('end')} className={`${BTN} bg-[#F5B700]`}>
              + End
            </button>
            <button type="button" onClick={() => runInsert('pos')} className={`${BTN} bg-[#F5B700]`}>
              + Pos
            </button>
            <button type="button" onClick={() => runDelete('front')} className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}>
              - Front
            </button>
            <button type="button" onClick={() => runDelete('end')} className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}>
              - End
            </button>
            <button type="button" onClick={() => runDelete('pos')} className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}>
              - Pos
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className={`${WELL} overflow-x-auto`}>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={LABEL}>
                    {isDll ? 'Doubly Linked List (Prev | Data | Next)' : 'Singly Linked List (Data | Next)'}
                  </span>
                  <span className="font-mono text-xs font-bold">
                    Length: {step.nodes.length}
                    {step.removedValue !== null ? ` · Removed: ${step.removedValue}` : ''}
                  </span>
                </div>

                {step.nodes.length === 0 ? (
                  <div className="py-6 text-center font-mono text-xs font-bold text-[#111111]/70">
                    HEAD → NULL {isDll ? '← TAIL' : ''} (Empty List)
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-y-4 py-2">
                    <span className="px-2 py-1 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold mr-1">
                      HEAD →
                    </span>
                    {isDll && (
                      <span className="px-1.5 py-1 font-mono text-[11px] font-bold text-[#111111]/70 mr-1">
                        NULL ←
                      </span>
                    )}
                    {step.nodes.map((node, idx) => {
                      const isActive = idx === step.activeIndex;
                      const isVisited = step.visitedIndices.includes(idx);
                      const isInserted = node.id === step.insertedId;
                      return (
                        <React.Fragment key={node.id}>
                          <div className="flex flex-col items-center">
                            <span className="font-mono text-[10px] font-bold text-[#102D69] mb-0.5">
                              pos {idx + 1}
                              {isDll && idx === step.nodes.length - 1 ? ' · TAIL' : ''}
                            </span>
                            <div
                              className={`inline-flex items-stretch rounded-[2px] border-2 border-[#111111] shadow-print-sm font-mono text-xs font-bold ${
                                isActive || isInserted
                                  ? 'bg-[#F5B700] text-[#111111]'
                                  : isVisited
                                    ? 'bg-[#102D69] text-[#F6F2EB]'
                                    : 'bg-[#F6F2EB] text-[#111111]'
                              }`}
                            >
                              {isDll && (
                                <span className="px-1.5 py-2 border-r-2 border-[#111111] text-[10px] opacity-75">
                                  prev
                                </span>
                              )}
                              <span className="px-3 py-2 text-sm">{node.value}</span>
                              <span className="px-1.5 py-2 border-l-2 border-[#111111] text-[10px] opacity-75">
                                next
                              </span>
                            </div>
                          </div>
                          {idx < step.nodes.length - 1 && (
                            <span className="px-1.5 font-mono text-sm font-bold text-[#111111] mt-4">
                              {isDll ? '⇄' : '→'}
                            </span>
                          )}
                        </React.Fragment>
                      );
                    })}
                    <span className="px-2 py-1 ml-1 mt-4 rounded-[2px] border-2 border-[#111111] bg-[#DCD2C6] font-mono text-xs font-bold">
                      → NULL
                    </span>
                  </div>
                )}
              </div>
              <StepNoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 4. SHARED TREE SVG VISUALIZER (BST & AVL)
// ============================================================================

function computeTreeLayout(root) {
  if (!root) return { nodes: [], edges: [], width: 640, height: 220 };
  const list = [];
  let maxDepth = 0;

  function inorder(node, depth, parentId) {
    if (!node) return;
    maxDepth = Math.max(maxDepth, depth);
    inorder(node.left, depth + 1, node.id);
    list.push({
      id: node.id,
      value: node.value,
      height: node.height,
      bf: node.bf,
      depth,
      parentId,
      rank: list.length
    });
    inorder(node.right, depth + 1, node.id);
  }
  inorder(root, 0, null);

  const width = 640;
  const padX = 42;
  const padY = 38;
  const levelH = 66;
  const usableW = width - padX * 2;
  const n = list.length;

  const byId = new Map();
  const positioned = list.map((item) => {
    const x = padX + ((item.rank + 0.5) / n) * usableW;
    const y = padY + item.depth * levelH;
    const nodePos = { ...item, x, y };
    byId.set(item.id, nodePos);
    return nodePos;
  });

  const edges = [];
  for (const item of positioned) {
    if (item.parentId && byId.has(item.parentId)) {
      edges.push({ from: byId.get(item.parentId), to: item });
    }
  }
  const height = Math.max(220, padY * 2 + maxDepth * levelH + 26);
  return { nodes: positioned, edges, width, height };
}

function BinaryTreeSvg({ step, showBalance = false }) {
  const layout = useMemo(() => computeTreeLayout(step.tree), [step.tree]);
  const pathSet = new Set(step.path ?? []);
  const visitedSet = new Set(step.visitedIds ?? []);

  if (!step.tree) {
    return (
      <div className="h-44 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] flex items-center justify-center font-mono text-xs font-bold text-[#111111]/70">
        Empty Tree (root = NULL)
      </div>
    );
  }

  return (
    <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2">
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="w-full h-auto block"
        role="img"
        aria-label={showBalance ? 'AVL tree diagram' : 'Binary search tree diagram'}
      >
        {layout.edges.map((edge) => {
          const hot = pathSet.has(edge.from.id) && pathSet.has(edge.to.id);
          return (
            <line
              key={`${edge.from.id}->${edge.to.id}`}
              x1={edge.from.x}
              y1={edge.from.y}
              x2={edge.to.x}
              y2={edge.to.y}
              stroke={hot ? '#102D69' : '#111111'}
              strokeWidth={hot ? 3.5 : 2}
            />
          );
        })}

        {layout.nodes.map((node) => {
          const isActive = node.id === step.activeId;
          const isImbalanced = node.id === step.imbalancedId || (showBalance && Math.abs(node.bf) > 1);
          const isVisited = visitedSet.has(node.id);
          const isSuccessor = node.id === step.successorId;

          let fill = '#F6F2EB';
          let textFill = '#111111';
          if (isVisited || pathSet.has(node.id)) {
            fill = '#102D69';
            textFill = '#F6F2EB';
          }
          if (isActive || isSuccessor) {
            fill = '#F5B700';
            textFill = '#111111';
          }
          if (isImbalanced) {
            fill = '#FEE2E2';
            textFill = '#991B1B';
          }

          return (
            <g key={node.id}>
              <circle cx={node.x} cy={node.y} r={20} fill={fill} stroke="#111111" strokeWidth="2.5" />
              <text x={node.x} y={node.y + 4} textAnchor="middle" fill={textFill} className="font-mono text-xs font-bold">
                {node.value}
              </text>
              {showBalance && (
                <g transform={`translate(${node.x}, ${node.y + 29})`}>
                  <rect
                    x={-24}
                    y={-8}
                    width={48}
                    height={15}
                    rx={2}
                    fill={Math.abs(node.bf) > 1 ? '#FEE2E2' : '#F6F2EB'}
                    stroke="#111111"
                    strokeWidth="1.5"
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    className={`font-mono text-[9px] font-bold ${
                      Math.abs(node.bf) > 1 ? 'fill-[#991B1B]' : 'fill-[#102D69]'
                    }`}
                  >
                    h{node.height} bf{node.bf >= 0 ? `+${node.bf}` : node.bf}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ============================================================================
// 5. BST PANEL
// ============================================================================

const BST_PRESETS = [
  {
    id: 'clrs-7',
    label: 'CLRS 7-Node BST',
    keys: '50, 30, 70, 20, 40, 60, 80'
  },
  {
    id: 'delete-cases',
    label: 'Delete 2-Child Root',
    initial: [50, 30, 70, 20, 40, 60, 80, 65],
    ops: [{ op: 'delete', value: 50 }, { op: 'traverse', order: 'inorder' }]
  },
  {
    id: 'traversals',
    label: 'In / Pre / Postorder',
    initial: [50, 30, 70, 20, 40, 60, 80],
    ops: [
      { op: 'traverse', order: 'inorder' },
      { op: 'traverse', order: 'preorder' },
      { op: 'traverse', order: 'postorder' }
    ]
  }
];

function BstPanel() {
  const [keyText, setKeyText] = useState('45');
  const [batchText, setBatchText] = useSimInput('bst_keys', BST_PRESETS[0].keys);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const steps = bstRun(
      [
        { op: 'insert', value: 50 },
        { op: 'insert', value: 30 },
        { op: 'insert', value: 70 },
        { op: 'insert', value: 20 },
        { op: 'insert', value: 40 },
        { op: 'insert', value: 60 },
        { op: 'insert', value: 80 }
      ],
      []
    );
    return { steps, root: steps[steps.length - 1].tree, runId: 1 };
  });

  function runSteps(steps) {
    const last = steps[steps.length - 1];
    setSim((prev) => ({ steps, root: last.tree, runId: prev.runId + 1 }));
  }

  function handleBuildBatch() {
    const parsed = parseNumList(batchText, 15);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    runSteps(bstRun(parsed.values.map((v) => ({ op: 'insert', value: v })), []));
  }

  useLinkRun('bst', () => handleBuildBatch());
  function handleSingleOp(kind, order) {
    setError('');
    if (kind === 'traverse') {
      runSteps(bstTraverse(sim.root, order));
      return;
    }
    const val = parseStrictNum(keyText);
    if (val === null) {
      setError('Enter a valid finite number for BST key.');
      return;
    }
    runSteps(kind === 'insert' ? bstInsert(sim.root, val) : bstDelete(sim.root, val));
  }

  function applyPreset(preset) {
    setError('');
    if (preset.keys) {
      setBatchText(preset.keys);
      const parsed = parseNumList(preset.keys, 15);
      runSteps(bstRun(parsed.values.map((v) => ({ op: 'insert', value: v })), []));
    } else {
      setBatchText(preset.initial.join(', '));
      runSteps(bstRun(preset.ops, preset.initial));
    }
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {BST_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setError('');
              runSteps(bstRun([], []));
            }}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700] py-1 px-2.5`}
          >
            <RotateCcw className="w-3 h-3" /> Clear Tree
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <label className="lg:col-span-5">
            <span className={LABEL}>Build Sequence (comma-separated, max 15)</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                aria-label="BST build sequence"
                className={INPUT}
              />
              <button type="button" onClick={handleBuildBatch} className={`${BTN} bg-[#E6DED4] shrink-0`}>
                <Play className="w-3.5 h-3.5" /> Build
              </button>
            </div>
          </label>

          <label className="lg:col-span-2">
            <span className={LABEL}>Key</span>
            <input
              type="text"
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              aria-label="BST key"
              className={INPUT}
            />
          </label>

          <div className="lg:col-span-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => handleSingleOp('insert')} className={`${BTN} bg-[#F5B700]`}>
              <Plus className="w-3.5 h-3.5" /> Insert
            </button>
            <button
              type="button"
              onClick={() => handleSingleOp('delete')}
              className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
            <button type="button" onClick={() => handleSingleOp('traverse', 'inorder')} className={`${BTN} bg-[#E6DED4]`}>
              Inorder
            </button>
            <button type="button" onClick={() => handleSingleOp('traverse', 'preorder')} className={`${BTN} bg-[#E6DED4]`}>
              Preorder
            </button>
            <button type="button" onClick={() => handleSingleOp('traverse', 'postorder')} className={`${BTN} bg-[#E6DED4]`}>
              Postorder
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <BinaryTreeSvg step={step} />
              {step.traversal.length > 0 && (
                <div className={WELL}>
                  <span className={LABEL}>Traversal Sequence</span>
                  <div className="flex flex-wrap gap-1.5 font-mono text-xs font-bold">
                    {step.traversal.map((v, i) => (
                      <span
                        key={`${v}-${i}`}
                        className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB]"
                      >
                        {v}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <StepNoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 6. AVL TREE PANEL
// ============================================================================

const AVL_PRESETS = [
  { id: 'll', label: 'LL Rotation', keys: '30, 20, 10' },
  { id: 'rr', label: 'RR Rotation', keys: '10, 20, 30' },
  { id: 'lr', label: 'LR Rotation', keys: '30, 10, 20' },
  { id: 'rl', label: 'RL Rotation', keys: '10, 30, 20' },
  { id: 'multi', label: 'Multi-Rotation (RR + RL)', keys: '10, 20, 30, 40, 50, 25' }
];

function AvlPanel() {
  const [seqText, setSeqText] = useSimInput('avl_keys', AVL_PRESETS[4].keys);
  const [keyText, setKeyText] = useState('28');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const parsed = parseNumList(AVL_PRESETS[4].keys, 15);
    const steps = avlRun(parsed.values);
    return { steps, root: steps[steps.length - 1].tree, runId: 1 };
  });

  function runSteps(steps) {
    const last = steps[steps.length - 1];
    setSim((prev) => ({ steps, root: last.tree, runId: prev.runId + 1 }));
  }

  function handleBuild() {
    const parsed = parseNumList(seqText, 15);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    runSteps(avlRun(parsed.values));
  }

  useLinkRun('avl', () => handleBuild());
  function handleInsertOne() {
    const val = parseStrictNum(keyText);
    if (val === null) {
      setError('Enter a valid finite number to insert.');
      return;
    }
    setError('');
    runSteps(avlInsert(sim.root, val));
  }

  function applyPreset(preset) {
    setSeqText(preset.keys);
    const parsed = parseNumList(preset.keys, 15);
    setError('');
    runSteps(avlRun(parsed.values));
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Rotation Presets:
          </span>
          {AVL_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setError('');
              runSteps(avlRun([]));
            }}
            className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700] py-1 px-2.5`}
          >
            <RotateCcw className="w-3 h-3" /> Clear
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-6">
            <span className={LABEL}>Insertion Sequence (comma-separated, max 15)</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={seqText}
                onChange={(e) => setSeqText(e.target.value)}
                aria-label="AVL insertion sequence"
                className={INPUT}
              />
              <button type="button" onClick={handleBuild} className={`${BTN} bg-[#102D69] text-[#F6F2EB] shrink-0`}>
                <Play className="w-3.5 h-3.5" /> Animate All
              </button>
            </div>
          </label>
          <label className="md:col-span-3">
            <span className={LABEL}>Insert Single Key</span>
            <input
              type="text"
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              aria-label="AVL single key"
              className={INPUT}
            />
          </label>
          <div className="md:col-span-3 flex gap-2">
            <button type="button" onClick={handleInsertOne} className={`${BTN} bg-[#F5B700] w-full justify-center`}>
              <Plus className="w-3.5 h-3.5" /> Insert Key
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                  Balance Factor = height(Left) − height(Right) ∈ &#123;-1, 0, +1&#125;
                </span>
                <div className="flex flex-wrap gap-2">
                  {step.rotation && (
                    <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-tech text-xs font-bold uppercase">
                      Active Rotation: {step.rotation}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-mono text-xs font-bold">
                    Rotations: {step.rotationsApplied?.length ? step.rotationsApplied.join(', ') : 'none'}
                  </span>
                </div>
              </div>
              <BinaryTreeSvg step={step} showBalance />
              <StepNoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 7. BINARY HEAP PANEL (Min & Max)
// ============================================================================

const HEAP_PRESETS = [
  { id: 'min-ops', label: 'Min-Heap Insert + Extract', mode: 'min', values: '10, 15, 20, 17, 25', ops: [{ op: 'insert', value: 8 }, { op: 'extract' }] },
  { id: 'clrs-max', label: 'CLRS Max-Heap Build', mode: 'max', values: '4, 1, 3, 2, 16, 9, 10, 14, 8, 7', build: true }
];

function HeapTreeSvg({ step }) {
  const items = step.items;
  if (items.length === 0) {
    return (
      <div className="h-40 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] flex items-center justify-center font-mono text-xs font-bold text-[#111111]/70">
        Empty {step.mode === 'min' ? 'Min' : 'Max'}-Heap
      </div>
    );
  }

  const width = 640;
  const maxDepth = Math.floor(Math.log2(items.length));
  const levelH = 58;
  const padY = 34;
  const height = Math.max(190, padY * 2 + maxDepth * levelH + 20);

  const coords = items.map((_, i) => {
    const depth = Math.floor(Math.log2(i + 1));
    const levelStart = (1 << depth) - 1;
    const posInLevel = i - levelStart;
    const slotsInLevel = 1 << depth;
    const x = ((posInLevel + 0.5) / slotsInLevel) * width;
    const y = padY + depth * levelH;
    return { x, y };
  });

  const cmpSet = new Set(step.comparing ?? []);
  const swapSet = new Set(step.swapped ?? []);

  return (
    <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block" role="img" aria-label="Binary heap tree">
        {items.map((_, i) => {
          if (i === 0) return null;
          const p = Math.floor((i - 1) / 2);
          return (
            <line
              key={`e-${p}-${i}`}
              x1={coords[p].x}
              y1={coords[p].y}
              x2={coords[i].x}
              y2={coords[i].y}
              stroke="#111111"
              strokeWidth="2"
            />
          );
        })}
        {items.map((val, i) => {
          const { x, y } = coords[i];
          const isSwap = swapSet.has(i);
          const isCmp = cmpSet.has(i);
          const isAct = i === step.activeIndex;
          let fill = '#F6F2EB';
          let textFill = '#111111';
          if (isSwap) {
            fill = '#102D69';
            textFill = '#F6F2EB';
          } else if (isCmp || isAct) {
            fill = '#F5B700';
            textFill = '#111111';
          }
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={19} fill={fill} stroke="#111111" strokeWidth="2.5" />
              <text x={x} y={y + 4} textAnchor="middle" fill={textFill} className="font-mono text-xs font-bold">
                {val}
              </text>
              <text x={x} y={y + 30} textAnchor="middle" className="font-mono text-[9px] font-bold fill-[#102D69]">
                [{i}]
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function HeapPanel() {
  const [mode, setMode] = useSimInput('heap_mode', 'min', ['min', 'max']);
  const [valueText, setValueText] = useState('8');
  const [batchText, setBatchText] = useSimInput('heap_values', HEAP_PRESETS[0].values);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const p = HEAP_PRESETS[0];
    const initial = p.values.split(',').map((s) => Number(s.trim()));
    const steps = heapRun(p.ops, p.mode, initial);
    const last = steps[steps.length - 1];
    return { steps, current: { mode: p.mode, items: last.items }, runId: 1 };
  });

  function applySteps(steps, nextMode = mode) {
    const last = steps[steps.length - 1];
    setSim((prev) => ({
      steps,
      current: { mode: nextMode, items: last.items },
      runId: prev.runId + 1
    }));
  }

  function handleModeSwitch(nextMode) {
    setMode(nextMode);
    setError('');
    applySteps(heapBuild(sim.current.items, nextMode), nextMode);
  }

  function handleInsert() {
    const val = parseStrictNum(valueText);
    if (val === null) {
      setError('Enter a valid finite number to insert into heap.');
      return;
    }
    setError('');
    applySteps(heapInsert(sim.current, val, mode));
  }

  function handleExtract() {
    setError('');
    applySteps(heapExtract(sim.current, mode));
  }

  function handleBuild() {
    const parsed = parseNumList(batchText, 15);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    setError('');
    applySteps(heapBuild(parsed.values, mode));
  }

  useLinkRun('heap', () => handleBuild());
  function applyPreset(preset) {
    setMode(preset.mode);
    setBatchText(preset.values);
    setError('');
    const vals = parseNumList(preset.values, 15).values;
    if (preset.build) {
      applySteps(heapBuild(vals, preset.mode), preset.mode);
    } else {
      applySteps(heapRun(preset.ops, preset.mode, vals), preset.mode);
    }
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {['min', 'max'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeSwitch(m)}
                className={`${BTN} ${mode === m ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {m === 'min' ? 'Min-Heap' : 'Max-Heap'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Presets:
            </span>
            {HEAP_PRESETS.map((p) => (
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
        </div>

        <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <label className="lg:col-span-5">
            <span className={LABEL}>Build Array (Floyd Heapify, max 15)</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                aria-label="Heap build array"
                className={INPUT}
              />
              <button type="button" onClick={handleBuild} className={`${BTN} bg-[#E6DED4] shrink-0`}>
                <Play className="w-3.5 h-3.5" /> Build
              </button>
            </div>
          </label>
          <label className="lg:col-span-2">
            <span className={LABEL}>Value</span>
            <input
              type="text"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              aria-label="Heap insert value"
              className={INPUT}
            />
          </label>
          <div className="lg:col-span-5 flex flex-wrap gap-2">
            <button type="button" onClick={handleInsert} className={`${BTN} bg-[#F5B700]`}>
              <Plus className="w-3.5 h-3.5" /> Insert
            </button>
            <button type="button" onClick={handleExtract} className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}>
              <Trash2 className="w-3.5 h-3.5" /> Extract {mode === 'min' ? 'Min' : 'Max'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                applySteps(heapRun([], mode, []));
              }}
              className={`${BTN} bg-[#E6DED4]`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear
            </button>
          </div>
        </div>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <HeapTreeSvg step={step} />
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
                <div className={`${WELL} md:col-span-9`}>
                  <span className={LABEL}>Array Representation (0-indexed)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {step.items.length === 0 ? (
                      <span className="font-mono text-xs text-[#111111]/60">[empty]</span>
                    ) : (
                      step.items.map((v, idx) => {
                        const isSwap = step.swapped.includes(idx);
                        const isCmp = step.comparing.includes(idx);
                        return (
                          <div
                            key={idx}
                            className={`min-w-11 px-2 py-1 rounded-[2px] border-2 border-[#111111] text-center font-mono ${
                              isSwap
                                ? 'bg-[#102D69] text-[#F6F2EB]'
                                : isCmp
                                  ? 'bg-[#F5B700] text-[#111111]'
                                  : 'bg-[#F6F2EB] text-[#111111]'
                            }`}
                          >
                            <div className="text-[9px] opacity-75">[{idx}]</div>
                            <div className="text-xs font-bold">{v}</div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
                <div className={`${WELL} md:col-span-3 text-center flex flex-col justify-center`}>
                  <div className="font-tech text-[11px] font-bold uppercase text-[#102D69]">Last Extracted</div>
                  <div className="font-heading text-2xl font-bold leading-tight">
                    {step.extracted !== null ? step.extracted : '—'}
                  </div>
                </div>
              </div>
              <StepNoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 8. HASHING PANEL (Separate Chaining & Linear Probing)
// ============================================================================

const HASH_PRESETS = [
  {
    id: 'clrs-linear',
    label: 'CLRS Linear Probing (m=11)',
    mode: 'linear',
    size: 11,
    keys: [10, 22, 31, 4, 15, 28, 17, 88, 59]
  },
  {
    id: 'chaining-7',
    label: 'Chaining Collisions (m=7)',
    mode: 'chaining',
    size: 7,
    keys: [50, 700, 76, 85, 92, 73, 101]
  }
];

function HashingPanel() {
  const [mode, setMode] = useState('linear');
  const [sizeText, setSizeText] = useState('11');
  const [keyText, setKeyText] = useState('26');
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => {
    const p = HASH_PRESETS[0];
    const steps = hashRun(p.keys, p.size, p.mode);
    const last = steps[steps.length - 1];
    return { steps, current: { mode: p.mode, size: p.size, slots: last.slots }, runId: 1 };
  });

  function applySteps(steps) {
    const last = steps[steps.length - 1];
    setSim((prev) => ({
      steps,
      current: { mode: last.mode, size: last.size, slots: last.slots },
      runId: prev.runId + 1
    }));
  }

  function handleModeSwitch(nextMode) {
    const size = parseStrictInt(sizeText);
    if (size === null || size < 2 || size > 23) {
      setError('Table size m must be an integer between 2 and 23.');
      return;
    }
    setMode(nextMode);
    setError('');
    applySteps(hashRun([], size, nextMode));
  }

  function handleKeyOp(kind) {
    const key = parseStrictInt(keyText);
    if (key === null) {
      setError('Hash key must be an integer.');
      return;
    }
    setError('');
    if (kind === 'insert') applySteps(hashInsert(sim.current, key));
    else if (kind === 'search') applySteps(hashSearch(sim.current, key));
    else applySteps(hashDelete(sim.current, key));
  }

  function applyPreset(preset) {
    setMode(preset.mode);
    setSizeText(String(preset.size));
    setError('');
    applySteps(hashRun(preset.keys, preset.size, preset.mode));
  }

  function resetTable() {
    const size = parseStrictInt(sizeText);
    if (size === null || size < 2 || size > 23) {
      setError('Table size m must be an integer between 2 and 23.');
      return;
    }
    setError('');
    const fresh = createHashTable(size, mode);
    setSim((prev) => ({
      steps: hashRun([], size, mode),
      current: fresh,
      runId: prev.runId + 1
    }));
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {[
              ['linear', 'Linear Probing'],
              ['chaining', 'Separate Chaining']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleModeSwitch(id)}
                className={`${BTN} ${mode === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Presets:
            </span>
            {HASH_PRESETS.map((p) => (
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
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="sm:col-span-3">
            <span className={LABEL}>Integer Key</span>
            <input
              type="text"
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              aria-label="Hash key"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-2">
            <span className={LABEL}>Table Size m (2–23)</span>
            <input
              type="number"
              min={2}
              max={23}
              value={sizeText}
              onChange={(e) => setSizeText(e.target.value)}
              aria-label="Hash table size"
              className={INPUT}
            />
          </label>
          <div className="sm:col-span-7 flex flex-wrap gap-2">
            <button type="button" onClick={() => handleKeyOp('insert')} className={`${BTN} bg-[#F5B700]`}>
              <Plus className="w-3.5 h-3.5" /> Insert
            </button>
            <button type="button" onClick={() => handleKeyOp('search')} className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}>
              <Search className="w-3.5 h-3.5" /> Search
            </button>
            <button type="button" onClick={() => handleKeyOp('delete')} className={`${BTN} bg-[#E6DED4] hover:bg-[#FEE2E2]`}>
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
            <button type="button" onClick={resetTable} className={`${BTN} bg-[#E6DED4]`}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset Size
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
            const probedSet = new Set(step.probeSequence ?? []);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    ['Hash Function', `k mod ${step.size}`],
                    ['Load Factor α', `${step.count}/${step.size} (${step.loadFactor.toFixed(2)})`],
                    ['Probes (Step)', String(step.probes)],
                    ['Probe Sequence', step.probeSequence.length ? step.probeSequence.join(' → ') : '—']
                  ].map(([k, v]) => (
                    <div key={k} className={`${WELL} text-center`}>
                      <div className="font-tech text-[11px] font-bold uppercase text-[#102D69]">{k}</div>
                      <div className="font-mono text-sm font-bold leading-tight mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>

                <div className={WELL}>
                  <span className={LABEL}>
                    {step.mode === 'chaining' ? 'Hash Buckets (Separate Chaining)' : 'Hash Table Slots (Linear Probing)'}
                  </span>
                  <div className="space-y-1.5">
                    {step.slots.map((slotVal, idx) => {
                      const isActive = idx === step.activeSlot;
                      const wasProbed = probedSet.has(idx);

                      if (step.mode === 'chaining') {
                        return (
                          <div key={idx} className="flex items-center gap-2">
                            <span
                              className={`w-12 py-1 text-center rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${
                                isActive ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#102D69] text-[#F6F2EB]'
                              }`}
                            >
                              [{idx}]
                            </span>
                            <span className="font-mono text-xs font-bold">→</span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {slotVal.length === 0 ? (
                                <span className="font-mono text-xs text-[#111111]/55">NULL</span>
                              ) : (
                                slotVal.map((k, cIdx) => (
                                  <React.Fragment key={`${k}-${cIdx}`}>
                                    <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-mono text-xs font-bold">
                                      {k}
                                    </span>
                                    <span className="font-mono text-xs">→</span>
                                  </React.Fragment>
                                ))
                              )}
                              {slotVal.length > 0 && (
                                <span className="font-mono text-[11px] text-[#111111]/60">NULL</span>
                              )}
                            </div>
                          </div>
                        );
                      }

                      const isEmpty = slotVal === null;
                      const isTomb = slotVal === 'DELETED';
                      return (
                        <div key={idx} className="flex items-center gap-2">
                          <span
                            className={`w-12 py-1 text-center rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${
                              isActive
                                ? 'bg-[#F5B700] text-[#111111]'
                                : wasProbed
                                  ? 'bg-[#102D69] text-[#F6F2EB]'
                                  : 'bg-[#DCD2C6] text-[#111111]'
                            }`}
                          >
                            [{idx}]
                          </span>
                          <div
                            className={`flex-1 px-3 py-1 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold flex items-center justify-between ${
                              isActive
                                ? 'bg-[#F5B700] text-[#111111]'
                                : isTomb
                                  ? 'bg-[#FEE2E2] text-[#991B1B]'
                                  : isEmpty
                                    ? 'bg-[#F6F2EB] text-[#111111]/45'
                                    : 'bg-[#102D69] text-[#F6F2EB]'
                            }`}
                          >
                            <span>{isEmpty ? 'EMPTY' : slotVal}</span>
                            {wasProbed && (
                              <span className="font-tech text-[10px] uppercase">
                                {isActive ? 'ACTIVE' : 'PROBED'}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <StepNoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 9. INFIX TO POSTFIX & POSTFIX EVALUATION PANEL
// ============================================================================

const INFIX_PRESETS = [
  { id: 'vtu-classic', label: 'A + B * C - D / E ^ F', expr: 'A + B * C - D / E ^ F' },
  { id: 'nested', label: '((A+B)-C*(D/E))+F', expr: '((A + B) - C * (D / E)) + F' },
  { id: 'right-assoc', label: 'Right-Assoc A^B^C*D', expr: 'A ^ B ^ C * D' },
  { id: 'numeric', label: 'Numeric (10+20)*(30-5)/5', expr: '(10 + 20) * (30 - 5) / 5' }
];

const POSTFIX_PRESETS = [
  { id: 'clrs-eval', label: '6 2 3 + - 3 8 2 / + * 2 ^ 3 + (= 52)', expr: '6 2 3 + - 3 8 2 / + * 2 ^ 3 +' },
  { id: 'compact-vtu', label: 'Compact 231*+9- (= -4)', expr: '231*+9-' },
  { id: 'arith', label: '5 3 + 8 2 - * (= 48)', expr: '5 3 + 8 2 - *' }
];

function ExpressionPanel() {
  const [subMode, setSubMode] = useSimInput('expr_mode', 'infix', ['infix', 'postfix']);
  const [infixText, setInfixText] = useSimInput('expr_infix', INFIX_PRESETS[0].expr);
  const [postfixText, setPostfixText] = useSimInput('expr_postfix', POSTFIX_PRESETS[0].expr);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    mode: 'infix',
    steps: infixToPostfix(INFIX_PRESETS[0].expr),
    runId: 1
  }));

  function runInfix(expr = infixText) {
    setError('');
    try {
      const steps = infixToPostfix(expr);
      setSubMode('infix');
      setSim((prev) => ({ mode: 'infix', steps, runId: prev.runId + 1 }));
    } catch (err) {
      setError(err.message);
    }
  }

  function runPostfix(expr = postfixText) {
    setError('');
    try {
      const steps = postfixEval(expr);
      setSubMode('postfix');
      setSim((prev) => ({ mode: 'postfix', steps, runId: prev.runId + 1 }));
    } catch (err) {
      setError(err.message);
    }
  }

  useLinkRun('expr', () => subMode === 'postfix' ? runPostfix() : runInfix());
  function switchSubMode(next) {
    setSubMode(next);
    if (next === 'infix') runInfix(infixText);
    else runPostfix(postfixText);
  }

  const finalInfixOutput =
    sim.mode === 'infix' ? sim.steps[sim.steps.length - 1]?.postfix ?? '' : '';
  const canEvaluateFinal =
    Boolean(finalInfixOutput) &&
    finalInfixOutput
      .split(' ')
      .every((tok) => /^-?\d+(\.\d+)?$/.test(tok) || ['+', '-', '*', '/', '%', '^'].includes(tok));

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
          <div className="flex flex-wrap gap-2">
            {[
              ['infix', 'Infix → Postfix'],
              ['postfix', 'Postfix Evaluation']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => switchSubMode(id)}
                className={`${BTN} ${subMode === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="font-tech text-xs font-bold uppercase tracking-wider text-[#111111]/75">
            Precedence: ^ (R) &gt; * / % (L) &gt; + - (L)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3">
          <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
            Presets:
          </span>
          {(subMode === 'infix' ? INFIX_PRESETS : POSTFIX_PRESETS).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                if (subMode === 'infix') {
                  setInfixText(p.expr);
                  runInfix(p.expr);
                } else {
                  setPostfixText(p.expr);
                  runPostfix(p.expr);
                }
              }}
              className={`${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (subMode === 'infix') runInfix();
            else runPostfix();
          }}
          className="mt-4 flex flex-wrap gap-2 items-end"
        >
          <label className="flex-1 min-w-56">
            <span className={LABEL}>
              {subMode === 'infix'
                ? 'Infix Expression (operands, + - * / % ^, parentheses)'
                : 'Postfix Expression (space-separated tokens or compact single-digit)'}
            </span>
            <input
              type="text"
              value={subMode === 'infix' ? infixText : postfixText}
              onChange={(e) =>
                subMode === 'infix' ? setInfixText(e.target.value) : setPostfixText(e.target.value)
              }
              aria-label={subMode === 'infix' ? 'Infix expression' : 'Postfix expression'}
              className={INPUT}
              spellCheck={false}
            />
          </label>
          <button type="submit" className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB]`}>
            <Play className="w-3.5 h-3.5" /> {subMode === 'infix' ? 'Convert' : 'Evaluate'}
          </button>
          {subMode === 'infix' && canEvaluateFinal && (
            <button
              type="button"
              onClick={() => {
                setPostfixText(finalInfixOutput);
                runPostfix(finalInfixOutput);
              }}
              className={`${BTN} bg-[#102D69] text-[#F6F2EB] hover:bg-[#F5B700] hover:text-[#111111]`}
            >
              <Calculator className="w-3.5 h-3.5" /> Evaluate Output
            </button>
          )}
        </form>
        <ErrorBanner message={error} />
      </div>

      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step, idx) => {
            const stackTopToBottom = [...step.stack].reverse();
            const history = sim.steps.slice(0, idx + 1);
            return (
              <div className="space-y-3">
                <div className={WELL}>
                  <span className={LABEL}>Input Token Stream</span>
                  <div className="flex flex-wrap gap-1.5">
                    {step.tokens.map((tok, tIdx) => {
                      const isCur = tIdx === step.index;
                      const isPast = tIdx < step.index;
                      return (
                        <span
                          key={tIdx}
                          className={`px-2.5 py-1 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold ${
                            isCur
                              ? 'bg-[#F5B700] text-[#111111]'
                              : isPast
                                ? 'bg-[#DCD2C6] text-[#111111]/60'
                                : 'bg-[#F6F2EB] text-[#111111]'
                          }`}
                        >
                          {tok}
                        </span>
                      );
                    })}
                    {step.token === 'END' && (
                      <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold">
                        END
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
                  <div className={`${WELL} md:col-span-4 flex flex-col justify-between`}>
                    <span className={LABEL}>
                      {sim.mode === 'infix' ? 'Operator Stack (Top First)' : 'Operand Stack (Top First)'}
                    </span>
                    {stackTopToBottom.length === 0 ? (
                      <div className="py-6 text-center font-mono text-xs text-[#111111]/55">[empty stack]</div>
                    ) : (
                      <div className="space-y-1 my-1">
                        {stackTopToBottom.map((item, sIdx) => (
                          <div
                            key={`${item}-${sIdx}`}
                            className={`px-3 py-1.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold flex items-center justify-between ${
                              sIdx === 0 ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#102D69] text-[#F6F2EB]'
                            }`}
                          >
                            <span>{item}</span>
                            {sIdx === 0 && (
                              <span className="font-tech text-[10px] uppercase px-1 rounded-[2px] border border-[#111111] bg-[#F6F2EB] text-[#111111]">
                                TOP
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className={`${WELL} md:col-span-8 space-y-3`}>
                    {sim.mode === 'infix' ? (
                      <div>
                        <span className={LABEL}>Postfix Output Built So Far</span>
                        <div className="min-h-10 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-mono text-sm font-bold">
                          {step.postfix || '—'}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <span className={LABEL}>Current Computation</span>
                          <div className="min-h-10 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-mono text-sm font-bold">
                            {step.evaluation || '—'}
                          </div>
                        </div>
                        <div>
                          <span className={LABEL}>Final Result</span>
                          <div className="min-h-10 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] px-3 py-2 font-heading text-2xl font-bold leading-none flex items-center">
                            {step.result !== null ? step.result : '—'}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="max-h-44 overflow-y-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]">
                      <table className="w-full border-collapse text-left font-mono text-[11px]">
                        <thead>
                          <tr className="border-b-2 border-[#111111] bg-[#DCD2C6] font-tech uppercase text-[#102D69]">
                            <th className="p-1.5">Token</th>
                            <th className="p-1.5">Stack</th>
                            <th className="p-1.5">{sim.mode === 'infix' ? 'Postfix' : 'Eval'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {history.map((h, hIdx) => (
                            <tr
                              key={hIdx}
                              className={`border-b border-[#111111]/20 ${hIdx === idx ? 'bg-[#F5B700]/45 font-bold' : ''}`}
                            >
                              <td className="p-1.5">{h.token ?? 'START'}</td>
                              <td className="p-1.5">[{h.stack.join(', ')}]</td>
                              <td className="p-1.5">{sim.mode === 'infix' ? h.postfix || '—' : h.evaluation || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                <StepNoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// MAIN SIMULATOR ENTRYPOINT (Sub-menu picks structure; default export, no props)
// ============================================================================

export default function DataStructSim() {
  const [section, setSection] = useSimInput('section', 'stack', STRUCTURES.map((s) => s.id));
  const activeMeta = STRUCTURES.find((s) => s.id === section) || STRUCTURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
                Data Structures Simulator
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                BCS304
              </span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              Step-by-step linear structures, trees, heaps, hashing, and expression stack animations.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {activeMeta.hint}
          </span>
        </div>

        <nav aria-label="Data structure selector" className="flex flex-wrap gap-2 pt-3">
          {STRUCTURES.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSection(item.id)}
                className={`${BTN} ${
                  active ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {section === 'stack' && <StackPanel />}
      {section === 'cqueue' && <CircularQueuePanel />}
      {section === 'sll' && <LinkedListPanel key="sll" kind="sll" />}
      {section === 'dll' && <LinkedListPanel key="dll" kind="dll" />}
      {section === 'bst' && <BstPanel />}
      {section === 'avl' && <AvlPanel />}
      {section === 'heap' && <HeapPanel />}
      {section === 'hash' && <HashingPanel />}
      {section === 'expr' && <ExpressionPanel />}
    </section>
  );
}
