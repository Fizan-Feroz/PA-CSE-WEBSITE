// What a signed-in student can do: sign in, and see or change their own things.
import { normalizeUsn, parseUsn, semesterOfSection } from '../../shared/usn.js';
import { safeRecordActivity } from '../lib/activity.mjs';
import {
  hashPassword,
  MIN_PASSWORD_LENGTH,
  signStudentSessionToken,
  verifyFacultyPassword as verifyPassword
} from '../lib/auth.mjs';
import { createThrottle } from '../lib/throttle.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const GLOBAL_FAILURE_LIMIT = 200;
const MAX_EVENTS_PER_WINDOW = 60;
const EVENT_WINDOW_MS = 10 * 60 * 1000;
const MAX_TARGET_CHARS = 200;

const actorFor = (usn) => `student:${usn.toLowerCase()}`;

function publicStudent({ usn, name, section, scheme, mustChangePassword }) {
  return { usn, name, section, semester: semesterOfSection(section), scheme, mustChangePassword };
}

function tooMany(waitMs, message) {
  return jsonResponse({ error: message }, 429, { 'Retry-After': String(Math.ceil(waitMs / 1000)) });
}

export function createStudentPortalHandler({ auth, students, activity = null, now = () => Date.now() } = {}) {
  const loginThrottle = createThrottle({
    now,
    globalLimit: GLOBAL_FAILURE_LIMIT,
    // USNs are sequential, so a long wait would let anyone keep a classmate out.
    maxDelayMs: 60 * 1000
  });
  const passwordThrottle = createThrottle({ now });
  const eventTimes = new Map();

  function log(usn, action, extra = {}) {
    safeRecordActivity(activity, { actor: actorFor(usn), action, target: actorFor(usn), ...extra });
  }

  const tokenFor = (student) =>
    signStudentSessionToken({ usn: student.usn, pwVersion: student.pwVersion }, { now });

  const route = (methods, handler) => async (request) => {
    if (!methods.includes(request.method)) return errorResponse(405, 'Method not allowed.');
    try {
      return await handler(request);
    } catch (err) {
      return handleHandlerError(err);
    }
  };

  const handleLogin = route(['POST'], async (request) => {
    const body = await parseJsonBody(request, 4 * 1024);
    const usn = normalizeUsn(body.usn);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!usn || !password || usn.length > 20 || password.length > 200) {
      return errorResponse(400, 'USN and password are required.');
    }

    // No await from here to the end, so parallel guesses cannot slip past the limit.
    // Junk is rejected without being counted or hashed.
    if (!parseUsn(usn).ok) return errorResponse(401, 'Invalid USN or password.');
    const key = usn;
    const wait = loginThrottle.waitMs(key);
    if (wait > 0) return tooMany(wait, 'Too many failed attempts. Wait a little and try again.');

    const student = students.getStudent(key);
    const passwordOk = verifyPassword(student, password);
    if (!passwordOk || !student.active) {
      loginThrottle.fail(key);
      // What was typed for an unknown USN is not written to the log: anyone can type anything.
      const actor = student ? actorFor(student.usn) : '(unknown)';
      safeRecordActivity(activity, {
        actor,
        action: 'student.login.failed',
        target: actor,
        result: 'denied',
        detail: !student ? 'unknown_user' : student.active ? 'wrong_password' : 'disabled'
      });
      return errorResponse(401, 'Invalid USN or password.');
    }
    loginThrottle.clear(key);
    log(student.usn, 'student.login');
    return jsonResponse({ token: tokenFor(student), student: publicStudent(student) });
  });

  const handleMe = route(['GET', 'HEAD'], async (request) => {
    const student = await auth(request, { allowPasswordChangePending: true });
    return jsonResponse({ student: publicStudent(student) });
  });

  const handlePassword = route(['POST'], async (request) => {
    const caller = await auth(request, { allowPasswordChangePending: true });
    const body = await parseJsonBody(request, 4 * 1024);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!currentPassword || currentPassword.length > 200) {
      return errorResponse(400, 'Current password is required.');
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > 200) {
      return errorResponse(400, `New password must be between ${MIN_PASSWORD_LENGTH} and 200 characters.`);
    }

    const { usn } = caller;
    const wait = passwordThrottle.waitMs(usn);
    if (wait > 0) return tooMany(wait, 'Too many failed password attempts. Wait a little and try again.');

    const result = students.transaction((q) => {
      const current = q.getStudent(usn);
      // A reset or disable may have landed since the token was checked.
      if (!current?.active || current.pwVersion !== caller.pwVersion) return { status: 401 };
      if (!verifyPassword(current, currentPassword)) return { status: 403 };
      if (newPassword === currentPassword) return { status: 400 };
      return {
        student: q.updateStudent(usn, {
          passwordHash: hashPassword(newPassword),
          mustChangePassword: false,
          pwVersion: current.pwVersion + 1
        })
      };
    });

    if (result.status === 401) return errorResponse(401, 'Session is no longer valid. Please sign in again.');
    if (result.status === 400) return errorResponse(400, 'New password must differ from your current password.');
    if (result.status === 403) {
      passwordThrottle.fail(usn);
      log(usn, 'student.password.change', { result: 'denied', detail: 'wrong_current_password' });
      return errorResponse(403, 'Current password is incorrect.');
    }
    passwordThrottle.clear(usn);
    log(usn, 'student.password.change');
    return jsonResponse({ token: tokenFor(result.student), student: publicStudent(result.student) });
  });

  const handleLogs = route(['GET', 'HEAD'], async (request) => {
    const student = await auth(request);
    const { searchParams } = new URL(request.url);
    const page = {};
    for (const name of ['limit', 'before']) {
      const raw = (searchParams.get(name) || '').trim();
      if (!raw) continue;
      if (!/^\d+$/.test(raw) || Number(raw) < 1) {
        return errorResponse(400, `${name} must be a positive integer.`);
      }
      page[name] = Number(raw);
    }
    return jsonResponse(activity.query({ ...page, actor: actorFor(student.usn) }));
  });

  const handleEvents = route(['POST'], async (request) => {
    const student = await auth(request);
    const body = await parseJsonBody(request, 4 * 1024);
    const target = typeof body.target === 'string' ? body.target.trim() : '';
    if (body.action !== 'material.download') return errorResponse(400, 'Unsupported action.');
    if (!target || target.length > MAX_TARGET_CHARS) {
      return errorResponse(400, `target must be 1 to ${MAX_TARGET_CHARS} characters.`);
    }

    const at = now();
    const times = (eventTimes.get(student.usn) || []).filter((t) => at - t < EVENT_WINDOW_MS);
    if (times.length >= MAX_EVENTS_PER_WINDOW) {
      return tooMany(times[0] + EVENT_WINDOW_MS - at, 'Too many events. Try again later.');
    }
    eventTimes.set(student.usn, [...times, at]);
    safeRecordActivity(activity, { actor: actorFor(student.usn), action: 'material.download', target });
    return jsonResponse({ ok: true });
  });

  return {
    handleLogin,
    handleMe,
    handlePassword,
    handleLogs,
    handleEvents,
    // A teacher's reset removes the student's waiting time.
    clearLockout(usn) {
      loginThrottle.clear(usn);
      passwordThrottle.clear(usn);
    }
  };
}
