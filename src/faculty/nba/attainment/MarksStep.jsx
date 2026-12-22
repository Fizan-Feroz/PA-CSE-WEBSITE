import React, { useMemo, useState } from 'react';
import { Upload, Plus, Trash2, Wand2, X, ShieldCheck } from 'lucide-react';
import {
  ALL_COS,
  readMark,
  columnMappings,
  applyColumnMappings,
  guessColumnMapping
} from '../../../../shared/attainment.js';
import { readFileText } from './files.js';
import { FIELD, FIELD_SM, LABEL, WELL, H3, TH, TD, BUTTON_PLAIN, BUTTON_PRIMARY } from './ui.js';

function columnStats(table, column) {
  let max = null;
  let absent = 0;
  let marked = 0;
  for (const rec of table.records) {
    const m = readMark(rec[column]);
    if (m.kind === 'mark') {
      marked += 1;
      max = max === null ? m.value : Math.max(max, m.value);
    } else if (m.kind === 'absent') absent += 1;
  }
  return { max, absent, marked };
}

export default function MarksStep({ setup, onChange, table, fileName, rawRows, headerIndex, onLoadText, onHeaderIndex, onClearMarks, onError }) {
  const [pasted, setPasted] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [bulk, setBulk] = useState({ assessmentId: '', co: '', maxMarks: '' });

  const headers = useMemo(() => table?.headers || [], [table]);
  const mappings = useMemo(() => columnMappings(setup), [setup]);
  const columns = useMemo(() => headers.filter((h) => h !== setup.usnColumn), [headers, setup.usnColumn]);
  const stats = useMemo(() => {
    const out = {};
    if (table) for (const c of columns) out[c] = columnStats(table, c);
    return out;
  }, [table, columns]);
  const missing = useMemo(() => Object.keys(mappings).filter((c) => table && !headers.includes(c)), [mappings, headers, table]);

  function writeMappings(next) {
    onChange({ assessments: applyColumnMappings(setup, next, headers).assessments });
  }

  function mapColumn(column, patch) {
    const current = mappings[column] || { assessmentId: '', co: '', maxMarks: '' };
    const merged = { ...current, ...patch };
    // A SEE total usually covers every CO.
    if (patch.assessmentId && !merged.co && setup.assessments.find((a) => a.id === patch.assessmentId)?.type === 'SEE') merged.co = ALL_COS;
    const next = { ...mappings };
    // A column without an assessment is not used.
    if (!merged.assessmentId) delete next[column];
    else next[column] = merged;
    writeMappings(next);
  }

  function applyBulk() {
    if (!selected.size) return;
    const next = { ...mappings };
    for (const column of selected) {
      const current = next[column] || { assessmentId: '', co: '', maxMarks: '' };
      const merged = {
        assessmentId: bulk.assessmentId === '__none' ? '' : bulk.assessmentId || current.assessmentId,
        co: bulk.co || current.co,
        maxMarks: bulk.maxMarks !== '' ? Number(bulk.maxMarks) : current.maxMarks
      };
      if (merged.assessmentId) next[column] = merged;
      else delete next[column];
    }
    writeMappings(next);
    setSelected(new Set());
  }

  function autoGuess() {
    const next = { ...mappings };
    let count = 0;
    for (const column of columns) {
      if (next[column]) continue;
      const g = guessColumnMapping(column, setup);
      if (!g.assessmentId) continue;
      next[column] = {
        assessmentId: g.assessmentId,
        co: g.co || (setup.assessments.find((a) => a.id === g.assessmentId)?.type === 'SEE' ? ALL_COS : ''),
        maxMarks: g.maxMarks === '' ? '' : g.maxMarks
      };
      count += 1;
    }
    writeMappings(next);
    if (!count) onError?.('No column names looked like IA / assignment / SEE columns. Map them by hand.');
  }

  function dropMissing() {
    const next = { ...mappings };
    for (const c of missing) delete next[c];
    writeMappings(next);
  }

  function toggle(column) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      return next;
    });
  }

  function setAssessment(id, patch) {
    onChange({ assessments: setup.assessments.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }

  function addAssessment() {
    let n = setup.assessments.length + 1;
    while (setup.assessments.some((a) => a.id === `a${n}`)) n += 1;
    onChange({ assessments: [...setup.assessments, { id: `a${n}`, name: `Assessment ${n}`, type: 'CIE', items: [] }] });
  }

  function removeAssessment(id) {
    onChange({ assessments: setup.assessments.filter((a) => a.id !== id) });
  }

  async function handleFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (/\.(xlsx?|ods)$/i.test(file.name)) {
      onError?.('That is a spreadsheet file. In Excel use File > Save As > "CSV (Comma delimited)", then upload the .csv.');
      return;
    }
    try {
      const text = await readFileText(file);
      onLoadText(text, file.name);
    } catch (err) {
      onError?.(err.message);
    }
  }

  const coOptions = (
    <>
      <option value="">CO?</option>
      {setup.cos.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}
      <option value={ALL_COS}>All COs</option>
    </>
  );

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 p-2.5 border-2 border-[#111111] rounded-[2px] bg-[#F5B700]/25 text-xs">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#102D69]" />
        <span>
          Marks are read and worked out only in this browser tab. They are never uploaded and never saved; closing or
          reloading the page clears them. Only the course setup (column names, max marks, weights, CO-PO map) can be saved.
        </span>
      </p>

      <div className={`${WELL} space-y-3`}>
        <h3 className={H3}>ERP marks export</h3>
        <p className="text-xs text-[#111111]/75">
          Open the ERP export in Excel and use File &gt; Save As &gt; CSV, then upload it here, or copy the cells and paste them below.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${BUTTON_PRIMARY} relative`}>
            <Upload className="w-3.5 h-3.5" />
            <span>Upload CSV</span>
            <input type="file" accept=".csv,text/csv,.txt" onChange={handleFile} className="sr-only" />
          </label>
          {table && (
            <>
              <span className="font-mono text-xs">{fileName || 'Pasted marks'} · {table.records.length} rows · {table.headers.length} columns</span>
              <button type="button" onClick={onClearMarks} className={BUTTON_PLAIN}>
                <X className="w-3.5 h-3.5" />
                <span>Clear marks</span>
              </button>
            </>
          )}
        </div>
        <details>
          <summary className="font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer">Paste instead</summary>
          <div className="mt-2 space-y-2">
            <label htmlFor="att-paste" className="sr-only">Paste marks</label>
            <textarea
              id="att-paste"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={5}
              placeholder={'USN,IA1 Q1,IA1 Q2,...\n4PA23CS001,8,AB,...'}
              className={`${FIELD} font-mono text-xs`}
            />
            <button
              type="button"
              disabled={!pasted.trim()}
              onClick={() => {
                // Cells copied from Excel arrive tab-separated.
                const text = pasted.includes('\t') && !pasted.includes(',') ? pasted.replace(/\t/g, ',') : pasted;
                onLoadText(text, '');
                setPasted('');
              }}
              className={BUTTON_PLAIN}
            >
              Use pasted marks
            </button>
          </div>
        </details>

        {table && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="att-header-row" className={LABEL}>Header row (column names)</label>
              <select id="att-header-row" value={headerIndex} onChange={(e) => onHeaderIndex(Number(e.target.value))} className={FIELD}>
                {rawRows.slice(0, 20).map((row, i) => (
                  <option key={i} value={i}>
                    Row {i + 1}: {row.filter((c) => String(c).trim()).slice(0, 4).join(' | ').slice(0, 60) || '(blank)'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="att-usn" className={LABEL}>USN column</label>
              <select id="att-usn" value={setup.usnColumn} onChange={(e) => onChange({ usnColumn: e.target.value })} className={FIELD}>
                <option value="">Choose</option>
                {headers.map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </div>
          </div>
        )}
      </div>

      <div className={WELL}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className={H3}>Assessments</h3>
          <button type="button" onClick={addAssessment} className={BUTTON_PLAIN}>
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {setup.assessments.map((a) => (
            <li key={a.id} className="flex items-center gap-2">
              <label htmlFor={`att-as-${a.id}`} className="sr-only">Assessment name</label>
              <input id={`att-as-${a.id}`} value={a.name} onChange={(e) => setAssessment(a.id, { name: e.target.value })} className={FIELD} />
              <label htmlFor={`att-as-type-${a.id}`} className="sr-only">{a.name} type</label>
              <select id={`att-as-type-${a.id}`} value={a.type} onChange={(e) => setAssessment(a.id, { type: e.target.value })} className={`${FIELD} w-24`}>
                <option value="CIE">CIE</option>
                <option value="SEE">SEE</option>
              </select>
              <span className="font-mono text-[11px] w-14 shrink-0 text-right">{a.items.length} col</span>
              <button type="button" onClick={() => removeAssessment(a.id)} aria-label={`Remove ${a.name}`} className="p-1.5 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-[#991B1B] cursor-pointer">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-[#111111]/70 mt-2">
          A SEE total that covers every CO can be mapped to "All COs". Absent marks (AB, A, -, blank) are left out per student.
        </p>
      </div>

      {missing.length > 0 && (
        <div className="p-2.5 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] flex flex-wrap items-center gap-2">
          <span>{missing.length} mapped column{missing.length === 1 ? ' is' : 's are'} not in this file: {missing.slice(0, 5).join(', ')}{missing.length > 5 ? ' ...' : ''}</span>
          <button type="button" onClick={dropMissing} className={BUTTON_PLAIN}>Drop them</button>
        </div>
      )}

      {table && (
        <div className={`${WELL} space-y-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={H3}>Map columns</h3>
            <button type="button" onClick={autoGuess} className={BUTTON_PLAIN}>
              <Wand2 className="w-3.5 h-3.5" />
              <span>Guess from names</span>
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-2 p-2 border-2 border-dashed border-[#111111] rounded-[2px] bg-[#F6F2EB]">
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider self-center">{selected.size} selected:</span>
            <label className="text-[11px]">
              <span className="sr-only">Assessment for selected columns</span>
              <select value={bulk.assessmentId} onChange={(e) => setBulk({ ...bulk, assessmentId: e.target.value })} className={FIELD_SM}>
                <option value="">Assessment (keep)</option>
                {setup.assessments.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                <option value="__none">Not used</option>
              </select>
            </label>
            <label className="text-[11px]">
              <span className="sr-only">CO for selected columns</span>
              <select value={bulk.co} onChange={(e) => setBulk({ ...bulk, co: e.target.value })} className={FIELD_SM}>
                <option value="">CO (keep)</option>
                {setup.cos.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}
                <option value={ALL_COS}>All COs</option>
              </select>
            </label>
            <label className="text-[11px]">
              <span className="sr-only">Max marks for selected columns</span>
              <input type="number" min="0" step="any" value={bulk.maxMarks} onChange={(e) => setBulk({ ...bulk, maxMarks: e.target.value })} placeholder="Max (keep)" className={`${FIELD_SM} w-24`} />
            </label>
            <button type="button" onClick={applyBulk} disabled={!selected.size} className={BUTTON_PRIMARY}>Apply</button>
            <button type="button" onClick={() => setSelected(new Set(columns))} className={BUTTON_PLAIN}>All</button>
            <button type="button" onClick={() => setSelected(new Set())} disabled={!selected.size} className={BUTTON_PLAIN}>None</button>
          </div>

          <div className="overflow-x-auto border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] max-h-[28rem] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#E6DED4] sticky top-0">
                <tr>
                  <th scope="col" className={TH}><span className="sr-only">Select</span></th>
                  <th scope="col" className={TH}>Column</th>
                  <th scope="col" className={TH}>Highest · absent</th>
                  <th scope="col" className={TH}>Assessment</th>
                  <th scope="col" className={TH}>CO</th>
                  <th scope="col" className={TH}>Max</th>
                </tr>
              </thead>
              <tbody>
                {columns.map((column) => {
                  const m = mappings[column];
                  const st = stats[column];
                  const over = m && st?.max !== null && Number(m.maxMarks) > 0 && st.max > Number(m.maxMarks);
                  return (
                    <tr key={column} className={`border-t border-[#111111]/30 ${m ? '' : 'opacity-70'}`}>
                      <td className={TD}>
                        <input type="checkbox" checked={selected.has(column)} onChange={() => toggle(column)} aria-label={`Select ${column}`} className="w-4 h-4 accent-[#102D69]" />
                      </td>
                      <td className={`${TD} font-mono break-all min-w-[8rem]`}>{column}</td>
                      <td className={`${TD} font-mono whitespace-nowrap ${over ? 'text-[#991B1B] font-bold' : ''}`}>
                        {st?.marked ? st.max : '-'} · {st?.absent ?? 0}
                      </td>
                      <td className={TD}>
                        <select aria-label={`Assessment for ${column}`} value={m?.assessmentId || ''} onChange={(e) => mapColumn(column, { assessmentId: e.target.value })} className={FIELD_SM}>
                          <option value="">Not used</option>
                          {setup.assessments.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.type})</option>)}
                        </select>
                      </td>
                      <td className={TD}>
                        <select aria-label={`CO for ${column}`} value={m?.co || ''} disabled={!m} onChange={(e) => mapColumn(column, { co: e.target.value })} className={FIELD_SM}>
                          {coOptions}
                        </select>
                      </td>
                      <td className={TD}>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label={`Max marks for ${column}`}
                          value={m?.maxMarks || ''}
                          disabled={!m}
                          onChange={(e) => mapColumn(column, { maxMarks: e.target.value === '' ? '' : Number(e.target.value) })}
                          className={`${FIELD_SM} w-20`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-[#111111]/70">
            "Highest" is the top mark in the file, to help set max marks; red means it is above the max you set. Columns you leave
            as "Not used" (names, totals) are ignored.
          </p>
        </div>
      )}
    </div>
  );
}
