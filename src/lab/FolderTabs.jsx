import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';

const TAB = 'inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-t-[2px] border-2 border-ink px-5 font-tech text-sm font-bold uppercase tracking-wide transition-colors disabled:cursor-default';
const OPEN = 'min-h-12 border-b-paper-50 bg-paper-50 text-ink';
const CLOSED = 'min-h-11 bg-paper-200 text-ink/75 hover:bg-saffron hover:text-ink disabled:hover:bg-paper-200';

// Folder tabs on top of a `.lab-desk` sheet: the open tab joins the sheet below it.
// Items with an `href` are real links; a plain click still switches in place.
export default function FolderTabs({ label, items, active, onPick, disabled = false, className, children }) {
  const row = useRef(null);

  // On a phone the row scrolls sideways: keep the open tab in sight.
  useEffect(() => {
    const box = row.current;
    const tab = box?.querySelector('[data-open]');
    if (tab) box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2;
  }, [active, label]);

  const follow = (event, id) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onPick(id);
  };

  return (
    <div className={clsx('relative z-10 -mb-[2px] flex items-end gap-3', className)}>
      <div ref={row} role="group" aria-label={label} className="scroll-row relative flex min-w-0 flex-1 items-end gap-1.5">
        {items.map((item) => {
          const open = item.id === active;
          const shared = { 'data-open': open || undefined, className: clsx(TAB, open ? OPEN : CLOSED) };
          return item.href ? (
            <a
              key={item.id}
              {...shared}
              href={item.href}
              title={`Direct link: ${item.href}`}
              aria-current={open ? 'true' : undefined}
              onClick={(e) => follow(e, item.id)}
            >
              {item.label}
            </a>
          ) : (
            <button key={item.id} {...shared} type="button" aria-pressed={open} disabled={disabled} onClick={() => onPick(item.id)}>
              {item.label}
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}
