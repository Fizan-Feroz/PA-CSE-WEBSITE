import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { fmt, ALL_COS } from '../../../../shared/attainment.js';

// Portalled to <body> so printing can hide everything else without touching src/index.css.
const PRINT_STYLES = `
@media print {
  @page { size: A4; margin: 12mm; }
  body.printing-attainment > *:not(#attainment-print-overlay) { display: none !important; }
  body.printing-attainment #attainment-print-overlay {
    position: static !important; inset: auto !important; display: block !important;
    padding: 0 !important; background: #ffffff !important; overflow: visible !important;
  }
  body.printing-attainment .attainment-print-chrome { display: none !important; }
  body.printing-attainment #attainment-print-page {
    width: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important;
    border: none !important; box-shadow: none !important;
  }
  body.printing-attainment #attainment-print-page table { break-inside: auto; }
  body.printing-attainment #attainment-print-page tr,
  body.printing-attainment .att-keep { break-inside: avoid; page-break-inside: avoid; }
}
#attainment-print-page { font-family: Inter, Arial, sans-serif; color: #000; }
#attainment-print-page table { border-collapse: collapse; width: 100%; }
#attainment-print-page th, #attainment-print-page td { border: 1px solid #000; padding: 3px 5px; font-size: 10.5px; text-align: center; }
#attainment-print-page th { background: #eeeeee; font-weight: 700; }
#attainment-print-page td.l, #attainment-print-page th.l { text-align: left; }
#attainment-print-page h2 { font-size: 12px; font-weight: 700; text-transform: uppercase; margin: 12px 0 4px; letter-spacing: 0.04em; }
`;

function Row({ label, value }) {
  return (
    <tr>
      <th className="l" style={{ width: '22%' }}>{label}</th>
      <td className="l">{value || '\u00a0'}</td>
    </tr>
  );
}

export default function PrintSheet({ setup, result, poResult, onClose }) {
  const timer = useRef(null);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    function after() {
      document.body.classList.remove('printing-attainment');
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('afterprint', after);
      if (timer.current) window.clearTimeout(timer.current);
      document.body.classList.remove('printing-attainment');
    };
  }, [onClose]);

  function handlePrint() {
    document.body.classList.add('printing-attainment');
    window.print();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => document.body.classList.remove('printing-attainment'), 500);
  }

  if (typeof document === 'undefined') return null;

  const levels = [...setup.levels].sort((a, b) => b.level - a.level);
  const kindLabel = setup.kind === 'lab' ? 'Laboratory' : 'Theory';
  const coLabel = (co) => (co === ALL_COS ? 'All COs' : co);

  return createPortal(
    <div id="attainment-print-overlay" className="fixed inset-0 z-50 overflow-y-auto bg-[#111111]/80 p-3 sm:p-6">
      <style>{PRINT_STYLES}</style>
      <div className="attainment-print-chrome sticky top-0 z-10 mx-auto mb-3 flex max-w-[210mm] items-center justify-between gap-2 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] px-3 py-2 shadow-print">
        <span className="font-tech text-xs font-bold uppercase tracking-wider">Attainment sheet · A4</span>
        <div className="flex gap-2">
          <button type="button" onClick={handlePrint} className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button type="button" onClick={onClose} className="btn-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer">
            <X className="w-3.5 h-3.5" /> Close
          </button>
        </div>
      </div>

      <div id="attainment-print-page" role="document" aria-label="Printable attainment sheet" className="mx-auto w-full max-w-[210mm] min-h-[297mm] bg-white p-[12mm] shadow-print">
        <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: 6 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>P.A. College of Engineering, Mangaluru</div>
          <div style={{ fontSize: 12 }}>Department of Computer Science &amp; Engineering</div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4, textTransform: 'uppercase' }}>
            Course Outcome Attainment · {kindLabel}
          </div>
        </div>

        <h2>Course details</h2>
        <table>
          <tbody>
            <Row label="Course" value={`${setup.courseCode} · ${setup.courseTitle}`} />
            <Row label="Scheme / semester" value={[setup.scheme && `VTU ${setup.scheme}`, setup.semester && `Semester ${setup.semester}`].filter(Boolean).join(' · ')} />
            <Row label="Section / batch" value={[setup.section, setup.batch && `Batch ${setup.batch}`].filter(Boolean).join(' · ')} />
            <Row label="Term" value={setup.term} />
            <Row label="Students" value={`${result.students}`} />
          </tbody>
        </table>

        {setup.cos.some((c) => c.text) && (
          <div className="att-keep">
            <h2>Course outcomes</h2>
            <table>
              <tbody>
                {setup.cos.map((c) => (
                  <tr key={c.id}>
                    <th style={{ width: '10%' }}>{c.id}</th>
                    <td className="l">{c.text || '\u00a0'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="att-keep">
          <h2>Method and settings</h2>
          <table>
            <tbody>
              <Row label="Target" value={`A student attains a CO when they score at least ${setup.targetPercent}% of that CO's max marks.`} />
              <Row label="Levels" value={`${levels.map((l) => `Level ${l.level}: ≥ ${l.minPercent}% of students`).join('; ')}; else 0.`} />
              <Row label="Weights" value={`Direct = ${setup.cieWeight}% CIE + ${setup.seeWeight}% SEE. Final = ${setup.directWeight}% direct + ${setup.indirectWeight}% indirect (course exit survey, 1-3).`} />
              <Row
                label="Assessments"
                value={setup.assessments
                  .filter((a) => a.items.length)
                  .map((a) => `${a.name} (${a.type}): ${a.items.map((it) => `${it.column} → ${coLabel(it.co)} /${it.maxMarks}`).join(', ')}`)
                  .join('. ')}
              />
            </tbody>
          </table>
        </div>

        <div className="att-keep">
          <h2>CO attainment</h2>
          <table>
            <thead>
              <tr>
                <th rowSpan={2}>CO</th>
                <th colSpan={4}>CIE</th>
                <th colSpan={4}>SEE</th>
                <th rowSpan={2}>Direct</th>
                <th rowSpan={2}>Indirect</th>
                <th rowSpan={2}>Final</th>
              </tr>
              <tr>
                <th>Students</th><th>Absent</th><th>% ≥ target</th><th>Level</th>
                <th>Students</th><th>Absent</th><th>% ≥ target</th><th>Level</th>
              </tr>
            </thead>
            <tbody>
              {result.cos.map((c) => (
                <tr key={c.id}>
                  <th>{c.id}</th>
                  <td>{c.cie?.counted ?? '-'}</td><td>{c.cie?.absent ?? '-'}</td><td>{fmt(c.cie?.percent ?? null)}</td><td>{c.cie?.level ?? '-'}</td>
                  <td>{c.see?.counted ?? '-'}</td><td>{c.see?.absent ?? '-'}</td><td>{fmt(c.see?.percent ?? null)}</td><td>{c.see?.level ?? '-'}</td>
                  <td>{fmt(c.direct)}</td><td>{fmt(c.indirect)}</td><td style={{ fontWeight: 700 }}>{fmt(c.final)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.notes.map((n) => <p key={n} style={{ fontSize: 10, marginTop: 3 }}>Note: {n}</p>)}
        </div>

        <div className="att-keep">
          <h2>CO-PO / PSO mapping and attainment</h2>
          <table>
            <thead>
              <tr>
                <th>CO</th>
                {setup.outcomes.map((po) => <th key={po}>{po}</th>)}
              </tr>
            </thead>
            <tbody>
              {setup.cos.map((co) => (
                <tr key={co.id}>
                  <th>{co.id}</th>
                  {setup.outcomes.map((po) => <td key={po}>{setup.poMap[co.id]?.[po] || '-'}</td>)}
                </tr>
              ))}
              <tr>
                <th>Attained</th>
                {poResult.map((p) => <td key={p.id} style={{ fontWeight: 700 }}>{fmt(p.value)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="att-keep" style={{ display: 'flex', justifyContent: 'space-between', gap: 24, marginTop: 40 }}>
          {['Prepared by', 'Verified by'].map((label) => (
            <div key={label} style={{ flex: 1, fontSize: 11 }}>
              <div style={{ fontWeight: 700, marginBottom: 28 }}>{label}</div>
              <div style={{ borderTop: '1px solid #000', paddingTop: 3 }}>Name &amp; signature</div>
              <div style={{ marginTop: 18, borderTop: '1px solid #000', paddingTop: 3 }}>Date</div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
