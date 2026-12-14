// Submission forms: the same pending proposal an AI draft creates. Publishing is /api/decide.
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

const ALLOWED_KEYS = new Set(['ops', 'note']);

export function createSubmitHandler({ auth, pipeline }) {
  return async function handleSubmit(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const user = await auth(request);
      const body = await parseJsonBody(request);
      if (hasForbiddenKeys(body)) {
        return errorResponse(400, 'Request contains forbidden property name.');
      }
      const unknown = Object.keys(body).filter((key) => !ALLOWED_KEYS.has(key));
      if (unknown.length > 0) return errorResponse(400, `Unknown field: ${unknown.join(', ')}.`);
      return jsonResponse(await pipeline.submit({ user, ops: body.ops, note: body.note }));
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
