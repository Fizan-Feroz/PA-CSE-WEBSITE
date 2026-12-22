import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { CalendarDays, AlertTriangle, RefreshCw, Save, Pencil, Plus, Trash2, X } from 'lucide-react';
import bundledEvents from '../data/content/events.json' with { type: 'json' };
import { splitByDate, formatEventRange } from '../../shared/events.js';
import { todayIso } from '../../shared/notices.js';
import {
  fetchContentCollections,
  submitContentOps,
  decideProposal
} from './api';
import { routeApiError } from './portalUtils';
import ContentReviewCard from './ContentReviewCard';
import {
  EVENT_TYPE_SUGGESTIONS,
  EVENT_LABELS,
  addOp,
  checkEventForm,
  emptyEvent,
  eventFields,
  eventToForm,
  newRecordId,
  removeOp,
  summarizeFields,
  updateOp
} from './contentUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
// Individual student registration (see server/handlers/registrations.mjs). Kept here so the
// shared event helpers stay unchanged; capacity 0 means no limit.
const REGISTRATION_LABELS = { ...EVENT_LABELS, registration: 'Registration', capacity: 'Places' };

function registrationForm(record = {}) {
  return {
    registration: record.registration === 'open' || record.registration === 'closed' ? record.registration : '',
    capacity: Number.isInteger(record.capacity) && record.capacity > 0 ? String(record.capacity) : ''
  };
}

function checkRegistrationForm(form) {
  const text = String(form.capacity ?? '').trim();
  if (text && (!/^\d{1,6}$/.test(text) || Number(text) > 100000)) return 'Places must be a whole number, or left empty for no limit.';
  return '';
}

function registrationFields(form) {
  const text = String(form.capacity ?? '').trim();
  return { registration: form.registration || '', capacity: text ? Number(text) : 0 };
}

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export default function EventsPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, form }
  const [review, setReview] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadEvents = useCallback(async () => {
    const collections = await fetchContentCollections();
    return Array.isArray(collections?.events) ? collections.events : bundledEvents;
  }, []);

  // First load: state is only set after the awaited request.
  useEffect(() => {
    let cancelled = false;
    loadEvents()
      .then((list) => {
        if (!cancelled) setEvents(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadEvents]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    loadEvents()
      .then((list) => setEvents(list))
      .finally(() => setLoading(false));
  }

  const today = todayIso();
  const groups = useMemo(() => splitByDate(events, today), [events, today]);

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId('ev'), form: { ...emptyEvent(), ...registrationForm() } });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'edit', id: record.id, form: { ...eventToForm(record), ...registrationForm(record) } });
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
    const problem = checkEventForm(editor.form) || checkRegistrationForm(editor.form);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    const fields = { ...eventFields(editor.form), ...registrationFields(editor.form) };
    const op = editor.mode === 'add'
      ? addOp('events', editor.id, fields)
      : updateOp('events', editor.id, fields);
    sendOps(
      [op],
      editor.mode === 'add' ? 'New event submitted' : 'Edit submitted',
      summarizeFields({ ...fields, capacity: fields.capacity || '' }, REGISTRATION_LABELS)
    );
  }

  function handleRemove(record) {
    if (!window.confirm(`Remove "${record.title}"? The removal waits for approval.`)) return;
    sendOps([removeOp('events', record.id)], 'Removal submitted', [['Title', record.title]]);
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

  function renderEvent(item) {
    const dates = item.startDate
      ? formatEventRange(item.startDate, item.endDate)
      : item.date;
    return (
      <li key={item.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 space-y-1">
            {item.type && (
              <span className="inline-block px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#E6DED4] font-tech text-[10px] font-bold uppercase tracking-wider">
                {item.type}
              </span>
            )}
            <h3 className="font-semibold text-sm break-words">{item.title}</h3>
            <p className="text-xs text-[#111111]/75 break-words">
              {dates || item.date}
              {item.venue ? ` · ${item.venue}` : ''}
            </p>
            {item.registration && (
              <p className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#102D69]">
                Registration {item.registration}
                {Number.isInteger(item.capacity) && item.capacity > 0 ? ` · ${item.capacity} places` : ''}
              </p>
            )}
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
    );
  }

  const groupBlocks = [
    { key: 'upcoming', title: 'Upcoming', items: groups.upcoming, empty: 'No upcoming events.' },
    { key: 'past', title: 'Past', items: groups.past, empty: 'No past events.' },
    { key: 'undated', title: 'Date not recognised', items: groups.undated, empty: '' }
  ];

  return (
    <section
      aria-labelledby="events-manage-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <CalendarDays className="w-3.5 h-3.5" />
            <span>EVENTS &amp; PROGRAMMES</span>
          </div>
          <h2 id="events-manage-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Events
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Conferences, workshops and programmes on the public site. Every change waits for approval before it appears.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button type="button" onClick={startAdd} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
            <Plus className="w-3.5 h-3.5" />
            <span>New event</span>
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
          aria-label={editor.mode === 'add' ? 'New event' : 'Edit event'}
          className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {editor.mode === 'add' ? 'New event' : 'Edit event'}
            </h3>
            <button type="button" onClick={() => setEditor(null)} aria-label="Close form" className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <datalist id="event-type-options">
            {EVENT_TYPE_SUGGESTIONS.map((type) => <option key={type} value={type} />)}
          </datalist>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="event-title" className={LABEL_CLASS}>Title</label>
              <input id="event-title" value={editor.form.title} onChange={(e) => updateForm('title', e.target.value)} className={FIELD_CLASS} maxLength={250} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="event-type" className={LABEL_CLASS}>Type</label>
              <input id="event-type" list="event-type-options" value={editor.form.type} onChange={(e) => updateForm('type', e.target.value)} placeholder="Hands-on Workshop" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="event-venue" className={LABEL_CLASS}>Venue</label>
              <input id="event-venue" value={editor.form.venue} onChange={(e) => updateForm('venue', e.target.value)} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="event-start" className={LABEL_CLASS}>Start date</label>
              <input id="event-start" type="date" value={editor.form.startDate} onChange={(e) => updateForm('startDate', e.target.value)} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="event-end" className={LABEL_CLASS}>End date</label>
              <input id="event-end" type="date" value={editor.form.endDate} onChange={(e) => updateForm('endDate', e.target.value)} className={FIELD_CLASS} />
              <p className="text-[11px] text-[#111111]/70">Leave empty for a one-day event.</p>
            </div>
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="event-description" className={LABEL_CLASS}>Description</label>
              <textarea id="event-description" rows={3} value={editor.form.description} onChange={(e) => updateForm('description', e.target.value)} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="event-registration" className={LABEL_CLASS}>Student registration</label>
              <select id="event-registration" value={editor.form.registration} onChange={(e) => updateForm('registration', e.target.value)} className={FIELD_CLASS}>
                <option value="">None</option>
                <option value="open">Open: students can register</option>
                <option value="closed">Closed: no new registrations</option>
              </select>
              <p className="text-[11px] text-[#111111]/70">Students register on their own with their USN, until the start date.</p>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="event-capacity" className={LABEL_CLASS}>Places (optional)</label>
              <input id="event-capacity" type="number" inputMode="numeric" min={1} value={editor.form.capacity} onChange={(e) => updateForm('capacity', e.target.value)} placeholder="No limit" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="event-poster" className={LABEL_CLASS}>Poster link (optional)</label>
              <input id="event-poster" type="url" inputMode="url" value={editor.form.posterUrl} onChange={(e) => updateForm('posterUrl', e.target.value)} placeholder="https://" className={FIELD_CLASS} />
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

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading events...</p>}

      {!loading && events.length === 0 && <p className="text-xs text-[#111111]/70">No events yet.</p>}

      {!loading && groupBlocks.map((group) => (
        (group.items.length > 0 || group.key !== 'undated') && (
          <div key={group.key} className="space-y-2 min-w-0">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {group.title} <span className="text-[#111111]/60">({group.items.length})</span>
            </h3>
            {group.items.length > 0 ? (
              <ul className="space-y-3 min-w-0">{group.items.map(renderEvent)}</ul>
            ) : (
              <p className="text-xs text-[#111111]/70">{group.empty}</p>
            )}
          </div>
        )
      ))}
    </section>
  );
}
