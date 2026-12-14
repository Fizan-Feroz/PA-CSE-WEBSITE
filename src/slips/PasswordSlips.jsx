import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, Printer, AlertTriangle } from 'lucide-react';
import { slipsCsv } from './slipsCsv.js';

// Self-contained print isolation: the slips sheet is portalled straight to
// <body>, so printing can hide every other body child without touching the
// shared stylesheet (src/index.css owns unrelated print rules).
const PRINT_STYLES = `
@media print {
  body.printing-slips > *:not(#password-slips-overlay) {
    display: none !important;
  }
  body.printing-slips #password-slips-overlay {
    position: static !important;
    inset: auto !important;
    display: block !important;
    padding: 0 !important;
    background: #ffffff !important;
    backdrop-filter: none !important;
  }
  body.printing-slips #password-slips-shell {
    position: static !important;
    display: block !important;
    width: 100% !important;
    max-width: none !important;
    max-height: none !important;
    border: none !important;
    box-shadow: none !important;
    overflow: visible !important;
    background: #ffffff !important;
  }
  body.printing-slips #password-slips-body {
    max-height: none !important;
    overflow: visible !important;
    padding: 0 !important;
    border: none !important;
    background: #ffffff !important;
  }
  body.printing-slips #password-slips-print-root {
    position: static !important;
    display: block !important;
    width: 100% !important;
    border: none !important;
    box-shadow: none !important;
    background: #ffffff !important;
  }
  body.printing-slips .password-slips-chrome {
    display: none !important;
  }
  body.printing-slips .password-slips-print-card {
    break-inside: avoid;
    page-break-inside: avoid;
  }
}
`;

function SlipsSheet({ title, list, empty }) {
  return (
    <div id="password-slips-print-root" className="space-y-3">
      <div className="border-b-2 border-[#111111] pb-2">
        <p className="font-mono text-[10px] font-bold uppercase text-[#111111]/70">
          P.A. College of Engineering · Department of Computer Science &amp; Engineering
        </p>
        <p className="font-tech text-sm font-bold uppercase tracking-wider text-[#111111]">
          {title} · {list.length} {list.length === 1 ? 'slip' : 'slips'}
        </p>
      </div>

      {empty ? (
        <p className="border-2 border-dashed border-[#111111] rounded-[2px] bg-[#F6F2EB] p-4 font-tech text-sm font-bold uppercase text-[#111111]/70">
          No slips to display.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {list.map((slip, index) => (
            <li
              key={slip?.id ?? `${slip?.usn ?? 'slip'}-${index}`}
              className="password-slips-print-card stamp-border rounded-[2px] bg-[#F6F2EB] p-3"
            >
              <p className="font-tech text-[10px] font-bold uppercase tracking-widest text-[#102D69]">
                Temporary Password Slip
              </p>
              <p className="font-heading text-xl font-bold uppercase leading-tight text-[#111111]">
                {slip?.name || '—'}
              </p>
              <p className="font-mono text-xs font-bold uppercase text-[#111111]/80">
                {slip?.usn || '—'}
              </p>
              <div className="mt-2 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] px-2 py-1.5">
                <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-[#111111]/60">
                  Temporary Password
                </p>
                <p className="font-mono text-base font-bold tracking-wider text-[#111111] break-all">
                  {slip?.temporaryPassword || '—'}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="font-tech text-[10px] font-bold uppercase tracking-wide text-[#111111]/70">
        Hand this slip to the student, then destroy it. The password is shown only once and must be
        changed after the first sign-in.
      </p>
    </div>
  );
}

export default function PasswordSlips({ slips, title = 'Temporary Password Slips', onClose }) {
  const list = Array.isArray(slips) ? slips : [];
  const timerRef = useRef(null);
  const empty = list.length === 0;

  useEffect(() => {
    function handleKey(event) {
      if (event.key === 'Escape' && typeof onClose === 'function') onClose();
    }
    function handleAfterPrint() {
      document.body.classList.remove('printing-slips');
    }
    window.addEventListener('keydown', handleKey);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('afterprint', handleAfterPrint);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      document.body.classList.remove('printing-slips');
    };
  }, [onClose]);

  function handleDownloadCsv() {
    if (empty) return;
    const blob = new Blob([slipsCsv(list)], { type: 'text/csv;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'pace-cse-temporary-password-slips.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  }

  function handlePrint() {
    if (empty) return;
    document.body.classList.add('printing-slips');
    window.print();
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      document.body.classList.remove('printing-slips');
    }, 500);
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      id="password-slips-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#111111]/80 backdrop-blur-[2px]"
    >
      <style>{PRINT_STYLES}</style>
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />

      <div
        id="password-slips-shell"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print"
      >
        {/* Screen-only header */}
        <div className="password-slips-chrome flex items-start justify-between gap-3 border-b-2 border-[#111111] bg-[#E6DED4] px-4 py-3">
          <div className="min-w-0">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
              PACE CSE · Credential Handover
            </span>
            <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none text-[#111111] truncate">
              {title}
            </h2>
            <span className="font-mono text-[11px] font-bold uppercase text-[#111111]/70">
              {list.length} {list.length === 1 ? 'SLIP' : 'SLIPS'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-[2px] bg-[#111111] px-2 py-1 font-mono text-[11px] font-bold uppercase text-[#F6F2EB] cursor-pointer hover:bg-[#102D69]"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">ESC</span>
          </button>
        </div>

        {/* One-time password warning */}
        <div className="password-slips-chrome flex items-start gap-2 border-b-2 border-[#111111] bg-[#F5B700] px-4 py-2.5 text-[#111111]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="font-tech text-xs sm:text-sm font-bold uppercase leading-snug tracking-wide">
            These temporary passwords are shown only once. Print or download them now — they are not
            stored anywhere and cannot be shown again.
          </p>
        </div>

        {/* Printable sheet */}
        <div id="password-slips-body" className="flex-1 overflow-y-auto bg-[#E6DED4] p-4 sm:p-5">
          <SlipsSheet title={title} list={list} empty={empty} />
        </div>

        {/* Screen-only actions */}
        <div className="password-slips-chrome flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#111111] bg-[#E6DED4] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={empty}
              className="btn-print inline-flex items-center gap-1.5 rounded-[2px] bg-[#F5B700] px-3 py-2 font-tech text-xs font-bold uppercase tracking-wider text-[#111111] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>DOWNLOAD CSV</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={empty}
              className="btn-print inline-flex items-center gap-1.5 rounded-[2px] bg-[#F6F2EB] px-3 py-2 font-tech text-xs font-bold uppercase tracking-wider text-[#111111] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>PRINT</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-print inline-flex items-center gap-1.5 rounded-[2px] bg-[#111111] px-3 py-2 font-tech text-xs font-bold uppercase tracking-wider text-[#F6F2EB] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>CLOSE</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
