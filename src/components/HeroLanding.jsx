import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Search, BookOpen, Cpu, Compass, MousePointer2 } from 'lucide-react';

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

// Five core subjects indexed by the AI tutor (src/data/academicCorpus.js).
// Kept here as plain data so the corpus stays out of the main bundle.
const CORE_SUBJECTS = [
  { code: '21CS401', name: 'Algorithms' },
  { code: '21CS402', name: 'Operating Systems' },
  { code: '21CS502', name: 'Database Systems' },
  { code: '21CS501', name: 'Computer Networks' },
  { code: '21CS601', name: 'Machine Learning' }
];

// Small 2D glyphs for the legend, mirroring the 3D objects
function SubjectGlyph({ code }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: '#111111', strokeWidth: 2, 'aria-hidden': true };
  switch (code) {
    case '21CS401':
      return (
        <svg {...common}>
          <path d="M3 21h18" />
          <rect x="5" y="14" width="3" height="5" fill="#102D69" />
          <rect x="10.5" y="10" width="3" height="9" fill="#102D69" />
          <rect x="16" y="5" width="3" height="14" fill="#F5B700" />
        </svg>
      );
    case '21CS402':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="15" rx="1" fill="#102D69" />
          <path d="m7 10 2.5 2L7 14M12 14h4" stroke="#F5B700" />
        </svg>
      );
    case '21CS502':
      return (
        <svg {...common}>
          <ellipse cx="12" cy="6" rx="7" ry="2.5" fill="#102D69" />
          <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" fill="#F6F2EB" />
          <path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" stroke="#F5B700" />
        </svg>
      );
    case '21CS501':
      return (
        <svg {...common}>
          <path d="M7 15h10a4 4 0 0 0 0-8 5 5 0 0 0-9.6-1.5A4 4 0 0 0 7 15z" fill="#F6F2EB" />
          <rect x="8" y="18" width="8" height="3" fill="#102D69" />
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
  collegeInfo,
  prefersReducedMotion = false,
  onOpenSearch,
  onOpenSubject
}) {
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

  const itemLabels = useMemo(
    () => Object.fromEntries(CORE_SUBJECTS.map((s) => [s.code, `${s.code} · ${s.name}`])),
    []
  );
  const activeId = stageHoverId || legendId;

  const handleReady = useCallback(() => setStageReady(true), []);
  const handleError = useCallback(() => setStageFailed(true), []);

  return (
    <>
      <section className="relative overflow-hidden border-b-2 border-[#111111] pt-8 pb-12 sm:pt-10 sm:pb-16">
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

          {/* Technical coordinates strip */}
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#111111]/20 pb-3 font-tech text-xs font-bold uppercase tracking-widest text-[#111111]/70">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#102D69] animate-ping" />
              <span>{collegeInfo.coordinates} · NADUPADAV, MANGALURU</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline">ESTD 2000 · VTU BELAGAVI · AICTE APPROVED</span>
              <span className="rounded-[2px] bg-[#102D69] px-2 py-0.5 font-mono text-[#F6F2EB]">NBA TIER-1</span>
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">

            {/* Left: poster type and actions */}
            <div className="lg:col-span-5">
              <p className="font-tech text-xs font-bold uppercase tracking-[0.25em] text-[#102D69] sm:text-sm">
                Department of · P.A. College of Engineering
              </p>
              <h1 className="mt-2 font-heading text-6xl font-bold uppercase leading-[0.86] tracking-tight text-[#111111] sm:text-8xl lg:text-[5.6rem] xl:text-[6.6rem]">
                Computer
                <br />
                Science <span className="text-[#F5B700] [-webkit-text-stroke:2px_#111111]">&amp;</span>
                <br />
                <span className="whitespace-nowrap text-[#102D69] underline decoration-[#F5B700] decoration-[6px] underline-offset-[10px]">
                  Engineering
                </span>
              </h1>
              <p className="mt-6 max-w-xl font-sans text-sm font-medium leading-relaxed text-[#111111]/80 sm:text-base">
                Autonomous VTU curriculum, a VTU-recognized research centre, an AI tutor for core subjects,
                and the student bodies ASCII &amp; GLUG PACE.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  onClick={onOpenSearch}
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#102D69] px-5 py-3.5 font-tech text-sm font-bold uppercase tracking-wider text-[#F6F2EB] shadow-print transition-all hover:-translate-x-px hover:-translate-y-px hover:bg-[#163A96] hover:shadow-print-cobalt active:translate-x-0.5 active:translate-y-0.5 active:shadow-print-sm cursor-pointer"
                >
                  <Search className="h-4 w-4 text-[#F5B700]" />
                  <span>Search everything</span>
                  <kbd className="rounded-[2px] bg-[#F6F2EB] px-1.5 font-mono text-[10px] text-[#111111]">CTRL K</kbd>
                </button>
                <a
                  href="#curriculum-section"
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] px-5 py-3.5 font-tech text-sm font-bold uppercase tracking-wider text-[#111111] shadow-print transition-all hover:-translate-x-px hover:-translate-y-px hover:bg-[#e0a800] active:translate-x-0.5 active:translate-y-0.5 active:shadow-print-sm"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Course materials</span>
                </a>
                <a
                  href="#local-ai-section"
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-5 py-3 font-tech text-sm font-bold uppercase tracking-wider text-[#111111] shadow-print-sm transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-print"
                >
                  <Cpu className="h-4 w-4 text-[#102D69]" />
                  <span>Local AI setup</span>
                </a>
                <a
                  href="#timeline-observatory"
                  className="flex items-center justify-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-5 py-3 font-tech text-sm font-bold uppercase tracking-wider text-[#111111] shadow-print-sm transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-print"
                >
                  <Compass className="h-4 w-4 text-[#102D69]" />
                  <span>3D observatory</span>
                </a>
              </div>

              {/* Metric placards */}
              <dl className="mt-8 grid grid-cols-4 border-2 border-[#111111] bg-[#F6F2EB] shadow-print-sm">
                {[
                  { k: 'NBA', v: 'Tier-1', c: 'text-[#102D69]' },
                  { k: 'VTU', v: 'Research', c: 'text-[#111111]' },
                  { k: '06', v: 'Labs', c: 'text-[#102D69]' },
                  { k: '25+', v: 'Years', c: 'text-[#111111]' }
                ].map((m, i) => (
                  <div key={m.k} className={`px-2 py-3 text-center ${i > 0 ? 'border-l-2 border-[#111111]' : ''}`}>
                    <dt className="sr-only">{m.v}</dt>
                    <dd className={`font-heading text-3xl font-bold leading-none sm:text-4xl ${m.c}`}>{m.k}</dd>
                    <p className="mt-1 font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/70 sm:text-xs" aria-hidden="true">{m.v}</p>
                  </div>
                ))}
              </dl>
            </div>

            {/* Right: 3D print plate */}
            <figure className="lg:col-span-7">
              <div className="relative rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print">
                {/* Plate header */}
                <figcaption className="flex items-center justify-between gap-3 border-b-2 border-[#111111] bg-[#111111] px-3 py-1.5 font-tech text-[11px] font-bold uppercase tracking-widest text-[#F6F2EB]">
                  <span>
                    <span className="text-[#F5B700]">Fig. 01</span> · Core subjects in orbit
                  </span>
                  <span className="hidden items-center gap-1 text-[#F6F2EB]/70 sm:inline-flex">
                    <MousePointer2 className="h-3 w-3" />
                    Drag to spin · click to ask the AI tutor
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
                          itemLabels={itemLabels}
                          highlightedId={legendId}
                          onHoverItem={setStageHoverId}
                          onSelectItem={onOpenSubject}
                          onReady={handleReady}
                          onError={handleError}
                          reducedMotion={prefersReducedMotion}
                        />
                      </div>
                    </Suspense>
                  )}
                </div>

                {/* Accessible legend: also drives the 3D highlight */}
                <ul className="grid grid-cols-1 border-t-2 border-[#111111] sm:grid-cols-5">
                  {CORE_SUBJECTS.map((t, i) => {
                    const isActive = activeId === t.code;
                    return (
                      <li key={t.code} className={i > 0 ? 'border-t-2 border-[#111111] sm:border-t-0 sm:border-l-2' : ''}>
                        <button
                          type="button"
                          onClick={() => onOpenSubject?.(t.code)}
                          aria-label={`Ask the AI tutor about ${t.name} (${t.code})`}
                          onMouseEnter={() => setLegendId(t.code)}
                          onMouseLeave={() => setLegendId(null)}
                          onFocus={() => setLegendId(t.code)}
                          onBlur={() => setLegendId(null)}
                          className={`flex h-full w-full items-center gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                            isActive ? 'bg-[#F5B700]' : 'bg-[#F6F2EB] hover:bg-[#DCD2C6]'
                          }`}
                        >
                          <SubjectGlyph code={t.code} />
                          <span className="min-w-0">
                            <span className="block font-mono text-[10px] font-bold text-[#102D69]">{t.code}</span>
                            <span className="block truncate font-tech text-xs font-bold uppercase leading-tight text-[#111111]">
                              {t.name}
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
      <div className="overflow-hidden border-b-2 border-[#111111] bg-[#102D69] py-2" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 items-center">
              {TICKER_ITEMS.map((item) => (
                <span key={`${copy}-${item}`} className="flex items-center font-heading text-xl font-bold uppercase tracking-wide text-[#F6F2EB] sm:text-2xl">
                  <span className="px-5">{item}</span>
                  <span className="text-[#F5B700]">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
