import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';

const BUTTON = 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const PLAIN = `${BUTTON} bg-paper-50 hover:bg-saffron`;

// Plays a list of precomputed states. `render(step, index)` draws one state.
// Give it a new `key` when `steps` changes so playback restarts. `autoPlay` starts it playing.
export default function StepPlayer({ steps, render, delay = 700, autoPlay = false }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const last = steps.length - 1;
  const isPlaying = playing && index < last;

  useEffect(() => {
    if (!isPlaying) return undefined;
    const timer = window.setTimeout(() => setIndex((i) => i + 1), delay);
    return () => window.clearTimeout(timer);
  }, [isPlaying, index, delay]);

  if (steps.length === 0) return null;
  const current = Math.min(index, last);

  function toggle() {
    if (current >= last) setIndex(0);
    setPlaying(!isPlaying);
  }

  function move(to) {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, to)));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${BUTTON} min-w-20 justify-center bg-saffron hover:bg-saffron-dark`} onClick={toggle}>
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <button type="button" className={PLAIN} onClick={() => move(current - 1)} disabled={current === 0}>
          <ChevronLeft className="w-3.5 h-3.5" /> Back
        </button>
        <button type="button" className={PLAIN} onClick={() => move(current + 1)} disabled={current === last}>
          Step <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button type="button" className={PLAIN} onClick={() => move(0)}>
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
        <input
          type="range"
          min={0}
          max={last}
          value={current}
          onChange={(e) => move(Number(e.target.value))}
          aria-label="Step"
          className="flex-1 min-w-32 accent-cobalt"
        />
        <span className="font-mono text-xs font-bold">{current + 1}/{steps.length}</span>
      </div>
      {render(steps[current], current)}
    </div>
  );
}
