import { askStudentGemini, buildStudentPrompt } from './studentChat.mjs';

// Local-first load balancing for student chat: the college PC's Ollama model
// answers while it has a free slot, a short queue absorbs bursts, and Gemini
// takes the overflow or covers for the PC when it is down.

const DEFAULT_URL = 'http://127.0.0.1:11434';
const DEFAULT_MODEL = 'qwen3:8b';
const SAFE_UNAVAILABLE_MESSAGE =
  'The study assistant is busy right now. Please try again in a minute.';

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function intOr(value, fallback, min = 0) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= min ? value : fallback;
  }
  const str = String(value ?? '').trim();
  if (!/^-?\d+$/.test(str)) return fallback;
  const n = Number.parseInt(str, 10);
  return Number.isInteger(n) && n >= min ? n : fallback;
}

function parseToggle(value, fallback) {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return fallback;
  if (normalized === 'off' || normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false;
  }
  if (normalized === 'on' || normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true;
  }
  return fallback;
}

export async function askStudentLocal({
  url = DEFAULT_URL,
  model = DEFAULT_MODEL,
  fetchImpl = fetch,
  timeoutMs = 40000,
  ...question
}) {
  const { systemInstruction, userPrompt } = buildStudentPrompt(question);
  const controller = new AbortController();
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = fail(503, 'Local model timed out.');
      controller.abort(err);
      reject(err);
    }, timeoutMs);
  });

  try {
    const res = await Promise.race([
      fetchImpl(`${url.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          think: false,
          keep_alive: '30m',
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt }
          ],
          // Ollama's default context is small and it silently drops what does not fit.
          options: { temperature: 0.4, num_predict: 1200, num_ctx: 8192 }
        })
      }),
      timeoutPromise
    ]);
    if (!res.ok) {
      Promise.resolve(res.body?.cancel?.()).catch(() => {});
      throw fail(503, `Local model returned HTTP ${res.status}.`);
    }
    const data = await Promise.race([res.json(), timeoutPromise]);
    const reply = String(data?.message?.content || '')
      .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
      .trim();
    if (!reply) throw fail(503, 'Local model returned an empty response.');
    return { reply, model, provider: 'local' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns ask(question). With neither OLLAMA_URL nor OLLAMA_MODEL set (and
 * STUDENT_GEMINI_FALLBACK on), questions go to Gemini as before.
 */
export function createStudentResponder({
  apiKey,
  model,
  secret,
  env = process.env,
  fetchImpl = fetch,
  now = () => Date.now()
} = {}) {
  const ollamaUrl = String(env.OLLAMA_URL || '').trim();
  const ollamaModel = String(env.OLLAMA_MODEL || '').trim();
  const localEnabled = Boolean(ollamaUrl || ollamaModel);
  const url = ollamaUrl || DEFAULT_URL;
  const localModel = ollamaModel || DEFAULT_MODEL;
  // Keep equal to OLLAMA_NUM_PARALLEL; 8 GB of graphics memory fits one or two.
  const maxActive = intOr(env.LOCAL_MAX_CONCURRENT, 2, 1);
  const queueMax = intOr(env.LOCAL_QUEUE_MAX, 2, 0);
  const queueWaitMs = intOr(env.LOCAL_QUEUE_WAIT_MS, 10000, 0);
  const localTimeoutMs = intOr(env.LOCAL_TIMEOUT_MS, 40000, 1);
  const cooldownMs = intOr(env.LOCAL_COOLDOWN_MS, 30000, 0);

  const hasSecret = Boolean(String(secret ?? env.PC_SHARED_SECRET ?? '').trim());
  const geminiFallback = parseToggle(env.STUDENT_GEMINI_FALLBACK, !hasSecret);
  const geminiKey = String(apiKey ?? env.GEMINI_API_KEY ?? '').trim();
  const canUseGemini = geminiFallback && Boolean(geminiKey);

  let active = 0;
  let downUntil = 0;
  const queue = [];

  // Resolves true once a local slot is held, false if the queue is full or the wait runs out.
  function acquire() {
    if (active < maxActive) {
      active += 1;
      return Promise.resolve(true);
    }
    if (queue.length >= queueMax || queueWaitMs <= 0) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      const waiter = () => {
        if (settled) return false;
        settled = true;
        clearTimeout(timer);
        resolve(true);
        return true;
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const idx = queue.indexOf(waiter);
        if (idx !== -1) queue.splice(idx, 1);
        resolve(false);
      }, queueWaitMs);
      queue.push(waiter);
    });
  }

  function release() {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next()) return;
    }
    active = Math.max(0, active - 1);
  }

  const askGemini = (question) =>
    askStudentGemini({ ...question, apiKey: geminiKey, model: model || undefined, fetchImpl });

  const cooling = () => now() < downUntil;

  return async function ask(question) {
    if (!question || typeof question.query !== 'string' || !question.query.trim()) {
      throw fail(400, 'Query is required.');
    }

    const safeQuestion = {
      query: question.query,
      course: question.course,
      marks: question.marks,
      context: question.context,
      semester: question.semester,
      scheme: question.scheme
    };

    if (localEnabled && !cooling() && (await acquire())) {
      try {
        // Checked again: the PC may have failed while this question was queued.
        if (!cooling()) {
          const answer = await askStudentLocal({
            ...safeQuestion,
            url,
            model: localModel,
            fetchImpl,
            timeoutMs: localTimeoutMs
          });
          downUntil = 0;
          return answer;
        }
      } catch (err) {
        downUntil = now() + cooldownMs;
        console.warn(`Local model failed: ${err?.message || String(err || 'Unknown error')}`);
      } finally {
        release();
      }
    }

    if (canUseGemini) {
      try {
        return await askGemini(safeQuestion);
      } catch (err) {
        console.warn(`Gemini fallback failed: ${err?.message || String(err || 'Unknown error')}`);
      }
    }
    throw fail(503, SAFE_UNAVAILABLE_MESSAGE);
  };
}
