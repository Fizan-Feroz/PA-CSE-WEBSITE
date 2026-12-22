import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Award, CheckSquare, Download, RefreshCw, Square, Ticket } from 'lucide-react';
import { formatEventRange } from '../../../shared/events.js';
import { routeApiError } from '../portalUtils';
import {
  downloadRegistrationsCsv,
  fetchEventCertificates,
  fetchEventRegistrations,
  fetchRegistrationSummary,
  setAttendance
} from './registrationsApi';

const CertificatePrint = lazy(() => import('../../certificates/CertificatePrint'));

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

function formatWhen(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

// Registrations for department events: who registered, attendance, CSV export and certificates.
// Open to faculty, the HOD and coordinators. Registration itself is opened per event in Events.
export default function RegistrationsPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [summary, setSummary] = useState(null);
  const [eventId, setEventId] = useState('');
  const [detail, setDetail] = useState(null); // { event, registrations }
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [certificates, setCertificates] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const loadSummary = useCallback(
    () =>
      fetchRegistrationSummary(token)
        .then((data) => setSummary(Array.isArray(data.events) ? data.events : []))
        .catch(handleError),
    [token, handleError]
  );

  useEffect(() => {
    let cancelled = false;
    fetchRegistrationSummary(token)
      .then((data) => {
        if (!cancelled) setSummary(Array.isArray(data.events) ? data.events : []);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleError]);

  async function openEvent(id) {
    setEventId(id);
    setDetail(null);
    setSelected([]);
    setErrorMessage('');
    setNotice('');
    if (!id) return;
    setBusy(true);
    try {
      setDetail(await fetchEventRegistrations(token, id));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    setErrorMessage('');
    await loadSummary();
    if (eventId) {
      try {
        setDetail(await fetchEventRegistrations(token, eventId));
      } catch (err) {
        handleError(err);
      }
    }
  }

  async function mark(attended) {
    if (selected.length === 0) return;
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await setAttendance(token, { eventId, usns: selected, attended });
      setNotice(`${result.changed} marked ${attended ? 'attended' : 'not attended'}.`);
      setSelected([]);
      setDetail(await fetchEventRegistrations(token, eventId));
      loadSummary();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    setBusy(true);
    setErrorMessage('');
    try {
      await downloadRegistrationsCsv(token, eventId);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function printCertificates() {
    setBusy(true);
    setErrorMessage('');
    try {
      setCertificates(await fetchEventCertificates(token, eventId));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  const rows = detail?.registrations || [];
  const allSelected = rows.length > 0 && selected.length === rows.length;
  const toggle = (usn) =>
    setSelected((list) => (list.includes(usn) ? list.filter((u) => u !== usn) : [...list, usn]));
  const event = detail?.event;
  const attendedCount = rows.filter((r) => r.attended).length;

  return (
    <section
      aria-labelledby="registrations-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Ticket className="w-3.5 h-3.5" />
            <span>EVENT REGISTRATIONS</span>
          </div>
          <h2 id="registrations-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Registrations
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1 max-w-2xl">
            Students register on their own after signing in with their USN. Open or close registration for an event
            in Events. Mark who attended, export the list, and print participation certificates to sign by hand.
          </p>
        </div>
        <button type="button" onClick={reload} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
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

      {summary === null && !errorMessage && (
        <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading registrations...</p>
      )}

      {summary !== null && summary.length === 0 && (
        <p className="text-xs text-[#111111]/70">
          No event has registration open yet. Edit an event in Events and set Registration to Open.
        </p>
      )}

      {summary !== null && summary.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-2 border-[#111111] text-xs">
            <thead className="bg-[#E6DED4] font-tech uppercase tracking-wider">
              <tr>
                <th className="text-left px-3 py-2 border-b-2 border-[#111111]">Event</th>
                <th className="text-right px-3 py-2 border-b-2 border-[#111111]">Registered</th>
                <th className="text-right px-3 py-2 border-b-2 border-[#111111]">Attended</th>
                <th className="px-3 py-2 border-b-2 border-[#111111]" aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {summary.map((item) => (
                <tr key={item.eventId} className={item.eventId === eventId ? 'bg-[#F5B700]/30' : ''}>
                  <td className="px-3 py-2 border-b border-[#111111]/30 break-words">{item.title || `(removed event ${item.eventId})`}</td>
                  <td className="px-3 py-2 border-b border-[#111111]/30 text-right font-mono">{item.registered}</td>
                  <td className="px-3 py-2 border-b border-[#111111]/30 text-right font-mono">{item.attended}</td>
                  <td className="px-3 py-2 border-b border-[#111111]/30 text-right">
                    <button
                      type="button"
                      onClick={() => openEvent(item.eventId)}
                      disabled={busy}
                      className={`${BUTTON_CLASS} py-1 ${item.eventId === eventId ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'}`}
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {event && (
        <div className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0">
          <div className="min-w-0">
            <h3 className="font-semibold text-base break-words">{event.title || `Event ${event.eventId}`}</h3>
            <p className="text-xs text-[#111111]/75">
              {formatEventRange(event.startDate, event.endDate) || event.date}
              {event.venue ? ` · ${event.venue}` : ''}
              {' · Registration '}
              {event.registration || 'not set'}
              {event.capacity ? ` · ${event.capacity} places` : ''}
            </p>
            <p className="font-tech text-[11px] font-bold uppercase tracking-wider mt-1">
              {rows.length} registered · {attendedCount} attended
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => mark(true)} disabled={busy || selected.length === 0} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Mark attended ({selected.length})</span>
            </button>
            <button type="button" onClick={() => mark(false)} disabled={busy || selected.length === 0} className={`${BUTTON_CLASS} bg-[#F6F2EB]`}>
              <Square className="w-3.5 h-3.5" />
              <span>Mark not attended</span>
            </button>
            <button type="button" onClick={exportCsv} disabled={busy || rows.length === 0} className={`${BUTTON_CLASS} bg-[#F6F2EB]`}>
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button type="button" onClick={printCertificates} disabled={busy || attendedCount === 0} className={`${BUTTON_CLASS} bg-[#F5B700]`}>
              <Award className="w-3.5 h-3.5" />
              <span>Print certificates ({attendedCount})</span>
            </button>
          </div>

          {rows.length === 0 ? (
            <p className="text-xs text-[#111111]/70">No one has registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-2 border-[#111111] bg-[#F6F2EB] text-xs">
                <thead className="font-tech uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2 border-b-2 border-[#111111] w-10">
                      <input
                        type="checkbox"
                        aria-label="Select everyone"
                        checked={allSelected}
                        onChange={() => setSelected(allSelected ? [] : rows.map((r) => r.usn))}
                      />
                    </th>
                    <th className="text-left px-3 py-2 border-b-2 border-[#111111]">USN</th>
                    <th className="text-left px-3 py-2 border-b-2 border-[#111111]">Name</th>
                    <th className="text-left px-3 py-2 border-b-2 border-[#111111]">Section</th>
                    <th className="text-left px-3 py-2 border-b-2 border-[#111111]">Registered</th>
                    <th className="text-left px-3 py-2 border-b-2 border-[#111111]">Attended</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.usn}>
                      <td className="px-3 py-2 border-b border-[#111111]/30 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.usn}`}
                          checked={selected.includes(row.usn)}
                          onChange={() => toggle(row.usn)}
                        />
                      </td>
                      <td className="px-3 py-2 border-b border-[#111111]/30 font-mono">{row.usn}</td>
                      <td className="px-3 py-2 border-b border-[#111111]/30 break-words">{row.name || '—'}</td>
                      <td className="px-3 py-2 border-b border-[#111111]/30">{row.section || '—'}</td>
                      <td className="px-3 py-2 border-b border-[#111111]/30">{formatWhen(row.registeredAt)}</td>
                      <td className="px-3 py-2 border-b border-[#111111]/30 font-tech font-bold uppercase">
                        {row.attended ? 'Yes' : 'No'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {certificates && (
        <Suspense fallback={null}>
          <CertificatePrint data={certificates} onClose={() => setCertificates(null)} />
        </Suspense>
      )}
    </section>
  );
}
