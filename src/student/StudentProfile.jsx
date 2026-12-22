import React, { useEffect, useState, useCallback } from 'react';
import { LogOut, RefreshCw, AlertTriangle, ArrowLeft } from 'lucide-react';
import { VTU_SCHEMES } from '../data/vtuSchemes';
import { fetchStudentMe, fetchStudentLogs } from './api';
import StudentPasswordForm from './StudentPasswordForm';
import FeedbackForms from './FeedbackForms';
import EventRegistrations from './EventRegistrations';

// Rendered through a lazy import from the sign-in box, so it is not in the first page load.
const ACTION_LABELS = {
  'student.login': 'Signed in',
  'student.login.failed': 'Failed sign-in attempt',
  'student.password.change': 'Changed password',
  'material.download': 'Downloaded a material',
  'event.register': 'Registered for an event',
  'event.cancel': 'Cancelled an event registration'
};

function formatWhen(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso || '') : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

export default function StudentProfile({ token, onClose, onSignOut, onSessionExpired, onPasswordChanged }) {
  const [student, setStudent] = useState(null);
  const [entries, setEntries] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [loadingLog, setLoadingLog] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleError = useCallback(
    (err) => {
      if (err?.status === 401) {
        onSessionExpired?.('Your session ended. Sign in again to see your profile.');
        return;
      }
      setError(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired]
  );

  useEffect(() => {
    let cancelled = false;
    fetchStudentMe(token)
      .then((data) => {
        if (!cancelled) setStudent(data?.student || null);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      });
    fetchStudentLogs(token, { limit: 50 })
      .then((data) => {
        if (cancelled) return;
        setEntries(Array.isArray(data?.entries) ? data.entries : []);
        setNextBefore(data?.nextBefore ?? null);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      })
      .finally(() => {
        if (!cancelled) setLoadingLog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleError]);

  function reloadLog() {
    setLoadingLog(true);
    setError('');
    fetchStudentLogs(token, { limit: 50 })
      .then((data) => {
        setEntries(Array.isArray(data?.entries) ? data.entries : []);
        setNextBefore(data?.nextBefore ?? null);
      })
      .catch(handleError)
      .finally(() => setLoadingLog(false));
  }

  function loadOlder() {
    if (nextBefore === null || nextBefore === undefined) return;
    setLoadingLog(true);
    fetchStudentLogs(token, { limit: 50, before: nextBefore })
      .then((data) => {
        setEntries((prev) => [...prev, ...(Array.isArray(data?.entries) ? data.entries : [])]);
        setNextBefore(data?.nextBefore ?? null);
      })
      .catch(handleError)
      .finally(() => setLoadingLog(false));
  }

  const schemeName = student?.scheme && VTU_SCHEMES[student.scheme] ? VTU_SCHEMES[student.scheme].name : student?.scheme;
  const details = [
    ['Name', student?.name],
    ['USN', student?.usn],
    ['Section', student?.section],
    ['Semester', student?.semester ? `Sem ${student.semester}` : ''],
    ['Scheme', schemeName]
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 rounded-[2px] border-2 border-ink bg-paper-50 px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-ink cursor-pointer">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <h2 className="font-tech text-sm font-bold uppercase tracking-wider text-ink">My profile</h2>
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-[2px] border-2 border-ink bg-danger-bg-soft px-3 py-2 font-sans text-xs text-danger">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{error}</span>
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-[2px] border-2 border-ink bg-success-bg px-3 py-2 font-sans text-xs text-success">{notice}</p>
      )}

      <dl className="grid grid-cols-2 gap-px border-2 border-ink bg-ink font-sans text-sm">
        {details.map(([label, value]) => (
          <div key={label} className="bg-paper-50 px-3 py-2 last:odd:col-span-2">
            <dt className="font-tech text-xs font-bold uppercase tracking-wider text-ink/65">{label}</dt>
            <dd className="break-words font-semibold">{value || '—'}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="student-activity-title" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="student-activity-title" className="font-tech text-xs font-bold uppercase tracking-wider text-ink">Your activity</h3>
          <button type="button" onClick={reloadLog} disabled={loadingLog} className="inline-flex items-center gap-1 rounded-[2px] border-2 border-ink bg-paper-50 px-2 py-1 font-tech text-xs font-bold uppercase tracking-wider text-ink disabled:opacity-50 cursor-pointer">
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </div>
        {entries.length ? (
          <ul className="divide-y divide-ink/20 border-2 border-ink bg-paper-50 font-sans text-xs">
            {entries.map((entry, index) => (
              <li key={entry.id ?? `${entry.at}-${index}`} className="px-3 py-2">
                <span className="font-semibold">{ACTION_LABELS[entry.action] || entry.action}</span>
                {entry.target && <span className="break-all"> · {entry.target}</span>}
                <span className="block text-ink/70">{formatWhen(entry.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-sans text-xs text-ink/70">{loadingLog ? 'Loading...' : 'Nothing recorded yet.'}</p>
        )}
        {nextBefore !== null && nextBefore !== undefined && (
          <button type="button" onClick={loadOlder} disabled={loadingLog} className="rounded-[2px] border-2 border-ink bg-paper-50 px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-ink disabled:opacity-50 cursor-pointer">
            Load older
          </button>
        )}
      </section>

      <FeedbackForms token={token} onSessionExpired={onSessionExpired} />
      <EventRegistrations token={token} onSessionExpired={onSessionExpired} />

      <section aria-labelledby="student-password-title" className="space-y-3 border-t-2 border-ink pt-4">
        <h3 id="student-password-title" className="font-tech text-xs font-bold uppercase tracking-wider text-ink">Change password</h3>
        <StudentPasswordForm
          token={token}
          onSessionExpired={onSessionExpired}
          onChanged={(result) => {
            setNotice('Password changed.');
            onPasswordChanged?.(result);
          }}
        />
      </section>

      <div className="border-t-2 border-ink pt-4">
        <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1.5 rounded-[2px] border-2 border-ink bg-paper-50 px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-ink hover:bg-paper-200 cursor-pointer">
          <LogOut className="h-3.5 w-3.5" />
          Sign out of college account
        </button>
      </div>
    </div>
  );
}
