import clsx from 'clsx';

const VARIANTS = {
  primary: 'bg-cobalt text-paper-50 hover:bg-cobalt-light',
  accent: 'bg-saffron text-ink hover:bg-saffron-dark',
  neutral: 'bg-paper-50 text-ink hover:bg-paper-200',
  danger: 'bg-danger text-paper-50 hover:opacity-90',
};
const SIZES = {
  sm: 'min-h-9 px-3 text-xs',
  md: 'min-h-11 px-4 text-sm',
};

/** Print-brutalist key button: 2px ink border, hard shadow, 44px tall on phones. */
export default function Button({ variant = 'neutral', size = 'md', className, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={clsx(
        'btn-print inline-flex items-center justify-center gap-2 rounded-[2px] font-tech font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    />
  );
}
