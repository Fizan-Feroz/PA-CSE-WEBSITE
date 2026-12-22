import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Check, Link2 } from 'lucide-react';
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
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 border-2 border-ink bg-paper-50 p-3 shadow-print-sm">
        <div className="min-w-0 flex-1 basis-64">
          <label htmlFor="sim-select" className="mb-1 block font-tech text-[11px] font-bold uppercase tracking-widest text-cobalt">
            {active.group} · simulator
          </label>
          <select
            id="sim-select"
            value={active.id}
            onChange={(e) => choose(e.target.value)}
            className="min-h-11 w-full rounded-[2px] border-2 border-ink bg-paper px-3 font-tech text-sm font-bold uppercase text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            {inGroup.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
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
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[2px] border-2 border-ink bg-paper px-3 font-tech text-xs font-bold uppercase tracking-wider shadow-print-sm hover:bg-saffron"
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
