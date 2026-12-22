import React, { useMemo, useState } from 'react';
import { Briefcase, GraduationCap } from 'lucide-react';
import { useDepartmentData } from '../../context/DepartmentContextCore';
import { PLACEMENT_KINDS } from '../../../shared/nba.js';
import { formatLpa, placementTotals, recordsForYear, yearsWithRecords } from '../../faculty/nba/placementsUtils';

function Stat({ value, label }) {
  return (
    <div className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] px-4 py-3 min-w-0">
      <div className="font-heading text-5xl sm:text-6xl font-bold leading-[0.88] text-[#102D69]">{value}</div>
      <div className="font-tech text-xs font-bold uppercase tracking-widest text-[#111111]/75 mt-1">{label}</div>
    </div>
  );
}

// Counts only: offers per company and higher-studies admissions. No student names, by design.
export default function PlacementsSection() {
  const { placements } = useDepartmentData();
  const years = useMemo(() => yearsWithRecords(placements), [placements]);
  const [picked, setPicked] = useState('');
  const year = years.includes(picked) ? picked : years[0];
  const rows = useMemo(() => (year ? recordsForYear(placements, year) : []), [placements, year]);
  const totals = useMemo(() => (year ? placementTotals(placements, year) : null), [placements, year]);

  if (!year) return null;

  const recruiters = rows.filter((r) => r.kind !== 'higher-studies');
  const studies = rows.filter((r) => r.kind === 'higher-studies');

  return (
    <section id="placements-section" className="py-12 sm:py-16 border-t-2 border-[#111111] bg-[#E6DED4]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
              <Briefcase className="w-4 h-4" />
              CAREERS AFTER CSE
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
              PLACEMENTS &amp; HIGHER STUDIES
            </h2>
            <p className="font-sans text-xs sm:text-sm text-[#111111]/70 max-w-xl mt-2 font-medium">
              Offers, internships and higher-studies admissions recorded by the department for each academic year.
            </p>
          </div>
          {years.length > 1 && (
            <div role="group" aria-label="Academic year" className="flex flex-wrap gap-2">
              {years.map((option) => {
                const selected = option === year;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setPicked(option)}
                    className={`btn-print px-3 py-1.5 border-2 border-[#111111] rounded-[2px] font-mono text-xs font-bold cursor-pointer ${selected ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] text-[#111111]'}`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8" aria-label={`Totals for ${year}`}>
          <Stat value={totals.offers} label="Placement offers" />
          <Stat value={totals.companies} label="Companies" />
          <Stat value={totals.internships} label="Internships" />
          <Stat value={totals.higherStudies} label="Higher studies" />
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {recruiters.length > 0 && (
            <div className={`bg-[#F6F2EB] border-2 border-[#111111] shadow-print rounded-[2px] p-5 min-w-0 ${studies.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
              <h3 className="font-tech text-sm font-bold uppercase tracking-wider pb-2 mb-3 border-b-2 border-[#111111]">
                Recruiters · <span className="font-mono">{year}</span>
              </h3>
              <ul className="divide-y-2 divide-[#111111]/15">
                {recruiters.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 min-w-0">
                    <div className="min-w-0 flex items-baseline gap-2">
                      <span className="font-semibold text-sm text-[#111111] break-words">{r.company}</span>
                      {r.kind === 'internship' && (
                        <span className="font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
                          {PLACEMENT_KINDS.internship}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-3 font-mono text-xs font-bold text-[#102D69] shrink-0">
                      <span>{r.offers} {r.offers === 1 ? 'offer' : 'offers'}</span>
                      {formatLpa(r.ctcLpa) && <span className="text-[#111111]/75">{formatLpa(r.ctcLpa)}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {studies.length > 0 && (
            <div className={`bg-[#F6F2EB] border-2 border-[#111111] shadow-print rounded-[2px] p-5 min-w-0 ${recruiters.length > 0 ? '' : 'lg:col-span-3'}`}>
              <h3 className="font-tech text-sm font-bold uppercase tracking-wider pb-2 mb-3 border-b-2 border-[#111111] flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4" />
                Higher studies · <span className="font-mono">{year}</span>
              </h3>
              <ul className="divide-y-2 divide-[#111111]/15">
                {studies.map((r) => (
                  <li key={r.id} className="flex items-baseline justify-between gap-4 py-2 min-w-0">
                    <span className="text-sm text-[#111111] break-words min-w-0">{r.company}</span>
                    <span className="font-mono text-xs font-bold text-[#102D69] shrink-0">{r.offers}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
