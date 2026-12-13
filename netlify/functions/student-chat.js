import { askStudentGemini } from '../../server/lib/studentChat.mjs';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

/**
 * Netlify Function (v2) for public student academic Q&A via Gemini.
 * Reads GEMINI_API_KEY from Netlify Environment Variables.
 */
export default async function handler(request) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed.' }, 405);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const apiKey =
      (typeof globalThis.Netlify?.env?.get === 'function'
        ? globalThis.Netlify.env.get('GEMINI_API_KEY')
        : undefined) || process.env.GEMINI_API_KEY;
    const model =
      (typeof globalThis.Netlify?.env?.get === 'function'
        ? globalThis.Netlify.env.get('GEMINI_MODEL')
        : undefined) || process.env.GEMINI_MODEL;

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
    return json(result, 200);
  } catch (err) {
    const status = Number.isInteger(err?.status) ? err.status : 500;
    return json({ error: err?.message || 'Internal server error.' }, status);
  }
}

export const config = {
  path: '/api/student-chat'
};
