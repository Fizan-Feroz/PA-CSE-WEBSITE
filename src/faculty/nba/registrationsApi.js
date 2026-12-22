// Event registrations for staff (server/handlers/registrations.mjs). Student names and USNs come
// back only to signed-in staff and are never cached outside this page.
async function call(path, { token, method = 'GET', body, raw = false } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store'
  });
  if (raw && res.ok) return res;
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || !data || typeof data !== 'object') {
    const err = new Error(data?.error || `Request failed (${res.status}). Is the college server running?`);
    err.status = res.status;
    err.code = typeof data?.code === 'string' ? data.code : '';
    throw err;
  }
  return data;
}

const q = (eventId) => `eventId=${encodeURIComponent(eventId)}`;

export const fetchRegistrationSummary = (token) => call('/api/registrations/summary', { token });
export const fetchEventRegistrations = (token, eventId) => call(`/api/registrations/event?${q(eventId)}`, { token });
export const setAttendance = (token, { eventId, usns, attended }) =>
  call('/api/registrations/attendance', { token, method: 'POST', body: { eventId, usns, attended } });
export const fetchEventCertificates = (token, eventId) =>
  call(`/api/registrations/certificates?${q(eventId)}`, { token });

// Downloads the CSV through the authorised request, then saves it from memory.
export async function downloadRegistrationsCsv(token, eventId) {
  const res = await call(`/api/registrations/export?${q(eventId)}`, { token, raw: true });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `registrations-${eventId}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
