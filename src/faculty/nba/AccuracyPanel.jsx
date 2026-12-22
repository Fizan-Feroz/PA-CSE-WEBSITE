import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ClipboardCheck, AlertTriangle, RefreshCw, Check, Flag, RotateCcw, ArrowRight, X } from 'lucide-react';
import { routeApiError, formatDateTime } from '../portalUtils';
import { fetchContentReview, setContentReview } from './dashboardApi';

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const SMALL_BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1 px-2 py-1 rounded-[2px] border-2 border-[#111111] font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';

const MAX_NOTE = 500;

// Where each kind of record is changed. This panel only marks records; it never edits them.
const GROUPS = [
  { collection: 'projects', title: 'Student projects', edit: { section: 'updates', viaChat: true } },
  { collection: 'labs', title: 'Laboratories', edit: { section: 'site-content', label: 'Site content' } },
  { collection: 'milestones', title: 'Milestones', edit: { section: 'site-content', label: 'Site content' } },
  { collection: 'timetables', title: 'Timetables', edit: { section: 'updates', viaChat: true } },
  { collection: 'events', title: 'Events', edit: { section: 'events', label: 'Events' } },
  { collection: 'faculty', title: 'Faculty directory', edit: { section: 'updates', viaChat: true } },
  { collection: 'achievements', title: 'Achievements', edit: { section: 'achievements', label: 'Achievements' } },
  { collection: 'placements', title: 'Placements', edit: { section: 'placements', label: 'Placements' } },
  { collection: 'collegeInfo', title: 'College information', edit: { section: 'site-content', label: 'Site content' } }
];

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'unchecked', label: 'Unchecked' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'confirmed', label: 'Confirmed' }
];

const STATUS_STYLE = {
  unchecked: { label: 'Unchecked', className: 'bg-[#DCD2C6] text-[#111111]' },
  confirmed: { label: 'Confirmed', className: 'bg-[#102D69] text-[#F6F2EB]' },
  flagged: { label: 'Flagged', className: 'bg-[#F5B700] text-[#111111]' }
};

const EMPTY_COUNTS = { unchecked: 0, confirmed: 0, flagged: 0 };
const keyOf = (item) => `${item.collection}/${item.id}`;

export default function AccuracyPanel({ token, onSessionExpired, onPasswordChangeRequired, onNavigate }) {
  const [data, setData] = useState({ items: [], counts: EMPTY_COUNTS });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [filter, setFilter] = useState('all');
  const [busyKey, setBusyKey] = useState('');
  const [flagging, setFlagging] = useState(null); // { key, note }

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  // First load: state is only set after the awaited request.
  useEffect(() => {
    let cancelled = false;
    fetchContentReview(token)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleError]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    fetchContentReview(token)
      .then((result) => setData(result))
      .catch(handleError)
      .finally(() => setLoading(false));
  }

  async function mark(item, status, note = '') {
    const key = keyOf(item);
    setBusyKey(key);
    setErrorMessage('');
    try {
      const result = await setContentReview(token, { collection: item.collection, id: item.id, status, note });
      setData(result);
      setFlagging((current) => (current?.key === key ? null : current));
    } catch (err) {
      handleError(err);
    } finally {
      setBusyKey('');
    }
  }

  function saveFlag(event, item) {
    event.preventDefault();
    const note = (flagging?.note || '').trim();
    if (!note) {
      setErrorMessage('Say what is wrong or unproven before flagging.');
      return;
    }
    mark(item, 'flagged', note);
  }

  const items = useMemo(() => (Array.isArray(data?.items) ? data.items : []), [data]);
  const counts = { ...EMPTY_COUNTS, ...(data?.counts || {}) };
  const total = counts.unchecked + counts.confirmed + counts.flagged;

  const groups = useMemo(
    () =>
      GROUPS.map((group) => {
        const all = items.filter((item) => item.collection === group.collection);
        return {
          ...group,
          all,
          shown: filter === 'all' ? all : all.filter((item) => item.status === filter)
        };
      }).filter((group) => group.shown.length > 0),
    [items, filter]
  );

  return (
    <section
      aria-labelledby="accuracy-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>NBA READINESS</span>
          </div>
          <h2 id="accuracy-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Accuracy check
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1 max-w-2xl">
            Confirm each claim on the public site, or flag it with a note. A mark is cleared automatically when the
            record changes. This page never changes the content; use the Edit links to correct it.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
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

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {['unchecked', 'flagged', 'confirmed'].map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            aria-pressed={filter === status}
            className={`btn-print text-left border-2 border-[#111111] rounded-[2px] p-2 sm:p-3 cursor-pointer ${
              filter === status ? 'bg-[#E6DED4] shadow-print-sm' : 'bg-[#F6F2EB]'
            }`}
          >
            <span className="block font-heading text-4xl sm:text-5xl font-bold leading-none">{counts[status]}</span>
            <span className="block font-tech text-[11px] font-bold uppercase tracking-wider mt-1">
              {STATUS_STYLE[status].label}
            </span>
          </button>
        ))}
      </div>

      {total > 0 && (
        <div aria-hidden="true" className="h-3 border-2 border-[#111111] rounded-[2px] bg-[#DCD2C6] flex overflow-hidden">
          <div className="bg-[#102D69]" style={{ width: `${(counts.confirmed / total) * 100}%` }} />
          <div className="bg-[#F5B700]" style={{ width: `${(counts.flagged / total) * 100}%` }} />
        </div>
      )}

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setFilter(option.value)}
            aria-pressed={filter === option.value}
            className={`${SMALL_BUTTON_CLASS} ${
              filter === option.value ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#DCD2C6] text-[#111111]'
            }`}
          >
            <span>{option.label}</span>
            <span className="font-mono">{option.value === 'all' ? total : counts[option.value]}</span>
          </button>
        ))}
      </div>

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading checklist...</p>}

      {!loading && total === 0 && !errorMessage && (
        <p className="text-xs text-[#111111]/70">Nothing to check yet.</p>
      )}
      {!loading && total > 0 && groups.length === 0 && (
        <p className="text-xs text-[#111111]/70">No {filter} items.</p>
      )}

      <div className="space-y-5 min-w-0">
        {groups.map((group) => {
          const confirmed = group.all.filter((item) => item.status === 'confirmed').length;
          return (
            <div key={group.collection} className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-[#111111] pb-1">
                <div className="min-w-0">
                  <h3 className="font-heading text-2xl font-bold uppercase tracking-tight leading-none">{group.title}</h3>
                  <p className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]/70">
                    {confirmed} of {group.all.length} confirmed
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {group.edit.viaChat && (
                    <span className="text-[11px] text-[#111111]/75">Changed through the Updates chat</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate?.(group.edit.section)}
                    className={`${SMALL_BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
                  >
                    <span>{group.edit.viaChat ? 'Open Updates' : `Edit in ${group.edit.label}`}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <ul className="space-y-2 min-w-0">
                {group.shown.map((item) => {
                  const key = keyOf(item);
                  const busy = busyKey === key;
                  const style = STATUS_STYLE[item.status] || STATUS_STYLE.unchecked;
                  const isFlagging = flagging?.key === key;
                  return (
                    <li key={key} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] ${style.className}`}>
                              {style.label}
                            </span>
                            {item.changedSinceReview && (
                              <span className="font-tech text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#E6DED4]">
                                Changed since last check
                              </span>
                            )}
                          </div>
                          <h4 className="font-semibold text-sm break-words">{item.label}</h4>
                          {item.text && <p className="text-xs text-[#111111]/80 break-words">{item.text}</p>}
                          {item.status !== 'unchecked' && (
                            <p className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]/70">
                              {style.label} by {item.by || 'unknown'} · {formatDateTime(item.at)}
                            </p>
                          )}
                          {item.note && (
                            <p className="text-xs border-l-4 border-[#F5B700] pl-2 break-words whitespace-pre-line">{item.note}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2 shrink-0">
                          {item.status !== 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => mark(item, 'confirmed')}
                              disabled={busy}
                              aria-label={`Confirm ${item.label}`}
                              className={`${SMALL_BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
                            >
                              <Check className="w-3 h-3" />
                              <span>Confirm</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setFlagging({ key, note: item.status === 'flagged' ? item.note : '' })}
                            disabled={busy || isFlagging}
                            aria-label={`${item.status === 'flagged' ? 'Edit flag note for' : 'Flag'} ${item.label}`}
                            className={`${SMALL_BUTTON_CLASS} bg-[#F5B700] text-[#111111]`}
                          >
                            <Flag className="w-3 h-3" />
                            <span>{item.status === 'flagged' ? 'Edit note' : 'Flag'}</span>
                          </button>
                          {item.status !== 'unchecked' && (
                            <button
                              type="button"
                              onClick={() => mark(item, 'unchecked')}
                              disabled={busy}
                              aria-label={`Clear mark on ${item.label}`}
                              className={`${SMALL_BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Clear</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isFlagging && (
                        <form
                          onSubmit={(event) => saveFlag(event, item)}
                          className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-2 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor={`flag-note-${key}`} className="font-tech text-[11px] font-bold uppercase tracking-wider">
                              What is wrong or unproven?
                            </label>
                            <button
                              type="button"
                              onClick={() => setFlagging(null)}
                              aria-label="Close flag form"
                              className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <textarea
                            id={`flag-note-${key}`}
                            rows={2}
                            maxLength={MAX_NOTE}
                            value={flagging.note}
                            onChange={(e) => setFlagging({ key, note: e.target.value })}
                            className={FIELD_CLASS}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-[#111111]/70">
                              {flagging.note.length}/{MAX_NOTE}
                            </span>
                            <div className="flex gap-2">
                              <button
                                type="submit"
                                disabled={busy || !flagging.note.trim()}
                                className={`${SMALL_BUTTON_CLASS} bg-[#F5B700] text-[#111111]`}
                              >
                                <Flag className="w-3 h-3" />
                                <span>{busy ? 'Saving...' : 'Save flag'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setFlagging(null)}
                                className={`${SMALL_BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
