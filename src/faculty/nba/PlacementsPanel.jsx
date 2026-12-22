import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Briefcase, Download, Pencil, Plus, RefreshCw, Save, ShieldCheck, Trash2, X } from 'lucide-react';
import { PLACEMENT_KINDS, toCsv } from '../../../shared/nba.js';
import { decideProposal, fetchContentCollections, submitContentOps } from '../api';
import { routeApiError } from '../portalUtils';
import ContentReviewCard from '../ContentReviewCard';
import { addOp, newRecordId, removeOp, updateOp } from '../contentUtils';
import {
  KIND_OPTIONS,
  checkPlacementForm,
  companyLabel,
  emptyPlacementForm,
  formatLpa,
  placementCsvRows,
  placementFields,
  placementReviewRows,
  placementToForm,
  placementTotals,
  recentAcademicYears,
  recordsForYear,
  yearsWithRecords
} from './placementsUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

const RECENT_YEARS = recentAcademicYears(new Date());

function downloadCsv(rows, name) {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Total({ label, value }) {
  return (
    <div className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] px-3 py-2 min-w-0">
      <div className="font-heading text-4xl font-bold leading-none text-[#102D69]">{value}</div>
      <div className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]/75 mt-1">{label}</div>
    </div>
  );
}

export default function PlacementsPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [records, setRecords] = useState([]);
  const [year, setYear] = useState(RECENT_YEARS[0]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, form, original }
  const [review, setReview] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadRecords = useCallback(async () => {
    const collections = await fetchContentCollections(token);
    return Array.isArray(collections?.placements) ? collections.placements : [];
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    loadRecords()
      .then((next) => {
        if (!cancelled) setRecords(next);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadRecords]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    loadRecords()
      .then((next) => setRecords(next))
      .finally(() => setLoading(false));
  }

  const yearOptions = useMemo(
    () => [...new Set([...RECENT_YEARS, ...yearsWithRecords(records)])].sort((a, b) => b.localeCompare(a)),
    [records]
  );
  const rows = useMemo(() => recordsForYear(records, year), [records, year]);
  const totals = useMemo(() => placementTotals(records, year), [records, year]);

  function selectYear(next) {
    setYear(next);
    setEditor(null);
    setErrorMessage('');
    setNotice('');
  }

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId('pl'), form: emptyPlacementForm(), original: null });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'edit', id: record.id, form: placementToForm(record), original: record });
  }

  function updateForm(key, value) {
    setEditor((current) => (current ? { ...current, form: { ...current.form, [key]: value } } : current));
  }

  async function sendOps(ops, heading, reviewRows) {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await submitContentOps(token, { ops });
      setReview({ heading, rows: reviewRows, proposal: result.proposal, canApprove: Boolean(result.canApprove) });
      setEditor(null);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function handleSave(event) {
    event.preventDefault();
    if (!editor) return;
    const problem = checkPlacementForm(editor.form);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    const academicYear = editor.original?.academicYear || year;
    const fields = placementFields(editor.form, academicYear);
    const reviewRows = placementReviewRows(fields);
    if (editor.mode === 'add') {
      sendOps([addOp('placements', editor.id, fields)], `New ${academicYear} record submitted`, reviewRows);
      return;
    }
    const original = editor.original;
    const changed = Object.keys(fields).some((key) => String(fields[key] ?? '') !== String(original[key] ?? ''));
    if (!changed) {
      setErrorMessage('Nothing has changed, so there is nothing to submit.');
      return;
    }
    sendOps([updateOp('placements', editor.id, fields)], `Edit to ${academicYear} record submitted`, reviewRows);
  }

  function handleRemove(record) {
    if (!window.confirm(`Remove "${record.company}" (${PLACEMENT_KINDS[record.kind]}, ${record.academicYear})? The removal waits for approval.`)) return;
    sendOps(
      [removeOp('placements', record.id)],
      'Removal submitted',
      [['Record', `${record.company} · ${PLACEMENT_KINDS[record.kind]} · ${record.academicYear}`]]
    );
  }

  async function handlePublish(current) {
    if (!current.proposal?.id) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await decideProposal(token, { action: 'approve', id: current.proposal.id });
      if (!result.ok) {
        setErrorMessage(result.error || 'Could not publish this change.');
        return;
      }
      setNotice('Published. The public site shows it after the next page load.');
      setReview(null);
      refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function exportCsv(all) {
    const list = all ? records : rows;
    if (list.length === 0) return;
    downloadCsv(placementCsvRows(list), all ? 'pace-cse-placements-all-years.csv' : `pace-cse-placements-${year}.csv`);
  }

  const editorTitle = editor?.mode === 'edit' ? 'Edit record' : `New record for ${year}`;
  const isHigherStudies = editor?.form.kind === 'higher-studies';

  return (
    <section
      aria-labelledby="placements-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Briefcase className="w-3.5 h-3.5" />
            <span>NBA · PLACEMENTS</span>
          </div>
          <h2 id="placements-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Placements &amp; higher studies
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Offers, internships and higher-studies admissions per academic year. Every change waits for HOD approval.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] text-xs flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#102D69]" />
        <span>
          Records hold <strong>counts only</strong>, never student names or other student details. Names stay off the site
          until the college gives written approval for publishing student data.
        </span>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <label htmlFor="placements-year" className={LABEL_CLASS}>Academic year</label>
          <select
            id="placements-year"
            value={year}
            onChange={(event) => selectYear(event.target.value)}
            disabled={busy}
            className={`${FIELD_CLASS} w-auto font-mono`}
          >
            {yearOptions.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => exportCsv(false)} disabled={rows.length === 0} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <Download className="w-3.5 h-3.5" />
            <span>CSV · {year}</span>
          </button>
          <button type="button" onClick={() => exportCsv(true)} disabled={records.length === 0} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <Download className="w-3.5 h-3.5" />
            <span>CSV · all years</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label={`Totals for ${year}`}>
        <Total label="Placement offers" value={totals.offers} />
        <Total label="Companies" value={totals.companies} />
        <Total label="Internships" value={totals.internships} />
        <Total label="Higher studies" value={totals.higherStudies} />
      </div>

      {errorMessage && (
        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] text-xs text-[#166534] font-medium">
          {notice}
        </div>
      )}

      <ContentReviewCard review={review} busy={busy} onPublish={handlePublish} onDismiss={() => setReview(null)} />

      {editor && (
        <form
          onSubmit={handleSave}
          aria-label={editorTitle}
          className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">{editorTitle}</h3>
            <button type="button" onClick={() => setEditor(null)} aria-label="Close form" className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1 min-w-0">
              <label htmlFor="placement-kind" className={LABEL_CLASS}>Kind</label>
              <select id="placement-kind" value={editor.form.kind} onChange={(e) => updateForm('kind', e.target.value)} className={FIELD_CLASS}>
                {KIND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="placement-company" className={LABEL_CLASS}>{companyLabel(editor.form.kind)}</label>
              <input
                id="placement-company"
                type="text"
                maxLength={120}
                value={editor.form.company}
                onChange={(e) => updateForm('company', e.target.value)}
                placeholder={isHigherStudies ? 'e.g. M.Tech, name of university' : ''}
                className={FIELD_CLASS}
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="placement-offers" className={LABEL_CLASS}>{isHigherStudies ? 'Students admitted' : 'Offers'}</label>
              <input
                id="placement-offers"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={editor.form.offers}
                onChange={(e) => updateForm('offers', e.target.value)}
                className={FIELD_CLASS}
              />
            </div>
            {!isHigherStudies && (
              <div className="space-y-1 min-w-0">
                <label htmlFor="placement-ctc" className={LABEL_CLASS}>CTC in LPA (optional)</label>
                <input
                  id="placement-ctc"
                  type="text"
                  inputMode="decimal"
                  value={editor.form.ctcLpa}
                  onChange={(e) => updateForm('ctcLpa', e.target.value)}
                  placeholder="e.g. 4.5"
                  className={FIELD_CLASS}
                />
              </div>
            )}
            <div className="space-y-1 min-w-0 md:col-span-2">
              <label htmlFor="placement-notes" className={LABEL_CLASS}>Notes (internal, not shown publicly)</label>
              <input
                id="placement-notes"
                type="text"
                maxLength={300}
                value={editor.form.notes}
                onChange={(e) => updateForm('notes', e.target.value)}
                placeholder="Source of the count, drive date, etc. No student names."
                className={FIELD_CLASS}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Save className="w-3.5 h-3.5" />
              <span>{busy ? 'Submitting...' : 'Submit for approval'}</span>
            </button>
            <button type="button" onClick={() => setEditor(null)} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <span>Cancel</span>
            </button>
          </div>
        </form>
      )}

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading records...</p>}

      {!loading && (
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {year} records <span className="text-[#111111]/60">({rows.length})</span>
            </h3>
            <button type="button" onClick={startAdd} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Plus className="w-3.5 h-3.5" />
              <span>Add record</span>
            </button>
          </div>
          {rows.length === 0 ? (
            <p className="text-xs text-[#111111]/70">No records for {year} yet.</p>
          ) : (
            <div className="overflow-x-auto border-2 border-[#111111] rounded-[2px]">
              <table className="w-full text-xs min-w-[640px]">
                <thead className="bg-[#111111] text-[#F6F2EB] font-tech uppercase tracking-wider text-[11px]">
                  <tr>
                    <th scope="col" className="text-left px-3 py-2">Company / university</th>
                    <th scope="col" className="text-left px-3 py-2">Kind</th>
                    <th scope="col" className="text-right px-3 py-2">Offers</th>
                    <th scope="col" className="text-right px-3 py-2">CTC</th>
                    <th scope="col" className="text-left px-3 py-2">Notes</th>
                    <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((record) => (
                    <tr key={record.id} className="border-t-2 border-[#111111] bg-[#F6F2EB] align-top">
                      <td className="px-3 py-2 font-semibold break-words">{record.company}</td>
                      <td className="px-3 py-2 font-tech font-bold uppercase tracking-wider text-[11px]">{PLACEMENT_KINDS[record.kind]}</td>
                      <td className="px-3 py-2 text-right font-mono">{record.offers}</td>
                      <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{formatLpa(record.ctcLpa) || '—'}</td>
                      <td className="px-3 py-2 text-[#111111]/75 break-words">{record.notes || ''}</td>
                      <td className="px-3 py-2">
                        <div className="flex gap-2 justify-end">
                          <button
                            type="button"
                            onClick={() => startEdit(record)}
                            disabled={busy}
                            aria-label={`Edit ${record.company}`}
                            className={`${BUTTON_CLASS} px-2 py-1 bg-[#F6F2EB] text-[#111111]`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemove(record)}
                            disabled={busy}
                            aria-label={`Remove ${record.company}`}
                            className={`${BUTTON_CLASS} px-2 py-1 bg-[#F6F2EB] text-[#991B1B]`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {totals.highestCtc > 0 && (
            <p className="text-xs text-[#111111]/75">Highest CTC recorded for {year}: <span className="font-mono font-bold">{formatLpa(totals.highestCtc)}</span></p>
          )}
        </div>
      )}
    </section>
  );
}
