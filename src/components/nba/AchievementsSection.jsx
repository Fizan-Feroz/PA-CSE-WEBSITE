import React, { useMemo, useState } from 'react';
import { SectionHeader, FilterRow } from '../../ui';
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

function formatDay(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return String(iso || '');
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function AchievementCard({ record }) {
  const people = publicPeople(record, STUDENT_NAMES_APPROVED);
  return (
    <li className="bg-paper border-2 border-ink shadow-print-sm rounded-[2px] p-4 flex flex-col min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b-2 border-ink">
        <span className="font-tech text-xs font-bold uppercase px-2 py-0.5 rounded-[2px] bg-saffron text-ink border border-ink truncate">
          {categoryLabel(record.category)}
        </span>
        <span className="font-mono text-xs font-bold text-cobalt shrink-0">{formatDay(record.date)}</span>
      </div>
      <h4 className="font-tech text-base font-bold uppercase text-ink leading-snug break-words">{record.title}</h4>
      {record.description && (
        <p className="font-sans text-xs text-ink/80 leading-relaxed mt-1.5 font-medium break-words">{record.description}</p>
      )}
      <div className="mt-auto pt-3 flex items-center justify-between gap-2 font-tech text-xs font-bold uppercase">
        <span className="text-cobalt break-words min-w-0">{people}</span>
        <span className="font-mono text-xs px-2 py-0.5 rounded-[2px] bg-paper-50 text-ink border border-ink shrink-0">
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

  return (
    <section id="achievements-section" aria-labelledby="achievements-heading" className="scroll-mt-16 py-12 sm:py-16 border-t-2 border-ink bg-paper">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeader
          id="achievements-heading"
          eyebrow="FACULTY & STUDENT RECORD · YEAR BY YEAR"
          title="DEPARTMENT ACHIEVEMENTS"
        />

        <FilterRow
          label="Filter by category"
          className="mb-8"
          value={activeCategory}
          onChange={setCategory}
          options={[
            { value: '', label: `All (${total})` },
            ...Object.entries(counts).map(([key, count]) => ({ value: key, label: `${categoryLabel(key)} (${count})` })),
          ]}
        />

        <div className="space-y-10">
          {groups.map(({ year, items }) => (
            <div key={year}>
              <div className="flex items-baseline gap-3 mb-4 pb-2 border-b-2 border-ink">
                <h3 className="font-heading text-3xl font-bold text-ink leading-none">{year}</h3>
                <span className="font-tech text-xs font-bold uppercase tracking-widest text-ink/70">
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
