import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';
import StepPlayer from '../../StepPlayer.jsx';
import { useStageFrame } from './useStageFrame.js';

function StepText({ step, machine, onFrame, reveal, children }) {
  const box = useRef(null);
  useStageFrame(onFrame, machine, step);
  // A run the student just started: bring its text on screen if it is below the fold.
  useEffect(() => {
    if (reveal) box.current?.scrollIntoView({ block: 'nearest' });
  }, [reveal]);
  return (
    <div ref={box} className="space-y-3">
      <div
        aria-live="polite"
        className={clsx(
          'rounded-[2px] border-2 border-ink p-3',
          step.outcome === 'ok' ? 'bg-success-bg-strong' : step.outcome === 'fail' ? 'bg-danger-bg' : 'bg-paper-50'
        )}
      >
        {step.phase && <p className="font-tech text-xs font-bold uppercase tracking-wider text-cobalt">{step.phase}</p>}
        <h3 className="font-tech text-lg font-bold leading-tight">{step.title}</h3>
        <p className="mt-1 text-sm leading-relaxed">{step.text}</p>
      </div>
      {children?.(step)}
    </div>
  );
}

// Step controls plus the explanation. Change `runId` to start again with new steps.
export function MachineSteps({ steps, runId, machine, onFrame, still, autoPlay = false, delay = 2600, children }) {
  return (
    <div className="[&_button]:min-h-11">
      <StepPlayer
        key={runId}
        steps={steps}
        delay={delay}
        autoPlay={autoPlay && !still}
        render={(step) => <StepText step={step} machine={machine} onFrame={onFrame} reveal={autoPlay}>{children}</StepText>}
      />
    </div>
  );
}

export function Choice({ active, className, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={clsx(
        'min-h-11 min-w-11 cursor-pointer rounded-[2px] border-2 border-ink px-3 font-tech text-sm font-bold shadow-print-sm',
        active ? 'bg-cobalt text-paper-50' : 'bg-paper-50 hover:bg-saffron',
        className
      )}
      {...props}
    />
  );
}

export const LABEL = 'block font-tech text-xs font-bold uppercase tracking-wider text-cobalt';
export const INPUT = 'min-h-11 w-full rounded-[2px] border-2 border-ink bg-paper-50 px-3 font-mono text-base text-ink';
