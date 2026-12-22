// Student sign-in token. It lives in sessionStorage only: it is gone when the tab closes.
export const STUDENT_TOKEN_KEY = 'pace_cse_student_token';
// Fired on sign-in and sign-out, so content cut for one student is fetched again.
export const STUDENT_SESSION_EVENT = 'pace-cse-student-session';

function decodeExp(token) {
  try {
    const part = String(token).split('.')[1] || '';
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

export function getStudentToken() {
  try {
    const token = sessionStorage.getItem(STUDENT_TOKEN_KEY) || '';
    if (!token) return '';
    const exp = decodeExp(token);
    if (exp && Date.now() >= exp * 1000) {
      sessionStorage.removeItem(STUDENT_TOKEN_KEY);
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

export function setStudentToken(token) {
  try {
    if (token) sessionStorage.setItem(STUDENT_TOKEN_KEY, token);
    else sessionStorage.removeItem(STUDENT_TOKEN_KEY);
  } catch {
    // Storage blocked: the student simply stays signed out after a reload.
  }
  window.dispatchEvent(new Event(STUDENT_SESSION_EVENT));
}

export function clearStudentSession() {
  setStudentToken('');
}

// Fire and forget: a download is never held up or failed by this report.
export function reportMaterialDownload(target) {
  const token = getStudentToken();
  if (!token) return;
  fetch('/api/student/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: 'material.download', target: String(target || '').slice(0, 200) }),
    keepalive: true
  }).catch(() => {});
}
