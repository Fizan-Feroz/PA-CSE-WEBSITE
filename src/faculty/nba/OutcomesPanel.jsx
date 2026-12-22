import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Info, ListPlus, Plus, RefreshCw, Save, Target, Trash2, Undo2 } from 'lucide-react';
import bundledOutcomes from '../../data/content/outcomes.json' with { type: 'json' };
import { decideProposal, fetchContentCollections, submitContentOps } from '../api';
import { routeApiError } from '../portalUtils';
import ContentReviewCard from '../ContentReviewCard';
import {
  NBA_PO_HEADINGS,
  OUTCOME_LISTS,
  OUTCOME_TEXT_MAX,
  checkOutcomeTexts,
  normalizeOutcomes,
  outcomeDiffRows,
  outcomesFromTexts,
  outcomesUpdateOp
} from '../../../shared/nbaRecords.js';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const ICON_BUTTON_CLASS =
  'inline-flex items-center justify-center w-8 h-8 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#E6DED4]';

const BUNDLED = normalizeOutcomes(bundledOutcomes);

const textsOf = (rows) => ({
  peos: rows.peos.map((row) => row.text),
  pos: rows.pos.map((row) => row.text),
  psos: rows.psos.map((row) => row.text)
});

export default function OutcomesPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const nextKey = useRef(0);
  const makeRow = useCallback((text) => {
    nextKey.current += 1;
    return { key: `row-${nextKey.current}`, text };
  }, []);
  const toRows = useCallback(
    (outcomes) => Object.fromEntries(OUTCOME_LISTS.map(({ key }) => [key, outcomes[key].map((item) => makeRow(item.text))])),
    [makeRow]
  );

  const [current, setCurrent] = useState(BUNDLED);
  const [rows, setRows] = useState({ peos: [], pos: [], psos: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState(null);
  const [showPoNote, setShowPoNote] = useState(false);

  const next = useMemo(() => outcomesFromTexts(textsOf(rows)), [rows]);
  const changes = useMemo(() => outcomeDiffRows(next, current), [next, current]);
  const dirty = changes.length > 0;

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadOutcomes = useCallback(async () => {
    const collections = await fetchContentCollections();
    const saved = collections?.outcomes;
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? normalizeOutcomes(saved) : BUNDLED;
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadOutcomes()
      .then((loaded) => {
        if (cancelled) return;
        setCurrent(loaded);
        setRows(toRows(loaded));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadOutcomes, toRows]);

  function refresh() {
    if (dirty && !window.confirm('Reload the published outcomes? Your unsaved edits will be lost.')) return;
    setLoading(true);
    setErrorMessage('');
    loadOutcomes()
      .then((loaded) => {
        setCurrent(loaded);
        setRows(toRows(loaded));
      })
      .finally(() => setLoading(false));
  }

  function discard() {
    if (!window.confirm('Discard your edits and go back to the published outcomes?')) return;
    setRows(toRows(current));
    setErrorMessage('');
  }

  function edit(listKey, change) {
    setNotice('');
    setRows((state) => ({ ...state, [listKey]: change(state[listKey]) }));
  }

  const addRow = (listKey) => edit(listKey, (list) => [...list, makeRow('')]);
  const removeRow = (listKey, index) => edit(listKey, (list) => list.filter((_, i) => i !== index));
  const setText = (listKey, index, text) =>
    edit(listKey, (list) => list.map((row, i) => (i === index ? { ...row, text } : row)));
  const moveRow = (listKey, index, step) =>
    edit(listKey, (list) => {
      const target = index + step;
      if (target < 0 || target >= list.length) return list;
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });

  function addPoHeadings() {
    if (rows.pos.length > 0 && !window.confirm(`Replace the ${rows.pos.length} POs on this form with the 12 PO headings?`)) return;
    setRows((state) => ({ ...state, pos: NBA_PO_HEADINGS.map((heading) => makeRow(heading)) }));
    setShowPoNote(true);
    setNotice('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMessage('');
    setNotice('');
    const problem = checkOutcomeTexts(textsOf(rows));
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    if (!dirty) {
      setErrorMessage('Nothing has changed, so there is nothing to submit.');
      return;
    }
    setBusy(true);
    try {
      const result = await submitContentOps(token, { ops: [outcomesUpdateOp(next)] });
      setReview({
        heading: 'Outcomes change submitted',
        rows: changes,
        proposal: result.proposal,
        canApprove: Boolean(result.canApprove)
      });
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(submitted) {
    if (!submitted.proposal?.id) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await decideProposal(token, { action: 'approve', id: submitted.proposal.id });
      if (!result.ok) {
        setErrorMessage(result.error || 'Could not publish this change.');
        return;
      }
      setNotice('Published. The public site shows it after the next page load.');
      setReview(null);
      const loaded = await loadOutcomes();
      setCurrent(loaded);
      setRows(toRows(loaded));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function renderList({ key, prefix, label, short }) {
    const list = rows[key];
    return (
      <fieldset key={key} className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0">
        <legend className="px-1.5 font-tech text-sm font-bold uppercase tracking-wider bg-[#F6F2EB] border-2 border-[#111111] rounded-[2px]">
          {label} <span className="text-[#111111]/60">({list.length})</span>
        </legend>

        {key === 'pos' && (
          <div className="space-y-2">
            <button type="button" onClick={addPoHeadings} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <ListPlus className="w-3.5 h-3.5" />
              <span>Add PO1-PO12 headings</span>
            </button>
            {(showPoNote || rows.pos.length === 0) && (
              <p className="flex items-start gap-2 p-2.5 border-2 border-[#111111] rounded-[2px] bg-[#FEF9C3] text-xs text-[#111111] font-medium">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  The button fills in only the twelve short PO titles from NBA&apos;s earlier SAR format. Paste the official
                  statement after each title, and check the list against the SAR format your visit uses before submitting.
                </span>
              </p>
            )}
          </div>
        )}

        {list.length === 0 ? (
          <p className="text-xs text-[#111111]/70">No {short} yet.</p>
        ) : (
          <ol className="space-y-2 min-w-0">
            {list.map((row, index) => {
              const id = `${prefix}${index + 1}`;
              const length = row.text.trim().length;
              return (
                <li key={row.key} className="flex gap-2 items-start min-w-0">
                  <span className="font-mono text-xs font-bold px-1.5 py-1 rounded-[2px] bg-[#102D69] text-[#F6F2EB] shrink-0 min-w-[3.25rem] text-center">
                    {id}
                  </span>
                  <div className="flex-1 min-w-0 space-y-1">
                    <label htmlFor={`outcome-${row.key}`} className="sr-only">{id} statement</label>
                    <textarea
                      id={`outcome-${row.key}`}
                      rows={2}
                      value={row.text}
                      onChange={(event) => setText(key, index, event.target.value)}
                      className={FIELD_CLASS}
                    />
                    <p className={`text-[11px] font-mono ${length > OUTCOME_TEXT_MAX ? 'text-[#991B1B] font-bold' : 'text-[#111111]/60'}`}>
                      {length}/{OUTCOME_TEXT_MAX}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveRow(key, index, -1)}
                      disabled={busy || index === 0}
                      aria-label={`Move ${id} up`}
                      className={ICON_BUTTON_CLASS}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveRow(key, index, 1)}
                      disabled={busy || index === list.length - 1}
                      aria-label={`Move ${id} down`}
                      className={ICON_BUTTON_CLASS}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRow(key, index)}
                      disabled={busy}
                      aria-label={`Remove ${id}`}
                      className={`${ICON_BUTTON_CLASS} text-[#991B1B]`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        <button type="button" onClick={() => addRow(key)} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <Plus className="w-3.5 h-3.5" />
          <span>Add {prefix}</span>
        </button>
      </fieldset>
    );
  }

  return (
    <section
      aria-labelledby="outcomes-panel-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Target className="w-3.5 h-3.5" />
            <span>NBA RECORDS</span>
          </div>
          <h2 id="outcomes-panel-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Outcomes
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            The department&apos;s PEOs, POs and PSOs, shown on the public site under the Vision &amp; Mission. Numbers follow
            the order on this form. Every change waits for HOD approval.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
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

      {loading ? (
        <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading outcomes...</p>
      ) : (
        <form onSubmit={handleSubmit} aria-label="Edit outcomes" className="space-y-4 min-w-0">
          {OUTCOME_LISTS.map(renderList)}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={busy || !dirty} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Save className="w-3.5 h-3.5" />
              <span>{busy ? 'Submitting...' : 'Submit for approval'}</span>
            </button>
            <button type="button" onClick={discard} disabled={busy || !dirty} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <Undo2 className="w-3.5 h-3.5" />
              <span>Discard edits</span>
            </button>
            <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]/70">
              {dirty ? `${changes.length} change${changes.length === 1 ? '' : 's'} not submitted` : 'Matches the published outcomes'}
            </span>
          </div>
        </form>
      )}
    </section>
  );
}
