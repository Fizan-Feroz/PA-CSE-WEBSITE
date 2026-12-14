import React, { useEffect, useId, useRef, useState } from 'react';

// Each target is the visible element carrying data-tour="<id>".
const STEPS = [
  {
    target: 'courses',
    title: 'Your courses',
    body: 'These courses are picked from your USN. Click one to ask the AI tutor about it.'
  },
  {
    target: 'materials',
    title: 'Course materials',
    body: 'Notes and study packs for every semester are here.'
  },
  {
    target: 'tutor',
    title: 'AI tutor',
    body: 'Ask doubts about your subjects, or ask for a 5 or 10 mark exam answer.'
  },
  {
    target: 'search',
    title: 'Search everything',
    body: 'Find courses, faculty and labs. On a keyboard, press Ctrl+K.'
  },
  {
    target: 'lab',
    title: 'CSE Lab',
    body: 'Run code, try the simulators and practise SQL in your browser.'
  },
  {
    target: 'account',
    title: 'Your USN',
    body: 'Open this to change your semester or sign out.'
  }
];

const PADDING = 6;

function findTarget(id) {
  const matches = document.querySelectorAll(`[data-tour="${id}"]`);
  return [...matches].find((el) => el.getClientRects().length > 0) || null;
}

export default function OnboardingTour({ onClose }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState(null);
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const titleId = useId();
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  // Scroll the step's target into view and keep the highlight on it.
  useEffect(() => {
    const target = findTarget(step.target);
    const measure = () => {
      if (!target) {
        setBox(null);
        return;
      }
      const r = target.getBoundingClientRect();
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
    };

    if (target && !target.closest('header')) {
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    measure();
    nextRef.current?.focus({ preventScroll: true });

    // Sections above can still be loading and push the target around.
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [step]);

  useEffect(() => {
    // Capture phase, so page shortcuts do not open things under the tour.
    const onKey = (event) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'Tab') {
        const buttons = [...cardRef.current.querySelectorAll('button')];
        const at = buttons.indexOf(document.activeElement);
        const next = (at + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next].focus();
      } else if (!(event.key === '/' || ((event.ctrlKey || event.metaKey) && event.key === 'k'))) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // Keep the card on the opposite half of the screen from the target.
  const cardAtTop = box !== null && box.top + box.height / 2 > window.innerHeight / 2;

  return (
    <div className="fixed inset-0 z-[60]">
      {box ? (
        <div
          aria-hidden="true"
          className="absolute rounded-[2px] border-4 border-[#F5B700] shadow-[0_0_0_9999px_rgba(17,17,17,0.72)]"
          style={{
            top: box.top - PADDING,
            left: box.left - PADDING,
            width: box.width + PADDING * 2,
            height: box.height + PADDING * 2
          }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-[#111111]/75" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`absolute left-1/2 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] p-4 shadow-print ${
          cardAtTop ? 'top-4' : 'bottom-4'
        }`}
      >
        <p className="font-tech text-[11px] font-bold uppercase tracking-widest text-[#102D69]">
          Quick tour · {index + 1} of {STEPS.length}
        </p>
        <div aria-live="polite">
          <h2 id={titleId} className="mt-1 font-heading text-3xl font-bold uppercase leading-none text-[#111111]">
            {step.title}
          </h2>
          <p className="mt-2 font-sans text-sm leading-relaxed text-[#111111]/85">{step.body}</p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 font-tech text-xs font-bold uppercase tracking-wider">
          <button type="button" onClick={onClose} className="text-[#111111]/70 underline underline-offset-2 cursor-pointer">
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex(index - 1)}
                className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-1.5 text-[#111111] hover:bg-[#DCD2C6] cursor-pointer"
              >
                Back
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              onClick={() => (isLast ? onClose() : setIndex(index + 1))}
              className="rounded-[2px] border-2 border-[#111111] bg-[#102D69] px-4 py-1.5 text-[#F6F2EB] shadow-print-sm hover:bg-[#163A96] cursor-pointer"
            >
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
