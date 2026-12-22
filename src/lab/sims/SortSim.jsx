import React, { useMemo, useState } from 'react';
import { Play, RotateCcw, Shuffle } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import { binarySearch, bubble, heap, insertion, merge, quick } from './sorting.js';
import { useSimInput } from './simInputs.js';

const BUTTON =
  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer transition-transform active:translate-x-0.5 active:translate-y-0.5';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';

const ALGORITHMS = [
  { id: 'bubble', label: 'Bubble Sort', fn: bubble, complexity: 'Time O(n^2) · Space O(1)' },
  { id: 'insertion', label: 'Insertion Sort', fn: insertion, complexity: 'Time O(n^2) · Space O(1)' },
  { id: 'merge', label: 'Merge Sort', fn: merge, complexity: 'Time O(n log n) · Space O(n)' },
  { id: 'quick', label: 'Quick Sort', fn: quick, complexity: 'Time O(n log n) avg · Space O(log n)' },
  { id: 'heap', label: 'Heap Sort', fn: heap, complexity: 'Time O(n log n) · Space O(1)' },
  { id: 'binarySearch', label: 'Binary Search', fn: binarySearch, complexity: 'Time O(log n) · Space O(1)' }
];

const SPEEDS = [
  { label: 'Slow', delay: 1050 },
  { label: 'Normal', delay: 600 },
  { label: 'Fast', delay: 240 }
];

const DEFAULT_INPUT = '38, 27, 43, 3, 9, 82, 10';
const DEFAULT_TARGET = '27';

function parseNumbers(text) {
  const tokens = text
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return { error: 'Enter at least one number (e.g. 38, 27, 43, 3).' };
  }
  if (tokens.length > 20) {
    return { error: 'Keep arrays to at most 20 elements so every bar stays readable.' };
  }
  const nums = tokens.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) {
    return { error: 'Array contains an invalid number.' };
  }
  return { values: nums, error: '' };
}

function barClasses(idx, step, algoId) {
  const isSwapped = step.swapped.includes(idx);
  const isComparing = step.comparing.includes(idx);
  const isPivot = step.pivot === idx;
  const isSorted = step.sorted.includes(idx);
  const inRange = step.range ? idx >= step.range[0] && idx <= step.range[1] : true;

  if (isSwapped) return 'bg-[#102D69] text-[#F6F2EB]';
  if (isSorted && algoId === 'binarySearch') return 'bg-[#15803D] text-[#F6F2EB]';
  if (isPivot) return 'bg-[#111111] text-[#F5B700]';
  if (isComparing) return 'bg-[#F5B700] text-[#111111]';
  if (isSorted) return 'bg-[#15803D] text-[#F6F2EB]';
  return `bg-[#F6F2EB] text-[#111111] ${inRange ? '' : 'opacity-40'}`;
}

export default function SortSim() {
  const [algoId, setAlgoId] = useSimInput('sort_algo', 'bubble', ALGORITHMS.map((a) => a.id));
  const [arrayText, setArrayText] = useSimInput('sort_array', DEFAULT_INPUT);
  const [targetText, setTargetText] = useSimInput('sort_target', DEFAULT_TARGET);
  // A shared link may preset the array; a bad one falls back to the default.
  const [activeValues, setActiveValues] = useState(() => parseNumbers(arrayText).values || [38, 27, 43, 3, 9, 82, 10]);
  const [activeTarget, setActiveTarget] = useState(() => {
    const n = Number(String(targetText).trim());
    return String(targetText).trim() !== '' && Number.isFinite(n) ? n : 27;
  });
  const [error, setError] = useState('');
  const [delay, setDelay] = useState(600);
  const [runId, setRunId] = useState(1);

  const algo = ALGORITHMS.find((a) => a.id === algoId) || ALGORITHMS[0];

  const steps = useMemo(() => {
    if (algoId === 'binarySearch') {
      return binarySearch(activeValues, activeTarget);
    }
    return algo.fn(activeValues);
  }, [algo, algoId, activeValues, activeTarget]);

  function applyAndRun(nextAlgoId = algoId, nextText = arrayText, nextTargetText = targetText) {
    const parsed = parseNumbers(nextText);
    if (parsed.error) {
      setError(parsed.error);
      return;
    }
    const targetNum = Number(nextTargetText.trim());
    if (nextAlgoId === 'binarySearch' && (nextTargetText.trim() === '' || !Number.isFinite(targetNum))) {
      setError('Enter a valid numeric search target.');
      return;
    }
    setError('');
    setAlgoId(nextAlgoId);
    setActiveValues(parsed.values);
    if (Number.isFinite(targetNum)) setActiveTarget(targetNum);
    setRunId((id) => id + 1);
  }

  function loadPreset(values, targetVal) {
    const text = values.join(', ');
    setArrayText(text);
    const nextTarget = targetVal !== undefined ? String(targetVal) : targetText;
    if (targetVal !== undefined) setTargetText(nextTarget);
    applyAndRun(algoId, text, nextTarget);
  }

  function generateRandom() {
    const count = 8;
    const nums = Array.from({ length: count }, () => Math.floor(Math.random() * 90) + 5);
    const pick = nums[Math.floor(Math.random() * nums.length)];
    loadPreset(nums, pick);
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
              Data Structures &amp; Algorithms
            </span>
          </div>
          <h2 className="font-heading text-3xl font-bold uppercase leading-none tracking-tight">
            Sorting &amp; Binary Search Simulator
          </h2>
        </div>
        <div className="font-mono text-xs px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4]">
          {algo.complexity}
        </div>
      </header>

      <div className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4 space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Algorithm selector">
          {ALGORITHMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyAndRun(item.id, arrayText, targetText)}
              className={`${BUTTON} ${
                item.id === algoId ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyAndRun();
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <label className={algoId === 'binarySearch' ? 'md:col-span-6' : 'md:col-span-8'}>
            <span className={LABEL}>Input Array (comma or space separated, max 20)</span>
            <input
              type="text"
              value={arrayText}
              onChange={(e) => setArrayText(e.target.value)}
              className={INPUT}
              spellCheck={false}
            />
          </label>

          {algoId === 'binarySearch' && (
            <label className="md:col-span-2">
              <span className={LABEL}>Target Value</span>
              <input
                type="text"
                value={targetText}
                onChange={(e) => setTargetText(e.target.value)}
                className={INPUT}
                spellCheck={false}
              />
            </label>
          )}

          <div className="md:col-span-4 flex flex-wrap gap-2">
            <button type="submit" className={`${BUTTON} bg-[#F5B700]`}>
              <Play className="w-3.5 h-3.5" /> Simulate
            </button>
            <button type="button" onClick={generateRandom} className={`${BUTTON} bg-[#E6DED4]`}>
              <Shuffle className="w-3.5 h-3.5" /> Random
            </button>
            <button
              type="button"
              onClick={() => loadPreset([38, 27, 43, 3, 9, 82, 10], 27)}
              className={`${BUTTON} bg-[#E6DED4]`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Default
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t-2 border-[#111111]/15">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Presets:
            </span>
            <button
              type="button"
              onClick={() => loadPreset([90, 72, 55, 41, 28, 16, 8], 28)}
              className={`${BUTTON} bg-[#DCD2C6] text-[11px] py-1`}
            >
              Reversed
            </button>
            <button
              type="button"
              onClick={() => loadPreset([4, 11, 19, 25, 33, 48, 62, 77], 48)}
              className={`${BUTTON} bg-[#DCD2C6] text-[11px] py-1`}
            >
              Sorted
            </button>
            <button
              type="button"
              onClick={() => loadPreset([14, 7, 14, 3, 9, 3, 21, 9], 14)}
              className={`${BUTTON} bg-[#DCD2C6] text-[11px] py-1`}
            >
              Duplicates
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              Speed:
            </span>
            {SPEEDS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setDelay(s.delay)}
                className={`${BUTTON} py-1 text-[11px] ${
                  delay === s.delay ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-[2px] border-2 border-[#991B1B] bg-[#F6F2EB] px-3 py-2 font-mono text-xs text-[#991B1B]">
            {error}
          </p>
        )}
      </div>

      <div className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4">
        <StepPlayer
          key={runId}
          steps={steps}
          delay={delay}
          render={(step) => {
            const arr = step.array;
            const minVal = arr.length ? Math.min(...arr) : 0;
            const maxVal = arr.length ? Math.max(...arr) : 1;
            const span = Math.max(1, maxVal - minVal);

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-tech font-bold uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] border border-[#111111] bg-[#F5B700]" />
                      Comparing
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] border border-[#111111] bg-[#102D69]" />
                      Swapped / Write
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] border border-[#111111] bg-[#111111]" />
                      {algoId === 'binarySearch' ? 'Mid' : 'Pivot / Root'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] border border-[#111111] bg-[#15803D]" />
                      {algoId === 'binarySearch' ? 'Found' : 'Sorted'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 font-mono text-xs">
                    <span className="px-2 py-0.5 rounded-[2px] border border-[#111111] bg-[#E6DED4]">
                      Comparisons: <strong>{step.comparisons}</strong>
                    </span>
                    {algoId !== 'binarySearch' && (
                      <span className="px-2 py-0.5 rounded-[2px] border border-[#111111] bg-[#E6DED4]">
                        Swaps/Writes: <strong>{step.swaps}</strong>
                      </span>
                    )}
                    {step.range && (
                      <span className="px-2 py-0.5 rounded-[2px] border border-[#111111] bg-[#E6DED4]">
                        Window: <strong>[{step.range[0]}..{step.range[1]}]</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-4">
                  <div className="h-52 flex items-end gap-2">
                    {arr.map((val, idx) => {
                      const pct = arr.length === 1 ? 70 : 20 + ((val - minVal) / span) * 76;
                      const markers = [];
                      if (algoId === 'binarySearch') {
                        if (step.low === idx) markers.push('L');
                        if (step.mid === idx) markers.push('M');
                        if (step.high === idx) markers.push('H');
                      }
                      return (
                        <div key={idx} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1">
                          <div
                            style={{ height: `${pct}%` }}
                            className={`w-full rounded-[2px] border-2 border-[#111111] shadow-print-sm flex items-start justify-center pt-1 font-mono text-xs font-bold transition-all ${barClasses(
                              idx,
                              step,
                              algoId
                            )}`}
                          >
                            <span className="truncate px-0.5">{val}</span>
                          </div>
                          <span className="font-mono text-[11px] text-[#111111]/75">{idx}</span>
                          {algoId === 'binarySearch' && (
                            <span className="h-4 font-mono text-[10px] font-bold text-[#102D69]">
                              {markers.join('/')}
                            </span>
                          )}
                        </div>
                      );
                    })}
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
    </section>
  );
}
