import React, { useState, useMemo } from 'react';
import { Bell, ExternalLink, Compass, Users, ArrowRight, Calendar, CheckCircle2, AlertTriangle, Calculator, Plus, Trash2, Bot } from 'lucide-react';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { todayIso, visibleNotices } from '../../shared/notices.js';

const NOTICE_CATEGORIES = ['ALL', 'EXAMS', 'PLACEMENTS', 'CIRCULARS', 'EVENTS'];
const DAY_MAP = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const TODAY_KEY = DAY_MAP[new Date().getDay()];

function marksToGradePoint(marks) {
  const m = Number(marks);
  if (marks === '' || Number.isNaN(m) || m < 0 || m > 100) return { gp: 0, grade: '—', invalid: true };
  if (m >= 90) return { gp: 10, grade: 'O' };
  if (m >= 80) return { gp: 9, grade: 'A+' };
  if (m >= 70) return { gp: 8, grade: 'A' };
  if (m >= 60) return { gp: 7, grade: 'B+' };
  if (m >= 55) return { gp: 6, grade: 'B' };
  if (m >= 50) return { gp: 5, grade: 'C' };
  if (m >= 40) return { gp: 4, grade: 'P' };
  return { gp: 0, grade: 'F' };
}

export default function StudentHubSection({
  selectedSection,
  onSelectSection,
  onOpenAssistant,
  student = null
}) {
  const { collegeInfo, notices, timetables, links } = useDepartmentData();
  const [selectedCat, setSelectedCat] = useState('ALL');
  const [localSectionIdx, setLocalSectionIdx] = useState(0);
  const [toolTab, setToolTab] = useState('attendance'); // 'attendance' | 'sgpa'
  const [totalClasses, setTotalClasses] = useState(40);
  const [daysPresent, setDaysPresent] = useState(34);

  const [sgpaRows, setSgpaRows] = useState([
    { id: 1, subject: 'Core Subject 1 (4 CR)', credits: 4, marks: 82 },
    { id: 2, subject: 'Core Subject 2 (4 CR)', credits: 4, marks: 76 },
    { id: 3, subject: 'Core Subject 3 (3 CR)', credits: 3, marks: 88 },
    { id: 4, subject: 'Lab / Practical (1 CR)', credits: 1, marks: 94 }
  ]);

  const sgpaStats = useMemo(() => {
    let totalCreds = 0;
    let weightedSum = 0;
    let failed = 0;
    let invalid = 0;
    sgpaRows.forEach(r => {
      const c = Math.max(0, Number(r.credits) || 0);
      const result = marksToGradePoint(r.marks);
      if (result.invalid) {
        invalid += 1;
        return;
      }
      if (result.grade === 'F') failed += 1;
      totalCreds += c;
      weightedSum += c * result.gp;
    });
    const sgpa = totalCreds > 0 ? Math.round((weightedSum / totalCreds) * 100) / 100 : 0;
    // VTU conversion: Percentage = (SGPA - 0.75) x 10
    const vtuPct = sgpa > 0.75 ? Math.round((sgpa - 0.75) * 10 * 10) / 10 : 0;
    const division =
      invalid > 0 ? `Enter marks between 0 and 100 (${invalid} invalid)` :
      failed > 0 ? `${failed} subject${failed > 1 ? 's' : ''} below pass mark` :
      sgpa >= 7.75 ? 'First Class with Distinction' :
      sgpa >= 6.75 ? 'First Class' : 'Second Class';
    return { totalCreds, sgpa: sgpa.toFixed(2), vtuPct: vtuPct.toFixed(1), division, hasIssue: failed > 0 || invalid > 0 };
  }, [sgpaRows]);

  const safeTotal = Math.max(1, Number(totalClasses) || 1);
  const safePresent = Math.min(safeTotal, Math.max(0, Number(daysPresent) || 0));
  const daysAbsent = safeTotal - safePresent;
  const attendancePct = Math.round((safePresent / safeTotal) * 1000) / 10;
  const neededFor85 = attendancePct >= 85 ? 0 : Math.ceil((0.85 * safeTotal - safePresent) / 0.15);
  const canSkipFor75 = attendancePct < 75 ? 0 : Math.floor((safePresent - 0.75 * safeTotal) / 0.75);

  const selectedSectionIdx = useMemo(() => {
    if (selectedSection) {
      const idx = timetables.findIndex(t => t.section === selectedSection);
      if (idx >= 0) return idx;
    }
    return Math.min(localSectionIdx, Math.max(0, timetables.length - 1));
  }, [selectedSection, timetables, localSectionIdx]);

  const activeTimetable = timetables[selectedSectionIdx] || timetables[0];

  function handlePickSection(idx) {
    setLocalSectionIdx(idx);
    if (onSelectSection && timetables[idx]) {
      onSelectSection(timetables[idx].section);
    }
  }

  const visibleNoticeList = useMemo(
    () => visibleNotices(notices, { today: todayIso(), student }),
    [notices, student]
  );

  const filteredNotices = useMemo(() => {
    if (selectedCat === 'ALL') return visibleNoticeList;
    return visibleNoticeList.filter(n => n.category === selectedCat);
  }, [selectedCat, visibleNoticeList]);

  function handleScrollTo(targetId) {
    if (!targetId) return;
    const el = document.getElementById(targetId);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <section id="student-hub-section" className="py-12 sm:py-16 border-b-2 border-ink bg-paper">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <span className="font-tech text-xs font-bold tracking-widest text-cobalt uppercase flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-cobalt" />
              ONE-STOP STUDENT UTILITY &amp; NOTICE BOARD
            </span>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold text-ink tracking-wide uppercase mt-1 leading-none">
              STUDENT HUB, CIRCULARS &amp; CHAPTERS
            </h2>
            <p className="font-sans text-xs sm:text-sm text-ink/75 max-w-2xl mt-2 font-medium">
              Direct access to VTU exam notices, placement drives, essential academic portals, and PACE CSE technical student bodies.
            </p>
          </div>

          {/* Notice Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {NOTICE_CATEGORIES.map((cat) => {
              const active = selectedCat === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCat(cat)}
                  className={`px-3 py-1.5 rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider border-2 border-ink transition-all cursor-pointer shrink-0 ${
                    active
                      ? 'bg-cobalt text-paper-50 shadow-print-sm -translate-x-px -translate-y-px'
                      : 'bg-paper-50 text-ink hover:bg-paper-200'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Notices + Quick Links Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-10">

          {/* Left: Notice Board (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {filteredNotices.length === 0 && (
              <div className="bg-paper-50 border-2 border-ink shadow-print-sm rounded-[2px] p-5 font-tech text-sm font-bold uppercase text-ink/70">
                No notices published for you right now.
              </div>
            )}
            {filteredNotices.map((notice) => (
              <div
                key={notice.id}
                className="bg-paper-50 border-2 border-ink shadow-print-sm rounded-[2px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:-translate-x-px hover:-translate-y-px transition-transform"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {notice.pinned === 'yes' && (
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-[2px] bg-ink text-saffron border border-ink">
                        PINNED
                      </span>
                    )}
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-[2px] bg-saffron text-ink border border-ink">
                      {notice.priority}
                    </span>
                    <span className="font-tech text-xs font-bold uppercase px-2 py-0.5 rounded-[2px] bg-cobalt text-paper-50">
                      {notice.category}
                    </span>
                    <span className="font-mono text-xs text-ink/65 font-semibold">
                      {notice.date}
                    </span>
                  </div>
                  <h3 className="font-tech text-lg font-bold uppercase text-ink leading-snug">
                    {notice.title}
                  </h3>
                  <p className="font-sans text-xs text-ink/80 leading-relaxed font-medium">
                    {notice.summary}
                  </p>
                </div>

                <button
                  onClick={() => handleScrollTo(notice.targetId)}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[2px] bg-paper hover:bg-cobalt hover:text-paper-50 border-2 border-ink font-tech text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer self-start sm:self-center"
                >
                  <span>{notice.actionText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Right: Quick Student Links Directory (5 cols) */}
          <div className="lg:col-span-5 bg-paper-50 border-2 border-ink shadow-print rounded-[2px] p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 mb-4 border-b-2 border-ink">
                <span className="font-tech text-sm font-bold uppercase tracking-wider text-cobalt flex items-center gap-1.5">
                  <Compass className="w-4 h-4" />
                  ESSENTIAL STUDENT PORTALS
                </span>
                <span className="font-mono text-xs font-bold px-2 py-0.5 bg-paper border border-ink rounded-[2px]">
                  {links.length} LINKS
                </span>
              </div>

              <div className="space-y-2.5">
                {links.map((link, idx) => {
                  const isInternal = link.url.startsWith('#');
                  return (
                    <a
                      key={idx}
                      href={link.url}
                      target={isInternal ? undefined : '_blank'}
                      rel={isInternal ? undefined : 'noopener noreferrer'}
                      className="flex items-center justify-between p-3 rounded-[2px] bg-paper hover:bg-cobalt text-ink hover:text-paper-50 border-2 border-ink transition-colors group"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="font-tech text-sm font-bold uppercase truncate">
                            {link.label}
                          </span>
                          <span className="font-mono text-xs font-bold px-1.5 py-0.2 rounded-[2px] bg-saffron text-ink border border-ink shrink-0">
                            {link.tag}
                          </span>
                        </div>
                        <p className="font-mono text-xs opacity-70 truncate mt-0.5">
                          {link.sub}
                        </p>
                      </div>
                      <ExternalLink className="w-4 h-4 shrink-0 opacity-75 group-hover:opacity-100" />
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

        </div>

        {/* Section Class Timetables Panel */}
        {activeTimetable && (
          <div id="timetable-panel" className="bg-paper-50 border-2 border-ink shadow-print rounded-[2px] p-5 mb-10">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 mb-4 border-b-2 border-ink">
              <div>
                <span className="font-tech text-sm font-bold uppercase tracking-wider text-cobalt flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  SECTION CLASS TIMETABLES
                </span>
                <p className="font-mono text-xs text-ink/70 mt-0.5">
                  {activeTimetable.semester} · {activeTimetable.room}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {timetables.map((tt, idx) => (
                  <button
                    key={tt.section}
                    onClick={() => handlePickSection(idx)}
                    className={`px-3 py-1 rounded-[2px] font-mono text-xs font-bold uppercase border-2 border-ink cursor-pointer transition-all ${
                      selectedSectionIdx === idx
                        ? 'bg-cobalt text-paper-50 shadow-print-sm'
                        : 'bg-paper text-ink hover:bg-paper-200'
                    }`}
                  >
                    {tt.section}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {activeTimetable.schedule.map((row) => {
                const isToday = row.day === TODAY_KEY;
                return (
                  <div
                    key={row.day}
                    className={`p-3 rounded-[2px] border-2 border-ink ${
                      isToday ? 'bg-saffron/20 shadow-print-sm' : 'bg-paper'
                    }`}
                  >
                    <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-ink/30">
                      <span className="font-heading text-2xl font-bold text-cobalt leading-none">
                        {row.day}
                      </span>
                      {isToday && (
                        <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-[2px] bg-cobalt text-saffron border border-ink">
                          TODAY
                        </span>
                      )}
                    </div>
                    <ul className="space-y-1.5">
                      {row.slots.map((slot, sIdx) => (
                        <li
                          key={sIdx}
                          className="font-sans text-xs font-semibold text-ink bg-paper-50 px-2 py-1 rounded-[2px] border border-ink/30 leading-snug"
                        >
                          {slot}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Student academic calculators: attendance eligibility and VTU SGPA */}
        <div id="academic-tools-panel" className="bg-paper-50 border-2 border-ink shadow-print rounded-[2px] p-5 mb-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 mb-4 border-b-2 border-ink">
            <div>
              <span className="font-tech text-sm font-bold uppercase tracking-wider text-cobalt flex items-center gap-1.5">
                <Calculator className="w-4 h-4" />
                ATTENDANCE &amp; SGPA CALCULATORS
              </span>
              <p className="font-sans text-xs text-ink/70 mt-0.5">
                Quick eligibility checks for VTU attendance requirements and semester grade point average.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
              {onOpenAssistant && (
                <button
                  onClick={() => onOpenAssistant('ALL')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-saffron hover:bg-saffron-dark text-ink border-2 border-ink shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>ASK VTU AI TUTOR</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-12 p-4 rounded-[2px] bg-paper border-2 border-ink flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 pb-2 mb-3 border-b border-ink/30">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setToolTab('attendance')}
                      className={`px-2.5 py-1 rounded-[2px] font-tech text-xs font-bold uppercase border border-ink cursor-pointer transition-colors ${
                        toolTab === 'attendance' ? 'bg-cobalt text-paper-50' : 'bg-paper-50 text-ink'
                      }`}
                    >
                      ATTENDANCE
                    </button>
                    <button
                      onClick={() => setToolTab('sgpa')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] font-tech text-xs font-bold uppercase border border-ink cursor-pointer transition-colors ${
                        toolTab === 'sgpa' ? 'bg-cobalt text-paper-50' : 'bg-paper-50 text-ink'
                      }`}
                    >
                      <Calculator className="w-3 h-3" />
                      <span>VTU SGPA</span>
                    </button>
                  </div>
                  <span className="font-mono text-xs font-bold px-1.5 py-0.5 bg-paper-50 border border-ink rounded-[2px]">
                    {toolTab === 'attendance' ? 'VTU 85% / 75%' : '2022 SCHEME'}
                  </span>
                </div>

                {toolTab === 'attendance' ? (
                  <div className="grid grid-cols-3 gap-2 mb-3">
                    <label className="block">
                      <span className="font-mono text-xs font-bold uppercase text-ink/75 block mb-1">
                        Total Classes
                      </span>
                      <input
                        type="number"
                        min="1"
                        value={totalClasses}
                        onChange={(e) => setTotalClasses(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-[2px] bg-paper-50 border-2 border-ink font-mono text-xs font-bold text-ink"
                      />
                    </label>
                    <label className="block">
                      <span className="font-mono text-xs font-bold uppercase text-ink/75 block mb-1">
                        Days Present
                      </span>
                      <input
                        type="number"
                        min="0"
                        max={safeTotal}
                        value={daysPresent}
                        onChange={(e) => setDaysPresent(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-[2px] bg-paper-50 border-2 border-ink font-mono text-xs font-bold text-ink"
                      />
                    </label>
                    <div className="block">
                      <span className="font-mono text-xs font-bold uppercase text-ink/75 block mb-1">
                        Days Absent
                      </span>
                      <div className="w-full px-2 py-1.5 rounded-[2px] bg-paper-200 border-2 border-ink font-mono text-xs font-bold text-ink">
                        {daysAbsent}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 mb-3 max-h-40 overflow-y-auto pr-1">
                    {sgpaRows.map((row) => {
                      const { grade } = marksToGradePoint(row.marks);
                      return (
                        <div key={row.id} className="grid grid-cols-12 gap-1.5 items-center">
                          <input
                            type="text"
                            value={row.subject}
                            onChange={(e) => setSgpaRows(prev => prev.map(r => r.id === row.id ? { ...r, subject: e.target.value } : r))}
                            className="col-span-5 px-2 py-1 rounded-[2px] bg-paper-50 border border-ink font-sans text-xs font-semibold"
                            placeholder="Subject"
                          />
                          <input
                            type="number"
                            min="1"
                            max="10"
                            value={row.credits}
                            onChange={(e) => setSgpaRows(prev => prev.map(r => r.id === row.id ? { ...r, credits: e.target.value } : r))}
                            className="col-span-2 px-1.5 py-1 rounded-[2px] bg-paper-50 border border-ink font-mono text-xs font-bold text-center"
                            title="Credits"
                          />
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={row.marks}
                            onChange={(e) => setSgpaRows(prev => prev.map(r => r.id === row.id ? { ...r, marks: e.target.value } : r))}
                            className="col-span-3 px-1.5 py-1 rounded-[2px] bg-paper-50 border border-ink font-mono text-xs font-bold text-center"
                            title="Marks (0-100)"
                          />
                          <span className="col-span-1 font-mono text-xs font-bold text-center text-cobalt">
                            {grade}
                          </span>
                          <button
                            onClick={() => setSgpaRows(prev => prev.length > 1 ? prev.filter(r => r.id !== row.id) : prev)}
                            className="col-span-1 flex items-center justify-center text-ink/65 hover:text-[#B91C1C] cursor-pointer"
                            title="Remove subject"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                    <button
                      onClick={() => setSgpaRows(prev => [...prev, { id: Date.now(), subject: `Subject ${prev.length + 1}`, credits: 3, marks: 75 }])}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] bg-paper-50 hover:bg-paper-200 border border-ink font-tech text-xs font-bold uppercase cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>ADD SUBJECT</span>
                    </button>
                  </div>
                )}
              </div>

              {toolTab === 'attendance' ? (
                <div className="p-3 rounded-[2px] bg-paper-50 border-2 border-ink flex items-center justify-between gap-3">
                  <div>
                    <span className="font-heading text-3xl font-bold leading-none text-cobalt">
                      {attendancePct}%
                    </span>
                    <p className="font-sans text-xs font-semibold text-ink/80 mt-0.5">
                      {attendancePct >= 85
                        ? `VTU Regular Compliant · Can skip ${canSkipFor75} classes above 75%`
                        : attendancePct >= 75
                          ? `Condonation Zone · Attend ${neededFor85} more classes for 85%`
                          : `Shortage Alert · Attend ${neededFor85} consecutive classes for 85%`}
                    </p>
                  </div>
                  {attendancePct >= 75 ? (
                    <CheckCircle2 className="w-6 h-6 text-cobalt shrink-0" />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-[#B91C1C] shrink-0" />
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-[2px] bg-paper-50 border-2 border-ink flex items-center justify-between gap-3">
                  <div>
                    <span className="font-heading text-3xl font-bold leading-none text-cobalt">
                      {sgpaStats.sgpa} SGPA
                    </span>
                    <p className="font-sans text-xs font-semibold text-ink/80 mt-0.5">
                      {sgpaStats.totalCreds} Credits · {sgpaStats.vtuPct}% Equiv · {sgpaStats.division}
                    </p>
                  </div>
                  {sgpaStats.hasIssue ? (
                    <AlertTriangle className="w-6 h-6 text-[#B91C1C] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6 text-cobalt shrink-0" />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Student Chapters & Technical Clubs Strip */}
        <div className="bg-paper-50 border-2 border-ink shadow-print rounded-[2px] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-4 border-b-2 border-ink">
            <span className="font-tech text-sm font-bold uppercase tracking-wider text-cobalt flex items-center gap-1.5">
              <Users className="w-4 h-4" />
              STUDENT ASSOCIATIONS &amp; TECHNICAL CLUBS (PACE CSE)
            </span>
            <span className="font-mono text-xs text-ink/70">
              Open to all B.E. CSE Students · Academic Block A
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {collegeInfo.associations.map((club) => (
              <div
                key={club.name}
                className="p-3.5 rounded-[2px] bg-paper border-2 border-ink flex flex-col justify-between"
              >
                <div>
                  <span className="font-heading text-2xl font-bold text-cobalt leading-none block">
                    {club.name}
                  </span>
                  <p className="font-tech text-xs font-bold uppercase text-ink mt-1 leading-snug">
                    {club.fullName}
                  </p>
                </div>
                <p className="font-sans text-xs text-ink/75 mt-2 pt-2 border-t border-ink/20 font-medium">
                  {club.role}
                </p>
              </div>
            ))}
          </div>
        </div>

      </div>
    </section>
  );
}
