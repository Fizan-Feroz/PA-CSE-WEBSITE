// In-memory slow-down for password guessing; a restart clears it. Nothing is ever locked for good.
const MINUTE_MS = 60 * 1000;

export function createThrottle({
  now = () => Date.now(),
  freeFailures = 5,
  baseDelayMs = 30 * 1000,
  maxDelayMs = 15 * MINUTE_MS,
  forgetAfterMs = 24 * 60 * MINUTE_MS,
  globalLimit = Infinity,
  globalWindowMs = 10 * MINUTE_MS,
  maxTracked = 30000
} = {}) {
  const entries = new Map();
  let recent = [];

  function entryFor(key) {
    const entry = entries.get(key);
    if (entry && now() - entry.at >= forgetAfterMs) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  return {
    // Milliseconds the caller still has to wait; 0 means the attempt may go ahead.
    waitMs(key) {
      const at = now();
      recent = recent.filter((time) => at - time < globalWindowMs);
      const entry = entryFor(key);
      // Under attack, slow only those who have already failed: everyone else keeps their first try, so
      // junk sign-ins cannot shut the whole college out.
      let wait = recent.length >= globalLimit && entry ? recent[0] + globalWindowMs - at : 0;
      if (entry && entry.count >= freeFailures) {
        const delay = Math.min(baseDelayMs * 2 ** (entry.count - freeFailures), maxDelayMs);
        wait = Math.max(wait, entry.at + delay - at);
      }
      return Math.max(wait, 0);
    },

    // Counts one failure. An empty key counts only towards the global cap.
    fail(key) {
      const at = now();
      if (Number.isFinite(globalLimit)) recent.push(at);
      if (!key) return;
      const count = (entryFor(key)?.count || 0) + 1;
      if (entries.size >= maxTracked && !entries.has(key)) entries.delete(entries.keys().next().value);
      entries.set(key, { count, at });
    },

    clear(key) {
      entries.delete(key);
    }
  };
}
