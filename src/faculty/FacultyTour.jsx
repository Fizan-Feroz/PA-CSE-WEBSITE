import React, { useEffect, useId, useState } from 'react';

const BUTTON_CLASS =
  'btn-print inline-flex items-center px-3 py-1.5 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

// A bottom card rather than a spotlight, so it needs no layout measuring. It is not
// modal: the section behind it stays usable. Escape or Skip closes it.
// `steps` comes from buildTourSteps (tourUtils.js); `onNavigate` and `onClose` must be stable.
export default function FacultyTour({ steps, onNavigate, onClose }) {
  const [index, setIndex] = useState(0);
  const titleId = useId();
  const step = steps[index];
  const isLast = index === steps.length - 1;

  // Open the section the current step describes, so the user sees what it is talking about.
  useEffect(() => {
    if (step.section) onNavigate(step.section);
  }, [step.section, onNavigate]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 space-y-3"
    >
      <p className="font-tech text-[11px] font-bold uppercase tracking-widest text-[#102D69]">
        Quick tour · {index + 1} of {steps.length}
      </p>
      <div aria-live="polite" className="space-y-1.5 min-w-0">
        <h2 id={titleId} className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none break-words">
          {step.title}
        </h2>
        <p className="text-sm leading-relaxed text-[#111111]/85 break-words">{step.body}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 font-tech text-xs font-bold uppercase tracking-wider">
        <button type="button" onClick={onClose} className="text-[#111111]/70 underline underline-offset-2 cursor-pointer">
          Skip tour
        </button>
        <div className="flex items-center gap-2">
          {index > 0 && (
            <button type="button" onClick={() => setIndex(index - 1)} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => (isLast ? onClose() : setIndex(index + 1))}
            className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
          >
            {isLast ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
