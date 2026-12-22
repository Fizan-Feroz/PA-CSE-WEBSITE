import React, { useMemo, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useDepartmentData } from '../../context/DepartmentContextCore';
import { STUDENT_NAMES_APPROVED } from '../../../shared/nba.js';
import {
  categoryCounts,
  categoryLabel,
  filterAchievements,
  groupByAcademicYear,
  ownerLabel,
  publicPeople
} from '../../../shared/nbaRecords.js';

const PILL_CLASS =
  'font-tech text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-[2px] border-2 border-[#111111] cursor-pointer transition-transform hover:-translate-x-px hover:-translate-y-px';

function formatDay(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return String(iso || '');
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function AchievementCard({ record }) {
  const people = publicPeople(record, STUDENT_NAMES_APPROVED);
  return (
    <li className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-4 flex flex-col min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b-2 border-[#111111]">
        <span className="font-tech text-xs font-bold uppercase px-2 py-0.5 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111] truncate">
          {categoryLabel(record.category)}
        </span>
        <span className="font-mono text-xs font-bold text-[#102D69] shrink-0">{formatDay(record.date)}</span>
      </div>
      <h4 className="font-tech text-base font-bold uppercase text-[#111111] leading-snug break-words">{record.title}</h4>
      {record.description && (
        <p className="font-sans text-xs text-[#111111]/80 leading-relaxed mt-1.5 font-medium break-words">{record.description}</p>
      )}
      <div className="mt-auto pt-3 flex items-center justify-between gap-2 font-tech text-xs font-bold uppercase">
        <span className="text-[#102D69] break-words min-w-0">{people}</span>
        <span className="font-mono text-[10px] px-2 py-0.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] border border-[#111111] shrink-0">
          {ownerLabel(record.owner)}
        </span>
      </div>
    </li>
  );
}

// Department achievements by academic year. Nothing renders until records are published.
export default function AchievementsSection() {
  const { achievements } = useDepartmentData();
  const [category, setCategory] = useState('');
  const counts = useMemo(() => categoryCounts(achievements), [achievements]);
  const total = useMemo(() => filterAchievements(achievements).length, [achievements]);
  const activeCategory = counts[category] ? category : '';
  const groups = useMemo(
    () => groupByAcademicYear(filterAchievements(achievements, { category: activeCategory })),
    [achievements, activeCategory]
  );

  if (total === 0) return null;

  const pill = (value, label, count) => {
    const selected = value === activeCategory;
    return (
      <button
        key={value || 'all'}
        type="button"
        aria-pressed={selected}
        onClick={() => setCategory(value)}
        className={`${PILL_CLASS} ${selected ? 'bg-[#102D69] text-[#F6F2EB] shadow-print-sm' : 'bg-[#F6F2EB] text-[#111111]'}`}
      >
        {label} <span className={selected ? 'text-[#F5B700]' : 'text-[#111111]/60'}>{count}</span>
      </button>
    );
  };

  return (
    <section id="achievements-section" aria-labelledby="achievements-heading" className="scroll-mt-16 py-12 sm:py-16 border-t-2 border-[#111111] bg-[#E6DED4]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-[#102D69]" />
            FACULTY &amp; STUDENT RECORD · YEAR BY YEAR
          </span>
          <h2 id="achievements-heading" className="font-heading text-3xl sm:text-5xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
            DEPARTMENT ACHIEVEMENTS
          </h2>
        </div>

        <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2 mb-8">
          {pill('', 'All', total)}
          {Object.entries(counts).map(([key, count]) => pill(key, categoryLabel(key), count))}
        </div>

        <div className="space-y-10">
          {groups.map(({ year, items }) => (
            <div key={year}>
              <div className="flex items-baseline gap-3 mb-4 pb-2 border-b-2 border-[#111111]">
                <h3 className="font-heading text-3xl font-bold text-[#111111] leading-none">{year}</h3>
                <span className="font-tech text-xs font-bold uppercase tracking-widest text-[#111111]/70">
                  {items.length} record{items.length === 1 ? '' : 's'}
                </span>
              </div>
              <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {items.map((record) => (
                  <AchievementCard key={record.id} record={record} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
