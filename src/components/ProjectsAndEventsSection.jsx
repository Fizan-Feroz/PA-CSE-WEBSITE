import React, { useState, useMemo } from 'react';
import { Rocket, Calendar, MapPin, UserCheck } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { splitByDate } from '../../shared/events.js';
import { todayIso } from '../../shared/notices.js';

function EventCard({ ev, upcoming = false }) {
  return (
    <div className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-5 flex flex-col justify-between">
      <div>
        {ev.posterUrl && (
          <img
            src={ev.posterUrl}
            alt={ev.title}
            loading="lazy"
            className="w-full h-40 object-cover border-2 border-[#111111] rounded-[2px] mb-3 bg-[#F6F2EB]"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        )}
        <div className="flex items-center justify-between mb-2 pb-2 border-b-2 border-[#111111]">
          <span className="font-tech text-xs font-bold uppercase px-2 py-0.5 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111]">
            {ev.type}
          </span>
          <span className="font-mono text-xs font-bold text-[#102D69]">
            {ev.date}
          </span>
        </div>

        <h4 className="font-tech text-lg font-bold uppercase text-[#111111] mb-2 leading-snug">
          {ev.title}
        </h4>

        {upcoming && ev.registration === 'open' && (
          <p className="inline-flex items-start gap-1.5 mb-3 px-2 py-1 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-tech text-[11px] font-bold uppercase tracking-wider leading-tight">
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Registration open: sign in with your USN to register</span>
          </p>
        )}

        <p className="font-sans text-xs text-[#111111]/80 leading-relaxed mb-4 font-medium">
          {ev.description}
        </p>
      </div>

      <div className="pt-3 border-t-2 border-[#111111] flex items-center gap-1.5 font-tech text-xs font-bold uppercase text-[#102D69]">
        <MapPin className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{ev.venue}</span>
      </div>
    </div>
  );
}

export default function ProjectsAndEventsSection() {
  const { projects, events } = useDepartmentData();
  const [showPast, setShowPast] = useState(false);
  const today = todayIso();
  const groups = useMemo(() => splitByDate(events, today), [events, today]);
  // Undated events have no place on the calendar, so they stay with what is coming up.
  const upcomingEvents = useMemo(() => [...groups.upcoming, ...groups.undated], [groups]);

  return (
    <section id="projects-section" className="py-12 sm:py-16 border-t-2 border-[#111111] bg-[#F6F2EB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Student Innovation Projects */}
        <div className="mb-14">
          <div className="mb-8">
            <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
              <Rocket className="w-4 h-4 text-[#102D69]" />
              KSCST RESEARCH, PATENTS &amp; STUDENT PROTOTYPES
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
              STUDENT RESEARCH &amp; INNOVATIONS
            </h2>
            <p className="font-sans text-xs sm:text-sm text-[#111111]/70 max-w-xl mt-2 font-medium">
              Prototypes engineered by PACE CSE students under ASCII and GLUG PACE for state &amp; national platforms like KSCST, Smart India Hackathon, and smart campus deployments.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="bg-[#E6DED4] border-2 border-[#111111] shadow-print rounded-[2px] p-5 flex flex-col justify-between transition-transform hover:-translate-x-px hover:-translate-y-px"
              >
                <div>
                  <div className="flex items-center justify-between mb-2 pb-2 border-b-2 border-[#111111]">
                    <span className="font-tech text-xs font-bold uppercase px-2 py-0.5 rounded-[2px] bg-[#102D69] text-[#F6F2EB] border border-[#111111] truncate max-w-[200px]">
                      {proj.status}
                    </span>
                    <span className="font-tech text-xs font-bold uppercase text-[#111111]/70">
                      {proj.team}
                    </span>
                  </div>

                  <h4 className="font-tech text-lg font-bold uppercase text-[#111111] mb-1.5 leading-snug">
                    {proj.title}
                  </h4>

                  <p className="font-sans text-xs text-[#111111]/85 leading-relaxed mb-4 font-medium">
                    {proj.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {proj.technologies.map((t, idx) => (
                      <span
                        key={idx}
                        className="font-tech text-xs font-semibold px-2 py-0.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] border border-[#111111]/40"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t-2 border-[#111111] flex items-center justify-between font-tech text-xs font-bold uppercase">
                  <span className="text-[#102D69]">{proj.domain}</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111]">
                    PACE CSE
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Upcoming Department Events & Conferences */}
        <div id="events-section" className="pt-8 border-t-2 border-[#111111]">
          <div className="mb-8">
            <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#102D69]" />
              DEPARTMENT CALENDAR &amp; CONFERENCES
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
              CONFERENCES, SYMPOSIA &amp; TECHNICAL SESSIONS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {upcomingEvents.map((ev) => (
              <EventCard key={ev.id} ev={ev} upcoming={groups.upcoming.includes(ev)} />
            ))}
          </div>

          {upcomingEvents.length === 0 && (
            <div className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-5 font-tech text-sm font-bold uppercase text-[#111111]/70">
              No upcoming events on the calendar yet.
            </div>
          )}

          {groups.past.length > 0 && (
            <div className="mt-8 pt-6 border-t-2 border-[#111111]">
              <button
                type="button"
                onClick={() => setShowPast((prev) => !prev)}
                aria-expanded={showPast}
                className="font-tech text-xs font-bold uppercase px-4 py-2 rounded-[2px] bg-[#F6F2EB] text-[#111111] border-2 border-[#111111] shadow-print-sm hover:-translate-x-px hover:-translate-y-px transition-transform"
              >
                {showPast ? 'Hide past events' : `Past events (${groups.past.length})`}
              </button>

              {showPast && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-6">
                  {groups.past.map((ev) => (
                    <EventCard key={ev.id} ev={ev} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </section>
  );
}
