// Who teaches which course, and who is class teacher, for the current term.
import { can, PERMISSIONS } from '../../shared/permissions.js';
import { findCourse, SECTION_PATTERN, semesterOfSection } from '../../shared/usn.js';
import { isCoordinator, isTeachingStaff, normalizeUsername } from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

export function createAssignmentsHandler({ auth, store, students, activity = null } = {}) {
  async function facultyAccounts() {
    const allowlist = await store.getAllowlist();
    return (Array.isArray(allowlist) ? allowlist : []).filter((a) => a && normalizeUsername(a.username));
  }

  async function snapshot() {
    const accounts = await facultyAccounts();
    const names = new Map(accounts.map((a) => [normalizeUsername(a.username), a.name]));
    const facultyName = (username) => names.get(username) || username;

    return {
      term: students.term(),
      assignments: students.listAssignments().map((row) => ({
        section: row.section,
        courseCode: row.courseCode,
        title: findCourse(semesterOfSection(row.section), row.courseCode, row.scheme)?.title || '',
        scheme: row.scheme,
        faculty: row.faculty,
        facultyName: facultyName(row.faculty)
      })),
      classTeachers: students.listClassTeachers().map((row) => ({
        section: row.section,
        faculty: row.faculty,
        facultyName: facultyName(row.faculty)
      })),
      faculty: accounts
        .filter((a) => isTeachingStaff(a))
        .map((a) => ({ username: normalizeUsername(a.username), name: a.name || a.username }))
    };
  }

  // Shared by both PUT routes: permission, body, section and faculty checks.
  async function readChange(request, caller, action) {
    if (!can(caller, PERMISSIONS.MANAGE_CLASSES)) {
      safeRecordActivity(activity, {
        actor: caller.username,
        action,
        result: 'denied',
        detail: 'forbidden'
      });
      return { error: errorResponse(403, 'You do not have permission to assign courses or class teachers.') };
    }

    const body = await parseJsonBody(request, 16 * 1024);
    if (hasForbiddenKeys(body)) {
      return { error: errorResponse(400, 'Request contains forbidden property name.') };
    }
    const section = typeof body.section === 'string' ? body.section.trim().toUpperCase() : '';
    if (!SECTION_PATTERN.test(section)) {
      return { error: errorResponse(400, 'section must look like CSE-3A.') };
    }
    if (typeof body.faculty !== 'string') {
      return { error: errorResponse(400, 'faculty is required ("" removes).') };
    }
    const faculty = normalizeUsername(body.faculty);
    if (faculty) {
      const accounts = await facultyAccounts();
      if (!accounts.some((a) => normalizeUsername(a.username) === faculty && isTeachingStaff(a))) {
        return { error: errorResponse(400, 'faculty must be an active faculty account.') };
      }
    }
    return { body, section, faculty };
  }

  // Coordinators may neither read nor change classes.
  const denyCoordinator = () =>
    errorResponse(403, 'Coordinators do not have access to courses or class teachers.');

  async function handleAssignments(request) {
    try {
      const caller = await auth(request);
      if (isCoordinator(caller)) return denyCoordinator();
      if (request.method === 'GET' || request.method === 'HEAD') {
        return jsonResponse(await snapshot());
      }
      if (request.method !== 'PUT') return errorResponse(405, 'Method not allowed.');

      const change = await readChange(request, caller, 'assignment.set');
      if (change.error) return change.error;
      const { body, section, faculty } = change;

      const semester = semesterOfSection(section);
      if (semester < 3) return errorResponse(400, 'Courses are assigned for semesters 3 to 8 only.');
      const courseCode = typeof body.courseCode === 'string' ? body.courseCode.trim() : '';
      const course = findCourse(semester, courseCode);
      if (!course) return errorResponse(400, `Unknown course code for semester ${semester}.`);

      students.transaction((q) => q.setAssignment({ section, courseCode, scheme: course.scheme, faculty }));
      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'assignment.set',
        target: `${section} ${courseCode}`,
        detail: faculty ? `faculty=${faculty}` : 'removed'
      });
      return jsonResponse(await snapshot());
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  async function handleClassTeachers(request) {
    try {
      const caller = await auth(request);
      if (isCoordinator(caller)) return denyCoordinator();
      if (request.method !== 'PUT') return errorResponse(405, 'Method not allowed.');

      const change = await readChange(request, caller, 'classteacher.set');
      if (change.error) return change.error;
      const { section, faculty } = change;

      students.transaction((q) => q.setClassTeacher({ section, faculty }));
      safeRecordActivity(activity, {
        actor: caller.username,
        action: 'classteacher.set',
        target: section,
        detail: faculty ? `faculty=${faculty}` : 'removed'
      });
      return jsonResponse(await snapshot());
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  return { handleAssignments, handleClassTeachers };
}
