import { jsonResponse, errorResponse, handleHandlerError } from './http.mjs';

export function createProposalsHandler({ auth, pipeline }) {
  return async function handleProposals(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const user = await auth(request);
      const result = await pipeline.listFor(user);
      return jsonResponse(result, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
