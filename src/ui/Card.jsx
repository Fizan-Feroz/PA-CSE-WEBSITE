import clsx from 'clsx';

/** Cardstock panel: ink border, hard shadow. `as` picks the element. */
export default function Card({ as: Tag = 'div', flat = false, className, ...props }) {
  return (
    <Tag
      className={clsx('bg-paper-50 text-ink border-2 border-ink rounded-[2px] p-4', !flat && 'shadow-print-sm', className)}
      {...props}
    />
  );
}
