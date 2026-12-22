import React, { useId, useState } from 'react';
import { AlertTriangle, KeyRound } from 'lucide-react';
import { changeStudentPassword } from './api';

export const MIN_STUDENT_PASSWORD = 8;

const FIELD_CLASS =
  'w-full rounded-[2px] border-2 border-ink bg-paper-50 px-3 py-2 font-sans text-sm text-ink outline-none focus:border-cobalt';

// Used for the forced change after a temporary password, and from My profile.
export default function StudentPasswordForm({ token, forced = false, onChanged, onSessionExpired }) {
  const ids = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    if (next.length < MIN_STUDENT_PASSWORD) {
      setError(`Use at least ${MIN_STUDENT_PASSWORD} characters.`);
      return;
    }
    if (next !== confirm) {
      setError('The two new passwords do not match.');
      return;
    }
    if (next === current) {
      setError('Choose a password that is different from the current one.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await changeStudentPassword(token, { currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      onChanged?.(result);
    } catch (err) {
      if (err.status === 401) {
        onSessionExpired?.(err.message);
      } else {
        setError(err.message || 'Could not change your password. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-[2px] border-2 border-ink bg-danger-bg-soft px-3 py-2 font-sans text-xs text-danger">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{error}</span>
        </p>
      )}
      <div className="space-y-1">
        <label htmlFor={`${ids}-current`} className="block font-tech text-xs font-bold uppercase tracking-wider">
          {forced ? 'Temporary password' : 'Current password'}
        </label>
        <input id={`${ids}-current`} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={FIELD_CLASS} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${ids}-new`} className="block font-tech text-xs font-bold uppercase tracking-wider">
          New password
        </label>
        <input id={`${ids}-new`} type="password" autoComplete="new-password" minLength={MIN_STUDENT_PASSWORD} value={next} onChange={(e) => setNext(e.target.value)} className={FIELD_CLASS} />
        <p className="font-sans text-xs text-ink/70">At least {MIN_STUDENT_PASSWORD} characters.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${ids}-confirm`} className="block font-tech text-xs font-bold uppercase tracking-wider">
          Confirm new password
        </label>
        <input id={`${ids}-confirm`} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={FIELD_CLASS} />
      </div>
      <button type="submit" disabled={busy || !current || !next || !confirm} className="inline-flex items-center gap-1.5 rounded-[2px] border-2 border-ink bg-cobalt px-4 py-2 font-tech text-xs font-bold uppercase tracking-wider text-paper-50 shadow-print-sm disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer">
        <KeyRound className="h-3.5 w-3.5" />
        {busy ? 'Saving...' : 'Save new password'}
      </button>
    </form>
  );
}
