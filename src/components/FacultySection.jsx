import React, { useState, useMemo } from 'react';
import { Mail, MapPin, Search, Users } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';

export default function FacultySection() {
  const { faculty } = useDepartmentData();
  const [activeDepartment, setActiveDepartment] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');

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
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <span className="font-tech text-xs font-bold tracking-widest text-cobalt uppercase flex items-center gap-1.5">
              <Users className="w-4 h-4 text-cobalt" />
              ACADEMIC COUNCIL &amp; FACULTY DIRECTORY
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold text-ink tracking-wide uppercase mt-1 leading-none">
              FACULTY &amp; RESEARCH MENTORS ({faculty.length})
            </h2>
            <p className="font-sans text-xs sm:text-sm text-ink/70 max-w-xl mt-2 font-medium">
              Distinguished professors, doctoral supervisors, and industry fellows heading research labs and student innovation chapters.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Quick in-section search styled like print register */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-ink/65 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter by name / specialization..."
                className="w-full pl-9 pr-3 py-2 rounded-[2px] bg-paper-50 border-2 border-ink font-tech text-sm text-ink placeholder-ink/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt shadow-print-sm"
              />
            </div>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 mb-8 overflow-x-auto pb-2">
          {departments.map((dept) => {
            const isSelected = activeDepartment === dept.name;
            return (
              <button
                key={dept.name}
                onClick={() => setActiveDepartment(dept.name)}
                className={`px-3 sm:px-3.5 py-1.5 rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider transition-all shrink-0 cursor-pointer flex items-center gap-2 border-2 ${
                  isSelected
                    ? 'bg-cobalt text-paper-50 border-ink shadow-print-sm -translate-x-px -translate-y-px'
                    : 'bg-paper-50 border-ink text-ink hover:bg-paper'
                }`}
              >
                <span>{dept.name}</span>
                <span className={`text-xs px-1.5 py-0.2 rounded-[2px] font-mono font-bold ${
                  isSelected ? 'bg-saffron text-ink' : 'bg-paper text-ink'
                }`}>
                  {dept.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Faculty Placards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredFaculty.length === 0 ? (
            <div className="col-span-full py-12 text-center font-tech text-base text-ink/65 uppercase">
              No faculty found matching the active search query.
            </div>
          ) : (
            filteredFaculty.map((f) => (
              <div
                key={f.id}
                className="bg-paper-50 border-2 border-ink shadow-print rounded-[2px] p-5 flex flex-col justify-between transition-transform hover:-translate-x-px hover:-translate-y-px"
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
                        <span className="font-tech text-xs font-bold uppercase px-1.5 py-0.2 rounded-[2px] bg-cobalt text-paper-50 border border-ink truncate max-w-[140px]">
                          {f.department}
                        </span>
                        <span className="font-mono text-xs font-bold text-ink/65">
                          {f.experience} EXP
                        </span>
                      </div>
                      <h4 className="font-tech text-base sm:text-lg font-bold text-ink truncate uppercase">
                        {f.name}
                      </h4>
                      <p className="font-tech text-xs text-cobalt font-bold uppercase tracking-wide truncate">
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
                  <span className="flex items-center gap-1.5 text-ink font-semibold truncate">
                    <MapPin className="w-3.5 h-3.5 text-cobalt shrink-0" />
                    <span className="truncate">{f.office || f.cabin || 'Academic Block A'}</span>
                  </span>
                  <a
                    href={`mailto:${f.email}`}
                    className="p-1.5 rounded-[2px] bg-paper hover:bg-cobalt hover:text-paper-50 border border-ink text-ink transition-colors"
                    title={f.email}
                  >
                    <Mail className="w-3.5 h-3.5" />
                  </a>
                </div>

              </div>
            ))
          )}
        </div>

      </div>
    </section>
  );
}
