import clsx from 'clsx';

/** Pill filters in one row that scrolls sideways with no visible scrollbar. */
export default function FilterRow({ options, value, onChange, label, className }) {
  return (
    <div role="group" aria-label={label} className={clsx('scroll-row -mx-1 flex gap-2 px-1 py-1', className)}>
      {options.map((opt) => {
        const o = typeof opt === 'string' ? { value: opt, label: opt } : opt;
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={clsx(
              'min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-[2px] border-2 border-ink px-3 font-tech text-xs font-bold uppercase tracking-wider',
              active ? 'bg-ink text-paper-50' : 'bg-paper-200 text-ink hover:bg-paper-50'
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
