import { cloneElement, isValidElement, useId } from 'react';
import clsx from 'clsx';

export const inputClass =
  'w-full min-h-11 rounded-[2px] border-2 border-ink bg-paper-50 px-3 py-2 font-sans text-sm text-ink placeholder:text-ink/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt';

/**
 * Label + control + hint + error. Pass a single control as children
 * (input, select, textarea); it gets the id and aria wiring. With no
 * children a text input is rendered from the other props.
 */
export default function Field({ label, hint, error, children, className, ...inputProps }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const wiring = { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined };
  const control = isValidElement(children)
    ? cloneElement(children, { ...wiring, className: clsx(children.props.className) })
    : <input className={inputClass} {...wiring} {...inputProps} />;

  return (
    <div className={clsx('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="font-tech text-xs font-bold uppercase tracking-wider text-ink">
        {label}
      </label>
      {control}
      {hint && <p id={hintId} className="text-xs text-ink/70">{hint}</p>}
      {error && <p id={errorId} role="alert" className="text-xs font-semibold text-danger">{error}</p>}
    </div>
  );
}
