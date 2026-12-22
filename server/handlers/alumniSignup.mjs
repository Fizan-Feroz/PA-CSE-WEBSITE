// Opt-in alumni directory.
//   POST /api/alumni-signup          public: asks to be listed; stored as a pending request
//   GET  /api/alumni-signup          HOD: pending requests
//   POST /api/alumni-signup/decide   HOD: { id, action: 'approve' | 'reject' }
// Approving publishes the entry through the same submit-and-approve path as the HOD's own changes.
import { can, PERMISSIONS } from '../../shared/permissions.js';
import { safeRecordActivity } from '../lib/activity.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { HTTP_STATUS, overlayPublishedContent, PipelineError } from '../lib/pipeline.mjs';
import {
  ALUMNI_REQUESTS_FILE,
  AlumniInputError,
  MAX_PENDING_REQUESTS,
  activeRequests,
  buildRequest,
  createHourlyLimiter,
  parseSignup,
  recordErrors,
  requestKey,
  toAlumniRecord
} from '../lib/alumni.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const SIGNUP_MAX_BODY_BYTES = 8 * 1024;
// Same answer whether the request was stored, was a repeat or came from a bot, so the form
// never tells anyone who else has asked to be listed.
const RECEIVED = {
  ok: true,
  message: 'Thank you. The department will review your request before anything is shown on the site.'
};

// The first address in X-Forwarded-For (set by the tunnel in front of the server). Only held in
// memory for an hour to count requests; never stored.
function clientKey(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  return forwarded.split(',')[0].trim().slice(0, 64);
}

export function createAlumniSignupHandler({ auth, store, activity, pipeline, baseContent, now = () => Date.now() }) {
  const limiter = createHourlyLimiter({ now });
  const deciding = new Set();

  async function readRequests() {
    return activeRequests(await store.readJson(ALUMNI_REQUESTS_FILE, []), now());
  }

  async function publishedAlumni() {
    const published = await pipeline.getPublishedContent();
    const list = overlayPublishedContent(baseContent, published.collections).alumni;
    return Array.isArray(list) ? list : [];
  }

  async function requireHod(request, { logDenied = false } = {}) {
    const user = await auth(request);
    if (!can(user, PERMISSIONS.MANAGE_ACCOUNTS)) {
      if (logDenied) {
        safeRecordActivity(activity, {
          actor: user.username,
          action: 'alumni.decide',
          target: '',
          result: 'denied',
          detail: 'forbidden'
        });
      }
      throw new PipelineError(403, 'Only the HOD can review alumni requests.');
    }
    return user;
  }

  async function handleSignup(request) {
    const body = await parseJsonBody(request, SIGNUP_MAX_BODY_BYTES);
    if (hasForbiddenKeys(body)) return errorResponse(400, 'Request contains forbidden property name.');
    let parsed;
    try {
      parsed = parseSignup(body, { nowMs: now() });
    } catch (err) {
      if (err instanceof AlumniInputError) return errorResponse(400, err.message);
      throw err;
    }
    if (parsed.honeypot) return jsonResponse(RECEIVED);

    if (recordErrors(parsed.fields, now()).length > 0) {
      return errorResponse(400, 'Some details could not be accepted. Check the profile link and the wording.');
    }

    const client = clientKey(request);
    if (!limiter.allowed(client)) {
      return errorResponse(429, 'Too many requests right now. Please try again in an hour.');
    }

    const key = requestKey(parsed.fields.name, parsed.fields.batch);
    const listed = (await publishedAlumni()).some((entry) => requestKey(entry?.name, entry?.batch) === key);
    let full = false;
    let stored = false;
    await store.updateJson(ALUMNI_REQUESTS_FILE, [], (current) => {
      const list = activeRequests(current, now());
      if (listed || list.some((item) => requestKey(item.name, item.batch) === key)) return list;
      if (list.length >= MAX_PENDING_REQUESTS) {
        full = true;
        return list;
      }
      stored = true;
      return [...list, buildRequest(parsed.fields, now())];
    });
    if (full) {
      return errorResponse(429, 'The department has many requests waiting. Please try again later.');
    }
    if (stored) limiter.record(client);
    return jsonResponse(RECEIVED);
  }

  async function handleList(request) {
    await requireHod(request);
    const requests = (await readRequests()).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    return jsonResponse({ requests });
  }

  async function handleDecide(request) {
    const user = await requireHod(request, { logDenied: true });
    const body = await parseJsonBody(request);
    if (hasForbiddenKeys(body)) return errorResponse(400, 'Request contains forbidden property name.');
    const { id, action } = body;
    if (action !== 'approve' && action !== 'reject') {
      return errorResponse(400, 'Action must be "approve" or "reject".');
    }
    if (typeof id !== 'string' || !id.trim()) return errorResponse(400, 'Request id is required.');
    if (deciding.has(id)) return errorResponse(409, 'This request is already being decided.');

    deciding.add(id);
    try {
      const pending = (await readRequests()).find((item) => item.id === id);
      if (!pending) return errorResponse(404, 'Request not found. It may already have been decided.');

      const removeRequest = () =>
        store.updateJson(ALUMNI_REQUESTS_FILE, [], (current) =>
          activeRequests(current, now()).filter((item) => item.id !== id));

      if (action === 'reject') {
        await removeRequest();
        safeRecordActivity(activity, { actor: user.username, action: 'alumni.reject', target: id, result: 'ok', detail: '' });
        return jsonResponse({ ok: true });
      }

      const record = toAlumniRecord(pending);
      const { id: recordId, ...fields } = record;
      const { proposal } = await pipeline.submit({
        user,
        ops: [{ op: 'add', collection: 'alumni', id: recordId, fields }],
        note: 'Alumni listing approved from a public request.'
      });
      const published = await pipeline.decide({ user, action: 'approve', id: proposal.id });
      if (!published.ok) {
        // Leave no stray pending proposal behind; the request stays for another try.
        await pipeline.decide({ user, action: 'reject', id: proposal.id }).catch(() => {});
        return jsonResponse(published, published[HTTP_STATUS] || 400);
      }
      await removeRequest();
      safeRecordActivity(activity, {
        actor: user.username,
        action: 'alumni.approve',
        target: id,
        result: 'ok',
        detail: `entry=${recordId}; version=${published.version}`
      });
      return jsonResponse({ ok: true, entry: record, version: published.version });
    } finally {
      deciding.delete(id);
    }
  }

  return async function handleAlumniSignup(request) {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === '/api/alumni-signup') {
        if (request.method === 'POST') return await handleSignup(request);
        if (request.method === 'GET' || request.method === 'HEAD') return await handleList(request);
        return errorResponse(405, 'Method not allowed.');
      }
      if (pathname === '/api/alumni-signup/decide') {
        if (request.method !== 'POST') return errorResponse(405, 'Method not allowed.');
        return await handleDecide(request);
      }
      return errorResponse(404, 'API endpoint not found.');
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
