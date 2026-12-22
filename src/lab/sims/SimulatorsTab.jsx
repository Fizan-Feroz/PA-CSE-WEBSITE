import React, { Suspense, lazy, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Link2 } from 'lucide-react';
import { LAB_SIMS } from '../../../shared/labSims.js';
import { clearInputs, exerciseLink, setActiveSim } from './simInputs.js';

// Registry: add a simulator by adding its id, group and label to shared/labSims.js and one line here.
// Views are lazy so a student only downloads the simulator they open.
const VIEWS = {
  ds: lazy(() => import('./DataStructSim.jsx')),
  os: lazy(() => import('./OsSim.jsx')),
  os2: lazy(() => import('./Os2Sim.jsx')),
  logic: lazy(() => import('./LogicSim.jsx')),
  sorting: lazy(() => import('./SortSim.jsx')),
  graphs: lazy(() => import('./GraphSim.jsx')),
  algo2: lazy(() => import('./Algo2Sim.jsx')),
  automata: lazy(() => import('./AutomataSim.jsx')),
  automata2: lazy(() => import('./Automata2Sim.jsx')),
  networks: lazy(() => import('./NetSim.jsx')),
  net2: lazy(() => import('./Net2Sim.jsx')),
  comporg: lazy(() => import('./CompOrgSim.jsx')),
  dbms: lazy(() => import('./DbmsTheorySim.jsx')),
  crypto: lazy(() => import('./CryptoSim.jsx')),
  ml: lazy(() => import('./MlSim.jsx')),
  parallel: lazy(() => import('./ParallelSim.jsx')),
  discrete: lazy(() => import('./DiscreteSim.jsx'))
};

const SIMS = LAB_SIMS.filter((s) => VIEWS[s.id]).map((s) => ({ ...s, View: VIEWS[s.id] }));

// The address that opens one simulator with no inputs set (the same form the tab writes itself).
const simHref = (id) => `/lab?tab=sims&sim=${encodeURIComponent(id)}`;

const initialId = () => {
  if (typeof window === 'undefined') return SIMS[0].id;
  const id = new URLSearchParams(window.location.search).get('sim');
  return SIMS.some((s) => s.id === id) ? id : SIMS[0].id;
};

// A dropdown in the portal's own style (the browser's list is blue and cannot be themed). Phones use the
// native <select> instead. Keys: arrows move, Enter or Space picks, Escape closes.
function SimMenu({ value, options, onChange, labelledBy }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const root = useRef(null);
  const listId = useId();
  const selected = options.findIndex((o) => o.id === value);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (root.current && !root.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const show = () => {
    setHi(Math.max(selected, 0));
    setOpen(true);
  };
  const pickAt = (i) => {
    setOpen(false);
    if (options[i] && options[i].id !== value) onChange(options[i].id);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) show();
      else setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (open) pickAt(hi);
      else show();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={root} className="relative w-full">
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelledBy}
        aria-activedescendant={open ? `${listId}-${hi}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-[2px] border-2 border-ink bg-paper px-3 text-left font-tech text-sm font-bold uppercase tracking-wide text-ink shadow-print-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
      >
        <span className="truncate">{options[selected]?.label}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-labelledby={labelledBy}
          className="absolute left-0 top-full z-30 mt-1 max-h-72 w-full min-w-max overflow-y-auto border-2 border-ink bg-paper-50 shadow-print"
        >
          {options.map((o, i) => (
            <li
              key={o.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === selected}
              onPointerEnter={() => setHi(i)}
              onClick={() => pickAt(i)}
              className={`cursor-pointer border-l-4 px-3 py-2 font-tech text-sm font-bold uppercase tracking-wide ${
                i === selected ? 'border-cobalt bg-cobalt text-paper-50' : i === hi ? 'border-saffron bg-saffron/40 text-ink' : 'border-transparent text-ink'
              }`}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SimulatorsTab() {
  const [simId, setSimId] = useState(initialId);
  const active = SIMS.find((s) => s.id === simId) || SIMS[0];
  const groups = [...new Set(SIMS.map((s) => s.group))];
  const [copied, setCopied] = useState('');

  useEffect(() => {
    setActiveSim(active.id);
  }, [active.id]);

  const choose = (id) => {
    setSimId(id);
    setCopied('');
    const url = clearInputs(new URL(window.location.href));
    url.searchParams.set('sim', id);
    window.history.replaceState(null, '', url);
  };

  // Each simulator is a real link (copy it, open it in a new tab). A plain click switches in place.
  const pick = (event, id) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    choose(id);
  };

  async function copyLink() {
    const link = exerciseLink();
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      ok = false;
    }
    setCopied(ok ? 'Link copied. Paste it into Lab exercises on the Faculty Desk.' : link);
  }

  const inGroup = SIMS.filter((s) => s.group === active.group);

  // Choosing a subject opens its first simulator; the menu then picks among that subject's simulators.
  const chooseGroup = (group) => {
    if (group !== active.group) choose(SIMS.find((s) => s.group === group).id);
  };

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Subjects" className="scroll-row flex gap-2 overflow-x-auto py-1 lg:flex-wrap lg:overflow-visible">
        {groups.map((group) => (
          <button
            key={group}
            type="button"
            aria-pressed={group === active.group}
            onClick={() => chooseGroup(group)}
            className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-[2px] border-2 border-ink px-3 font-tech text-xs font-bold uppercase tracking-wider ${
              group === active.group ? 'bg-cobalt text-paper-50' : 'bg-paper-50 text-ink hover:bg-saffron'
            }`}
          >
            {group}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="w-full sm:w-96">
          <span id="sim-menu-label" className="mb-1 block font-tech text-[11px] font-bold uppercase tracking-widest text-cobalt">
            {active.group} · simulator
          </span>
          <select
            aria-labelledby="sim-menu-label"
            value={active.id}
            onChange={(e) => choose(e.target.value)}
            className="min-h-11 w-full rounded-[2px] border-2 border-ink bg-paper px-3 font-tech text-sm font-bold uppercase text-ink shadow-print-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt md:hidden"
          >
            {inGroup.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <div className="hidden md:block">
            <SimMenu value={active.id} options={inGroup} onChange={choose} labelledBy="sim-menu-label" />
          </div>
        </div>
        <a
          href={simHref(active.id)}
          onClick={(e) => pick(e, active.id)}
          className="inline-flex min-h-11 items-center font-tech text-xs font-bold uppercase tracking-wider text-cobalt underline underline-offset-2"
        >
          Direct link
        </a>
        <button
          type="button"
          onClick={copyLink}
          title="Opens this simulator with the inputs on screen."
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[2px] border-2 border-ink bg-paper-50 px-3 font-tech text-xs font-bold uppercase tracking-wider shadow-print-sm hover:bg-saffron"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />} Copy exercise link
        </button>
        {copied && (
          <p role="status" className="basis-full break-all font-mono text-xs">
            {copied}
          </p>
        )}
      </div>
      <section className="min-w-0" aria-label={active.label}>
        <Suspense fallback={<p className="font-tech text-xs uppercase tracking-wider">Loading simulator…</p>}>
          <active.View />
        </Suspense>
      </section>
    </div>
  );
}
