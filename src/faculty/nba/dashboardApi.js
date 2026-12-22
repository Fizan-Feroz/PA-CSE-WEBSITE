// Requests used by the accuracy check and the HOD dashboard. Errors carry status and code like
// the ones from ../api.js, so routeApiError can handle an expired session.
export async function requestJson(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, {
    method,
    headers,
    cache: 'no-store',
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const rawText = await response.text();
  let parsed = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const err = new Error(parsed?.error || `Request failed with status ${response.status}`);
    err.status = response.status;
    err.code = typeof parsed?.code === 'string' ? parsed.code : '';
    throw err;
  }
  if (!parsed || typeof parsed !== 'object') {
    // An HTML page here means the API is not running at this origin.
    const err = new Error('The faculty API did not answer with data.');
    err.status = 502;
    err.code = '';
    throw err;
  }
  return parsed;
}

export function fetchContentReview(token) {
  return requestJson('/api/content-review', { token });
}

export function setContentReview(token, { collection, id, status, note }) {
  return requestJson('/api/content-review', {
    method: 'POST',
    token,
    body: { collection, id, status, note: note || '' }
  });
}

export function fetchFeedbackForms(token) {
  return requestJson('/api/feedback/forms', { token });
}

export function fetchRegistrationSummary(token) {
  return requestJson('/api/registrations/summary', { token });
}

export function fetchVersion(token) {
  return requestJson('/api/version', { token });
}
