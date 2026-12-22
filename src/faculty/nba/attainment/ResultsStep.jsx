import React from 'react';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import { fmt } from '../../../../shared/attainment.js';
import { WELL, H3, TH, TD, BUTTON_PLAIN, BUTTON_PRIMARY } from './ui.js';

const STEP_FOR = { course: 'Course', marks: 'Marks', settings: 'Settings' };

function levelCell(side) {
  if (!side) return <span className="text-ink/65">-</span>;
  return (
    <span className="font-mono">
      {fmt(side.percent, 1)}% <span className="font-bold">L{side.level ?? '-'}</span>
    </span>
  );
}

export default function ResultsStep({ setup, result, poResult, problems, onGoTo, onDownloadCsv, onPrint }) {
  const errors = problems.filter((p) => p.level === 'error');
  const warnings = problems.filter((p) => p.level === 'warning');

  if (errors.length || !result) {
    return (
      <div className="space-y-3">
        <div role="alert" className="p-3 border-2 border-ink rounded-[2px] bg-danger-bg-soft text-xs text-danger space-y-1.5">
          <p className="flex items-center gap-1.5 font-tech text-sm font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" /> Fix these first
          </p>
          <ul className="list-disc pl-5 space-y-1">
            {errors.map((p, i) => (
              <li key={i}>
                {p.message}
                {p.step && (
                  <button type="button" onClick={() => onGoTo(p.step)} className="ml-1 underline font-bold cursor-pointer">
                    Go to {STEP_FOR[p.step]}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs">
          <span className="font-mono font-bold">{setup.courseCode}</span> {setup.courseTitle} · {setup.section} ·{' '}
          {setup.kind === 'lab' ? 'Lab' : 'Theory'} · {result.students} students
          {result.skippedRows ? ` (${result.skippedRows} rows without USN skipped)` : ''}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onDownloadCsv} className={BUTTON_PLAIN}>
            <Download className="w-3.5 h-3.5" /> <span>Results CSV</span>
          </button>
          <button type="button" onClick={onPrint} className={BUTTON_PRIMARY}>
            <Printer className="w-3.5 h-3.5" /> <span>Print sheet</span>
          </button>
        </div>
      </div>

      {warnings.length > 0 && (
        <ul className="p-2.5 border-2 border-ink rounded-[2px] bg-saffron/25 text-xs list-disc pl-6 space-y-0.5">
          {warnings.map((p, i) => <li key={i}>{p.message}</li>)}
        </ul>
      )}

      <div className={WELL}>
        <h3 className={`${H3} mb-2`}>CO attainment</h3>
        <div className="overflow-x-auto border-2 border-ink rounded-[2px] bg-paper-50">
          <table className="w-full text-xs">
            <thead className="bg-paper">
              <tr>
                <th scope="col" className={TH}>CO</th>
                <th scope="col" className={TH}>Students (absent)</th>
                <th scope="col" className={TH}>CIE % at target · level</th>
                <th scope="col" className={TH}>SEE % at target · level</th>
                <th scope="col" className={TH}>Direct</th>
                <th scope="col" className={TH}>Indirect</th>
                <th scope="col" className={TH}>Final</th>
              </tr>
            </thead>
            <tbody>
              {result.cos.map((c) => (
                <tr key={c.id} className="border-t border-ink/30">
                  <th scope="row" className={`${TD} font-mono text-left`}>{c.id}</th>
                  <td className={`${TD} font-mono whitespace-nowrap`}>
                    {c.cie ? `CIE ${c.cie.counted} (${c.cie.absent})` : 'CIE -'}
                    <br />
                    {c.see ? `SEE ${c.see.counted} (${c.see.absent})` : 'SEE -'}
                  </td>
                  <td className={TD}>{levelCell(c.cie)}</td>
                  <td className={TD}>{levelCell(c.see)}</td>
                  <td className={`${TD} font-mono`}>{fmt(c.direct)}</td>
                  <td className={`${TD} font-mono`}>{fmt(c.indirect)}</td>
                  <td className={`${TD} font-mono font-bold text-sm`} title={c.notes.join(' ')}>
                    {fmt(c.final)}
                    {c.basis === 'direct' && setup.indirectWeight > 0 && <span className="ml-1 font-tech text-xs font-bold uppercase text-cobalt">direct</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-2 text-xs text-ink/75 list-disc pl-5 space-y-0.5">
          {result.notes.map((n) => <li key={n}>{n}</li>)}
          {result.cos.flatMap((c) => c.notes.filter((n) => !/direct only/.test(n)).map((n) => <li key={`${c.id}-${n}`}>{c.id}: {n}</li>))}
        </ul>
      </div>

      <div className={WELL}>
        <h3 className={`${H3} mb-2`}>PO / PSO attainment</h3>
        <div className="overflow-x-auto border-2 border-ink rounded-[2px] bg-paper-50">
          <table className="text-xs">
            <thead className="bg-paper">
              <tr>
                {poResult.map((p) => <th key={p.id} scope="col" className={`${TH} text-center font-mono`}>{p.id}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                {poResult.map((p) => (
                  <td key={p.id} className={`${TD} text-center font-mono ${p.value === null ? 'text-ink/65' : 'font-bold'}`}>{fmt(p.value)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-ink/75">
          Each PO/PSO = sum(mapping × CO final) ÷ sum(mapping) over the COs mapped to it. "-" means no CO is mapped.
        </p>
      </div>
    </div>
  );
}
