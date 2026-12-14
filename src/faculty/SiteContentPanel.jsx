import React, { useState, useEffect, useCallback } from 'react';
import { Globe, AlertTriangle, RefreshCw, Save, Pencil, Plus, Trash2, X } from 'lucide-react';
import bundledCollegeInfo from '../data/content/collegeInfo.json' with { type: 'json' };
import bundledLabs from '../data/content/labs.json' with { type: 'json' };
import bundledQuickLinks from '../data/content/quickLinks.json' with { type: 'json' };
import bundledMilestones from '../data/content/milestones.json' with { type: 'json' };
import {
  fetchContentCollections,
  submitContentOps,
  decideProposal
} from './api';
import { routeApiError } from './portalUtils';
import ContentReviewCard from './ContentReviewCard';
import {
  SITE_COLLECTIONS,
  addOp,
  checkSiteForm,
  collegeUpdateOp,
  newRecordId,
  removeOp,
  siteDiffRows,
  siteDisplayRows,
  siteFields,
  siteRecordToForm,
  siteSummary,
  updateOp
} from './contentUtils';

const TAB_IDS = ['collegeInfo', 'labs', 'quickLinks', 'milestones'];

const BUNDLED = {
  collegeInfo: bundledCollegeInfo,
  labs: bundledLabs,
  quickLinks: bundledQuickLinks,
  milestones: bundledMilestones
};

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

// The saved value is used only when it has the same shape as the bundled default.
function usable(value, key) {
  if (Array.isArray(BUNDLED[key])) return Array.isArray(value);
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export default function SiteContentPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [tab, setTab] = useState('collegeInfo');
  const [records, setRecords] = useState(BUNDLED);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, form, original }
  const [review, setReview] = useState(null);

  const config = SITE_COLLECTIONS[tab];
  const items = Array.isArray(records[tab]) ? records[tab] : [];

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  // Saved content from /api/content, falling back to the bundled JSON for any missing collection.
  const loadRecords = useCallback(async () => {
    const collections = await fetchContentCollections();
    const pick = (key) => (usable(collections?.[key], key) ? collections[key] : BUNDLED[key]);
    return {
      collegeInfo: pick('collegeInfo'),
      labs: pick('labs'),
      quickLinks: pick('quickLinks'),
      milestones: pick('milestones')
    };
  }, []);

  // First load: state is only set after the awaited request.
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

  function selectTab(next) {
    setTab(next);
    setEditor(null);
    setErrorMessage('');
    setNotice('');
  }

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId(config.prefix), form: siteRecordToForm(config.fields), original: null });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({
      mode: 'edit',
      id: record?.id ?? null,
      form: siteRecordToForm(config.fields, record),
      original: record
    });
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
    const problem = checkSiteForm(config.fields, editor.form);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    const fields = siteFields(config.fields, editor.form);
    const rows = siteDiffRows(config.fields, fields, editor.original);
    if (editor.mode === 'edit' && rows.length === 0) {
      setErrorMessage('Nothing has changed, so there is nothing to submit.');
      return;
    }

    if (config.single) {
      sendOps([collegeUpdateOp(fields)], 'College info change submitted', rows);
    } else if (editor.mode === 'add') {
      sendOps([addOp(tab, editor.id, fields)], `New ${config.heading.toLowerCase()} submitted`, rows);
    } else {
      sendOps([updateOp(tab, editor.id, fields)], `Edit to ${config.heading.toLowerCase()} submitted`, rows);
    }
  }

  function handleRemove(record) {
    const title = record[config.titleKey] || record.id;
    if (!window.confirm(`Remove "${title}"? The removal waits for approval.`)) return;
    sendOps(
      [removeOp(tab, record.id)],
      `Removal of ${config.heading.toLowerCase()} submitted`,
      [[config.heading, title]]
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

  const editorTitle = editor?.mode === 'edit'
    ? (config.single ? 'Edit college info' : `Edit ${config.heading.toLowerCase()}`)
    : `New ${config.heading.toLowerCase()}`;

  function renderField(field) {
    const id = `site-${tab}-${field.key.replace(/\./g, '-')}`;
    const value = editor.form[field.key] ?? '';
    const onChange = (event) => updateForm(field.key, event.target.value);
    const wrapper = `space-y-1 min-w-0 ${field.wide ? 'md:col-span-2' : ''}`;

    if (field.multiline || field.kind === 'lines') {
      return (
        <div key={field.key} className={wrapper}>
          <label htmlFor={id} className={LABEL_CLASS}>{field.label}</label>
          <textarea id={id} rows={field.kind === 'lines' ? 4 : 3} value={value} onChange={onChange} className={FIELD_CLASS} />
          {field.kind === 'lines' && <p className="text-[11px] text-[#111111]/70">One per line.</p>}
        </div>
      );
    }
    return (
      <div key={field.key} className={wrapper}>
        <label htmlFor={id} className={LABEL_CLASS}>{field.label}</label>
        <input
          id={id}
          type={field.kind === 'number' ? 'number' : field.kind === 'url' ? 'url' : 'text'}
          inputMode={field.kind === 'number' ? 'numeric' : undefined}
          min={field.kind === 'number' ? 0 : undefined}
          value={value}
          onChange={onChange}
          className={FIELD_CLASS}
        />
      </div>
    );
  }

  function renderItem(item) {
    const summary = siteSummary(config, item);
    return (
      <li key={item.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 space-y-1">
            <h3 className="font-semibold text-sm break-words">{item[config.titleKey]}</h3>
            {summary && <p className="text-xs text-[#111111]/75 break-words">{summary}</p>}
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => startEdit(item)}
              disabled={busy}
              aria-label={`Edit ${item[config.titleKey]}`}
              className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => handleRemove(item)}
              disabled={busy}
              aria-label={`Remove ${item[config.titleKey]}`}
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

  return (
    <section
      aria-labelledby="site-content-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Globe className="w-3.5 h-3.5" />
            <span>SITE CONTENT</span>
          </div>
          <h2 id="site-content-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Site content
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            What the public site shows about the college, labs, quick links and milestones. Every change waits for HOD approval.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div role="group" aria-label="Site content sections" className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 min-w-0">
        {TAB_IDS.map((id) => {
          const selected = id === tab;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected}
              onClick={() => selectTab(id)}
              disabled={busy}
              className={`${BUTTON_CLASS} justify-center min-w-0 ${selected ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB] text-[#111111]'}`}
            >
              <span className="truncate">{SITE_COLLECTIONS[id].label}</span>
            </button>
          );
        })}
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
          <div className="grid gap-3 md:grid-cols-2">{config.fields.map(renderField)}</div>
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

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading site content...</p>}

      {!loading && config.single && (
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">Current college info</h3>
            <button
              type="button"
              onClick={() => startEdit(records.collegeInfo)}
              disabled={busy || Boolean(editor)}
              className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit college info</span>
            </button>
          </div>
          <dl className="grid gap-x-3 gap-y-2 text-xs sm:grid-cols-[max-content_1fr] min-w-0">
            {siteDisplayRows(config.fields, records.collegeInfo).map(([label, value]) => (
              <React.Fragment key={label}>
                <dt className="font-tech font-bold uppercase tracking-wider text-[#111111]/70">{label}</dt>
                <dd className="break-words min-w-0">{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </div>
      )}

      {!loading && !config.single && (
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {config.label} <span className="text-[#111111]/60">({items.length})</span>
            </h3>
            <button
              type="button"
              onClick={startAdd}
              disabled={busy || Boolean(editor)}
              className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add {config.heading.toLowerCase()}</span>
            </button>
          </div>
          {items.length === 0 ? (
            <p className="text-xs text-[#111111]/70">None yet.</p>
          ) : (
            <ul className="space-y-3 min-w-0">{items.map(renderItem)}</ul>
          )}
        </div>
      )}
    </section>
  );
}
