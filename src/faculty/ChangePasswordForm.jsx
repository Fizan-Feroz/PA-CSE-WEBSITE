import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound } from 'lucide-react';
import {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  changeMyPassword
} from './api';

export default function ChangePasswordForm({
  token,
  forced = false,
  idPrefix = 'change-pw',
  onPasswordChanged,
  onSessionExpired
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage('');
    setSuccessMessage('');

    if (!currentPassword) {
      setErrorMessage('Current password is required.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword.length > MAX_PASSWORD_LENGTH) {
      setErrorMessage(`New password must be at most ${MAX_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMessage('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await changeMyPassword(token, { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMessage('Password updated. Your new session token is active.');
      if (onPasswordChanged) {
        await onPasswordChanged(result);
      }
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired?.(err.message || 'Session expired. Please sign in again.');
        return;
      }
      setErrorMessage(err?.message || 'Could not update password.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {errorMessage && (
        <div
          role="alert"
          className="p-3 border-2 border-ink rounded-[2px] bg-danger-bg-soft text-xs text-danger font-medium flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="p-3 border-2 border-ink rounded-[2px] bg-success-bg text-xs text-success font-medium flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{successMessage}</span>
        </div>
      )}

      <div className="space-y-1">
        <label
          htmlFor={`${idPrefix}-current`}
          className="block font-tech text-xs font-bold uppercase tracking-wider text-ink"
        >
          Current password
        </label>
        <input
          id={`${idPrefix}-current`}
          type="password"
          required
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          disabled={isSubmitting}
          placeholder={forced ? 'Enter temporary or current password' : 'Enter current password'}
          className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-new`}
            className="block font-tech text-xs font-bold uppercase tracking-wider text-ink"
          >
            New password
          </label>
          <input
            id={`${idPrefix}-new`}
            type="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={MAX_PASSWORD_LENGTH}
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={isSubmitting}
            placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={`${idPrefix}-confirm`}
            className="block font-tech text-xs font-bold uppercase tracking-wider text-ink"
          >
            Confirm new password
          </label>
          <input
            id={`${idPrefix}-confirm`}
            type="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            maxLength={MAX_PASSWORD_LENGTH}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={isSubmitting}
            placeholder="Repeat new password"
            className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-[2px] text-sm font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt focus:bg-paper-50"
          />
        </div>
      </div>

      <p className="font-mono text-xs text-ink/70">
        Minimum {MIN_PASSWORD_LENGTH} characters, maximum {MAX_PASSWORD_LENGTH}. Changing your
        password signs out any older session tokens.
      </p>

      <div className="pt-1">
        <button
          type="submit"
          disabled={isSubmitting || !currentPassword || !newPassword || !confirmPassword}
          className="btn-print inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[2px] bg-cobalt hover:bg-cobalt-light disabled:opacity-50 disabled:cursor-not-allowed text-paper-50 font-tech text-xs font-bold uppercase tracking-widest cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 shrink-0" />
          <span>{isSubmitting ? 'UPDATING PASSWORD...' : 'UPDATE PASSWORD'}</span>
        </button>
      </div>
    </form>
  );
}
