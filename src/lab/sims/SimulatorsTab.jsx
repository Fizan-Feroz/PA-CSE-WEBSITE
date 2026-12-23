import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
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

  // On a phone both rows scroll sideways: keep the chosen subject and simulator in sight.
  const subjects = useRef(null);
  const tabs = useRef(null);
  useEffect(() => {
    for (const row of [subjects.current, tabs.current]) {
      const chosen = row?.querySelector('[aria-pressed="true"], [aria-current]');
      if (!chosen) continue;
      const offset = chosen.getBoundingClientRect().left - row.getBoundingClientRect().left;
      row.scrollLeft += offset - (row.clientWidth - chosen.clientWidth) / 2;
    }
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
    <div>
      <div
        ref={subjects}
        role="group"
        aria-label="Subjects"
        className="scroll-row lab-index flex border-2 border-ink bg-paper-50 lg:grid lg:grid-cols-6"
      >
        {groups.map((group) => (
          <button
            key={group}
            type="button"
            aria-pressed={group === active.group}
            onClick={() => chooseGroup(group)}
            className={`min-h-12 shrink-0 cursor-pointer whitespace-nowrap px-4 text-left font-tech text-sm font-bold uppercase tracking-wide transition-colors ${
              group === active.group ? 'bg-cobalt text-paper-50' : 'text-ink/75 hover:bg-paper-200 hover:text-ink'
            }`}
          >
            {group}
          </button>
        ))}
      </div>

      {/* Folder tabs: the open simulator's tab joins the sheet below it */}
      <div className="relative z-10 -mb-[2px] mt-8 flex items-end gap-3">
        <div ref={tabs} role="group" aria-label={`${active.group} simulators`} className="scroll-row flex min-w-0 flex-1 items-end gap-1.5">
          {inGroup.map((s) => (
            <a
              key={s.id}
              href={simHref(s.id)}
              onClick={(e) => pick(e, s.id)}
              aria-current={s.id === active.id ? 'true' : undefined}
              title={`Direct link: ${simHref(s.id)}`}
              className={`inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-t-[2px] border-2 border-ink px-5 font-tech text-sm font-bold uppercase tracking-wide transition-colors ${
                s.id === active.id
                  ? 'min-h-12 border-b-paper-50 bg-paper-50 text-ink'
                  : 'min-h-11 bg-paper-200 text-ink/75 hover:bg-saffron hover:text-ink'
              }`}
            >
              {s.label}
            </a>
          ))}
        </div>
        <button
          type="button"
          onClick={copyLink}
          title="Copies a link that opens this simulator with the inputs on screen."
          className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 font-tech text-sm font-bold uppercase tracking-wide text-cobalt underline-offset-4 hover:underline"
        >
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
          <span className="sr-only sm:not-sr-only">Copy exercise link</span>
        </button>
      </div>
      <section className="lab-desk" aria-label={active.label}>
        {copied && (
          <p role="status" className="mb-4 break-all bg-paper-200 px-3 py-2 text-sm">
            {copied}
          </p>
        )}
        <Suspense fallback={<p className="py-10 text-sm text-ink/75">Loading simulator…</p>}>
          <active.View />
        </Suspense>
      </section>
    </div>
  );
}
