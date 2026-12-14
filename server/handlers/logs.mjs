import { can, PERMISSIONS } from '../../shared/permissions.js';
import { isCoordinator } from '../lib/accounts.mjs';
import { errorResponse, handleHandlerError, jsonResponse } from './http.mjs';

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateBound(raw, endOfDay) {
  if (raw === null || raw === undefined) return { ok: true, iso: '' };
  const trimmed = String(raw).trim();
  if (!trimmed) return { ok: true, iso: '' };

  const dateOnly = trimmed.match(DATE_ONLY_PATTERN);
  if (dateOnly) {
    const check = new Date(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== trimmed) {
      return { ok: false, error: `Invalid date "${trimmed}".` };
    }
    return {
      ok: true,
      iso: endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`
    };
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return { ok: false, error: `Invalid ISO date "${trimmed}".` };
  }
  return { ok: true, iso: new Date(parsedMs).toISOString() };
}

function parsePositiveInt(raw, name) {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  const trimmed = String(raw).trim();
  if (!trimmed) return { ok: true, value: null };
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: `${name} must be a positive integer.` };
  }
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(num) || num < 1) {
    return { ok: false, error: `${name} must be a positive integer.` };
  }
  return { ok: true, value: num };
}

export function createLogsHandler({ auth, activity, isOwnStudent = () => false } = {}) {
  return async function handleLogs(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const caller = await auth(request);
      const { searchParams } = new URL(request.url);

      const requestedActor = (searchParams.get('actor') || '').trim().toLowerCase();
      let effectiveActor = requestedActor;
      if (!can(caller, PERMISSIONS.VIEW_ALL_LOGS)) {
        effectiveActor = caller.username;
        // A class teacher may also read the log of a student in their own class.
        if (requestedActor.startsWith('student:')) {
          const usn = requestedActor.slice('student:'.length).toUpperCase();
          if (isCoordinator(caller) || !isOwnStudent(caller.username, usn)) {
            return errorResponse(403, 'You can only view the logs of students in your own class.');
          }
          effectiveActor = requestedActor;
        }
      }
      const action = (searchParams.get('action') || '').trim();

      const fromCheck = parseDateBound(searchParams.get('from'), false);
      if (!fromCheck.ok) return errorResponse(400, fromCheck.error);

      const toCheck = parseDateBound(searchParams.get('to'), true);
      if (!toCheck.ok) return errorResponse(400, toCheck.error);

      const limitCheck = parsePositiveInt(searchParams.get('limit'), 'limit');
      if (!limitCheck.ok) return errorResponse(400, limitCheck.error);
      const limit = limitCheck.value === null ? 50 : Math.min(limitCheck.value, 200);

      const beforeCheck = parsePositiveInt(searchParams.get('before'), 'before');
      if (!beforeCheck.ok) return errorResponse(400, beforeCheck.error);

      const result = activity.query({
        actor: effectiveActor,
        action,
        from: fromCheck.iso,
        to: toCheck.iso,
        limit,
        before: beforeCheck.value
      });

      return jsonResponse(result, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
