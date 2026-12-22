import { can, isActive, PERMISSIONS } from '../../shared/permissions.js';
import {
  generateTemporaryPassword,
  getPasswordVersion,
  isCoordinator,
  isValidSignInRole,
  isValidUsername,
  normalizePhoneInput,
  normalizeUsername,
  toPublicAccount,
  validateDirectoryId,
  validateGrantablePermissions
} from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import { hashPassword } from '../lib/auth.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const CREATE_ALLOWED_KEYS = new Set([
  'username',
  'name',
  'role',
  'phone',
  'directoryId',
  'permissions'
]);
const PATCH_ALLOWED_KEYS = new Set([
  'username',
  'name',
  'role',
  'phone',
  'directoryId',
  'permissions',
  'active'
]);
const RESET_ALLOWED_KEYS = new Set(['username']);

function findUnknownKeys(body, allowedSet) {
  return Object.keys(body).filter((key) => !allowedSet.has(key));
}

// "role: faculty -> hod; permissions: +logs.viewAll; active: true -> false".
// Phones and hashes are never written to the log, only that a phone changed.
export function describeAccountChanges(before, after) {
  const parts = [];
  const show = (value) => (value === undefined || value === null || value === '' ? '(none)' : String(value));
  for (const key of ['name', 'role', 'directoryId']) {
    if (show(before?.[key]) !== show(after?.[key])) parts.push(`${key}: ${show(before?.[key])} -> ${show(after?.[key])}`);
  }
  if ((before?.phone || '') !== (after?.phone || '')) parts.push('phone: changed');
  const was = new Set(Array.isArray(before?.permissions) ? before.permissions : []);
  const is = new Set(Array.isArray(after?.permissions) ? after.permissions : []);
  const diff = [...[...is].filter((p) => !was.has(p)).map((p) => `+${p}`), ...[...was].filter((p) => !is.has(p)).map((p) => `-${p}`)];
  if (diff.length > 0) parts.push(`permissions: ${diff.join(',')}`);
  if (isActive(before) !== isActive(after)) parts.push(`active: ${isActive(before)} -> ${isActive(after)}`);
  return parts.join('; ');
}

function validateName(rawName) {
  if (typeof rawName !== 'string') {
    return { ok: false, error: 'name must be a non-empty string.' };
  }
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.length > 120) {
    return { ok: false, error: 'name must be 1 to 120 characters.' };
  }
  return { ok: true, value: trimmed };
}

export function createAccountsHandler({
  auth,
  store,
  activity = null,
  getFacultyDirectory = async () => null,
  now = () => Date.now()
} = {}) {
  async function handleList(caller) {
    if (!can(caller, PERMISSIONS.MANAGE_ACCOUNTS)) {
      return errorResponse(403, 'You do not have permission to manage accounts.');
    }
    const allowlist = await store.getAllowlist();
    const accounts = (Array.isArray(allowlist) ? allowlist : [])
      .filter((entry) => entry && typeof entry.username === 'string' && entry.username.trim())
      .map((entry) => toPublicAccount(entry));
    return jsonResponse({ accounts }, 200);
  }

  async function handleCreate(request, caller) {
    const body = await parseJsonBody(request, 32 * 1024);
    if (hasForbiddenKeys(body)) {
      return errorResponse(400, 'Request contains forbidden property name.');
    }
    const unknown = findUnknownKeys(body, CREATE_ALLOWED_KEYS);
    if (unknown.length > 0) {
      return errorResponse(400, `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}.`);
    }

    const username = normalizeUsername(body.username);
    if (!can(caller, PERMISSIONS.MANAGE_ACCOUNTS)) {
      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'account.create',
        target: username || '(invalid)',
        result: 'denied',
        detail: 'forbidden'
      });
      return errorResponse(403, 'You do not have permission to manage accounts.');
    }

    if (!isValidUsername(username)) {
      return errorResponse(
        400,
        'username must be 3-64 characters starting with a letter/digit (allowed: . _ @ -).'
      );
    }

    const nameCheck = validateName(body.name);
    if (!nameCheck.ok) return errorResponse(400, nameCheck.error);

    const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
    if (!isValidSignInRole(role)) {
      return errorResponse(400, 'role must be "hod", "faculty" or "coordinator".');
    }

    const phoneCheck = normalizePhoneInput(body.phone);
    if (!phoneCheck.ok) return errorResponse(400, phoneCheck.error);

    const permCheck = validateGrantablePermissions(body.permissions);
    if (!permCheck.ok) return errorResponse(400, permCheck.error);

    const facultyDirectory =
      typeof body.directoryId === 'string' && body.directoryId.trim()
        ? await getFacultyDirectory()
        : null;
    const dirCheck = validateDirectoryId(body.directoryId, facultyDirectory);
    if (!dirCheck.ok) return errorResponse(400, dirCheck.error);

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = hashPassword(temporaryPassword);
    const createdAt = new Date(now()).toISOString();

    const txResult = await store.transact(async (tx) => {
      const allowlist = await tx.readAllowlist();
      const list = Array.isArray(allowlist) ? [...allowlist] : [];
      const exists = list.some(
        (entry) => entry && normalizeUsername(entry.username) === username
      );
      if (exists) {
        return { ok: false, status: 409, error: `Account "${username}" already exists.` };
      }

      const newAccount = {
        username,
        phone: phoneCheck.value,
        name: nameCheck.value,
        role,
        passwordHash,
        active: true,
        mustChangePassword: true,
        permissions: role === 'coordinator' ? [] : permCheck.value,
        directoryId: dirCheck.value,
        pwVersion: 0,
        createdAt
      };
      list.push(newAccount);
      await tx.writeAllowlist(list);
      return { ok: true, account: newAccount };
    });

    if (!txResult.ok) {
      return errorResponse(txResult.status, txResult.error);
    }

    const detail = describeAccountChanges(
      { ...txResult.account, phone: '', role: '', directoryId: '', permissions: [], active: false },
      txResult.account
    );
    safeRecordActivity(activity, {
      actor: caller.username,
      action: 'account.create',
      target: username,
      result: 'ok',
      detail
    });

    return jsonResponse(
      {
        account: toPublicAccount(txResult.account),
        temporaryPassword
      },
      201
    );
  }

  async function handlePatch(request, caller) {
    const body = await parseJsonBody(request, 32 * 1024);
    if (hasForbiddenKeys(body)) {
      return errorResponse(400, 'Request contains forbidden property name.');
    }
    const unknown = findUnknownKeys(body, PATCH_ALLOWED_KEYS);
    if (unknown.length > 0) {
      return errorResponse(400, `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}.`);
    }

    const username = normalizeUsername(body.username);
    if (!can(caller, PERMISSIONS.MANAGE_ACCOUNTS)) {
      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'account.update',
        target: username || '(invalid)',
        result: 'denied',
        detail: 'forbidden'
      });
      return errorResponse(403, 'You do not have permission to manage accounts.');
    }

    if (!username) {
      return errorResponse(400, 'username is required.');
    }

    const patch = {};
    if (Object.hasOwn(body, 'name')) {
      const nameCheck = validateName(body.name);
      if (!nameCheck.ok) return errorResponse(400, nameCheck.error);
      patch.name = nameCheck.value;
    }
    if (Object.hasOwn(body, 'role')) {
      const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : '';
      if (!isValidSignInRole(role)) {
        return errorResponse(400, 'role must be "hod", "faculty" or "coordinator".');
      }
      patch.role = role;
    }
    if (Object.hasOwn(body, 'phone')) {
      const phoneCheck = normalizePhoneInput(body.phone);
      if (!phoneCheck.ok) return errorResponse(400, phoneCheck.error);
      patch.phone = phoneCheck.value;
    }
    if (Object.hasOwn(body, 'directoryId')) {
      const facultyDirectory =
        typeof body.directoryId === 'string' && body.directoryId.trim()
          ? await getFacultyDirectory()
          : null;
      const dirCheck = validateDirectoryId(body.directoryId, facultyDirectory);
      if (!dirCheck.ok) return errorResponse(400, dirCheck.error);
      patch.directoryId = dirCheck.value;
    }
    if (Object.hasOwn(body, 'permissions')) {
      const permCheck = validateGrantablePermissions(body.permissions);
      if (!permCheck.ok) return errorResponse(400, permCheck.error);
      patch.permissions = permCheck.value;
    }
    if (Object.hasOwn(body, 'active')) {
      if (typeof body.active !== 'boolean') {
        return errorResponse(400, 'active must be a boolean.');
      }
      patch.active = body.active;
    }

    const txResult = await store.transact(async (tx) => {
      const allowlist = await tx.readAllowlist();
      const list = Array.isArray(allowlist) ? [...allowlist] : [];
      const index = list.findIndex(
        (entry) => entry && normalizeUsername(entry.username) === username
      );
      if (index === -1) {
        return { ok: false, status: 404, error: `Account "${username}" not found.` };
      }

      const existing = list[index];
      const updated = {
        ...existing,
        username: normalizeUsername(existing.username),
        ...patch
      };
      // Coordinators never hold extra permissions.
      if (isCoordinator(updated)) updated.permissions = [];
      list[index] = updated;

      const activeHodCount = list.filter(
        (entry) => entry && entry.role === 'hod' && isActive(entry)
      ).length;
      if (activeHodCount < 1) {
        return {
          ok: false,
          status: 409,
          error: 'Cannot disable or demote the last active HOD.',
          target: updated.username,
          logDenied: true
        };
      }

      await tx.writeAllowlist(list);
      return { ok: true, account: updated, before: existing };
    });

    if (!txResult.ok) {
      if (txResult.logDenied) {
        safeRecordActivity(activity, {
          actor: caller.username,
          action: 'account.update',
          target: txResult.target || username,
          result: 'denied',
          detail: 'last_active_hod'
        });
      }
      return errorResponse(txResult.status, txResult.error);
    }

    safeRecordActivity(activity, {
      actor: caller.username,
      action: 'account.update',
      target: txResult.account.username,
      result: 'ok',
      detail: describeAccountChanges(txResult.before, txResult.account)
    });

    return jsonResponse({ account: toPublicAccount(txResult.account) }, 200);
  }

  async function handleAccounts(request) {
    try {
      const caller = await auth(request);
      if (request.method === 'GET' || request.method === 'HEAD') {
        return await handleList(caller);
      }
      if (request.method === 'POST') {
        return await handleCreate(request, caller);
      }
      if (request.method === 'PATCH') {
        return await handlePatch(request, caller);
      }
      return errorResponse(405, 'Method not allowed.');
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  async function handleAccountsReset(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const caller = await auth(request);
      const body = await parseJsonBody(request, 16 * 1024);
      if (hasForbiddenKeys(body)) {
        return errorResponse(400, 'Request contains forbidden property name.');
      }
      const unknown = findUnknownKeys(body, RESET_ALLOWED_KEYS);
      if (unknown.length > 0) {
        return errorResponse(400, `Unknown field${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}.`);
      }

      const username = normalizeUsername(body.username);
      if (!can(caller, PERMISSIONS.MANAGE_ACCOUNTS)) {
        safeRecordActivity(activity, {
          actor: caller.username,
          action: 'account.reset',
          target: username || '(invalid)',
          result: 'denied',
          detail: 'forbidden'
        });
        return errorResponse(403, 'You do not have permission to manage accounts.');
      }

      if (!username) {
        return errorResponse(400, 'username is required.');
      }

      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = hashPassword(temporaryPassword);

      const txResult = await store.transact(async (tx) => {
        const allowlist = await tx.readAllowlist();
        const list = Array.isArray(allowlist) ? [...allowlist] : [];
        const index = list.findIndex(
          (entry) => entry && normalizeUsername(entry.username) === username
        );
        if (index === -1) {
          return { ok: false, status: 404, error: `Account "${username}" not found.` };
        }

        const existing = list[index];
        const updated = {
          ...existing,
          username: normalizeUsername(existing.username),
          passwordHash,
          mustChangePassword: true,
          pwVersion: getPasswordVersion(existing) + 1
        };
        list[index] = updated;
        await tx.writeAllowlist(list);
        return { ok: true, account: updated };
      });

      if (!txResult.ok) {
        return errorResponse(txResult.status, txResult.error);
      }

      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'account.reset',
        target: txResult.account.username,
        result: 'ok',
        detail: 'mustChangePassword=true'
      });

      return jsonResponse(
        {
          account: toPublicAccount(txResult.account),
          temporaryPassword
        },
        200
      );
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  return {
    handleAccounts,
    handleAccountsReset
  };
}
