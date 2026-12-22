import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Award, CalendarCheck, RefreshCw } from 'lucide-react';
import { formatEventRange } from '../../shared/events.js';
import {
  cancelRegistration,
  fetchMyCertificate,
  fetchRegistrationEvents,
  registerForEvent
} from './registrationsApi';

const CertificatePrint = lazy(() => import('../certificates/CertificatePrint'));

const BTN =
  'inline-flex items-center gap-1 rounded-[2px] border-2 border-[#111111] px-2 py-1 font-tech text-[11px] font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer';

const dateOf = (item) => formatEventRange(item.startDate, item.endDate) || item.date;

// Department events open for individual registration, the student's own registrations,
// and a printable certificate for each event where attendance was marked.
export default function EventRegistrations({ token, onSessionExpired }) {
  const [data, setData] = useState(null); // { events, mine }
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [certificate, setCertificate] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (err?.status === 401) {
        onSessionExpired?.('Your session ended. Sign in again to register for events.');
        return;
      }
      if (err?.unreachable) {
        setHidden(true);
        return;
      }
      setError(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired]
  );

  const load = useCallback(
    () => fetchRegistrationEvents(token).then(setData).catch(handleError),
    [token, handleError]
  );

  useEffect(() => {
    let cancelled = false;
    fetchRegistrationEvents(token)
      .then((next) => {
        if (!cancelled) setData(next);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleError]);

  async function act(eventId, kind) {
    setBusy(eventId);
    setError('');
    setNotice('');
    try {
      if (kind === 'register') {
        await registerForEvent(token, eventId);
        setNotice('Registered.');
      } else {
        if (!window.confirm('Cancel your registration for this event?')) return;
        await cancelRegistration(token, eventId);
        setNotice('Registration cancelled.');
      }
      await load();
    } catch (err) {
      handleError(err);
      if (err?.status === 409) load();
    } finally {
      setBusy('');
    }
  }

  async function openCertificate(eventId) {
    setBusy(eventId);
    setError('');
    try {
      setCertificate(await fetchMyCertificate(token, eventId));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy('');
    }
  }

  if (hidden) return null;
  const events = data?.events || [];
  const mine = data?.mine || [];

  return (
    <section aria-labelledby="student-events-title" className="space-y-3 border-t-2 border-[#111111] pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 id="student-events-title" className="inline-flex items-center gap-1.5 font-tech text-xs font-bold uppercase tracking-wider text-[#111111]">
          <CalendarCheck className="h-3.5 w-3.5" /> Event registration
        </h3>
        <button
          type="button"
          onClick={() => {
            setError('');
            setNotice('');
            load();
          }}
          disabled={Boolean(busy)}
          className={`${BTN} bg-[#F6F2EB]`}
        >
          <RefreshCw className="h-3 w-3" /> Refresh
        </button>
      </div>
      <p className="font-sans text-xs text-[#111111]/70">
        Register on your own for department events that are open for registration.
      </p>

      {error && (
        <p role="alert" className="rounded-[2px] border-2 border-[#111111] bg-[#FEF2F2] px-3 py-2 font-sans text-xs text-[#991B1B] break-words">{error}</p>
      )}
      {notice && (
        <p role="status" className="rounded-[2px] border-2 border-[#111111] bg-[#F0FDF4] px-3 py-2 font-sans text-xs text-[#166534]">{notice}</p>
      )}

      {!data ? (
        <p className="font-sans text-xs text-[#111111]/70">Loading...</p>
      ) : (
        <>
          {events.length === 0 ? (
            <p className="font-sans text-xs text-[#111111]/70">No events are open for registration right now.</p>
          ) : (
            <ul className="space-y-2">
              {events.map((item) => {
                const full = item.spotsLeft === 0 && !item.registered;
                return (
                  <li key={item.eventId} className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-sans text-xs">
                    <p className="font-semibold text-sm break-words">{item.title}</p>
                    <p className="text-[#111111]/75">
                      {dateOf(item)}
                      {item.venue ? ` · ${item.venue}` : ''}
                    </p>
                    {item.capacity !== null && (
                      <p className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">
                        {item.spotsLeft} of {item.capacity} places left
                      </p>
                    )}
                    <div className="mt-2">
                      {item.registered ? (
                        <span className="inline-block rounded-[2px] border-2 border-[#111111] bg-[#15803D] px-2 py-0.5 font-tech text-[11px] font-bold uppercase tracking-wider text-[#F6F2EB]">
                          Registered
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => act(item.eventId, 'register')}
                          disabled={Boolean(busy) || full}
                          className={`${BTN} bg-[#102D69] text-[#F6F2EB]`}
                        >
                          {full ? 'Full' : busy === item.eventId ? 'Registering...' : 'Register'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {mine.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]/70">My registrations</h4>
              <ul className="divide-y divide-[#111111]/20 border-2 border-[#111111] bg-[#F6F2EB] font-sans text-xs">
                {mine.map((item) => (
                  <li key={item.eventId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{item.title || 'Event no longer listed'}</p>
                      <p className="text-[#111111]/70">
                        {dateOf(item)}
                        {item.attended ? ' · Attended' : ' · Registered'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {item.attended && (
                        <button
                          type="button"
                          onClick={() => openCertificate(item.eventId)}
                          disabled={Boolean(busy)}
                          className={`${BTN} bg-[#F5B700]`}
                        >
                          <Award className="h-3 w-3" /> Certificate
                        </button>
                      )}
                      {item.canCancel && (
                        <button
                          type="button"
                          onClick={() => act(item.eventId, 'cancel')}
                          disabled={Boolean(busy)}
                          className={`${BTN} bg-[#F6F2EB] text-[#991B1B]`}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {certificate && (
        <Suspense fallback={null}>
          <CertificatePrint data={certificate} onClose={() => setCertificate(null)} />
        </Suspense>
      )}
    </section>
  );
}
