import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Search, BookOpen, Cpu, Compass, MousePointer2, IdCard } from 'lucide-react';
import { VTU_SCHEMES } from '../data/vtuSchemes';
import { coursesFor, currentYearGroups, describeStudent } from '../utils/usn';
import { useDepartmentData } from '../context/DepartmentContextCore';
import { isTargetVisible } from '../settings/appearance';

const HeroStage3D = lazy(() => import('./HeroStage3D'));

const TICKER_ITEMS = [
  'NBA TIER-1 ACCREDITED',
  'VTU RESEARCH CENTRE',
  'AICTE APPROVED',
  'ESTD 2000',
  'ASCII · GLUG PACE',
  'AUTONOMOUS VTU SCHEME',
  '12.85° N · 74.96° E'
];

// Small 2D glyphs for the legend, one per object kind in the 3D stage
function KindGlyph({ kind }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: '#111111', strokeWidth: 2, 'aria-hidden': true };
  switch (kind) {
    case 'algo':
      return (
        <svg {...common}>
          <path d="M3 21h18" />
          <rect x="5" y="14" width="3" height="5" fill="#102D69" />
          <rect x="10.5" y="10" width="3" height="9" fill="#102D69" />
          <rect x="16" y="5" width="3" height="14" fill="#F5B700" />
        </svg>
      );
    case 'terminal':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="15" rx="1" fill="#102D69" />
          <path d="m7 10 2.5 2L7 14M12 14h4" stroke="#F5B700" />
        </svg>
      );
    case 'data':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="6" rx="7" ry="2.5" fill="#102D69" />
          <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" fill="#F6F2EB" />
          <path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" stroke="#F5B700" />
        </svg>
      );
    case 'network':
      return (
        <svg {...common}>
          <path d="M7 15h10a4 4 0 0 0 0-8 5 5 0 0 0-9.6-1.5A4 4 0 0 0 7 15z" fill="#F6F2EB" />
          <rect x="8" y="18" width="8" height="3" fill="#102D69" />
        </svg>
      );
    case 'security':
      return (
        <svg {...common}>
          <rect x="5" y="11" width="14" height="10" rx="1" fill="#F5B700" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case 'hardware':
      return (
        <svg {...common}>
          <rect x="6" y="6" width="12" height="12" fill="#DCD2C6" />
          <rect x="9" y="9" width="6" height="6" fill="#102D69" />
          <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
        </svg>
      );
    case 'math':
      return (
        <svg {...common}>
          <path d="M4 20 9 9l5 11z" fill="#F5B700" />
          <rect x="13" y="4" width="7" height="7" fill="#102D69" />
        </svg>
      );
    case 'project':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" fill="#F6F2EB" />
          <rect x="6" y="7" width="4" height="5" fill="#102D69" />
          <rect x="11" y="7" width="4" height="8" fill="#F5B700" />
          <rect x="16" y="7" width="2.5" height="4" fill="#DCD2C6" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M12 3 20 8v8l-8 5-8-5V8z" />
          <circle cx="12" cy="12" r="3" fill="#F5B700" />
        </svg>
      );
  }
}

// Static class names so Tailwind keeps them
const LEGEND_COLUMNS = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-4',
  5: 'sm:grid-cols-5'
};

const STATUS_NOTES = {
  'first-year': 'First year is common to all branches. Showing 2nd-year courses until semester 3.',
  alumni: 'Your batch has finished semester 8. Showing current courses.',
  'other-branch': 'This site lists CSE (CS) courses. Showing current CSE courses.',
  'old-scheme': 'Your batch follows a scheme before 2022. Pick a scheme in your USN settings.'
};

// Printed poster shown before (or instead of) the WebGL stage: keycaps and
// the five orbits drawn flat, so the plate never looks empty.
function PosterFallback({ prefersReducedMotion }) {
  return (
    <svg viewBox="-240 -150 480 300" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <g transform="rotate(-8)">
        <ellipse rx="200" ry="72" fill="none" stroke="#111111" strokeWidth="1.5" strokeDasharray="5 5" />
        {[0, 1, 2, 3, 4].map((i) => (
          <circle key={i} r="12" fill={i % 2 ? '#102D69' : '#F5B700'} stroke="#111111" strokeWidth="2">
            {!prefersReducedMotion && (
              <animateMotion
                path="M200 0A200 72 0 1 1 -200 0A200 72 0 1 1 200 0Z"
                dur="18s"
                begin={`-${i * 3.6}s`}
                repeatCount="indefinite"
              />
            )}
          </circle>
        ))}
      </g>
      <rect x="-128" y="10" width="256" height="34" rx="3" fill="#111111" />
      <rect x="-132" y="4" width="256" height="34" rx="3" fill="#DCD2C6" stroke="#111111" strokeWidth="2" />
      {[
        { x: -110, fill: '#102D69', ink: '#F6F2EB', l: 'C' },
        { x: -32, fill: '#F5B700', ink: '#111111', l: 'S' },
        { x: 46, fill: '#F6F2EB', ink: '#102D69', l: 'E' }
      ].map((k) => (
        <g key={k.l}>
          <rect x={k.x + 4} y="-56" width="64" height="64" rx="6" fill="#111111" />
          <rect x={k.x} y="-60" width="64" height="64" rx="6" fill={k.fill} stroke="#111111" strokeWidth="2.5" />
          <text x={k.x + 32} y="-12" textAnchor="middle" fontFamily="Teko, Impact, sans-serif" fontWeight="700" fontSize="52" fill={k.ink}>
            {k.l}
          </text>
        </g>
      ))}
    </svg>
  );
}

function canUseWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}

export default function HeroLanding({
  prefersReducedMotion = false,
  studentProfile = null,
  onOpenStudent,
  onOpenSearch,
  onOpenSubject
}) {
  const { appearance, collegeInfo } = useDepartmentData();
  const [showStage, setShowStage] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  // WebGL support is checked once on mount; the stage can also report failure.
  const [stageFailed, setStageFailed] = useState(() => !canUseWebGL());
  const [legendId, setLegendId] = useState(null);
  const [stageHoverId, setStageHoverId] = useState(null);

  // Load the 3D stage after first paint so the headline is never blocked.
  useEffect(() => {
    if (stageFailed) return undefined;
    const start = () => setShowStage(true);
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(start, { timeout: 1200 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(start, 300);
    return () => window.clearTimeout(timer);
  }, [stageFailed]);

  // Which semester to show: the signed-in student's, else a year tab
  const yearGroups = useMemo(() => currentYearGroups(), []);
  const [yearTab, setYearTab] = useState(2);
  const student = useMemo(() => describeStudent(studentProfile), [studentProfile]);
  const studentView = student?.status === 'ok' && student.semester >= 3 && student.semester <= 8;
  const group = yearGroups.find((g) => g.year === yearTab) || yearGroups[0];
  const view = studentView
    ? { scheme: student.scheme, semester: student.semester }
    : { scheme: group.scheme, semester: group.semester };
  const courses = useMemo(() => coursesFor(view.scheme, view.semester), [view.scheme, view.semester]);
  const schemeName = VTU_SCHEMES[view.scheme]?.name || '';

  const stageItems = useMemo(
    () => courses.map((c) => ({ id: c.code, kind: c.kind, screen: c.screen })),
    [courses]
  );
  const itemLabels = useMemo(
    () => Object.fromEntries(courses.map((c) => [c.code, `${c.code} · ${c.title}`])),
    [courses]
  );
  const selectCourse = useCallback(
    (code) => {
      const course = courses.find((c) => c.code === code);
      if (course) onOpenSubject?.({ code: course.code, title: course.title });
    },
    [courses, onOpenSubject]
  );
  const activeId = stageHoverId || legendId;

  const handleReady = useCallback(() => setStageReady(true), []);
  const handleError = useCallback(() => setStageFailed(true), []);

  return (
    <>
      <section className="relative overflow-hidden border-b-2 border-ink pt-8 pb-12 sm:pt-10 sm:pb-16">
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

          {/* Technical coordinates strip */}
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink/20 pb-3 font-tech text-xs font-bold uppercase tracking-widest text-ink/70">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-cobalt animate-ping" />
              <span>{collegeInfo.coordinates} · NADUPADAV, MANGALURU</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline">ESTD 2000 · VTU BELAGAVI · AICTE APPROVED</span>
              <span className="rounded-[2px] bg-cobalt px-2 py-0.5 font-mono text-paper-50">NBA TIER-1</span>
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">

            {/* Left: poster type and actions */}
            <div className="lg:col-span-5">
              <p className="font-tech text-xs font-bold uppercase tracking-[0.25em] text-cobalt sm:text-sm">
                Department of · P.A. College of Engineering
              </p>
              <h1 className="mt-2 font-heading text-6xl font-bold uppercase leading-[0.86] tracking-tight text-ink sm:text-8xl lg:text-[4.2rem] xl:text-[5.2rem] 2xl:text-[6.6rem]">
                Computer
                <br />
                Science <span className="text-saffron [-webkit-text-stroke:2px_#111111]">&amp;</span>
                <br />
                <span className="text-cobalt underline decoration-saffron decoration-[6px] underline-offset-[10px]">
                  Engineering
                </span>
              </h1>
              <p className="mt-6 max-w-xl font-sans text-sm font-medium leading-relaxed text-ink/80 sm:text-base">
                {appearance?.headline || 'Autonomous VTU curriculum, a VTU-recognized research centre, an AI tutor for core subjects, and the student bodies ASCII & GLUG PACE.'}
              </p>

              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  onClick={onOpenSearch}
                  className="flex items-center justify-center min-h-11 gap-2 rounded-[2px] border-2 border-ink bg-cobalt px-5 py-3.5 font-tech text-sm font-bold uppercase tracking-wider text-paper-50 shadow-print transition-all hover:-translate-x-px hover:-translate-y-px hover:bg-cobalt-light hover:shadow-print-cobalt active:translate-x-0.5 active:translate-y-0.5 active:shadow-print-sm cursor-pointer"
                >
                  <Search className="h-4 w-4 text-saffron" />
                  <span>Search everything</span>
                  <kbd className="rounded-[2px] bg-paper-50 px-1.5 font-mono text-xs text-ink">CTRL K</kbd>
                </button>
                {isTargetVisible(appearance, 'curriculum-section') && (
                <a
                  data-tour="materials"
                  href="#curriculum-section"
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-ink bg-saffron px-5 py-3.5 font-tech text-sm font-bold uppercase tracking-wider text-ink shadow-print transition-all hover:-translate-x-px hover:-translate-y-px hover:bg-saffron-dark active:translate-x-0.5 active:translate-y-0.5 active:shadow-print-sm"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Course materials</span>
                </a>
                )}
                {isTargetVisible(appearance, 'local-ai-section') && (
                <a
                  href="#local-ai-section"
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-ink bg-paper-50 px-5 py-3 font-tech text-sm font-bold uppercase tracking-wider text-ink shadow-print-sm transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-print"
                >
                  <Cpu className="h-4 w-4 text-cobalt" />
                  <span>Local AI setup</span>
                </a>
                )}
                {isTargetVisible(appearance, 'timeline-observatory') && (
                <a
                  href="#timeline-observatory"
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-ink bg-paper-50 px-5 py-3 font-tech text-sm font-bold uppercase tracking-wider text-ink shadow-print-sm transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-print"
                >
                  <Compass className="h-4 w-4 text-cobalt" />
                  <span>3D observatory</span>
                </a>
                )}
              </div>

              {/* Metric placards */}
              <dl className="mt-8 grid grid-cols-4 border-2 border-ink bg-paper-50 shadow-print-sm">
                {[
                  { k: 'NBA', v: 'Tier-1', c: 'text-cobalt' },
                  { k: 'VTU', v: 'Research', c: 'text-ink' },
                  { k: '06', v: 'Labs', c: 'text-cobalt' },
                  { k: '25+', v: 'Years', c: 'text-ink' }
                ].map((m, i) => (
                  <div key={m.k} className={`px-2 py-3 text-center ${i > 0 ? 'border-l-2 border-ink' : ''}`}>
                    <dt className="sr-only">{m.v}</dt>
                    <dd className={`font-heading text-3xl font-bold leading-none sm:text-4xl ${m.c}`}>{m.k}</dd>
                    <p className="mt-1 font-tech text-xs font-bold uppercase tracking-wider text-ink/70 sm:text-xs" aria-hidden="true">{m.v}</p>
                  </div>
                ))}
              </dl>
            </div>

            {/* Right: 3D print plate */}
            <figure className="lg:col-span-7">
              <div className="relative rounded-[2px] border-2 border-ink bg-paper-50 shadow-print">
                {/* Plate header */}
                <figcaption className="flex items-center justify-between gap-3 border-b-2 border-ink bg-ink px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-widest text-paper-50">
                  <span>
                    <span className="text-saffron">Fig. 01</span> · Sem {view.semester} · {schemeName}
                  </span>
                  <span className="hidden items-center gap-1 text-paper-50/70 sm:inline-flex">
                    <MousePointer2 className="h-3 w-3" />
                    Drag to spin · click a course
                  </span>
                </figcaption>

                {/* Stage */}
                <div className="halftone relative h-[320px] overflow-hidden sm:h-[440px] lg:h-[500px]">
                  <span className="reg-mark left-2 top-2" />
                  <span className="reg-mark right-2 top-2" />
                  <span className="reg-mark bottom-2 left-2" />
                  <span className="reg-mark bottom-2 right-2" />

                  {!stageReady && <PosterFallback prefersReducedMotion={prefersReducedMotion} />}

                  {showStage && !stageFailed && (
                    <Suspense fallback={null}>
                      <div className={`absolute inset-0 ${stageReady ? 'stage-fade-in' : 'opacity-0'}`}>
                        <HeroStage3D
                          items={stageItems}
                          itemLabels={itemLabels}
                          highlightedId={legendId}
                          onHoverItem={setStageHoverId}
                          onSelectItem={selectCourse}
                          onReady={handleReady}
                          onError={handleError}
                          reducedMotion={prefersReducedMotion}
                        />
                      </div>
                    </Suspense>
                  )}
                </div>

                {/* Whose semester: signed-in student, or a year tab */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink bg-paper px-3 py-2">
                  {studentView ? (
                    <p className="font-tech text-xs font-bold uppercase tracking-wider text-ink">
                      <span className="font-mono text-cobalt">{student.usn}</span> · your courses
                      {student.lateral ? ' · lateral entry' : ''}
                    </p>
                  ) : (
                    <div className="flex items-center gap-1" role="group" aria-label="Show courses for year">
                      {yearGroups.map((g) => (
                        <button
                          key={g.year}
                          type="button"
                          onClick={() => setYearTab(g.year)}
                          aria-pressed={yearTab === g.year}
                          className={`min-h-11 rounded-[2px] border-2 border-ink px-3 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer ${
                            yearTab === g.year ? 'bg-cobalt text-paper-50' : 'bg-paper-50 text-ink hover:bg-paper-200'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={onOpenStudent}
                    className="inline-flex min-h-11 items-center gap-1 font-tech text-xs font-bold uppercase tracking-wider text-cobalt underline-offset-2 hover:underline cursor-pointer"
                  >
                    <IdCard className="h-3.5 w-3.5" />
                    {student ? 'Change USN' : 'Sign in with USN for yours'}
                  </button>
                  {student && !studentView && STATUS_NOTES[student.status] && (
                    <p className="w-full font-sans text-xs text-ink/70">{STATUS_NOTES[student.status]}</p>
                  )}
                </div>

                {/* Accessible legend: also drives the 3D highlight */}
                <ul data-tour="courses" className={`grid grid-cols-1 border-t-2 border-ink ${LEGEND_COLUMNS[Math.min(courses.length, 5)] || ''}`}>
                  {courses.map((c, i) => {
                    const isActive = activeId === c.code;
                    return (
                      <li key={c.code} className={i > 0 ? 'border-t-2 border-ink sm:border-t-0 sm:border-l-2' : ''}>
                        <button
                          type="button"
                          onClick={() => selectCourse(c.code)}
                          aria-label={`Ask the AI tutor about ${c.title} (${c.code})`}
                          title={c.title}
                          onMouseEnter={() => setLegendId(c.code)}
                          onMouseLeave={() => setLegendId(null)}
                          onFocus={() => setLegendId(c.code)}
                          onBlur={() => setLegendId(null)}
                          className={`flex h-full w-full items-center gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                            isActive ? 'bg-saffron' : 'bg-paper-50 hover:bg-paper-200'
                          }`}
                        >
                          <span className="shrink-0"><KindGlyph kind={c.kind} /></span>
                          <span className="min-w-0">
                            <span className="block font-mono text-xs font-bold text-cobalt">{c.code} · {c.type}</span>
                            <span className="line-clamp-2 font-tech text-xs font-bold uppercase leading-tight text-ink">
                              {c.title}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </figure>
          </div>
        </div>
      </section>

      {/* Broadside ticker */}
      <div className="overflow-hidden border-b-2 border-ink bg-cobalt py-2" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 items-center">
              {TICKER_ITEMS.map((item) => (
                <span key={`${copy}-${item}`} className="flex items-center font-heading text-xl font-bold uppercase tracking-wide text-paper-50 sm:text-2xl">
                  <span className="px-5">{item}</span>
                  <span className="text-saffron">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
