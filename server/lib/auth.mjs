import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { canSignIn, isActive } from '../../shared/permissions.js';
import { getPasswordVersion, toPublicAccount } from './accounts.mjs';

const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
const SCRYPT_KEY_BYTES = 32;
export const MIN_PASSWORD_LENGTH = 8;

function getSessionSecret(secret) {
  return String(secret || process.env.FACULTY_AUTH_SECRET || EPHEMERAL_SECRET);
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(
  claims,
  { secret, ttlSeconds = DEFAULT_SESSION_TTL_SECONDS, now = () => Date.now() } = {}
) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ ...claims, exp })).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getSessionSecret(secret)).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function signFacultySessionToken({ username, name, role, pwVersion = 0 }, options) {
  return signSessionToken(
    { kind: 'faculty', username, name, role, pwVersion: getPasswordVersion({ pwVersion }) },
    options
  );
}

export function signStudentSessionToken({ usn, pwVersion = 0 }, options) {
  return signSessionToken({ kind: 'student', usn, pwVersion: getPasswordVersion({ pwVersion }) }, options);
}

// The signed, unexpired payload, or null when the value is not a session token at all.
function readSessionToken(token, { secret, now = () => Date.now() } = {}) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (header?.alg !== 'HS256') return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(secret))
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  if (!timingSafeEqualStr(sigB64, expectedSig)) {
    throw new AuthError(401, 'Invalid session token.');
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new AuthError(401, 'Malformed session token.');
  }
  if (!payload) {
    throw new AuthError(401, 'Invalid session payload.');
  }
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now()) {
    throw new AuthError(401, 'Session expired. Please sign in again.');
  }
  return payload;
}

export function verifyFacultySessionToken(token, options) {
  const payload = readSessionToken(token, options);
  if (!payload) return null;
  // Tokens issued before students existed carry no kind.
  if (payload.kind !== undefined && payload.kind !== 'faculty') {
    throw new AuthError(401, 'Invalid session token.');
  }
  if (typeof payload.username !== 'string' || !payload.username.trim()) {
    throw new AuthError(401, 'Invalid session payload.');
  }
  return {
    username: payload.username.trim().toLowerCase(),
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : payload.username.trim(),
    pwVersion: Number.isInteger(payload.pwVersion) && payload.pwVersion >= 0 ? payload.pwVersion : 0
  };
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password), salt, SCRYPT_KEY_BYTES);
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`;
}

const scryptAsync = promisify(crypto.scrypt);

// For bulk imports: same format as hashPassword, without blocking the event loop.
export async function hashPasswordAsync(password) {
  const salt = crypto.randomBytes(16);
  const key = await scryptAsync(String(password), salt, SCRYPT_KEY_BYTES);
  return `scrypt:${salt.toString('base64url')}:${key.toString('base64url')}`;
}

// Hashed even for unknown users, so response time does not reveal which usernames exist.
const DUMMY_HASH = hashPassword(EPHEMERAL_SECRET);

export function verifyFacultyPassword(user, password) {
  if (typeof password !== 'string' || !password) return false;
  const stored = typeof user?.passwordHash === 'string' ? user.passwordHash : '';
  const [scheme, salt, expected] = (stored || DUMMY_HASH).split(':');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const actual = crypto.scryptSync(password, Buffer.from(salt, 'base64url'), SCRYPT_KEY_BYTES).toString('base64url');
  return timingSafeEqualStr(actual, expected) && Boolean(stored);
}

export class AuthError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    if (code) {
      this.code = code;
    }
  }
}

export function extractBearerToken(headerValue) {
  if (typeof headerValue !== 'string') return '';
  const match = headerValue.trim().match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : '';
}

export function createAuthenticator({ findUser, verifyToken, now = () => Date.now() } = {}) {
  const verify = verifyToken || ((token) => verifyFacultySessionToken(token, { now }));

  return async function authenticate(request, { allowPasswordChangePending = false } = {}) {
    const authHeader = request.headers.get('authorization');
    const token = extractBearerToken(authHeader);
    if (!token) {
      throw new AuthError(401, 'Authorization Bearer token is required.');
    }

    let identity;
    try {
      identity = await verify(token);
    } catch (err) {
      if (err instanceof AuthError) throw err;
      throw new AuthError(401, 'Invalid session token.');
    }
    if (identity?.kind === 'student') {
      throw new AuthError(401, 'Invalid session token.');
    }
    if (!identity || typeof identity.username !== 'string' || !identity.username.trim()) {
      throw new AuthError(401, 'Please sign in again.');
    }

    const allowlisted = await findUser({ username: identity.username });
    if (!allowlisted) {
      throw new AuthError(403, 'Your account is not on the CSE faculty allowlist.');
    }
    if (!isActive(allowlisted)) {
      throw new AuthError(403, 'This account has been disabled.');
    }
    if (!canSignIn(allowlisted)) {
      throw new AuthError(403, 'Your account does not have portal access.');
    }

    const expectedVersion = getPasswordVersion(allowlisted);
    const tokenVersion =
      Number.isInteger(identity.pwVersion) && identity.pwVersion >= 0 ? identity.pwVersion : 0;
    if (tokenVersion !== expectedVersion) {
      throw new AuthError(401, 'Session is no longer valid. Please sign in again.');
    }

    if (allowlisted.mustChangePassword === true && !allowPasswordChangePending) {
      throw new AuthError(
        403,
        'You must change your temporary password before continuing.',
        'PASSWORD_CHANGE_REQUIRED'
      );
    }

    return toPublicAccount({
      ...allowlisted,
      name: allowlisted.name || identity.name || allowlisted.username
    });
  };
}

export function createStudentAuthenticator({ findStudent, now = () => Date.now() } = {}) {
  return async function authenticateStudent(request, { allowPasswordChangePending = false } = {}) {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) {
      throw new AuthError(401, 'Authorization Bearer token is required.');
    }
    const payload = readSessionToken(token, { now });
    if (!payload || payload.kind !== 'student' || typeof payload.usn !== 'string') {
      throw new AuthError(401, 'Invalid session token.');
    }
    const student = await findStudent(payload.usn);
    if (!student) {
      throw new AuthError(401, 'Please sign in again.');
    }
    if (!student.active) {
      throw new AuthError(403, 'This account has been disabled.');
    }
    if (payload.pwVersion !== student.pwVersion) {
      throw new AuthError(401, 'Session is no longer valid. Please sign in again.');
    }
    if (student.mustChangePassword && !allowPasswordChangePending) {
      throw new AuthError(
        403,
        'You must change your temporary password before continuing.',
        'PASSWORD_CHANGE_REQUIRED'
      );
    }
    return student;
  };
}
