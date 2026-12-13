import { HTTP_STATUS } from '../lib/pipeline.mjs';
import {
  jsonResponse,
  errorResponse,
  parseJsonBody,
  handleHandlerError
} from './http.mjs';

export const DECIDE_MAX_BODY_BYTES = 256 * 1024;

export function createDecideHandler({ auth, pipeline }) {
  return async function handleDecide(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const user = await auth(request);
      const body = await parseJsonBody(request, DECIDE_MAX_BODY_BYTES);
      const result = await pipeline.decide({
        user,
        action: body.action,
        id: body.id
      });
      if (!result.ok) {
        const status = result[HTTP_STATUS] || 400;
        return jsonResponse(result, status);
      }
      return jsonResponse(result, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
