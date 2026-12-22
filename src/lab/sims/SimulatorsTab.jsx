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

  return (
    <div className="space-y-4">
      {/* Phone: one grouped menu instead of a long wall of buttons */}
      <div className="md:hidden">
        <label htmlFor="sim-select" className="mb-1 block font-tech text-xs font-bold uppercase tracking-wider text-cobalt">
          Simulator
        </label>
        <select
          id="sim-select"
          value={active.id}
          onChange={(e) => choose(e.target.value)}
          className="min-h-11 w-full rounded-[2px] border-2 border-ink bg-paper-50 px-3 font-tech text-sm font-bold uppercase text-ink shadow-print-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
        >
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {SIMS.filter((s) => s.group === group).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <a
          href={simHref(active.id)}
          onClick={(e) => pick(e, active.id)}
          className="mt-2 inline-flex min-h-11 items-center font-tech text-xs font-bold uppercase tracking-wider text-cobalt underline underline-offset-2"
        >
          Direct link to this simulator
        </a>
      </div>
      <div className="hidden space-y-2 md:block">
        {groups.map((group) => (
          <div key={group} className="grid grid-cols-[11rem_1fr] items-center gap-2">
            <span className="font-tech text-xs font-bold uppercase tracking-wider text-cobalt">{group}</span>
            <div className="flex flex-wrap items-center gap-2">
              {SIMS.filter((s) => s.group === group).map((s) => (
                <a
                  key={s.id}
                  href={simHref(s.id)}
                  onClick={(e) => pick(e, s.id)}
                  aria-current={s.id === active.id ? 'true' : undefined}
                  title={`Direct link: ${simHref(s.id)}`}
                  className={`inline-flex min-h-9 items-center px-3 rounded-[2px] border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                    s.id === active.id ? 'bg-cobalt text-paper-50' : 'bg-paper-50 hover:bg-saffron'
                  }`}
                >
                  {s.label}
                </a>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-[2px] border-2 border-ink shadow-print-sm bg-paper-50 hover:bg-saffron font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />} Copy exercise link
        </button>
        <span className="text-xs text-ink/70">Opens this simulator with the inputs on screen.</span>
        {copied && (
          <p role="status" className="basis-full font-mono text-xs break-all">
            {copied}
          </p>
        )}
      </div>
      <Suspense fallback={<p className="font-tech text-xs uppercase tracking-wider">Loading simulator…</p>}>
        <active.View />
      </Suspense>
    </div>
  );
}
