// Staff side of student profiles: HOD (students.manageAll) or the class teacher.
// Temporary passwords go into the HTTP reply only, never to disk or logs.
import { can, PERMISSIONS } from '../../shared/permissions.js';
import {
  CSE_BRANCH_CODE,
  normalizeUsn,
  parseUsn,
  schemeForBatch,
  SECTION_PATTERN
} from '../../shared/usn.js';
import { VTU_SCHEMES } from '../../src/data/vtuSchemes.js';
import { generateTemporaryPassword, isCoordinator } from '../lib/accounts.mjs';
import { safeRecordActivity } from '../lib/activity.mjs';
import { hashPasswordAsync } from '../lib/auth.mjs';
import { hasForbiddenKeys, isPlainObject } from '../lib/ops.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const MAX_IMPORT_ROWS = 100;
const MAX_NAME_CHARS = 120;
const TEMP_PASSWORD_LENGTH = 12;
const PATCH_KEYS = new Set(['usn', 'name', 'section', 'active']);
const NOT_YOUR_CLASS = 'This student is in a class you do not teach.';

const cleanSection = (raw) => (typeof raw === 'string' ? raw.trim().toUpperCase() : '');
const cleanName = (raw) => (typeof raw === 'string' ? raw.trim() : '');
const validName = (name) => name.length > 0 && name.length <= MAX_NAME_CHARS;

function publicStudent({ usn, name, section, scheme, active, mustChangePassword }) {
  return { usn, name, section, scheme, active, mustChangePassword };
}

export function createStudentsHandler({ auth, students, activity = null, onReset = () => {} } = {}) {
  const managesAll = (caller) => can(caller, PERMISSIONS.MANAGE_ALL_STUDENTS);

  // Call with the transaction's queries, so the check and the write see the same data.
  function mayManage(q, caller, student) {
    return managesAll(caller) || (Boolean(student) && q.ownSections(caller.username).includes(student.section));
  }

  function deny(caller, action, target) {
    safeRecordActivity(activity, {
      actor: caller.username,
      action,
      target,
      result: 'denied',
      detail: 'forbidden'
    });
    return errorResponse(403, 'You can only manage students of your own class.');
  }

  async function readBody(request, maxBytes) {
    const body = await parseJsonBody(request, maxBytes);
    if (hasForbiddenKeys(body)) {
      return { error: errorResponse(400, 'Request contains forbidden property name.') };
    }
    return { body };
  }

  function list(request, caller) {
    const section = cleanSection(new URL(request.url).searchParams.get('section'));
    if (section && !SECTION_PATTERN.test(section)) {
      return errorResponse(400, 'section must look like CSE-3A.');
    }
    let sections = section ? [section] : null;
    if (!managesAll(caller)) {
      const own = students.ownSections(caller.username);
      if (section && !own.includes(section)) {
        return errorResponse(403, 'You can only view students of your own class.');
      }
      sections = sections || own;
    }
    return jsonResponse({ students: students.listStudents(sections).map(publicStudent) });
  }

  async function patch(request, caller) {
    const { body, error } = await readBody(request, 16 * 1024);
    if (error) return error;
    const unknown = Object.keys(body).filter((key) => !PATCH_KEYS.has(key));
    if (unknown.length > 0) return errorResponse(400, `Unknown field: ${unknown.join(', ')}.`);

    const usn = normalizeUsn(body.usn);
    if (!parseUsn(usn).ok) return errorResponse(400, 'A valid usn is required.');

    const changes = {};
    if (Object.hasOwn(body, 'name')) {
      changes.name = cleanName(body.name);
      if (!validName(changes.name)) return errorResponse(400, 'name must be 1 to 120 characters.');
    }
    if (Object.hasOwn(body, 'section')) {
      changes.section = cleanSection(body.section);
      if (!SECTION_PATTERN.test(changes.section)) return errorResponse(400, 'section must look like CSE-3A.');
    }
    if (Object.hasOwn(body, 'active')) {
      if (typeof body.active !== 'boolean') return errorResponse(400, 'active must be a boolean.');
      changes.active = body.active;
    }
    if (Object.keys(changes).length === 0) return errorResponse(400, 'Nothing to change.');

    const result = students.transaction((q) => {
      const current = q.getStudent(usn);
      if (!mayManage(q, caller, current)) return { status: 403 };
      if (!current) return { status: 404 };
      // The new section must be one the caller teaches too, or a student could be moved into any class.
      if (changes.section && !managesAll(caller) && !q.ownSections(caller.username).includes(changes.section)) {
        return { status: 403, section: changes.section };
      }
      return { student: q.updateStudent(usn, changes) };
    });

    if (result.status === 403) return deny(caller, 'student.update', result.section ? `${usn} -> ${result.section}` : usn);
    if (result.status === 404) return errorResponse(404, 'Student not found.');
    safeRecordActivity(activity, {
      actor: caller.username,
      action: 'student.update',
      target: usn,
      detail: `fields=${Object.keys(changes).join(',')}`
    });
    return jsonResponse({ student: publicStudent(result.student) });
  }

  function parseRow(entry, index, requestedScheme, seen) {
    const row = index + 1;
    const usn = normalizeUsn(isPlainObject(entry) ? entry.usn : '').slice(0, 20);
    const parsed = parseUsn(usn);
    if (!parsed.ok) return { row, usn, error: parsed.error };
    if (parsed.branch !== CSE_BRANCH_CODE) return { row, usn, error: 'Not a CSE (branch CS) USN.' };
    if (seen.has(usn)) return { row, usn, error: 'This USN appears more than once.' };
    const name = cleanName(entry.name);
    if (!validName(name)) return { row, usn, error: 'Name must be 1 to 120 characters.' };
    seen.add(usn);
    return { row, usn, name, scheme: requestedScheme || schemeForBatch(parsed.batchYear) };
  }

  async function importRows(request, caller) {
    const { body, error } = await readBody(request, 64 * 1024);
    if (error) return error;
    const section = cleanSection(body.section);
    if (!SECTION_PATTERN.test(section)) return errorResponse(400, 'section must look like CSE-3A.');
    const requestedScheme = body.scheme === undefined || body.scheme === '' ? '' : String(body.scheme);
    if (requestedScheme && !Object.hasOwn(VTU_SCHEMES, requestedScheme)) {
      return errorResponse(400, 'Unknown scheme.');
    }
    if (!Array.isArray(body.students) || body.students.length === 0 || body.students.length > MAX_IMPORT_ROWS) {
      return errorResponse(400, `students must be a list of 1 to ${MAX_IMPORT_ROWS} rows.`);
    }

    const all = managesAll(caller);
    if (!all && !students.ownSections(caller.username).includes(section)) {
      return deny(caller, 'student.import', section);
    }

    const seen = new Set();
    const rows = body.students.map((entry, i) => parseRow(entry, i, requestedScheme, seen));
    const errors = rows.filter((r) => r.error);
    const good = rows.filter((r) => !r.error);

    // Hash outside the transaction: scrypt for a whole class would hold the database for seconds.
    const secrets = new Map();
    for (const { usn } of good) {
      if (students.getStudent(usn)) continue;
      const temporaryPassword = generateTemporaryPassword(TEMP_PASSWORD_LENGTH);
      secrets.set(usn, { temporaryPassword, passwordHash: await hashPasswordAsync(temporaryPassword) });
    }

    const result = students.transaction((q) => {
      const own = q.ownSections(caller.username);
      if (!all && !own.includes(section)) return null;
      const created = [];
      const updated = [];
      for (const { row, usn, name, scheme } of good) {
        const current = q.getStudent(usn);
        if (current) {
          if (!all && !own.includes(current.section)) {
            errors.push({ row, usn, error: NOT_YOUR_CLASS });
            continue;
          }
          q.updateStudent(usn, { name, section, ...(requestedScheme ? { scheme: requestedScheme } : {}) });
          updated.push({ usn, name });
        } else if (!scheme) {
          errors.push({ row, usn, error: 'Scheme is required for this admission year.' });
        } else {
          const { temporaryPassword, passwordHash } = secrets.get(usn);
          q.insertStudent({ usn, name, section, scheme, passwordHash });
          created.push({ usn, name, temporaryPassword });
        }
      }
      return { created, updated };
    });

    if (!result) return deny(caller, 'student.import', section);
    errors.sort((a, b) => a.row - b.row);
    safeRecordActivity(activity, {
      actor: caller.username,
      action: 'student.import',
      target: section,
      detail: `created=${result.created.length}; updated=${result.updated.length}; errors=${errors.length}`
    });
    return jsonResponse({
      ...result,
      errors: errors.map(({ row, usn, error: message }) => ({ row, usn, error: message }))
    });
  }

  async function reset(request, caller) {
    const { body, error } = await readBody(request, 16 * 1024);
    if (error) return error;
    const usn = normalizeUsn(body.usn);
    if (!parseUsn(usn).ok) return errorResponse(400, 'A valid usn is required.');

    const temporaryPassword = generateTemporaryPassword(TEMP_PASSWORD_LENGTH);
    const passwordHash = await hashPasswordAsync(temporaryPassword);
    const result = students.transaction((q) => {
      const current = q.getStudent(usn);
      if (!mayManage(q, caller, current)) return { status: 403 };
      if (!current) return { status: 404 };
      return {
        student: q.updateStudent(usn, {
          passwordHash,
          mustChangePassword: true,
          pwVersion: current.pwVersion + 1
        })
      };
    });

    if (result.status === 403) return deny(caller, 'student.reset', usn);
    if (result.status === 404) return errorResponse(404, 'Student not found.');
    onReset(usn);
    safeRecordActivity(activity, { actor: caller.username, action: 'student.reset', target: usn });
    return jsonResponse({ student: publicStudent(result.student), temporaryPassword });
  }

  // Coordinators may neither read nor change student profiles.
  const denyCoordinator = () => errorResponse(403, 'Coordinators do not have access to students.');

  async function handleStudents(request) {
    try {
      const caller = await auth(request);
      if (isCoordinator(caller)) return denyCoordinator();
      if (request.method === 'GET' || request.method === 'HEAD') return list(request, caller);
      if (request.method === 'PATCH') return await patch(request, caller);
      return errorResponse(405, 'Method not allowed.');
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  const postOnly = (action) => async (request) => {
    if (request.method !== 'POST') return errorResponse(405, 'Method not allowed.');
    try {
      const caller = await auth(request);
      if (isCoordinator(caller)) return denyCoordinator();
      return await action(request, caller);
    } catch (err) {
      return handleHandlerError(err);
    }
  };

  return {
    handleStudents,
    handleStudentsImport: postOnly(importRows),
    handleStudentsReset: postOnly(reset)
  };
}
