// Event registration calls for a signed-in student (server/handlers/registrations.mjs).
const UNREACHABLE = new Set([404, 502, 503, 504]);

async function call(path, { token, method = 'GET', body } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    });
  } catch {
    const err = new Error('The college server could not be reached.');
    err.unreachable = true;
    throw err;
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || !data || typeof data !== 'object') {
    const err = new Error(data?.error || `Request failed (${res.status}).`);
    err.status = res.status;
    err.code = typeof data?.code === 'string' ? data.code : '';
    // A 404 with no JSON means the server has no such route (static hosting).
    err.unreachable = !data && (UNREACHABLE.has(res.status) || res.ok);
    throw err;
  }
  return data;
}

export const fetchRegistrationEvents = (token) => call('/api/registrations/events', { token });
export const registerForEvent = (token, eventId) =>
  call('/api/registrations/register', { token, method: 'POST', body: { eventId } });
export const cancelRegistration = (token, eventId) =>
  call('/api/registrations/cancel', { token, method: 'POST', body: { eventId } });
export const fetchMyCertificate = (token, eventId) =>
  call(`/api/registrations/certificate?eventId=${encodeURIComponent(eventId)}`, { token });
