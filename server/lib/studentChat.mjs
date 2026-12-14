const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_STUDENT_MODEL = 'gemini-3.5-flash-lite';

/**
 * The prompt both providers receive. The student's USN is left out on purpose:
 * no model needs it to answer, and Gemini requests leave the college.
 */
export function buildStudentPrompt({ query, course = 'ALL', marks = null, context = '', semester = null, scheme = '' }) {
  const studentLine = [semester ? `Semester: ${semester}` : '', scheme ? `VTU Scheme: ${scheme}` : '']
    .filter(Boolean)
    .join(' · ');

  const systemInstruction = [
    'You are the PACE CSE Academic Assistant for students at P.A. College of Engineering (PACE), Mangaluru (VTU affiliated).',
    'Be concise, accurate, and helpful for engineering students.',
    studentLine ? `Student profile: ${studentLine}.` : '',
    course && course !== 'ALL' ? `Active course filter: ${course}.` : '',
    marks
      ? `The student asked for a ${marks}-mark exam answer: structure it clearly with headings, key points, and complexity/examples.`
      : '',
    'Use Markdown formatting and LaTeX ($...$ or $$...$$) for formulas when helpful.',
    'If institutional context is provided below, prioritize it; if the question is general CS/VTU, answer clearly without inventing PACE-specific dates or policies.'
  ]
    .filter(Boolean)
    .join('\n');

  const question = String(query || '').trim();
  const userPrompt = context
    ? `[INSTITUTIONAL CONTEXT]:\n${String(context).slice(0, 14000)}\n\n[STUDENT QUESTION]:\n${question}`
    : question;

  return { systemInstruction, userPrompt };
}

/**
 * Queries the Gemini API for student academic Q&A, grounded in retrieved
 * VTU syllabus/notes context when available.
 */
export async function askStudentGemini({
  query,
  course = 'ALL',
  marks = null,
  context = '',
  semester = null,
  scheme = '',
  apiKey = process.env.GEMINI_API_KEY || '',
  model = process.env.GEMINI_MODEL || DEFAULT_STUDENT_MODEL,
  fetchImpl = fetch,
  timeoutMs = 30000
}) {
  const trimmedKey = String(apiKey || '').trim();
  if (!trimmedKey) {
    const err = new Error('GEMINI_API_KEY is not configured.');
    err.status = 503;
    throw err;
  }

  const trimmedQuery = String(query || '').trim();
  if (!trimmedQuery) {
    const err = new Error('Query is required.');
    err.status = 400;
    throw err;
  }

  const { systemInstruction, userPrompt } = buildStudentPrompt({
    query: trimmedQuery, course, marks, context, semester, scheme
  });

  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

  const res = await fetchImpl(url, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1200
      }
    })
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.error?.message || `Gemini API returned HTTP ${res.status}.`;
    const err = new Error(msg);
    err.status = res.status >= 400 && res.status < 500 ? 502 : 503;
    throw err;
  }

  const reply = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();

  if (!reply) {
    const err = new Error('Gemini returned an empty response.');
    err.status = 502;
    throw err;
  }

  return { reply, model, provider: 'gemini' };
}
