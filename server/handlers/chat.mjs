import {
  jsonResponse,
  errorResponse,
  parseJsonBody,
  handleHandlerError
} from './http.mjs';

export const CHAT_MAX_BODY_BYTES = 6 * 1024 * 1024;

export function createChatHandler({ auth, pipeline }) {
  return async function handleChat(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const user = await auth(request);
      const body = await parseJsonBody(request, CHAT_MAX_BODY_BYTES);
      const text = typeof body.text === 'string' ? body.text : '';
      const attachments = body.attachments === undefined ? [] : body.attachments;
      const result = await pipeline.propose({
        user,
        text,
        attachments,
        source: 'web'
      });
      return jsonResponse(result, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
