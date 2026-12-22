// Feedback API for the faculty desk, the student profile and the public form page.
// Errors carry `status` and `code` like the faculty API, so routeApiError works on them, and
// `unreachable` when the college server is not there (the student block then hides itself).
const UNREACHABLE_STATUSES = new Set([502, 503, 504]);

async function request(path, { method = 'GET', token, body, notFoundIsUnreachable = false } = {}) {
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
    const err = new Error('The college server could not be reached.');
    err.status = 0;
    err.code = '';
    err.unreachable = true;
    throw err;
  }

  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  // An HTML page or an empty body means a static host answered, not the college server.
  const notJson = !parsed || typeof parsed !== 'object';
  if (!response.ok || notJson) {
    const unreachable =
      notJson ||
      UNREACHABLE_STATUSES.has(response.status) ||
      (notFoundIsUnreachable && (response.status === 404 || response.status === 501));
    const err = new Error(parsed?.error || (unreachable ? 'The college server could not be reached.' : `Request failed (${response.status}).`));
    err.status = response.ok ? 502 : response.status;
    err.code = typeof parsed?.code === 'string' ? parsed.code : '';
    err.unreachable = unreachable;
    throw err;
  }
  return parsed;
}

const formPath = (id) => `/api/feedback/forms/${encodeURIComponent(id)}`;

// Faculty desk
export const fetchFeedbackForms = (token) => request('/api/feedback/forms', { token });
export const fetchFeedbackForm = (token, id) => request(formPath(id), { token });
export const createFeedbackForm = (token, body) => request('/api/feedback/forms', { method: 'POST', token, body });
export const updateFeedbackForm = (token, id, body) => request(formPath(id), { method: 'PATCH', token, body });
export const closeFeedbackForm = (token, id) => request(`${formPath(id)}/close`, { method: 'POST', token });
export const deleteFeedbackForm = (token, id) => request(formPath(id), { method: 'DELETE', token });
export const fetchFeedbackResults = (token, id) => request(`${formPath(id)}/results`, { token });

// Signed-in student
export const fetchStudentSurveys = (token) =>
  request('/api/feedback/student/forms', { token, notFoundIsUnreachable: true });
export const submitStudentSurvey = (token, id, { ratings, comment }) =>
  request(`/api/feedback/student/forms/${encodeURIComponent(id)}`, {
    method: 'POST',
    token,
    body: { ratings, comment }
  });

// Public stakeholder form
export const fetchPublicForm = (id) => request(`/api/feedback/public/${encodeURIComponent(id)}`);
export const submitPublicForm = (id, { ratings, comment, website }) =>
  request(`/api/feedback/public/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: { ratings, comment, website }
  });
