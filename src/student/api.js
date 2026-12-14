// Student sign-in API. Anything that means "the college server is not here" is flagged
// with `unreachable`, so the sign-in box can fall back to browser-only mode.
const UNREACHABLE_STATUSES = new Set([404, 502, 503, 504]);

export function studentApiError(message, { status = 0, code = '', unreachable = false } = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.unreachable = unreachable;
  return err;
}

async function studentRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
  } catch {
    throw studentApiError('The college server could not be reached.', { unreachable: true });
  }

  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    if (UNREACHABLE_STATUSES.has(response.status)) {
      throw studentApiError('The college server could not be reached.', {
        status: response.status,
        unreachable: true
      });
    }
    throw studentApiError(parsed?.error || `Request failed (${response.status}).`, {
      status: response.status,
      code: typeof parsed?.code === 'string' ? parsed.code : ''
    });
  }

  if (!parsed || typeof parsed !== 'object') {
    throw studentApiError('The college server could not be reached.', { status: response.status, unreachable: true });
  }
  return parsed;
}

export function studentLogin({ usn, password }) {
  return studentRequest('/api/student-login', { method: 'POST', body: { usn, password } });
}

export function fetchStudentMe(token) {
  return studentRequest('/api/student/me', { token });
}

export function changeStudentPassword(token, { currentPassword, newPassword }) {
  return studentRequest('/api/student/me/password', {
    method: 'POST',
    token,
    body: { currentPassword, newPassword }
  });
}

export function fetchStudentLogs(token, { limit = 50, before } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before !== undefined && before !== null && before !== '') params.set('before', String(before));
  return studentRequest(`/api/student/logs?${params.toString()}`, { token });
}
