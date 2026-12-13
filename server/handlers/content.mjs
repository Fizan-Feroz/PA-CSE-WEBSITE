import { jsonResponse, errorResponse, handleHandlerError } from './http.mjs';

export function createContentHandler({ pipeline }) {
  return async function handleContent(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const content = await pipeline.getPublishedContent();
      return jsonResponse(content, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
