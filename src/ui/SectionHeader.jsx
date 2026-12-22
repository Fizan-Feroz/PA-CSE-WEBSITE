import clsx from 'clsx';

/** Section title block: small tech eyebrow, Teko heading, optional lede and actions. */
export default function SectionHeader({ eyebrow, title, children, actions, as: Heading = 'h2', className, id }) {
  return (
    <header className={clsx('mb-6 flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <span className="block font-tech text-xs font-bold uppercase tracking-widest text-cobalt">{eyebrow}</span>
        )}
        <Heading id={id} className="font-heading text-4xl font-bold uppercase leading-none tracking-tight text-ink sm:text-5xl">
          {title}
        </Heading>
        {children && <p className="mt-2 max-w-2xl font-sans text-sm text-ink/75">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
