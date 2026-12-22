// Calls for the opt-in alumni directory (server/handlers/alumniSignup.mjs). Kept apart from
// ../api.js; errors carry status and code the same way, so routeApiError works on them.

async function request(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const isJson = (response.headers.get('content-type') || '').toLowerCase().includes('application/json');
  const parsed = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok || !parsed || typeof parsed !== 'object') {
    const err = new Error(parsed?.error || (isJson
      ? `Request failed with status ${response.status}`
      : 'The department server is not reachable at this address.'));
    err.status = response.status;
    err.code = typeof parsed?.code === 'string' ? parsed.code : '';
    // No JSON means the API is not running here (static hosting or the server is off); a 404
    // or 501 means a server without this route; 502 to 504 come from the tunnel when the PC is off.
    err.unreachable = !isJson || [404, 501, 502, 503, 504].includes(response.status);
    throw err;
  }
  return parsed;
}

export function fetchAlumniRequests(token) {
  return request('/api/alumni-signup', { token });
}

export function decideAlumniRequest(token, { id, action }) {
  return request('/api/alumni-signup/decide', { method: 'POST', token, body: { id, action } });
}

// Public form. Throws with err.unreachable when the API is not there.
export async function sendAlumniSignup(fields) {
  try {
    return await request('/api/alumni-signup', { method: 'POST', body: fields });
  } catch (err) {
    if (err instanceof TypeError) {
      const offline = new Error('The department server is not reachable at this address.');
      offline.unreachable = true;
      throw offline;
    }
    throw err;
  }
}
