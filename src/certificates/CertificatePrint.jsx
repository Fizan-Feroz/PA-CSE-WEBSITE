import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { formatEventRange } from '../../shared/events.js';

// Printable participation certificates, A4 landscape, one per page. Shown over the whole page;
// when printing, everything else on the page is hidden. The signature lines stay blank: the
// certificate is signed by hand after printing.
const PRINT_CSS = `
@page { size: A4 landscape; margin: 0; }
.cert-page { width: 297mm; height: 210mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media print {
  html, body { background: #ffffff !important; }
  body > *:not(.cert-print-root) { display: none !important; }
  .cert-print-root { position: static !important; inset: auto !important; overflow: visible !important; background: none !important; padding: 0 !important; }
  .cert-no-print { display: none !important; }
  .cert-sheet { gap: 0 !important; padding: 0 !important; }
  .cert-page { box-shadow: none !important; margin: 0 !important; break-after: page; page-break-after: always; }
  .cert-page:last-child { break-after: auto; page-break-after: auto; }
}
`;

function eventDate(event) {
  return formatEventRange(event?.startDate, event?.endDate) || String(event?.date || '');
}

function Certificate({ college, event, person }) {
  const date = eventDate(event);
  return (
    <article className="cert-page shrink-0 bg-[#F6F2EB] text-[#111111] shadow-print p-[10mm]" aria-label={`Certificate for ${person.name}`}>
      <div className="h-full border-[3px] border-[#111111] p-[3mm]">
        <div className="h-full border-2 border-[#111111] px-[16mm] py-[10mm] flex flex-col items-center text-center">
          <p className="font-heading text-[30pt] font-bold uppercase leading-none tracking-wide">{college.name}</p>
          <p className="font-tech text-[12pt] font-bold uppercase tracking-widest text-[#102D69] mt-[2mm]">{college.department}</p>
          <div className="w-full border-t-2 border-[#111111] mt-[6mm]" />
          <p className="font-heading text-[40pt] font-bold uppercase leading-none tracking-tight mt-[8mm]">
            Certificate of Participation
          </p>
          <p className="font-sans text-[13pt] mt-[8mm]">This is to certify that</p>
          <p className="font-heading text-[34pt] font-bold uppercase leading-none mt-[4mm] border-b-2 border-[#111111] px-[8mm] pb-[2mm]">
            {person.name}
          </p>
          <p className="font-mono text-[12pt] font-bold mt-[3mm]">USN {person.usn}</p>
          <p className="font-sans text-[13pt] mt-[6mm]">participated in</p>
          <p className="font-tech text-[18pt] font-bold uppercase tracking-wider mt-[2mm] max-w-[220mm]">{event.title}</p>
          {date && <p className="font-sans text-[13pt] mt-[3mm]">held on {date}</p>}
          <div className="mt-auto w-full grid grid-cols-2 gap-[40mm] px-[10mm]">
            {['Head of Department', 'Event coordinator'].map((label) => (
              <div key={label} className="flex flex-col items-center">
                <div className="w-full border-t-2 border-[#111111] h-[1mm]" />
                <p className="font-tech text-[11pt] font-bold uppercase tracking-wider mt-[2mm]">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

// data: { college: { name, department }, event: { title, date, startDate, endDate }, certificates: [{ name, usn }] }
export default function CertificatePrint({ data, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!data || typeof document === 'undefined') return null;
  const people = Array.isArray(data.certificates) ? data.certificates : [];
  const college = data.college || {};
  const event = data.event || {};

  return createPortal(
    <div className="cert-print-root fixed inset-0 z-[300] overflow-auto bg-[#E6DED4]" role="dialog" aria-modal="true" aria-label="Participation certificates">
      <style>{PRINT_CSS}</style>
      <div className="cert-no-print sticky top-0 z-10 border-b-2 border-[#111111] bg-[#F6F2EB] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">
            {people.length} certificate{people.length === 1 ? '' : 's'} · A4 landscape
          </p>
          <p className="text-xs text-[#111111]/75">
            Choose Print, or Save as PDF in the print dialog. Turn off headers and footers there for a clean page.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={people.length === 0}
            className="btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Close
          </button>
        </div>
      </div>
      {people.length === 0 ? (
        <p className="cert-no-print p-6 text-center font-tech text-sm font-bold uppercase tracking-wider">
          No attendance is marked yet, so there are no certificates to print.
        </p>
      ) : (
        <div className="cert-sheet flex flex-col items-center gap-6 p-6 overflow-x-auto">
          {people.map((person) => (
            <Certificate key={person.usn} college={college} event={event} person={person} />
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
