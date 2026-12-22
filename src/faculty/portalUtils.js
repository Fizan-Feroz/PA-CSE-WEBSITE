import { PERMISSIONS, PERMISSION_LABELS } from '../../shared/permissions.js';

export const ACTIVITY_ACTIONS = [
  { value: 'login', label: 'Sign in' },
  { value: 'login.failed', label: 'Failed sign in' },
  { value: 'password.change', label: 'Password change' },
  { value: 'account.create', label: 'Account created' },
  { value: 'account.update', label: 'Account updated' },
  { value: 'account.reset', label: 'Password reset' },
  { value: 'proposal.submit', label: 'Proposal submitted' },
  { value: 'proposal.approve', label: 'Proposal approved' },
  { value: 'proposal.reject', label: 'Proposal rejected' },
  { value: 'proposal.undo', label: 'Publish undone' },
  { value: 'assignment.set', label: 'Course assigned' },
  { value: 'classteacher.set', label: 'Class teacher set' },
  { value: 'student.import', label: 'Students imported' },
  { value: 'student.update', label: 'Student updated' },
  { value: 'student.reset', label: 'Student password reset' },
  { value: 'student.login', label: 'Student sign in' },
  { value: 'student.login.failed', label: 'Failed student sign in' },
  { value: 'student.password.change', label: 'Student password change' },
  { value: 'material.download', label: 'Material downloaded' },
  { value: 'content.review', label: 'Accuracy mark' },
  { value: 'alumni.approve', label: 'Alumni listed' },
  { value: 'alumni.reject', label: 'Alumni request rejected' },
  { value: 'alumni.decide', label: 'Alumni decision refused' },
  { value: 'feedback.create', label: 'Feedback form created' },
  { value: 'feedback.close', label: 'Feedback form closed' },
  { value: 'feedback.delete', label: 'Feedback form deleted' },
  { value: 'registration.export', label: 'Registrations exported' },
  { value: 'registration.attendance', label: 'Attendance marked' },
  { value: 'event.register', label: 'Event registration' },
  { value: 'event.cancel', label: 'Event registration cancelled' }
];

const ACTION_LABEL_MAP = Object.fromEntries(
  ACTIVITY_ACTIONS.map((item) => [item.value, item.label])
);

export function getActionLabel(action) {
  return ACTION_LABEL_MAP[action] || String(action || 'unknown');
}

export const PERMISSION_DESCRIPTIONS = {
  ...PERMISSION_LABELS,
  [PERMISSIONS.MANAGE_ACCOUNTS]: 'Create, edit, disable, and reset faculty accounts',
  [PERMISSIONS.VIEW_ALL_LOGS]: PERMISSION_LABELS[PERMISSIONS.VIEW_ALL_LOGS],
  [PERMISSIONS.SUBMIT_CONTENT]: 'Draft and submit content update proposals',
  [PERMISSIONS.APPROVE_OWN]: 'Approve and undo own faculty-level updates',
  [PERMISSIONS.APPROVE_ALL]: PERMISSION_LABELS[PERMISSIONS.APPROVE_ALL]
};

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function neutraliseCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) || /^\s+[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildActivityCsv(entries) {
  const headers = ['ID', 'Time (ISO)', 'Actor', 'Action', 'Target', 'Result', 'Detail'];
  const rows = [headers.map(neutraliseCsvCell).join(',')];

  for (const entry of Array.isArray(entries) ? entries : []) {
    rows.push(
      [
        entry?.id ?? '',
        entry?.at ?? '',
        entry?.actor ?? '',
        entry?.action ?? '',
        entry?.target ?? '',
        entry?.result ?? '',
        entry?.detail ?? ''
      ]
        .map(neutraliseCsvCell)
        .join(',')
    );
  }

  return rows.join('\r\n');
}

export async function copyToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below for restricted clipboard permissions.
    }
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      document.body.removeChild(textarea);
    }
    return copied;
  }

  return false;
}

// Routes the common session errors; returns true when it handled the error.
export function routeApiError(err, { onSessionExpired, onPasswordChangeRequired } = {}) {
  if (err?.status === 401) {
    onSessionExpired?.(err.message || 'Your session expired. Please sign in again.');
    return true;
  }
  if (err?.code === 'PASSWORD_CHANGE_REQUIRED') {
    onPasswordChangeRequired?.();
    return true;
  }
  return false;
}
