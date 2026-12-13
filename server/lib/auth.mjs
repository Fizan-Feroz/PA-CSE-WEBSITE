import crypto from 'node:crypto';

const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(secret) {
  return String(secret || process.env.FACULTY_AUTH_SECRET || EPHEMERAL_SECRET);
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signFacultySessionToken({ email, name, role }, { secret, ttlSeconds = DEFAULT_SESSION_TTL_SECONDS, now = () => Date.now() } = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ email, name, role, exp })).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getSessionSecret(secret)).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyFacultySessionToken(token, { secret, now = () => Date.now() } = {}) {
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
  if (!payload || typeof payload.email !== 'string' || !payload.email.trim()) {
    throw new AuthError(401, 'Invalid session payload.');
  }
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now()) {
    throw new AuthError(401, 'Session expired. Please sign in again.');
  }
  return {
    email: payload.email.trim().toLowerCase(),
    name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : payload.email.trim()
  };
}

export function verifyFacultyPassword(user, password) {
  if (typeof password !== 'string' || !password) return false;
  if (typeof user?.password === 'string' && user.password) {
    return timingSafeEqualStr(password, user.password);
  }
  const roleEnv =
    user?.role === 'hod'
      ? process.env.HOD_PASSWORD || process.env.FACULTY_PASSWORD || ''
      : process.env.FACULTY_PASSWORD || '';
  if (!roleEnv) return false;
  return timingSafeEqualStr(password, roleEnv);
}

export class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

export function extractBearerToken(headerValue) {
  if (typeof headerValue !== 'string') return '';
  const match = headerValue.trim().match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : '';
}

export async function verifyGoogleIdToken(
  idToken,
  {
    clientId = process.env.GOOGLE_CLIENT_ID || '',
    fetchImpl = fetch,
    now = () => Date.now()
  } = {}
) {
  const expectedAud = String(clientId || '').trim();
  if (!expectedAud) {
    throw new AuthError(500, 'Google OAuth client ID is not configured on the server.');
  }
  if (typeof idToken !== 'string' || !idToken.trim()) {
    throw new AuthError(401, 'Missing Google ID token.');
  }

  let response;
  try {
    const url = `${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(idToken.trim())}`;
    response = await fetchImpl(url, {
      method: 'GET',
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    throw new AuthError(401, 'Could not verify Google ID token.');
  }

  if (!response || !response.ok) {
    throw new AuthError(401, 'Invalid or expired Google ID token.');
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new AuthError(401, 'Malformed token verification response.');
  }

  if (!payload || typeof payload !== 'object') {
    throw new AuthError(401, 'Invalid Google ID token payload.');
  }
  if (payload.iss !== undefined && !VALID_ISSUERS.has(payload.iss)) {
    throw new AuthError(401, 'Google ID token issuer mismatch.');
  }
  if (payload.aud !== expectedAud) {
    throw new AuthError(401, 'Google ID token audience mismatch.');
  }

  const verified = payload.email_verified === true || payload.email_verified === 'true';
  if (!verified || typeof payload.email !== 'string' || !payload.email.trim()) {
    throw new AuthError(401, 'Google account email is not verified.');
  }

  const expSeconds = Number(payload.exp);
  if (!Number.isFinite(expSeconds) || expSeconds * 1000 <= now()) {
    throw new AuthError(401, 'Google ID token has expired.');
  }

  const email = payload.email.trim().toLowerCase();
  const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : email;

  return { email, name };
}

export function createAuthenticator({
  findUser,
  clientId = process.env.GOOGLE_CLIENT_ID || '',
  fetchImpl = fetch,
  verifyToken,
  now = () => Date.now()
} = {}) {
  const verify =
    verifyToken ||
    ((token) =>
      verifyGoogleIdToken(token, {
        clientId,
        fetchImpl,
        now
      }));

  return async function authenticate(request) {
    const authHeader = request.headers.get('authorization');
    const token = extractBearerToken(authHeader);
    if (!token) {
      throw new AuthError(401, 'Authorization Bearer token is required.');
    }

    const sessionIdentity = verifyFacultySessionToken(token, { now });
    const identity = sessionIdentity || (await verify(token));
    if (!identity || typeof identity.email !== 'string' || !identity.email.trim()) {
      throw new AuthError(401, 'Invalid user identity.');
    }

    const allowlisted = await findUser({ email: identity.email });
    if (!allowlisted) {
      throw new AuthError(403, 'Your account is not on the CSE faculty allowlist.');
    }
    if (allowlisted.role !== 'faculty' && allowlisted.role !== 'hod') {
      throw new AuthError(403, 'Allowlist entry has an invalid role.');
    }

    return {
      email: allowlisted.email.trim().toLowerCase(),
      phone: allowlisted.phone || '',
      name: allowlisted.name || identity.name || allowlisted.email,
      role: allowlisted.role
    };
  };
}
