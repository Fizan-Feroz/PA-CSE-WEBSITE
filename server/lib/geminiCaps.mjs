const IST_DAY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const MAX_IN_MEMORY_KEYS = 10000;

function parseCap(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && !value.trim()) return fallback;
  if (value === Infinity) return Infinity;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST) for the given epoch ms.
 */
export function istDayKey(timestampMs = Date.now()) {
  const parts = IST_DAY_FORMATTER.formatToParts(new Date(timestampMs));
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Normalizes a soft student USN key; returns '' when absent or invalid so
 * callers without a USN share only the daily cap.
 */
export function normalizeStudentKey(studentKey) {
  if (typeof studentKey !== 'string') return '';
  return studentKey.replace(/[\s-]/g, '').toUpperCase().slice(0, 32);
}

/**
 * Default per-instance in-memory store. Replaceable with a shared store
 * (e.g. Redis/KV) implementing get(key) and increment(key).
 */
export function createMemoryCapStore() {
  const counts = new Map();

  return {
    async get(key) {
      return counts.get(key) || 0;
    },
    async increment(key) {
      if (!counts.has(key) && counts.size >= MAX_IN_MEMORY_KEYS) {
        const oldestKey = counts.keys().next().value;
        if (oldestKey !== undefined) counts.delete(oldestKey);
      }
      const next = (counts.get(key) || 0) + 1;
      counts.set(key, next);
      return next;
    }
  };
}

/**
 * Enforces daily global and per-student (soft USN) Gemini backup caps keyed by
 * Asia/Kolkata calendar day. In-memory counts reset per serverless instance.
 */
export function createGeminiCaps({
  dailyCap = 500,
  perStudentCap = 20,
  now = () => Date.now(),
  store
} = {}) {
  const resolvedDailyCap = parseCap(dailyCap, 500);
  const resolvedPerStudentCap = parseCap(perStudentCap, 20);
  const activeStore = store || createMemoryCapStore();

  let lock = Promise.resolve();
  function withLock(fn) {
    const run = lock.then(fn, fn);
    lock = run.catch(() => {});
    return run;
  }

  return {
    async take(studentKey) {
      return withLock(async () => {
        const day = istDayKey(now());
        const normalizedStudent = normalizeStudentKey(studentKey);
        const dailyKey = `daily:${day}`;
        const studentStoreKey = normalizedStudent ? `student:${day}:${normalizedStudent}` : '';

        const currentDaily = Number(await activeStore.get(dailyKey)) || 0;
        if (currentDaily >= resolvedDailyCap) {
          return {
            ok: false,
            reason: 'daily',
            day,
            dailyCount: currentDaily,
            dailyCap: resolvedDailyCap,
            studentCount: null,
            perStudentCap: resolvedPerStudentCap
          };
        }

        let currentStudent = null;
        if (studentStoreKey) {
          currentStudent = Number(await activeStore.get(studentStoreKey)) || 0;
          if (currentStudent >= resolvedPerStudentCap) {
            return {
              ok: false,
              reason: 'student',
              day,
              dailyCount: currentDaily,
              dailyCap: resolvedDailyCap,
              studentCount: currentStudent,
              perStudentCap: resolvedPerStudentCap
            };
          }
        }

        const dailyCount = Number(await activeStore.increment(dailyKey)) || 0;
        const studentCount = studentStoreKey
          ? Number(await activeStore.increment(studentStoreKey)) || 0
          : null;

        return {
          ok: true,
          day,
          dailyCount,
          dailyCap: resolvedDailyCap,
          studentCount,
          perStudentCap: resolvedPerStudentCap
        };
      });
    }
  };
}
