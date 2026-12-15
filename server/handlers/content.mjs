import { isNoticeLive, todayIso } from '../../shared/notices.js';
import { AuthError } from '../lib/auth.mjs';
import { jsonResponse, errorResponse, handleHandlerError } from './http.mjs';

// Anyone may read the content, but scheduled and expired notices go only to signed-in staff.
// "Today" is the college's day, whatever time zone the server runs in.
export function createContentHandler({ pipeline, auth, now = () => Date.now() }) {
  async function isStaff(request) {
    try {
      await auth(request);
      return true;
    } catch (err) {
      // No session, or one that is no longer good: answer as to any visitor.
      if (err instanceof AuthError) return false;
      throw err;
    }
  }

  function publicContent(content) {
    const { notices } = content.collections;
    if (!Array.isArray(notices)) return content;
    const today = todayIso(new Date(now()), 'Asia/Kolkata');
    return {
      ...content,
      collections: { ...content.collections, notices: notices.filter((n) => isNoticeLive(n, today)) }
    };
  }

  return async function handleContent(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const content = await pipeline.getPublishedContent();
      return jsonResponse((await isStaff(request)) ? content : publicContent(content), 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
