import crypto from 'node:crypto';
import {
  canSignIn,
  effectivePermissions,
  GRANTABLE_PERMISSIONS,
  isActive,
  SIGN_IN_ROLES
} from '../../shared/permissions.js';

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._@-]{2,63}$/;
const TEMP_PASSWORD_CHARSET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
const DEFAULT_TEMP_PASSWORD_LENGTH = 16;

export function normalizeUsername(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function isValidUsername(username) {
  return typeof username === 'string' && USERNAME_PATTERN.test(username);
}

export function isValidSignInRole(role) {
  return typeof role === 'string' && SIGN_IN_ROLES.includes(role);
}

export function normalizePhone(phone) {
  if (typeof phone !== 'string') return '';
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits.length >= 7 ? digits : '';
}

export function normalizePhoneInput(rawPhone) {
  if (rawPhone === undefined || rawPhone === null) {
    return { ok: true, value: '' };
  }
  if (typeof rawPhone !== 'string') {
    return { ok: false, error: 'phone must be a string.' };
  }
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  const normalized = normalizePhone(trimmed);
  if (!normalized) {
    return { ok: false, error: 'phone must have at least 7 digits.' };
  }
  return { ok: true, value: trimmed.startsWith('+') ? `+${normalized}` : normalized };
}

export function getPasswordVersion(account) {
  return Number.isInteger(account?.pwVersion) && account.pwVersion >= 0 ? account.pwVersion : 0;
}

export function normalizePermissions(rawPermissions) {
  if (!Array.isArray(rawPermissions)) return [];
  const valid = rawPermissions.filter(
    (perm) => typeof perm === 'string' && GRANTABLE_PERMISSIONS.includes(perm)
  );
  return [...new Set(valid)];
}

export function validateGrantablePermissions(rawPermissions) {
  if (rawPermissions === undefined) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(rawPermissions)) {
    return { ok: false, error: 'permissions must be an array.' };
  }
  for (const perm of rawPermissions) {
    if (typeof perm !== 'string' || !GRANTABLE_PERMISSIONS.includes(perm)) {
      return {
        ok: false,
        error: `Unsupported permission "${String(perm)}". Allowed extra permissions: ${GRANTABLE_PERMISSIONS.join(', ')}.`
      };
    }
  }
  return { ok: true, value: [...new Set(rawPermissions)] };
}

export function validateDirectoryId(rawDirectoryId, facultyDirectory) {
  if (rawDirectoryId === undefined || rawDirectoryId === null) {
    return { ok: true, value: '' };
  }
  if (typeof rawDirectoryId !== 'string') {
    return { ok: false, error: 'directoryId must be a string.' };
  }
  const trimmed = rawDirectoryId.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  if (Array.isArray(facultyDirectory)) {
    const matched = facultyDirectory.some((entry) => entry && entry.id === trimmed);
    if (!matched) {
      return { ok: false, error: `Unknown faculty directoryId "${trimmed}".` };
    }
  }
  return { ok: true, value: trimmed };
}

// Coordinators submit only: no extra permissions, no classes, no students.
export function isCoordinator(account) {
  return account?.role === 'coordinator';
}

// Extras stored on a coordinator (say, left from a faculty role) are ignored.
export function withoutCoordinatorExtras(account) {
  return isCoordinator(account) ? { ...account, permissions: [] } : account;
}

// Active HOD or faculty: the people who can teach a course or a class.
export function isTeachingStaff(account) {
  return canSignIn(account) && !isCoordinator(account);
}

export function toPublicAccount(rawAccount) {
  const account = withoutCoordinatorExtras(rawAccount);
  if (!account || typeof account !== 'object') return null;
  const username = normalizeUsername(account.username);
  const role = typeof account.role === 'string' ? account.role : '';
  const name =
    typeof account.name === 'string' && account.name.trim() ? account.name.trim() : username;

  const out = {
    username,
    name,
    role,
    phone: typeof account.phone === 'string' ? account.phone : '',
    active: isActive(account),
    mustChangePassword: Boolean(account.mustChangePassword),
    permissions: normalizePermissions(account.permissions),
    directoryId: typeof account.directoryId === 'string' ? account.directoryId : '',
    effectivePermissions: effectivePermissions(account)
  };
  if (typeof account.createdAt === 'string' && account.createdAt) {
    out.createdAt = account.createdAt;
  }
  return out;
}

export function generateTemporaryPassword(length = DEFAULT_TEMP_PASSWORD_LENGTH) {
  const safeLen = Math.max(12, Math.min(Number(length) || DEFAULT_TEMP_PASSWORD_LENGTH, 64));
  let out = '';
  for (let i = 0; i < safeLen; i += 1) {
    out += TEMP_PASSWORD_CHARSET[crypto.randomInt(TEMP_PASSWORD_CHARSET.length)];
  }
  return out;
}
