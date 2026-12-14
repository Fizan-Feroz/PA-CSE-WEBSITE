import { canSignIn, isActive } from '../../shared/permissions.js';
import { getPasswordVersion, normalizeUsername, toPublicAccount } from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import { signFacultySessionToken, verifyFacultyPassword } from '../lib/auth.mjs';
import { jsonResponse, errorResponse, parseJsonBody } from './http.mjs';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRACKED = 1000;

export function createFacultyLoginHandler({ findUser, activity = null, now = () => Date.now() } = {}) {
  // Failed attempts per username; in memory, so a restart clears it.
  const failures = new Map();

  return async function handleFacultyLogin(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const body = await parseJsonBody(request, 16 * 1024);
      const username = normalizeUsername(body.username);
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
        // One log row per lock, or a loop of requests would bury the log.
        if (activity && !entry.logged) {
          entry.logged = true;
          let existing = null;
          try {
            existing = await findUser({ username });
          } catch {
            existing = null;
          }
          const logActor =
            existing && typeof existing.username === 'string' && existing.username.trim()
              ? normalizeUsername(existing.username)
              : '(unknown)';
          safeRecordActivity(activity, {
            actor: logActor,
            action: 'login.failed',
            target: logActor,
            result: 'denied',
            detail: 'rate_limited'
          });
        }
        return errorResponse(429, 'Too many failed attempts. Try again in 15 minutes.');
      }
      // Count the attempt before any await, so parallel guesses cannot slip past the limit.
      if (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value);
      failures.set(username, { count: (entry?.count || 0) + 1, at: now() });

      const user = await findUser({ username });
      const passwordOk = verifyFacultyPassword(user, password);
      if (!passwordOk || !canSignIn(user)) {
        const accountExists = Boolean(
          user && typeof user.username === 'string' && user.username.trim()
        );
        const logActor = accountExists ? normalizeUsername(user.username) : '(unknown)';
        const detail = !accountExists
          ? 'unknown_user'
          : !isActive(user)
            ? 'disabled'
            : !canSignIn(user)
              ? 'role_not_allowed'
              : 'wrong_password';
        safeRecordActivity(activity, {
          actor: logActor,
          action: 'login.failed',
          target: logActor,
          result: 'denied',
          detail
        });
        return errorResponse(401, 'Invalid username or password.');
      }
      failures.delete(username);

      const canonicalUsername = normalizeUsername(user.username) || username;
      const token = signFacultySessionToken(
        {
          username: canonicalUsername,
          name: user.name || canonicalUsername,
          role: user.role,
          pwVersion: getPasswordVersion(user)
        },
        { now }
      );
      const publicUser = toPublicAccount(user);
      safeRecordActivity(activity, {
        actor: canonicalUsername,
        action: 'login',
        target: canonicalUsername,
        result: 'ok',
        detail: ''
      });
      return jsonResponse({ token, user: publicUser });
    } catch (err) {
      const status = Number.isInteger(err?.status) ? err.status : 500;
      return errorResponse(status, status === 500 ? 'Login failed.' : err.message);
    }
  };
}
