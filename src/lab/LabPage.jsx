import React, { Suspense, lazy, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { simQuery } from './sims/simInputs.js';

const TABS = [
  { id: 'code', label: 'Code', Panel: lazy(() => import('./CodeTab.jsx')) },
  { id: 'sims', label: 'Simulators', Panel: lazy(() => import('./sims/SimulatorsTab.jsx')) },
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
    const extra = id === 'sims' ? simQuery() : '';
    window.history.replaceState(null, '', `/lab?tab=${id}${extra ? `&${extra}` : ''}`);
  }

  return (
    <div className="min-h-screen bg-[#E6DED4] text-[#111111]">
      <header className="border-b-2 border-[#111111] bg-[#F6F2EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl sm:text-4xl font-bold uppercase leading-none tracking-wide">CSE Lab</h1>
            <p className="font-tech text-[11px] font-semibold uppercase tracking-widest text-[#111111]/70">
              Run, step through and simulate · P.A. College of Engineering
            </p>
          </div>
          <a href="/" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider">
            <ArrowLeft className="w-3.5 h-3.5" /> Portal
          </a>
        </div>
        <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap gap-2 pb-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => select(t.id)}
              aria-current={t.id === tabId ? 'page' : undefined}
              className={`px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                t.id === tabId ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'
              }`}
            >
              {t.label}
            </button>
          ))}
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
