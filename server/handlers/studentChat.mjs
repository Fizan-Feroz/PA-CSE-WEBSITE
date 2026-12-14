import crypto from 'node:crypto';
import { PipelineError } from '../lib/pipeline.mjs';
import { createStudentResponder } from '../lib/studentBalancer.mjs';
import { jsonResponse, errorResponse, parseJsonBody } from './http.mjs';

const STUDENT_CHAT_MAX_BYTES = 128 * 1024;

function verifyPcSecret(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) {
    return false;
  }
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export function createStudentChatHandler({
  apiKey,
  model,
  secret,
  env = process.env,
  fetchImpl = fetch,
  ask
} = {}) {
  const expectedSecret = String(secret ?? env.PC_SHARED_SECRET ?? '').trim();
  const respond =
    ask || createStudentResponder({ apiKey, model, secret: expectedSecret, env, fetchImpl });

  return async function handleStudentChat(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    if (expectedSecret) {
      const providedSecret = request.headers.get('x-pc-secret') ?? '';
      if (!verifyPcSecret(providedSecret, expectedSecret)) {
        return errorResponse(403, 'Forbidden.');
      }
    }

    try {
      const body = await parseJsonBody(request, STUDENT_CHAT_MAX_BYTES);
      const result = await respond({
        query: body.query,
        course: body.course,
        marks: body.marks,
        context: body.context,
        semester: body.semester,
        scheme: body.scheme
      });
      return jsonResponse(result, 200);
    } catch (err) {
      if (err instanceof PipelineError) {
        return errorResponse(err.status, err.message);
      }
      if (err?.status === 400 || err?.status === 503) {
        return errorResponse(err.status, err.message || 'Request failed.');
      }
      const detail = err instanceof Error ? err.message : 'Internal server error.';
      console.error('[student-chat] handler error:', detail);
      return errorResponse(500, 'Internal server error.');
    }
  };
}
