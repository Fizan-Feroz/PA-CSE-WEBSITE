import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Copy,
  ExternalLink,
  RotateCcw
} from 'lucide-react';
import { useDepartmentData } from '../../context/DepartmentContextCore';

const STORAGE_KEY = 'pace-cse-guide-progress';
const SAFE_LINK_RE = /^(https?:\/\/\S+|mailto:\S+|#[\w-]*|\/api\/files\/(?!\.+$)[\w.-]+)$/i;
const BTN_BASE =
  'btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer';

function loadProgress() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    for (const [id, list] of Object.entries(parsed)) {
      if (Array.isArray(list)) {
        clean[id] = [...new Set(list.filter((n) => Number.isInteger(n) && n >= 0))];
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveProgress(progress) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Storage may be blocked in private mode; progress stays in memory for this visit.
  }
}

function getCompletedSet(progress, guide) {
  const total = Array.isArray(guide?.steps) ? guide.steps.length : 0;
  const raw = Array.isArray(progress?.[guide?.id]) ? progress[guide.id] : [];
  return new Set(raw.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < total));
}

async function writeClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback if Clipboard API is blocked.
    }
  }
  if (typeof document === 'undefined') return false;
  const el = document.createElement('textarea');
  el.value = text;
  el.setAttribute('readonly', '');
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    document.body.removeChild(el);
  }
  return ok;
}

export default function GuidesTab() {
  const { guides } = useDepartmentData();
  const guideList = Array.isArray(guides) ? guides : [];

  const [selectedId, setSelectedId] = useState(null);
  const [progress, setProgress] = useState(() => loadProgress());
  const [copiedKey, setCopiedKey] = useState(null);
  const copyTimerRef = useRef(null);

  useEffect(() => () => {
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
  }, []);

  const selectedGuide = guideList.find((g) => g?.id === selectedId) || null;

  function openGuide(id) {
    setCopiedKey(null);
    setSelectedId(id);
  }

  function toggleStep(guideId, stepIdx, totalSteps) {
    setProgress((prev) => {
      const current = Array.isArray(prev[guideId]) ? prev[guideId] : [];
      const valid = current.filter((n) => Number.isInteger(n) && n >= 0 && n < totalSteps);
      const nextList = valid.includes(stepIdx)
        ? valid.filter((n) => n !== stepIdx)
        : [...valid, stepIdx].sort((a, b) => a - b);
      const next = { ...prev, [guideId]: nextList };
      saveProgress(next);
      return next;
    });
  }

  function resetGuideProgress(guideId) {
    setProgress((prev) => {
      const next = { ...prev };
      delete next[guideId];
      saveProgress(next);
      return next;
    });
  }

  function handleCopyCode(code, key) {
    writeClipboard(code)
      .then((ok) => {
        if (!ok) return;
        setCopiedKey(key);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 1600);
      })
      .catch(() => {});
  }

  if (selectedGuide) {
    const steps = Array.isArray(selectedGuide.steps) ? selectedGuide.steps : [];
    const prerequisites = Array.isArray(selectedGuide.prerequisites) ? selectedGuide.prerequisites : [];
    const stack = Array.isArray(selectedGuide.stack) ? selectedGuide.stack : [];
    const resources = Array.isArray(selectedGuide.resources) ? selectedGuide.resources : [];
    const completed = getCompletedSet(progress, selectedGuide);
    const doneCount = completed.size;
    const totalSteps = steps.length;
    const pct = totalSteps > 0 ? Math.round((doneCount / totalSteps) * 100) : 0;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => openGuide(null)}
            className={`${BTN_BASE} bg-[#F6F2EB] hover:bg-[#F5B700] text-[#111111]`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Guides
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print-sm font-mono text-xs font-bold text-[#111111]">
              <span>{doneCount}/{totalSteps} STEPS DONE</span>
              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#F5B700] border border-[#111111] text-[10px]">
                {pct}%
              </span>
            </span>
            {doneCount > 0 && (
              <button
                type="button"
                onClick={() => resetGuideProgress(selectedGuide.id)}
                className={`${BTN_BASE} bg-[#E6DED4] hover:bg-[#DCD2C6] text-[#111111]`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        <header className="bg-[#F6F2EB] border-2 border-[#111111] shadow-print rounded-[2px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#111111]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-tech text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-[2px] bg-[#102D69] text-[#F6F2EB] border border-[#111111]">
                {selectedGuide.domain}
              </span>
              <span className="font-tech text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111]">
                {selectedGuide.level}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#111111]/80">
              <Clock className="w-3.5 h-3.5 text-[#102D69]" />
              {selectedGuide.duration}
            </span>
          </div>

          <div>
            <h2 className="font-heading text-3xl sm:text-4xl font-bold uppercase leading-none text-[#111111]">
              {selectedGuide.title}
            </h2>
            <p className="font-sans text-xs sm:text-sm text-[#111111]/85 leading-relaxed mt-2">
              {selectedGuide.summary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t-2 border-[#111111]">
            <div className="bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] p-3.5">
              <h3 className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69] mb-2">
                Prerequisites
              </h3>
              <ul className="space-y-1.5 font-sans text-xs text-[#111111]/90">
                {prerequisites.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 bg-[#102D69] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] p-3.5">
              <h3 className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69] mb-2">
                Tech Stack
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {stack.map((tech, i) => (
                  <span
                    key={i}
                    className="font-mono text-xs font-bold px-2 py-0.5 rounded-[2px] bg-[#F6F2EB] text-[#111111] border border-[#111111]"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </header>

        <ol className="space-y-4">
          {steps.map((step, idx) => {
            const isDone = completed.has(idx);
            const hasCode = typeof step?.code === 'string' && step.code.trim().length > 0;
            const stepKey = `${selectedGuide.id}:${idx}`;
            const isCopied = copiedKey === stepKey;

            return (
              <li
                key={idx}
                className={`border-2 border-[#111111] shadow-print-sm rounded-[2px] p-4 sm:p-5 transition-colors ${
                  isDone ? 'bg-[#DCD2C6]' : 'bg-[#F6F2EB]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`font-mono text-xs font-bold px-2 py-0.5 rounded-[2px] border-2 border-[#111111] shrink-0 ${
                        isDone ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F5B700] text-[#111111]'
                      }`}
                    >
                      STEP {String(idx + 1).padStart(2, '0')}
                    </span>
                    <h3 className="font-tech text-lg sm:text-xl font-bold uppercase text-[#111111] leading-snug">
                      {step.title}
                    </h3>
                  </div>

                  <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] hover:bg-[#F5B700] cursor-pointer select-none font-tech text-xs font-bold uppercase tracking-wider shrink-0">
                    <input
                      type="checkbox"
                      checked={isDone}
                      onChange={() => toggleStep(selectedGuide.id, idx, totalSteps)}
                      className="w-4 h-4 accent-[#102D69] cursor-pointer"
                    />
                    <span>{isDone ? 'Completed' : 'Mark Done'}</span>
                  </label>
                </div>

                <p className="font-sans text-xs sm:text-sm text-[#111111]/90 leading-relaxed mt-3">
                  {step.detail}
                </p>

                {hasCode && (
                  <div className="mt-3 border-2 border-[#111111] rounded-[2px] overflow-hidden bg-[#111111] text-[#F6F2EB]">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-[#102D69] border-b border-[#F6F2EB]/20 font-mono text-[11px] uppercase">
                      <span>STEP {String(idx + 1).padStart(2, '0')} SNIPPET</span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(step.code, stepKey)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[2px] bg-[#F5B700] hover:bg-[#F6F2EB] text-[#111111] border border-[#111111] font-bold cursor-pointer"
                      >
                        {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{isCopied ? 'COPIED' : 'COPY'}</span>
                      </button>
                    </div>
                    <pre className="p-3 overflow-x-auto font-mono text-xs leading-relaxed">
                      <code>{step.code}</code>
                    </pre>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {resources.length > 0 && (
          <section className="bg-[#F6F2EB] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-5">
            <h3 className="font-tech text-sm font-bold uppercase tracking-widest text-[#102D69] mb-3">
              Reference Resources
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {resources.map((res, i) => {
                const rawUrl = typeof res?.url === 'string' ? res.url.trim() : '';
                const isSafe = rawUrl && SAFE_LINK_RE.test(rawUrl);
                const isHttp = /^https?:/i.test(rawUrl);

                return (
                  <li key={i}>
                    {isSafe ? (
                      <a
                        href={rawUrl}
                        target={isHttp ? '_blank' : undefined}
                        rel={isHttp ? 'noopener noreferrer' : undefined}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] hover:bg-[#F5B700] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider text-[#111111]"
                      >
                        <span className="truncate">{res.label}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#102D69]" />
                      </a>
                    ) : (
                      <span className="flex items-center px-3 py-2 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#111111]">
                        {res.label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#F6F2EB] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-5">
        <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
          <BookOpen className="w-4 h-4 text-[#102D69]" />
          START A PROJECT FROM SCRATCH
        </span>
        <h2 className="font-heading text-3xl sm:text-4xl font-bold uppercase text-[#111111] leading-none mt-1">
          PROJECT STARTER GUIDES
        </h2>
        <p className="font-sans text-xs sm:text-sm text-[#111111]/75 max-w-2xl mt-2">
          Pick a starter guide below to walk through setup, core code snippets, and verification steps. Step checkboxes save automatically in your browser.
        </p>
      </div>

      {guideList.length === 0 ? (
        <div className="bg-[#F6F2EB] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-6 font-tech text-sm font-bold uppercase">
          No project guides available yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {guideList.map((guide) => {
            const steps = Array.isArray(guide.steps) ? guide.steps : [];
            const stack = Array.isArray(guide.stack) ? guide.stack : [];
            const totalSteps = steps.length;
            const doneCount = getCompletedSet(progress, guide).size;
            const pct = totalSteps > 0 ? Math.round((doneCount / totalSteps) * 100) : 0;

            return (
              <article
                key={guide.id}
                className="bg-[#F6F2EB] border-2 border-[#111111] shadow-print rounded-[2px] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b-2 border-[#111111]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-tech text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-[2px] bg-[#102D69] text-[#F6F2EB] border border-[#111111]">
                        {guide.domain}
                      </span>
                      <span className="font-tech text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-[2px] bg-[#F5B700] text-[#111111] border border-[#111111]">
                        {guide.level}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#111111]/80">
                      <Clock className="w-3.5 h-3.5 text-[#102D69]" />
                      {guide.duration}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-tight text-[#111111]">
                      {guide.title}
                    </h3>
                    <p className="font-sans text-xs sm:text-sm text-[#111111]/85 leading-relaxed mt-1.5">
                      {guide.summary}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {stack.map((tech, idx) => (
                      <span
                        key={idx}
                        className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-[2px] bg-[#E6DED4] text-[#111111] border border-[#111111]"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t-2 border-[#111111] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="block font-mono text-xs font-bold text-[#111111]">
                      {doneCount}/{totalSteps} steps done
                    </span>
                    <div className="w-28 h-2 border border-[#111111] bg-[#E6DED4] rounded-[2px] overflow-hidden">
                      <div
                        className="h-full bg-[#102D69] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openGuide(guide.id)}
                    className={`${BTN_BASE} bg-[#102D69] hover:bg-[#163A96] text-[#F6F2EB]`}
                  >
                    <span>
                      {doneCount > 0 && doneCount < totalSteps
                        ? 'Continue Guide'
                        : doneCount === totalSteps && totalSteps > 0
                          ? 'Review Guide'
                          : 'Start Guide'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
