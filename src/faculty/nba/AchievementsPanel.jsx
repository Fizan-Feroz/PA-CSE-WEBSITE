import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, ExternalLink, Pencil, Plus, RefreshCw, Save, Trash2, Trophy, X } from 'lucide-react';
import bundledAchievements from '../../data/content/achievements.json' with { type: 'json' };
import { decideProposal, fetchContentCollections, submitContentOps } from '../api';
import { routeApiError } from '../portalUtils';
import ContentReviewCard from '../ContentReviewCard';
import { addOp, newRecordId, removeOp, updateOp } from '../contentUtils';
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_OWNERS, STUDENT_NAMES_APPROVED, academicYearOf, toCsv } from '../../../shared/nba.js';
import {
  achievementCsvRows,
  achievementDiffRows,
  achievementFields,
  achievementToForm,
  achievementYears,
  categoryLabel,
  checkAchievementForm,
  emptyAchievementForm,
  filterAchievements,
  ownerLabel
} from '../../../shared/nbaRecords.js';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

const NO_FILTERS = { year: '', owner: '', category: '' };
const BUNDLED = Array.isArray(bundledAchievements) ? bundledAchievements : [];

function downloadCsv(text, filename) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function AchievementsPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [records, setRecords] = useState(BUNDLED);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, form, original }
  const [review, setReview] = useState(null);

  const years = useMemo(() => achievementYears(records), [records]);
  const visible = useMemo(() => filterAchievements(records, filters), [records, filters]);
  const filtered = Boolean(filters.year || filters.owner || filters.category);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  // Saved records from /api/content, falling back to the bundled (empty) file.
  const loadRecords = useCallback(async () => {
    const collections = await fetchContentCollections();
    const saved = collections?.achievements;
    return Array.isArray(saved) ? saved : BUNDLED;
  }, []);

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

  function setFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId('ach'), form: emptyAchievementForm(), original: null });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'edit', id: record.id, form: achievementToForm(record), original: record });
  }

  function updateForm(key, value) {
    setEditor((current) => (current ? { ...current, form: { ...current.form, [key]: value } } : current));
  }

  async function sendOps(ops, heading, rows) {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await submitContentOps(token, { ops });
      setReview({ heading, rows, proposal: result.proposal, canApprove: Boolean(result.canApprove) });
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
    const problem = checkAchievementForm(editor.form);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    const fields = achievementFields(editor.form);
    const rows = achievementDiffRows(fields, editor.original);
    if (editor.mode === 'edit') {
      if (rows.length === 0) {
        setErrorMessage('Nothing has changed, so there is nothing to submit.');
        return;
      }
      sendOps([updateOp('achievements', editor.id, fields)], 'Edit to achievement submitted', rows);
    } else {
      sendOps([addOp('achievements', editor.id, fields)], 'New achievement submitted', rows);
    }
  }

  function handleRemove(record) {
    if (!window.confirm(`Remove "${record.title}"? The removal waits for approval.`)) return;
    sendOps([removeOp('achievements', record.id)], 'Removal of achievement submitted', [['Achievement', record.title]]);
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

  function handleExport() {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const stamp = new Date().toISOString().slice(0, 10);
    const scope = [filters.year, filters.owner, filters.category].filter(Boolean).join('-') || 'all';
    downloadCsv(toCsv(achievementCsvRows(visible, { origin })), `pace-cse-achievements-${scope}-${stamp}.csv`);
  }

  const editorTitle = editor?.mode === 'edit' ? 'Edit achievement' : 'New achievement';

  function renderEditor() {
    const { form } = editor;
    const formYear = academicYearOf(form.date);
    const input = (key, label, props = {}) => (
      <div className={`space-y-1 min-w-0 ${props.wide ? 'md:col-span-2' : ''}`}>
        <label htmlFor={`ach-${key}`} className={LABEL_CLASS}>{label}</label>
        <input
          id={`ach-${key}`}
          type={props.type || 'text'}
          value={form[key]}
          onChange={(event) => updateForm(key, event.target.value)}
          className={FIELD_CLASS}
          placeholder={props.placeholder}
        />
        {props.help && <p className="text-[11px] text-[#111111]/70">{props.help}</p>}
      </div>
    );
    const select = (key, label, options, withBlank) => (
      <div className="space-y-1 min-w-0">
        <label htmlFor={`ach-${key}`} className={LABEL_CLASS}>{label}</label>
        <select
          id={`ach-${key}`}
          value={form[key]}
          onChange={(event) => updateForm(key, event.target.value)}
          className={FIELD_CLASS}
        >
          {withBlank && <option value="">Choose...</option>}
          {Object.entries(options).map(([value, text]) => (
            <option key={value} value={value}>{text}</option>
          ))}
        </select>
      </div>
    );
    const studentHelp = form.owner === 'student' && !STUDENT_NAMES_APPROVED
      ? 'Kept for the NBA file. The public site shows "Student achievement" without names until the college approves publishing student data.'
      : '';

    return (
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
          {input('title', 'Title', { wide: true })}
          {select('category', 'Category', ACHIEVEMENT_CATEGORIES, true)}
          {select('owner', 'Owner', ACHIEVEMENT_OWNERS, false)}
          {input('people', form.owner === 'student' ? 'Student names or team' : 'Faculty names', { wide: true, help: studentHelp })}
          <div className="space-y-1 min-w-0">
            <label htmlFor="ach-date" className={LABEL_CLASS}>Date</label>
            <input
              id="ach-date"
              type="date"
              value={form.date}
              onChange={(event) => updateForm('date', event.target.value)}
              className={FIELD_CLASS}
            />
          </div>
          <div className="space-y-1 min-w-0">
            <span className={LABEL_CLASS}>Academic year</span>
            <p className="px-3 py-2 border-2 border-dashed border-[#111111]/50 rounded-[2px] font-mono text-sm min-h-[40px]" aria-live="polite">
              {formYear || '—'}
            </p>
            <p className="text-[11px] text-[#111111]/70">Filled from the date (June to May).</p>
          </div>
          <div className="space-y-1 min-w-0 md:col-span-2">
            <label htmlFor="ach-description" className={LABEL_CLASS}>Description (optional)</label>
            <textarea
              id="ach-description"
              rows={3}
              value={form.description}
              onChange={(event) => updateForm('description', event.target.value)}
              className={FIELD_CLASS}
            />
          </div>
          {input('evidenceUrl', 'Evidence link (optional)', {
            wide: true,
            type: 'url',
            placeholder: 'https://drive.google.com/...',
            help: 'A Drive link to the certificate, paper or letter, shared so the NBA team can open it, or a /api/files/... link.'
          })}
          {input('nbaCriterion', 'NBA criterion (optional)', {
            help: 'The SAR criterion this supports, numbered as in the SAR format your visit uses.'
          })}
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
    );
  }

  function renderItem(record) {
    const meta = [categoryLabel(record.category), ownerLabel(record.owner), record.date, record.academicYear]
      .filter(Boolean)
      .join(' · ');
    return (
      <li key={record.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 space-y-1">
            <h3 className="font-semibold text-sm break-words">{record.title}</h3>
            <p className="text-xs text-[#111111]/75 break-words">{meta}</p>
            {record.people && <p className="text-xs break-words">{record.people}</p>}
            <div className="flex flex-wrap gap-2 items-center">
              {record.nbaCriterion && (
                <span className="font-tech text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#E6DED4]">
                  Criterion {record.nbaCriterion}
                </span>
              )}
              {record.evidenceUrl ? (
                <a
                  href={record.evidenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] underline underline-offset-2"
                >
                  <ExternalLink className="w-3 h-3" />
                  Evidence
                </a>
              ) : (
                <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">No evidence link</span>
              )}
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => startEdit(record)}
              disabled={busy}
              aria-label={`Edit ${record.title}`}
              className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => handleRemove(record)}
              disabled={busy}
              aria-label={`Remove ${record.title}`}
              className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B]`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      </li>
    );
  }

  const filterSelect = (key, label, options) => (
    <div className="space-y-1 min-w-0">
      <label htmlFor={`ach-filter-${key}`} className={LABEL_CLASS}>{label}</label>
      <select
        id={`ach-filter-${key}`}
        value={filters[key]}
        onChange={(event) => setFilter(key, event.target.value)}
        className={FIELD_CLASS}
      >
        <option value="">All</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </div>
  );

  return (
    <section
      aria-labelledby="achievements-panel-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Trophy className="w-3.5 h-3.5" />
            <span>NBA RECORDS</span>
          </div>
          <h2 id="achievements-panel-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Achievements
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Papers, FDPs, competitions, certifications, awards, patents and grants, kept year by year for the SAR.
            Every change waits for approval before it is public.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={loading || visible.length === 0}
            className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div role="group" aria-label="Filter achievements" className="grid gap-3 sm:grid-cols-3 min-w-0">
        {filterSelect('year', 'Academic year', years.map((year) => [year, year]))}
        {filterSelect('owner', 'Owner', Object.entries(ACHIEVEMENT_OWNERS))}
        {filterSelect('category', 'Category', Object.entries(ACHIEVEMENT_CATEGORIES))}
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

      {editor && renderEditor()}

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading achievements...</p>}

      {!loading && (
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              Records{' '}
              <span className="text-[#111111]/60">
                ({filtered ? `${visible.length} of ${records.length}` : records.length})
              </span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {filtered && (
                <button type="button" onClick={() => setFilters(NO_FILTERS)} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                  <X className="w-3.5 h-3.5" />
                  <span>Clear filters</span>
                </button>
              )}
              <button
                type="button"
                onClick={startAdd}
                disabled={busy || Boolean(editor)}
                className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add achievement</span>
              </button>
            </div>
          </div>
          {visible.length === 0 ? (
            <p className="text-xs text-[#111111]/70">{records.length === 0 ? 'None yet.' : 'No records match these filters.'}</p>
          ) : (
            <ul className="space-y-3 min-w-0">{visible.map(renderItem)}</ul>
          )}
        </div>
      )}
    </section>
  );
}
