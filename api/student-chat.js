import { askStudentGemini } from '../server/lib/studentChat.mjs';
import { createGeminiCaps } from '../server/lib/geminiCaps.mjs';

const STUDENT_CHAT_MAX_BYTES = 128 * 1024;
const DEFAULT_PC_TIMEOUT_MS = 55000;
const DEFAULT_GEMINI_TIMEOUT_MS = 20000;
const DEFAULT_DAILY_CAP = 500;
const DEFAULT_PER_STUDENT_CAP = 20;

const TEXT_ENCODER = new TextEncoder();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function parseIntEnv(value, fallback, min = 0) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && !value.trim()) return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= min ? n : fallback;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function parseJsonBody(request, maxBytes = STUDENT_CHAT_MAX_BYTES) {
  let raw;
  try {
    raw = await request.text();
  } catch {
    return { error: 'Could not read request body.', status: 400 };
  }

  if (TEXT_ENCODER.encode(raw).byteLength > maxBytes) {
    return { error: 'Request body exceeds size limit.', status: 413 };
  }
  if (!raw.trim()) {
    return { error: 'Request body is required.', status: 400 };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: 'Request body must be valid JSON.', status: 400 };
  }

  if (!isPlainObject(parsed)) {
    return { error: 'Request body must be a JSON object.', status: 400 };
  }

  return { body: parsed };
}

function wrapFetchWithSignalRace(fetchImpl) {
  return (url, init = {}) => {
    const signal = init?.signal;
    const fetchPromise = Promise.resolve().then(() => fetchImpl(url, init));
    if (!signal) return fetchPromise;

    if (signal.aborted) {
      fetchPromise.catch(() => {});
      return Promise.reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
    }

    return new Promise((resolve, reject) => {
      const onAbort = () => {
        reject(signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      fetchPromise.then(
        (res) => {
          signal.removeEventListener('abort', onAbort);
          resolve(res);
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        }
      );
    });
  };
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timed out.', 'TimeoutError'));
  }, timeoutMs);

  try {
    const guardedFetch = wrapFetchWithSignalRace(fetchImpl);
    return await guardedFetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callPcBackend({ fetchImpl, baseUrl, secret, timeoutMs, payload }) {
  const parsed = new URL(baseUrl);
  const endpoint = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}/api/student-chat`;
  const headers = { 'Content-Type': 'application/json' };
  if (secret) {
    headers['x-pc-secret'] = secret;
  }

  const res = await fetchWithTimeout(
    fetchImpl,
    endpoint,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    },
    timeoutMs
  );

  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

/**
 * Creates the Vercel Web Standard handler for /api/student-chat.
 * Routes questions to the college PC first, and falls back to Gemini subject
 * to STUDENT_GEMINI and per-instance Asia/Kolkata daily caps.
 */
export function createHandler({
  env = process.env,
  fetchImpl = fetch,
  now = () => Date.now(),
  caps
} = {}) {
  const pcBackendUrl = String(env.PC_BACKEND_URL || '').trim().replace(/\/+$/, '');
  const pcSecret = String(env.PC_SHARED_SECRET || '').trim();
  const pcTimeoutMs = parseIntEnv(env.PC_TIMEOUT_MS, DEFAULT_PC_TIMEOUT_MS, 1);

  const geminiApiKey = String(env.GEMINI_API_KEY || '').trim();
  const geminiModel = String(env.GEMINI_MODEL || '').trim() || undefined;
  const geminiTimeoutMs = parseIntEnv(env.GEMINI_TIMEOUT_MS, DEFAULT_GEMINI_TIMEOUT_MS, 1);

  const studentGeminiFlag = String(env.STUDENT_GEMINI ?? 'on').trim().toLowerCase();
  const studentGeminiEnabled =
    studentGeminiFlag !== 'off' && studentGeminiFlag !== 'false' && studentGeminiFlag !== '0';

  const activeCaps =
    caps ||
    createGeminiCaps({
      dailyCap: parseIntEnv(env.GEMINI_STUDENT_DAILY_CAP, DEFAULT_DAILY_CAP, 0),
      perStudentCap: parseIntEnv(env.GEMINI_PER_STUDENT_DAILY_CAP, DEFAULT_PER_STUDENT_CAP, 0),
      now
    });

  const guardedFetch = wrapFetchWithSignalRace(fetchImpl);

  return async function handleStudentChat(request) {
    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed.' }, 405);
    }

    const parsed = await parseJsonBody(request);
    if (parsed.error) {
      return json({ error: parsed.error }, parsed.status);
    }

    const { query, course, marks, context, semester, scheme, usn } = parsed.body;
    const trimmedQuery = String(query ?? '').trim();
    if (!trimmedQuery) {
      return json({ error: 'Query is required.' }, 400);
    }

    // Never forward usn to any model or upstream provider.
    const modelPayload = {
      query: trimmedQuery,
      course,
      marks,
      context,
      semester,
      scheme
    };

    if (pcBackendUrl) {
      try {
        const pcRes = await callPcBackend({
          fetchImpl,
          baseUrl: pcBackendUrl,
          secret: pcSecret,
          timeoutMs: pcTimeoutMs,
          payload: modelPayload
        });

        if (pcRes.status === 400) {
          return json({ error: pcRes.data?.error || 'Bad request.' }, 400);
        }

        if (pcRes.ok && typeof pcRes.data?.reply === 'string' && pcRes.data.reply.trim()) {
          return json(
            {
              reply: pcRes.data.reply,
              provider: pcRes.data.provider || 'local',
              model: pcRes.data.model || 'local'
            },
            200
          );
        }

        console.warn(`[student-chat] PC backend returned HTTP ${pcRes.status}; falling back to Gemini.`);
      } catch (err) {
        console.warn(`[student-chat] PC backend unavailable (${err?.message || 'error'}); falling back to Gemini.`);
      }
    }

    if (!studentGeminiEnabled || !geminiApiKey) {
      return json(
        { error: 'The study assistant is temporarily unavailable. Please try again in a minute.' },
        503
      );
    }

    const cap = await activeCaps.take(typeof usn === 'string' ? usn : '');
    if (!cap.ok) {
      const error =
        cap.reason === 'student'
          ? 'You have reached your daily AI backup limit. Please try again tomorrow or check the built-in study notes.'
          : 'Daily AI backup limit reached. Please try again tomorrow or check the built-in study notes.';
      return json({ error }, 429);
    }

    try {
      const result = await askStudentGemini({
        ...modelPayload,
        apiKey: geminiApiKey,
        model: geminiModel,
        fetchImpl: guardedFetch,
        timeoutMs: geminiTimeoutMs
      });
      return json(result, 200);
    } catch (err) {
      console.warn(`[student-chat] Gemini fallback failed: ${err?.message || 'unknown error'}`);
      return json(
        { error: 'The study assistant is busy right now. Please try again in a minute.' },
        503
      );
    }
  };
}

let defaultHandler;

export default {
  async fetch(request) {
    if (!defaultHandler) {
      defaultHandler = createHandler();
    }
    return defaultHandler(request);
  }
};
