import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Modal dialog: traps Tab, closes on Escape or backdrop click, returns focus to the opener. */
export default function Dialog({ open, onClose, title, children, className }) {
  const panelRef = useRef(null);
  const titleId = useId();
  // Kept in a ref so a new onClose on re-render does not move focus.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const panel = panelRef.current;
    const items = () => [...panel.querySelectorAll(FOCUSABLE)];
    (items()[0] || panel).focus();

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const list = items();
        if (!list.length) {
          e.preventDefault();
          return;
        }
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open]);

  if (!open) return null;
  // On <body>, because a transformed parent (the sticky header) would trap a fixed box inside itself.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={clsx(
          'max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[2px] border-2 border-ink bg-paper-50 p-5 text-ink shadow-print',
          className
        )}
      >
        {title && (
          <h2 id={titleId} className="mb-3 font-heading text-3xl font-bold uppercase leading-none">
            {title}
          </h2>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
