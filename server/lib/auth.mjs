const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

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

    const identity = await verify(token);
    if (!identity || typeof identity.email !== 'string' || !identity.email.trim()) {
      throw new AuthError(401, 'Invalid user identity.');
    }

    const allowlisted = await findUser({ email: identity.email });
    if (!allowlisted) {
      throw new AuthError(403, 'Your Google account is not on the CSE faculty allowlist.');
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
