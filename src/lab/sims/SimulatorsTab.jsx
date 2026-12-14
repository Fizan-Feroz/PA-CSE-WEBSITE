import React, { useState } from 'react';
import OsSim from './OsSim.jsx';
import SortSim from './SortSim.jsx';
import GraphSim from './GraphSim.jsx';
import AutomataSim from './AutomataSim.jsx';
import NetSim from './NetSim.jsx';

const SIMS = [
  { id: 'os', label: 'CPU & Paging', View: OsSim },
  { id: 'sorting', label: 'Sorting & Search', View: SortSim },
  { id: 'graphs', label: 'Graphs', View: GraphSim },
  { id: 'automata', label: 'DFA / NFA', View: AutomataSim },
  { id: 'networks', label: 'Networking', View: NetSim }
];

export default function SimulatorsTab() {
  const [simId, setSimId] = useState(SIMS[0].id);
  const active = SIMS.find((s) => s.id === simId) || SIMS[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {SIMS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSimId(s.id)}
            aria-pressed={s.id === active.id}
            className={`px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
              s.id === active.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] hover:bg-[#F5B700]'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <active.View />
    </div>
  );
}
