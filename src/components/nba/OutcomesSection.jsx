import React, { useMemo } from 'react';
import { useDepartmentData } from '../../context/DepartmentContextCore';
import { OUTCOME_LISTS, hasOutcomes, normalizeOutcomes } from '../../../shared/nbaRecords.js';

function OutcomeBlock({ label, short, items }) {
  return (
    <div className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm p-5 sm:p-6 rounded-[2px] min-w-0">
      <span className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69] block mb-1">
        {short} · {items.length}
      </span>
      <h3 className="font-heading text-2xl sm:text-3xl font-bold uppercase text-[#111111] mb-3 leading-none">{label}</h3>
      <ol className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="p-3 bg-[#F6F2EB] border border-[#111111] rounded-[2px] flex gap-2.5 items-start min-w-0">
            <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-[2px] bg-[#102D69] text-[#F6F2EB] shrink-0 min-w-[2.75rem] text-center">
              {item.id}
            </span>
            <p className="font-sans text-xs sm:text-sm text-[#111111]/85 font-medium leading-relaxed break-words min-w-0">{item.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

// PEOs, POs and PSOs under the Vision & Mission plaque. Nothing renders until the HOD publishes some.
export default function OutcomesSection() {
  const { outcomes } = useDepartmentData();
  const lists = useMemo(() => normalizeOutcomes(outcomes), [outcomes]);
  if (!hasOutcomes(lists)) return null;

  const block = (key) => {
    const meta = OUTCOME_LISTS.find((list) => list.key === key);
    return lists[key].length > 0 ? <OutcomeBlock key={key} label={meta.label} short={meta.short} items={lists[key]} /> : null;
  };
  const side = lists.peos.length > 0 || lists.psos.length > 0;
  const hasPos = lists.pos.length > 0;

  return (
    <section id="outcomes-section" aria-labelledby="outcomes-heading" className="scroll-mt-16 py-8 bg-[#F6F2EB] border-b-2 border-[#111111]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-5">
          <span className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69] block">
            NBA · PEO · PO · PSO
          </span>
          <h2 id="outcomes-heading" className="font-heading text-3xl sm:text-4xl font-bold uppercase text-[#111111] leading-none mt-1">
            Programme Objectives &amp; Outcomes
          </h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {side && (
            <div className={`space-y-6 min-w-0 ${hasPos ? 'lg:col-span-5' : 'lg:col-span-12'}`}>
              {block('peos')}
              {block('psos')}
            </div>
          )}
          {hasPos && <div className={`min-w-0 ${side ? 'lg:col-span-7' : 'lg:col-span-12'}`}>{block('pos')}</div>}
        </div>
      </div>
    </section>
  );
}
