import clsx from 'clsx';

const TONES = {
  neutral: 'bg-paper-200 text-ink',
  cobalt: 'bg-cobalt text-paper-50',
  saffron: 'bg-saffron text-ink',
  danger: 'bg-danger-bg text-danger',
  success: 'bg-success-bg-strong text-success',
  warning: 'bg-warning-bg text-warning',
};

/** Small uppercase label; text stays at 12px or larger. */
export default function Badge({ tone = 'neutral', className, ...props }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-[2px] border border-ink px-1.5 py-0.5 font-tech text-xs font-bold uppercase tracking-wider',
        TONES[tone],
        className
      )}
      {...props}
    />
  );
}
