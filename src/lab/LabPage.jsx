import React, { Suspense, lazy, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { simQuery } from './sims/simInputs.js';

const TABS = [
  { id: 'code', label: 'Code', Panel: lazy(() => import('./CodeTab.jsx')) },
  { id: 'sims', label: 'Simulators', Panel: lazy(() => import('./sims/SimulatorsTab.jsx')) },
  { id: 'machines', label: '3D Machines', Panel: lazy(() => import('./machines/MachinesTab.jsx')) },
  { id: 'sql', label: 'SQL', Panel: lazy(() => import('./sql/SqlTab.jsx')) },
  { id: 'guides', label: 'Start a Project', Panel: lazy(() => import('./guides/GuidesTab.jsx')) },
  { id: 'exercises', label: 'Exercises', Panel: lazy(() => import('./ExercisesTab.jsx')) }
];

function initialTab() {
  const wanted = new URLSearchParams(window.location.search).get('tab');
  return TABS.some((t) => t.id === wanted) ? wanted : 'code';
}

export default function LabPage() {
  const [tabId, setTabId] = useState(initialTab);
  // Tabs stay mounted once opened so code and results survive switching.
  const [opened, setOpened] = useState(() => [tabId]);

  function select(id) {
    setTabId(id);
    setOpened((list) => (list.includes(id) ? list : [...list, id]));
    // The simulators tab keeps its simulator and inputs in the address, so the link stays shareable.
    // Other tabs keep the chosen simulator (?sim=) so coming back lands on the same one.
    // The 3D machine on screen (?machine=) is kept the same way.
    const current = new URLSearchParams(window.location.search);
    const sim = current.get('sim');
    const machine = current.get('machine');
    const extra = id === 'sims' ? simQuery() || (sim ? `sim=${encodeURIComponent(sim)}` : '') : sim ? `sim=${encodeURIComponent(sim)}` : '';
    window.history.replaceState(null, '', `/lab?tab=${id}${extra ? `&${extra}` : ''}${machine ? `&machine=${encodeURIComponent(machine)}` : ''}`);
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b-2 border-ink bg-paper-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl sm:text-4xl font-bold uppercase leading-none tracking-wide">CSE Lab</h1>
            <p className="font-tech text-xs font-semibold uppercase tracking-widest text-ink/70">
              Run, step through and simulate · P.A. College of Engineering
            </p>
          </div>
          <a href="/" className="inline-flex min-h-11 items-center gap-1.5 px-3 rounded-[2px] border-2 border-ink bg-paper shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider">
            <ArrowLeft className="w-3.5 h-3.5" /> Portal
          </a>
        </div>
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-3" aria-label="Lab sections">
          <div className="scroll-row flex overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => select(t.id)}
                aria-current={t.id === tabId ? 'page' : undefined}
                className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-2 border-ink px-4 font-tech text-xs font-bold uppercase tracking-wider -ml-[2px] first:ml-0 ${
                  t.id === tabId ? 'bg-cobalt text-paper-50' : 'bg-paper text-ink hover:bg-saffron'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      </header>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {TABS.filter((t) => opened.includes(t.id)).map((t) => (
          <div key={t.id} hidden={t.id !== tabId}>
            <Suspense fallback={<p className="font-tech font-bold uppercase">Loading...</p>}>
              <t.Panel />
            </Suspense>
          </div>
        ))}
      </main>
    </div>
  );
}
