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
      <div className="space-y-2">
        {groups.map((group) => (
          <div key={group} className="flex flex-wrap items-center gap-2">
            <span className="w-44 shrink-0 font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              {group}
            </span>
            {SIMS.filter((s) => s.group === group).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => choose(s.id)}
                aria-pressed={s.id === active.id}
                className={`px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                  s.id === active.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] hover:bg-[#F5B700]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm bg-[#F6F2EB] hover:bg-[#F5B700] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />} Copy exercise link
        </button>
        <span className="text-[11px] text-[#111111]/70">Opens this simulator with the inputs on screen.</span>
        {copied && (
          <p role="status" className="basis-full font-mono text-[11px] break-all">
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
