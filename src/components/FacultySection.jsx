import React, { useState, useMemo } from 'react';
import { Mail, MapPin, Search } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { SectionHeader, FilterRow, Card, Badge, Button } from '../ui';

// On phones the directory starts with a few cards; "Show all" reveals the rest.
const PHONE_PREVIEW = 4;

export default function FacultySection() {
  const { faculty } = useDepartmentData();
  const [activeDepartment, setActiveDepartment] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [showAll, setShowAll] = useState(false);

  const departments = useMemo(() => {
    const counts = { All: faculty.length };
    faculty.forEach(f => {
      const dept = f.department || 'Computer Science';
      counts[dept] = (counts[dept] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count]) => ({ name, count }));
  }, [faculty]);

  const filteredFaculty = useMemo(() => {
    return faculty.filter(f => {
      const matchesDept = activeDepartment === 'All' || f.department === activeDepartment;
      const cleanTerm = searchTerm.toLowerCase().trim();
      const matchesSearch = !cleanTerm || 
        f.name.toLowerCase().includes(cleanTerm) ||
        f.designation.toLowerCase().includes(cleanTerm) ||
        (f.specialization && f.specialization.toLowerCase().includes(cleanTerm)) ||
        (f.tags && f.tags.some(t => t.toLowerCase().includes(cleanTerm)));
      return matchesDept && matchesSearch;
    });
  }, [faculty, activeDepartment, searchTerm]);

  return (
    <section id="faculty-section" className="py-12 sm:py-16 border-t-2 border-ink bg-paper">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        <SectionHeader
          eyebrow="ACADEMIC COUNCIL & FACULTY DIRECTORY"
          title={`FACULTY & RESEARCH MENTORS (${faculty.length})`}
          actions={
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-ink/65 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter faculty by name or specialization"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter by name / specialization..."
                className="w-full min-h-11 pl-9 pr-3 py-2 rounded-[2px] bg-paper-50 border-2 border-ink font-tech text-sm text-ink placeholder-ink/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt shadow-print-sm"
              />
            </div>
          }
        >
          Distinguished professors, doctoral supervisors, and industry fellows heading research labs and student innovation chapters.
        </SectionHeader>

        <FilterRow
          label="Filter faculty by subject area"
          className="mb-8"
          value={activeDepartment}
          onChange={(v) => { setActiveDepartment(v); setShowAll(false); }}
          options={departments.map((d) => ({ value: d.name, label: `${d.name} (${d.count})` }))}
        />

        {/* Faculty Placards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredFaculty.length === 0 ? (
            <div className="col-span-full py-12 text-center font-tech text-base text-ink/65 uppercase">
              No faculty found matching the active search query.
            </div>
          ) : (
            filteredFaculty.map((f, idx) => (
              <Card
                key={f.id}
                className={`shadow-print p-5 flex-col justify-between transition-transform hover:-translate-x-px hover:-translate-y-px ${
                  !showAll && !searchTerm && idx >= PHONE_PREVIEW ? 'hidden md:flex' : 'flex'
                }`}
              >
                <div>
                  <div className="flex items-start gap-3.5 mb-4">
                    {f.image ? (
                      <img
                        src={f.image}
                        alt={f.name}
                        loading="lazy"
                        decoding="async"
                        width="64"
                        height="64"
                        className="w-14 sm:w-16 h-14 sm:h-16 rounded-[2px] object-cover border-2 border-ink shrink-0 shadow-print-sm"
                      />
                    ) : (
                      <div className="w-14 sm:w-16 h-14 sm:h-16 rounded-[2px] bg-cobalt text-paper-50 border-2 border-ink shrink-0 shadow-print-sm flex items-center justify-center font-heading text-xl sm:text-2xl font-bold tracking-wider">
                        {f.name
                          .replace(/^(Dr\.|Prof\.)\s*/, '')
                          .split(' ')
                          .filter(Boolean)
                          .map(n => n[0])
                          .slice(0, 2)
                          .join('')}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                        <Badge tone="cobalt" className="whitespace-normal">
                          {f.department}
                        </Badge>
                        <span className="font-mono text-xs font-bold text-ink/65">
                          {f.experience} EXP
                        </span>
                      </div>
                      <h4 className="font-tech text-base sm:text-lg font-bold text-ink uppercase break-words leading-tight">
                        {f.name}
                      </h4>
                      <p className="font-tech text-xs text-cobalt font-bold uppercase tracking-wide break-words">
                        {f.designation}
                      </p>
                    </div>
                  </div>

                  <p className="font-sans text-xs text-ink/80 mb-4 line-clamp-2 leading-relaxed">
                    <strong className="font-tech text-xs uppercase text-ink block mb-0.5">Specialization:</strong>
                    {f.specialization}
                  </p>

                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {(f.tags || []).map((tag, i) => (
                      <span
                        key={i}
                        className="font-tech text-xs font-bold uppercase px-2 py-0.5 rounded-[2px] bg-paper text-ink border border-ink/40"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t-2 border-ink flex items-center justify-between font-tech text-xs">
                  <span className="flex min-w-0 items-center gap-1.5 text-ink font-semibold">
                    <MapPin className="w-3.5 h-3.5 text-cobalt shrink-0" />
                    <span className="break-words">{f.office || f.cabin || 'Academic Block A'}</span>
                  </span>
                  <a
                    href={`mailto:${f.email}`}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[2px] bg-paper hover:bg-cobalt hover:text-paper-50 border border-ink text-ink transition-colors"
                    title={f.email}
                    aria-label={`Email ${f.name}`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                  </a>
                </div>

              </Card>
            ))
          )}
        </div>

        {!showAll && !searchTerm && filteredFaculty.length > PHONE_PREVIEW && (
          <div className="mt-6 md:hidden">
            <Button className="w-full" onClick={() => setShowAll(true)}>
              Show all {filteredFaculty.length}
            </Button>
          </div>
        )}

      </div>
    </section>
  );
}
