// One table of every /api route: which methods it answers and who may call it.
// index.mjs refuses anything not listed here before a handler runs (deny by default):
//   404 unknown path, 405 known path with another method, 401 not signed in, 403 wrong role.
// The handlers still check for themselves (second layer), and where a handler writes a
// "denied" line to the activity log, the table lets the roles that can reach that check through.
import { can } from '../../shared/permissions.js';
import { AuthError, extractBearerToken } from './auth.mjs';

export const VISITOR = 'visitor';
export const STUDENT = 'student';
export const COORDINATOR = 'coordinator';
export const FACULTY = 'faculty';
export const HOD = 'hod';

export const VIEWER_KINDS = [VISITOR, STUDENT, COORDINATOR, FACULTY, HOD];

const STAFF = [COORDINATOR, FACULTY, HOD];
const TEACHING = [FACULTY, HOD];
const EVERYONE = VIEWER_KINDS;
const ONLY_STUDENTS = [STUDENT];
// Only the HOD holds this; it cannot be granted to anyone else.
const HOD_ONLY = ['accounts.manage'];

const READ = ['GET', 'HEAD'];

// [path, methods, who, options]. who lists viewer kinds and/or permissions (names with a dot).
// ':x' in a path matches one segment. options.viewer: the handler wants the resolved viewer.
export const ROUTES = [
  ['/api/content', READ, EVERYONE, { viewer: true }],
  ['/api/version', READ, EVERYONE],
  ['/api/faculty-login', ['POST'], EVERYONE],
  ['/api/student-login', ['POST'], EVERYONE],
  ['/api/student-chat', ['POST'], EVERYONE],
  ['/api/whatsapp', ['GET', 'POST'], EVERYONE],
  ['/api/files/:id', READ, EVERYONE],

  ['/api/me', READ, STAFF],
  ['/api/me/password', ['POST'], STAFF],
  ['/api/logs', READ, STAFF],
  ['/api/chat', ['POST'], STAFF],
  ['/api/proposals', READ, STAFF],
  ['/api/submit', ['POST'], STAFF],
  ['/api/decide', ['POST'], STAFF],
  ['/api/uploads', ['POST', 'DELETE'], STAFF],

  ['/api/accounts', READ, HOD_ONLY],
  ['/api/accounts', ['POST', 'PATCH'], STAFF],
  ['/api/accounts/reset', ['POST'], STAFF],

  ['/api/assignments', [...READ, 'PUT'], TEACHING],
  // GET is listed so a coordinator is told 403 as before; the handler answers 405 to the others.
  ['/api/class-teachers', [...READ, 'PUT'], TEACHING],
  ['/api/students', [...READ, 'PATCH'], TEACHING],
  ['/api/students/import', ['POST'], TEACHING],
  ['/api/students/reset', ['POST'], TEACHING],

  ['/api/student/me', READ, ONLY_STUDENTS],
  ['/api/student/me/password', ['POST'], ONLY_STUDENTS],
  ['/api/student/logs', READ, ONLY_STUDENTS],
  ['/api/student/events', ['POST'], ONLY_STUDENTS],

  // STAFF, not TEACHING: the handler logs a coordinator's denied POST.
  ['/api/content-review', [...READ, 'POST'], STAFF],

  ['/api/feedback/forms', [...READ, 'POST'], TEACHING],
  ['/api/feedback/forms/:id', [...READ, 'PATCH', 'DELETE'], TEACHING],
  ['/api/feedback/forms/:id/close', ['POST'], TEACHING],
  ['/api/feedback/forms/:id/results', READ, TEACHING],
  ['/api/feedback/student/forms', READ, ONLY_STUDENTS],
  ['/api/feedback/student/forms/:id', ['POST'], ONLY_STUDENTS],
  ['/api/feedback/public/:id', [...READ, 'POST'], EVERYONE],

  ['/api/registrations/events', READ, ONLY_STUDENTS],
  ['/api/registrations/register', ['POST'], ONLY_STUDENTS],
  ['/api/registrations/cancel', ['POST'], ONLY_STUDENTS],
  ['/api/registrations/certificate', READ, ONLY_STUDENTS],
  ['/api/registrations/summary', READ, STAFF],
  ['/api/registrations/event', READ, STAFF],
  ['/api/registrations/export', READ, STAFF],
  ['/api/registrations/certificates', READ, STAFF],
  ['/api/registrations/attendance', ['POST'], STAFF],

  ['/api/alumni-signup', ['POST'], EVERYONE],
  ['/api/alumni-signup', READ, HOD_ONLY],
  ['/api/alumni-signup/decide', ['POST'], STAFF]
];

function matchPath(pattern, segments) {
  const parts = pattern.split('/').filter(Boolean);
  if (parts.length !== segments.length) return false;
  return parts.every((part, i) => part.startsWith(':') || part === segments[i]);
}

const splitPath = (pathname) => pathname.split('/').filter(Boolean);

// { known: false } for an unlisted path; { known: true, rule: null, allowed } when the method is
// not answered there; else { known: true, rule }.
export function findRoute(pathname, method, routes = ROUTES) {
  const segments = splitPath(pathname);
  const sameMethod = String(method).toUpperCase();
  const onPath = routes.filter(([pattern]) => matchPath(pattern, segments));
  if (onPath.length === 0) return { known: false };
  const rule = onPath.find(([, methods]) => methods.includes(sameMethod)) || null;
  return {
    known: true,
    rule,
    allowed: [...new Set(onPath.flatMap(([, methods]) => methods))]
  };
}

export function kindOfAccount(account) {
  if (account?.role === 'hod') return HOD;
  if (account?.role === 'coordinator') return COORDINATOR;
  return FACULTY;
}

const VISITOR_VIEWER = Object.freeze({ kind: VISITOR, account: null, student: null });

// The signed-in kind is read from the token's claims only to pick the right authenticator; the
// authenticator then does the real signature, session and account checks (no password hashing).
function claimsKind(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8'));
    return payload?.kind === 'student' ? STUDENT : 'faculty';
  } catch {
    return 'faculty';
  }
}

// Works out who is calling. Never throws for a bad session: that is { error } with the AuthError.
export function createViewerResolver({ auth, studentAuth }) {
  return async function resolveViewer(request) {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) return VISITOR_VIEWER;
    try {
      if (claimsKind(token) === STUDENT) {
        // The handler applies the temporary-password rule; here we only need to know who it is.
        const student = await studentAuth(request, { allowPasswordChangePending: true });
        return { kind: STUDENT, account: null, student };
      }
      const account = await auth(request, { allowPasswordChangePending: true });
      return { kind: kindOfAccount(account), account, student: null };
    } catch (err) {
      if (err instanceof AuthError) return { kind: VISITOR, account: null, student: null, error: err };
      throw err;
    }
  };
}

export function viewerMayUse(viewer, who) {
  if (who.includes(viewer.kind)) return true;
  return Boolean(viewer.account) && who.some((entry) => entry.includes('.') && can(viewer.account, entry));
}

// Returns { response } to refuse, or { viewer, rule } to go on to the handler.
// resolveViewer is only called when the route needs to know who is asking.
export async function checkRoute({ pathname, method, headers, resolveViewer, request, routes = ROUTES }) {
  const found = findRoute(pathname, method, routes);
  if (!found.known) return { status: 404, message: 'API endpoint not found.' };
  if (!found.rule) {
    return { status: 405, message: 'Method not allowed.', allow: found.allowed.join(', ') };
  }
  const [, , who, options = {}] = found.rule;
  const needsViewer = options.viewer || !who.includes(VISITOR);
  if (!needsViewer) return { rule: found.rule, viewer: null };

  const viewer = await resolveViewer(request ?? { headers });
  if (viewerMayUse(viewer, who)) return { rule: found.rule, viewer };
  // A bad or expired session is refused with its own reason, not treated as a visitor.
  if (viewer.error && !who.includes(VISITOR)) {
    return { status: viewer.error.status, message: viewer.error.message, code: viewer.error.code };
  }
  if (viewer.kind === VISITOR) {
    return { status: 401, message: 'Authorization Bearer token is required.' };
  }
  // A student's session on a staff route, or a staff session on a student route, is not a session
  // for that route at all; a staff role that lacks the access is told so.
  const studentRoute = who.includes(STUDENT) && !who.some((entry) => STAFF.includes(entry));
  if ((viewer.kind === STUDENT) !== studentRoute) {
    return { status: 401, message: 'Invalid session token.' };
  }
  return { status: 403, message: 'Your role cannot use this endpoint.' };
}
