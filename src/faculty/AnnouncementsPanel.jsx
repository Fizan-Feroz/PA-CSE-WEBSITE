import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Megaphone, AlertTriangle, RefreshCw, Save, Pencil, Plus, Trash2, X } from 'lucide-react';
import bundledNotices from '../data/content/notices.json' with { type: 'json' };
import { todayIso } from '../../shared/notices.js';
import {
  fetchContentCollections,
  submitContentOps,
  decideProposal
} from './api';
import { routeApiError } from './portalUtils';
import ContentReviewCard from './ContentReviewCard';
import {
  AUDIENCE_OPTIONS,
  NOTICE_LABELS,
  NOTICE_TARGET_OPTIONS,
  addOp,
  checkNoticeForm,
  emptyNotice,
  newRecordId,
  noticeFields,
  noticeToForm,
  removeOp,
  summarizeFields,
  updateOp
} from './contentUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

function noticeStatus(notice, today) {
  if (notice.expiresAt && notice.expiresAt < today) return 'Expired';
  if (notice.publishAt && notice.publishAt > today) return `Scheduled from ${notice.publishAt}`;
  return 'Showing now';
}

function labelOf(options, value) {
  return options.find((option) => option.value === value)?.label || value;
}

export default function AnnouncementsPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, form, keepDate }
  const [review, setReview] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadNotices = useCallback(async () => {
    const collections = await fetchContentCollections();
    return Array.isArray(collections?.notices) ? collections.notices : bundledNotices;
  }, []);

  // First load and refresh: state is only set after the awaited request.
  useEffect(() => {
    let cancelled = false;
    loadNotices()
      .then((list) => {
        if (!cancelled) setNotices(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadNotices]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    loadNotices()
      .then((list) => setNotices(list))
      .finally(() => setLoading(false));
  }

  const today = todayIso();
  const audienceOptions = useMemo(() => {
    const current = editor?.form?.audience;
    if (!current || AUDIENCE_OPTIONS.some((option) => option.value === current)) return AUDIENCE_OPTIONS;
    return [...AUDIENCE_OPTIONS, { value: current, label: current }];
  }, [editor]);

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId('not'), form: emptyNotice(), keepDate: '' });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'edit', id: record.id, form: noticeToForm(record), keepDate: record.date || '' });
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
    const problem = checkNoticeForm(editor.form);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    const fields = noticeFields(editor.form, { keepDate: editor.mode === 'edit' ? editor.keepDate : undefined });
    const op = editor.mode === 'add'
      ? addOp('notices', editor.id, fields)
      : updateOp('notices', editor.id, fields);
    const rows = summarizeFields(
      {
        ...fields,
        targetId: labelOf(NOTICE_TARGET_OPTIONS, fields.targetId),
        audience: labelOf(audienceOptions, fields.audience)
      },
      NOTICE_LABELS
    );
    sendOps([op], editor.mode === 'add' ? 'New announcement submitted' : 'Edit submitted', rows);
  }

  function handleRemove(record) {
    if (!window.confirm(`Remove "${record.title}"? The removal waits for approval.`)) return;
    sendOps([removeOp('notices', record.id)], 'Removal submitted', [['Title', record.title]]);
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

  const sorted = [...notices].sort((a, b) => Number(b.pinned === 'yes') - Number(a.pinned === 'yes'));

  return (
    <section
      aria-labelledby="announcements-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Megaphone className="w-3.5 h-3.5" />
            <span>NOTICE BOARD</span>
          </div>
          <h2 id="announcements-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Announcements
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Notices on the public site. Every change waits for approval before it appears.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button type="button" onClick={startAdd} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
            <Plus className="w-3.5 h-3.5" />
            <span>New announcement</span>
          </button>
        </div>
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

      <ContentReviewCard
        review={review}
        busy={busy}
        onPublish={handlePublish}
        onDismiss={() => setReview(null)}
      />

      {editor && (
        <form
          onSubmit={handleSave}
          aria-label={editor.mode === 'add' ? 'New announcement' : 'Edit announcement'}
          className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {editor.mode === 'add' ? 'New announcement' : 'Edit announcement'}
            </h3>
            <button
              type="button"
              onClick={() => setEditor(null)}
              aria-label="Close form"
              className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="notice-title" className={LABEL_CLASS}>Title</label>
              <input id="notice-title" value={editor.form.title} onChange={(e) => updateForm('title', e.target.value)} className={FIELD_CLASS} maxLength={200} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-category" className={LABEL_CLASS}>Category</label>
              <input id="notice-category" value={editor.form.category} onChange={(e) => updateForm('category', e.target.value)} placeholder="EXAMS" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-priority" className={LABEL_CLASS}>Priority tag</label>
              <input id="notice-priority" value={editor.form.priority} onChange={(e) => updateForm('priority', e.target.value)} placeholder="URGENT, NEW, VTU" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="notice-summary" className={LABEL_CLASS}>Summary</label>
              <textarea id="notice-summary" rows={3} value={editor.form.summary} onChange={(e) => updateForm('summary', e.target.value)} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-action" className={LABEL_CLASS}>Button text</label>
              <input id="notice-action" value={editor.form.actionText} onChange={(e) => updateForm('actionText', e.target.value)} placeholder="VIEW EVENTS" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-target" className={LABEL_CLASS}>Button goes to</label>
              <select id="notice-target" value={editor.form.targetId} onChange={(e) => updateForm('targetId', e.target.value)} className={FIELD_CLASS}>
                {NOTICE_TARGET_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-audience" className={LABEL_CLASS}>Audience</label>
              <select id="notice-audience" value={editor.form.audience} onChange={(e) => updateForm('audience', e.target.value)} className={FIELD_CLASS}>
                {audienceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-from" className={LABEL_CLASS}>Show from</label>
              <input id="notice-from" type="date" value={editor.form.publishAt} onChange={(e) => updateForm('publishAt', e.target.value)} className={FIELD_CLASS} />
              <p className="text-[11px] text-[#111111]/70">Empty shows it straight away.</p>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="notice-until" className={LABEL_CLASS}>Show until</label>
              <input id="notice-until" type="date" value={editor.form.expiresAt} onChange={(e) => updateForm('expiresAt', e.target.value)} className={FIELD_CLASS} />
              <p className="text-[11px] text-[#111111]/70">Empty keeps it up until removed.</p>
            </div>
            <div className="flex items-center gap-2 md:col-span-2">
              <input id="notice-pinned" type="checkbox" checked={editor.form.pinned} onChange={(e) => updateForm('pinned', e.target.checked)} className="w-4 h-4 accent-[#102D69]" />
              <label htmlFor="notice-pinned" className="text-sm font-medium">Pin to the top of the list</label>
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

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading announcements...</p>}

      {!loading && sorted.length === 0 && (
        <p className="text-xs text-[#111111]/70">No announcements yet.</p>
      )}

      <ul className="space-y-3 min-w-0">
        {sorted.map((item) => (
          <li key={item.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap gap-1.5 font-tech text-[10px] font-bold uppercase tracking-wider">
                  {item.category && <span className="px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#E6DED4]">{item.category}</span>}
                  {item.priority && <span className="px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#F5B700]">{item.priority}</span>}
                  {item.pinned === 'yes' && <span className="px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#102D69] text-[#F6F2EB]">Pinned</span>}
                </div>
                <h3 className="font-semibold text-sm break-words">{item.title}</h3>
                <p className="text-xs text-[#111111]/75 break-words">
                  {item.date} · {labelOf(AUDIENCE_OPTIONS, item.audience || 'everyone')} · {noticeStatus(item, today)}
                  {item.expiresAt ? ` · until ${item.expiresAt}` : ''}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={() => startEdit(item)} disabled={busy} aria-label={`Edit ${item.title}`} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button type="button" onClick={() => handleRemove(item)} disabled={busy} aria-label={`Remove ${item.title}`} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B]`}>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
