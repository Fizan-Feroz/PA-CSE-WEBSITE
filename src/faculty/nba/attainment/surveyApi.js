// Course exit survey results (indirect attainment). Only survey averages come back; no marks
// are ever sent.

async function getJson(path, token) {
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const type = (res.headers.get('content-type') || '').toLowerCase();
  let body = null;
  if (type.includes('application/json')) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  }
  if (!res.ok || !body || typeof body !== 'object') {
    const err = new Error(body?.error || `Request failed (${res.status}).`);
    err.status = res.ok ? 502 : res.status;
    err.code = typeof body?.code === 'string' ? body.code : '';
    // A missing route answers with the site's HTML page.
    if (res.ok || type.includes('text/html')) err.unavailable = true;
    throw err;
  }
  return body;
}

export function fetchFeedbackForms(token) {
  return getJson('/api/feedback/forms', token);
}

export function fetchFeedbackResults(token, id) {
  return getJson(`/api/feedback/forms/${encodeURIComponent(id)}/results`, token);
}

const squash = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Course exit forms for this course code and section (section compared without spaces/dashes,
// so "CS-A" matches "CSA").
export function matchingExitForms(forms, { courseCode, section }) {
  const code = squash(courseCode);
  const sec = squash(section);
  if (!code) return [];
  return (Array.isArray(forms) ? forms : []).filter(
    (f) => f && f.kind === 'course-exit' && squash(f.courseCode) === code && (!sec || squash(f.section) === sec)
  );
}

export function surveyErrorText(err) {
  if (err?.unavailable || err?.status === 404 || err?.status === 501) {
    return 'Course exit surveys are not available on this server yet. Enter the averages by hand.';
  }
  if (err?.status === 403) return 'Your account cannot read feedback results. Enter the averages by hand.';
  return err?.message || 'Could not load survey results.';
}
