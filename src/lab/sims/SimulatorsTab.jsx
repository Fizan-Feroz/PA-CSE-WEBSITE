import React, { Suspense, lazy, useState } from 'react';

// Registry: add a simulator by adding one line. `group` is the subject heading in the menu.
// Views are lazy so a student only downloads the simulator they open.
const SIMS = [
  { id: 'ds', group: 'Data Structures', label: 'Data Structures', View: lazy(() => import('./DataStructSim.jsx')) },
  { id: 'os', group: 'Operating Systems', label: 'CPU & Paging', View: lazy(() => import('./OsSim.jsx')) },
  { id: 'os2', group: 'Operating Systems', label: 'Deadlock, Memory & Disk', View: lazy(() => import('./Os2Sim.jsx')) },
  { id: 'logic', group: 'Digital Logic', label: 'K-Map & Flip-flops', View: lazy(() => import('./LogicSim.jsx')) },
  { id: 'sorting', group: 'Algorithms', label: 'Sorting & Search', View: lazy(() => import('./SortSim.jsx')) },
  { id: 'graphs', group: 'Algorithms', label: 'Graphs', View: lazy(() => import('./GraphSim.jsx')) },
  { id: 'automata', group: 'Theory of Computation', label: 'DFA / NFA', View: lazy(() => import('./AutomataSim.jsx')) },
  { id: 'networks', group: 'Computer Networks', label: 'Networking', View: lazy(() => import('./NetSim.jsx')) }
];

const initialId = () => {
  if (typeof window === 'undefined') return SIMS[0].id;
  const id = new URLSearchParams(window.location.search).get('sim');
  return SIMS.some((s) => s.id === id) ? id : SIMS[0].id;
};

export default function SimulatorsTab() {
  const [simId, setSimId] = useState(initialId);
  const active = SIMS.find((s) => s.id === simId) || SIMS[0];
  const groups = [...new Set(SIMS.map((s) => s.group))];

  const choose = (id) => {
    setSimId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('sim', id);
    window.history.replaceState(null, '', url);
  };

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
      <Suspense fallback={<p className="font-tech text-xs uppercase tracking-wider">Loading simulator…</p>}>
        <active.View />
      </Suspense>
    </div>
  );
}
