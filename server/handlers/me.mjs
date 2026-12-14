import { canSignIn, isActive } from '../../shared/permissions.js';
import { getPasswordVersion, normalizeUsername, toPublicAccount } from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import {
  hashPassword,
  MIN_PASSWORD_LENGTH,
  signFacultySessionToken,
  verifyFacultyPassword
} from '../lib/auth.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRACKED = 1000;

export function createMeHandler({ auth, store, activity = null, now = () => Date.now() } = {}) {
  const failures = new Map();

  async function handleMe(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const user = await auth(request, { allowPasswordChangePending: true });
      return jsonResponse({ user: toPublicAccount(user) }, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  async function handlePasswordChange(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const caller = await auth(request, { allowPasswordChangePending: true });
      const body = await parseJsonBody(request, 16 * 1024);

      if (hasForbiddenKeys(body)) {
        return errorResponse(400, 'Request contains forbidden property name.');
      }

      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      if (!currentPassword || currentPassword.length > 200) {
        return errorResponse(400, 'Current password is required.');
      }
      if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 200) {
        return errorResponse(
          400,
          `New password must be between ${MIN_PASSWORD_LENGTH} and 200 characters.`
        );
      }

      const username = caller.username;
      let entry = failures.get(username);
      if (entry && now() - entry.at >= LOCK_MS) {
        failures.delete(username);
        entry = undefined;
      }
      if (entry && entry.count >= MAX_FAILURES) {
        safeRecordActivity(activity, {
          actor: username,
          action: 'password.change',
          target: username,
          result: 'denied',
          detail: 'rate_limited'
        });
        return errorResponse(429, 'Too many failed password attempts. Try again in 15 minutes.');
      }

      // Count before awaiting store.transact so concurrent guesses cannot bypass the limit.
      if (failures.size >= MAX_TRACKED) failures.delete(failures.keys().next().value);
      failures.set(username, { count: (entry?.count || 0) + 1, at: now() });

      const txResult = await store.transact(async (tx) => {
        const allowlist = await tx.readAllowlist();
        const list = Array.isArray(allowlist) ? [...allowlist] : [];
        const index = list.findIndex(
          (item) => item && normalizeUsername(item.username) === username
        );
        if (index === -1) {
          return { ok: false, status: 403, error: 'Your account is not on the allowlist.' };
        }

        const existing = list[index];
        if (!isActive(existing)) {
          return { ok: false, status: 403, error: 'This account has been disabled.' };
        }
        if (!canSignIn(existing)) {
          return { ok: false, status: 403, error: 'Your account does not have portal access.' };
        }

        if (!verifyFacultyPassword(existing, currentPassword)) {
          return {
            ok: false,
            status: 403,
            error: 'Current password is incorrect.',
            logDenied: true
          };
        }

        if (newPassword === currentPassword) {
          failures.delete(username);
          return {
            ok: false,
            status: 400,
            error: 'New password must differ from your current password.'
          };
        }

        failures.delete(username);
        const updatedUser = {
          ...existing,
          passwordHash: hashPassword(newPassword),
          mustChangePassword: false,
          pwVersion: getPasswordVersion(existing) + 1
        };
        list[index] = updatedUser;
        await tx.writeAllowlist(list);
        return { ok: true, user: updatedUser };
      });

      if (!txResult.ok) {
        if (txResult.logDenied) {
          safeRecordActivity(activity, {
            actor: username,
            action: 'password.change',
            target: username,
            result: 'denied',
            detail: 'wrong_current_password'
          });
        }
        return errorResponse(txResult.status, txResult.error);
      }

      const token = signFacultySessionToken(
        {
          username,
          name: txResult.user.name || username,
          role: txResult.user.role,
          pwVersion: getPasswordVersion(txResult.user)
        },
        { now }
      );

      safeRecordActivity(activity, {
        actor: username,
        action: 'password.change',
        target: username,
        result: 'ok',
        detail: ''
      });

      return jsonResponse({ token, user: toPublicAccount(txResult.user) }, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  return {
    handleMe,
    handlePasswordChange
  };
}
