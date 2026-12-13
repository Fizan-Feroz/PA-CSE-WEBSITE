import { askStudentGemini } from '../lib/studentChat.mjs';
import { jsonResponse, errorResponse, parseJsonBody } from './http.mjs';

const STUDENT_CHAT_MAX_BYTES = 128 * 1024;

export function createStudentChatHandler({ apiKey, model } = {}) {
  return async function handleStudentChat(request) {
    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const body = await parseJsonBody(request, STUDENT_CHAT_MAX_BYTES);
      const result = await askStudentGemini({
        query: body.query,
        course: body.course,
        marks: body.marks,
        context: body.context,
        usn: body.usn,
        semester: body.semester,
        scheme: body.scheme,
        apiKey,
        model
      });
      return jsonResponse(result, 200);
    } catch (err) {
      const status = Number.isInteger(err?.status) ? err.status : 500;
      return errorResponse(status, err?.message || 'Internal server error.');
    }
  };
}
