import { signFacultySessionToken, verifyFacultyPassword } from '../lib/auth.mjs';
import { jsonResponse, errorResponse, parseJsonBody } from './http.mjs';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRACKED = 1000;

export function createFacultyLoginHandler({ findUser, now = () => Date.now() } = {}) {
  // Failed attempts per username; in memory, so a restart clears it.
  const failures = new Map();

  return async function handleFacultyLogin(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const body = await parseJsonBody(request, 16 * 1024);
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!username || !password || username.length > 64 || password.length > 200) {
        return errorResponse(400, 'Username and password are required.');
      }

      let entry = failures.get(username);
      if (entry && now() - entry.at >= LOCK_MS) {
        failures.delete(username);
        entry = undefined;
      }
      if (entry && entry.count >= MAX_FAILURES) {
        return errorResponse(429, 'Too many failed attempts. Try again in 15 minutes.');
      }
      // Count the attempt before any await, so parallel guesses cannot slip past the limit.
      if (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value);
      failures.set(username, { count: (entry?.count || 0) + 1, at: now() });

      const user = await findUser({ username });
      const passwordOk = verifyFacultyPassword(user, password);
      if (!passwordOk || (user.role !== 'faculty' && user.role !== 'hod')) {
        return errorResponse(401, 'Invalid username or password.');
      }
      failures.delete(username);

      const identity = { username, name: user.name || username, role: user.role };
      return jsonResponse({ token: signFacultySessionToken(identity), user: identity });
    } catch (err) {
      const status = Number.isInteger(err?.status) ? err.status : 500;
      return errorResponse(status, status === 500 ? 'Login failed.' : err.message);
    }
  };
}
