import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import studentChatEntry, { createHandler } from '../api/student-chat.js';
import { createGeminiCaps, istDayKey, normalizeStudentKey } from '../server/lib/geminiCaps.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const jsonRes = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

const pcOk = (reply = 'Answer from college PC', model = 'qwen3:8b') =>
  jsonRes({ reply, provider: 'local', model }, 200);

const geminiOk = (text = 'Answer from Gemini') =>
  jsonRes({ candidates: [{ content: { parts: [{ text }] } }] }, 200);

function postReq(body, method = 'POST') {
  return new Request('https://example.vercel.app/api/student-chat', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  });
}

function setup({
  pc = () => pcOk(),
  gemini = () => geminiOk(),
  env = {},
  now,
  caps
} = {}) {
  const calls = {
    pc: 0,
    gemini: 0,
    pcHeaders: [],
    pcBodies: [],
    geminiBodies: [],
    urls: []
  };

  const fetchImpl = async (url, init = {}) => {
    calls.urls.push(url);
    if (url.includes('googleapis.com')) {
      calls.gemini += 1;
      calls.geminiBodies.push(String(init.body || ''));
      return gemini(url, init);
    }
    calls.pc += 1;
    calls.pcHeaders.push(new Headers(init.headers));
    calls.pcBodies.push(String(init.body || ''));
    return pc(url, init);
  };

  const handler = createHandler({
    env: {
      PC_BACKEND_URL: 'https://pc.example.invalid',
      PC_SHARED_SECRET: 'shared-secret-123',
      GEMINI_API_KEY: 'gemini-test-key',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      STUDENT_GEMINI: 'on',
      ...env
    },
    fetchImpl,
    now,
    caps
  });

  return { handler, calls };
}

const samplePayload = {
  query: 'Explain virtual memory paging.',
  course: 'BCS303',
  marks: 8,
  context: 'Paging divides physical memory into frames.',
  semester: 3,
  scheme: '2022',
  usn: '4PA22CS001'
};

test('PC ok returns local reply, sends x-pc-secret, skips Gemini, and strips usn', async () => {
  const { handler, calls } = setup();
  const res = await handler(postReq(samplePayload));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, {
    reply: 'Answer from college PC',
    provider: 'local',
    model: 'qwen3:8b'
  });
  assert.equal(calls.pc, 1);
  assert.equal(calls.gemini, 0);
  assert.equal(calls.urls[0], 'https://pc.example.invalid/api/student-chat');
  assert.equal(calls.pcHeaders[0].get('x-pc-secret'), 'shared-secret-123');
  assert.ok(!calls.pcBodies[0].includes('4PA22CS001'), 'usn must never be sent to PC');
});

test('PC down (network error) falls back to Gemini and never sends usn', async () => {
  const { handler, calls } = setup({
    pc: () => {
      throw new Error('connect ECONNREFUSED');
    }
  });
  const res = await handler(postReq(samplePayload));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(data, {
    reply: 'Answer from Gemini',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite'
  });
  assert.equal(calls.pc, 1);
  assert.equal(calls.gemini, 1);
  assert.ok(!calls.geminiBodies[0].includes('4PA22CS001'), 'usn must never be sent to Gemini');
});

test('PC 503 and PC 403 fall back to Gemini', async () => {
  for (const status of [503, 403]) {
    const { handler, calls } = setup({
      pc: () => jsonRes({ error: `PC status ${status}` }, status)
    });
    const res = await handler(postReq(samplePayload));
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.provider, 'gemini');
    assert.equal(calls.pc, 1);
    assert.equal(calls.gemini, 1);
  }
});

test('PC timeout triggers Gemini fallback', async () => {
  const { handler, calls } = setup({
    env: { PC_TIMEOUT_MS: '25' },
    pc: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal.reason), { once: true });
      })
  });
  const res = await handler(postReq(samplePayload));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.provider, 'gemini');
  assert.equal(calls.pc, 1);
  assert.equal(calls.gemini, 1);
});

test('PC 400 passes through 400 without falling back to Gemini or consuming caps', async () => {
  let capChecks = 0;
  const { handler, calls } = setup({
    pc: () => jsonRes({ error: 'Question is too long for local prompt.' }, 400),
    caps: {
      async take() {
        capChecks += 1;
        return { ok: true };
      }
    }
  });
  const res = await handler(postReq(samplePayload));
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.error, 'Question is too long for local prompt.');
  assert.equal(calls.pc, 1);
  assert.equal(calls.gemini, 0);
  assert.equal(capChecks, 0);
});

test('STUDENT_GEMINI=off returns 503 when PC fails or is unset, without calling Gemini', async () => {
  const unsetPc = setup({ env: { PC_BACKEND_URL: '', STUDENT_GEMINI: 'off' } });
  const r1 = await unsetPc.handler(postReq(samplePayload));
  assert.equal(r1.status, 503);
  assert.equal(unsetPc.calls.gemini, 0);

  const downPc = setup({
    env: { STUDENT_GEMINI: 'off' },
    pc: () => jsonRes({ error: 'Busy' }, 503)
  });
  const r2 = await downPc.handler(postReq(samplePayload));
  assert.equal(r2.status, 503);
  assert.equal(downPc.calls.pc, 1);
  assert.equal(downPc.calls.gemini, 0);
});

test('nothing can answer returns 503 when PC and Gemini both fail', async () => {
  const { handler } = setup({
    pc: () => jsonRes({ error: 'Busy' }, 503),
    gemini: () => jsonRes({ error: { message: 'Quota' } }, 500)
  });
  const res = await handler(postReq(samplePayload));
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.ok(typeof data.error === 'string' && data.error.length > 0);
});

test('handler enforces per-student and daily Gemini caps with 429 and skips Gemini', async () => {
  const { handler, calls } = setup({
    env: {
      PC_BACKEND_URL: '',
      GEMINI_STUDENT_DAILY_CAP: '4',
      GEMINI_PER_STUDENT_DAILY_CAP: '2'
    }
  });

  // Student A: 2 allowed, 3rd rejected (429), without burning shared daily cap.
  assert.equal((await handler(postReq({ query: 'Q1', usn: '4PA22CS001' }))).status, 200);
  assert.equal((await handler(postReq({ query: 'Q2', usn: '4pa22cs-001' }))).status, 200);
  const cappedStudent = await handler(postReq({ query: 'Q3', usn: '4PA22CS001' }));
  assert.equal(cappedStudent.status, 429);

  // Student B and an anonymous request still share the remaining 2 daily slots.
  assert.equal((await handler(postReq({ query: 'Q4', usn: '4PA22CS002' }))).status, 200);
  assert.equal((await handler(postReq({ query: 'Q5' }))).status, 200);

  // 5th total Gemini request hits the daily cap.
  const cappedDaily = await handler(postReq({ query: 'Q6', usn: '4PA22CS003' }));
  assert.equal(cappedDaily.status, 429);
  assert.equal(calls.gemini, 4);
});

test('questions without USN share only the daily cap, ignoring perStudentCap', async () => {
  const { handler, calls } = setup({
    env: {
      PC_BACKEND_URL: '',
      GEMINI_STUDENT_DAILY_CAP: '3',
      GEMINI_PER_STUDENT_DAILY_CAP: '1'
    }
  });

  assert.equal((await handler(postReq({ query: 'Anon 1' }))).status, 200);
  assert.equal((await handler(postReq({ query: 'Anon 2', usn: '   ' }))).status, 200);
  assert.equal((await handler(postReq({ query: 'Anon 3', usn: '' }))).status, 200);
  assert.equal((await handler(postReq({ query: 'Anon 4' }))).status, 429);
  assert.equal(calls.gemini, 3);
});

test('createGeminiCaps resets at Asia/Kolkata midnight and supports a custom store', async () => {
  // 2026-12-14T18:29:59Z is 2026-12-14 23:59:59 IST; +2s is 2026-12-15 00:00:01 IST.
  let clock = Date.parse('2026-12-14T18:29:59Z');
  assert.equal(istDayKey(clock), '2026-12-14');

  const backing = new Map();
  let storeCalls = 0;
  const customStore = {
    async get(key) {
      storeCalls += 1;
      return backing.get(key) || 0;
    },
    async increment(key) {
      storeCalls += 1;
      const next = (backing.get(key) || 0) + 1;
      backing.set(key, next);
      return next;
    }
  };

  const caps = createGeminiCaps({
    dailyCap: 2,
    perStudentCap: 1,
    now: () => clock,
    store: customStore
  });

  assert.equal(normalizeStudentKey(' 4pa22cs-010 '), '4PA22CS010');
  assert.equal((await caps.take('4PA22CS010')).ok, true);
  assert.deepEqual(
    { ok: (await caps.take('4PA22CS010')).ok, reason: (await caps.take('4PA22CS010')).reason },
    { ok: false, reason: 'student' }
  );

  // Advance across IST midnight -> daily and per-student counts reset.
  clock += 2000;
  assert.equal(istDayKey(clock), '2026-12-15');
  const afterMidnight = await caps.take('4PA22CS010');
  assert.equal(afterMidnight.ok, true);
  assert.equal(afterMidnight.dailyCount, 1);
  assert.equal(afterMidnight.studentCount, 1);
  assert.ok(storeCalls > 0);
});

test('default export exposes fetch(request) and validates method, JSON, and empty query', async () => {
  assert.equal(typeof studentChatEntry?.fetch, 'function');
  const getRes = await studentChatEntry.fetch(postReq(null, 'GET'));
  assert.equal(getRes.status, 405);

  const badJsonRes = await studentChatEntry.fetch(postReq('{not-json'));
  assert.equal(badJsonRes.status, 400);

  const emptyRes = await studentChatEntry.fetch(postReq({ query: '   ' }));
  assert.equal(emptyRes.status, 400);
});

test('unset PC_BACKEND_URL skips PC, and Gemini timeout returns 503', async () => {
  const directGemini = setup({ env: { PC_BACKEND_URL: '' } });
  const okRes = await directGemini.handler(postReq(samplePayload));
  assert.equal(okRes.status, 200);
  assert.equal((await okRes.json()).provider, 'gemini');
  assert.equal(directGemini.calls.pc, 0);
  assert.equal(directGemini.calls.gemini, 1);

  const slowGemini = setup({
    env: { PC_BACKEND_URL: '', GEMINI_TIMEOUT_MS: '25' },
    gemini: () => new Promise(() => {})
  });
  const timeoutRes = await slowGemini.handler(postReq(samplePayload));
  assert.equal(timeoutRes.status, 503);
});

test('concurrent caps.take calls never overshoot dailyCap or perStudentCap', async () => {
  const caps = createGeminiCaps({ dailyCap: 3, perStudentCap: 2 });
  const results = await Promise.all([
    caps.take('4PA22CS001'),
    caps.take('4PA22CS001'),
    caps.take('4PA22CS001'),
    caps.take('4PA22CS002'),
    caps.take('4PA22CS003')
  ]);
  const allowed = results.filter((r) => r.ok);
  const rejected = results.filter((r) => !r.ok);
  assert.equal(allowed.length, 3);
  assert.equal(rejected.length, 2);
});

test('vercel.json configures maxDuration 90, PC rewrites excluding student-chat, SPA fallback, and asset cache', async () => {
  const raw = await fs.readFile(path.join(ROOT_DIR, 'vercel.json'), 'utf8');
  const cfg = JSON.parse(raw);

  assert.equal(cfg.functions['api/student-chat.js'].maxDuration, 90);

  const pcRewrite = cfg.rewrites.find((r) => /^https:\/\/[^/]+\/api\/:path\*$/.test(r.destination));
  const spaRewrite = cfg.rewrites.find((r) => r.destination === '/index.html');
  assert.ok(pcRewrite, 'PC rewrite must exist');
  assert.ok(!/\.invalid\b|REPLACE/.test(pcRewrite.destination), 'PC rewrite still has the placeholder host');
  assert.ok(spaRewrite, 'SPA fallback rewrite must exist');

  // Verify PC rewrite pattern matches other /api/* endpoints and excludes /api/student-chat.
  const pcRegex = new RegExp(`^${pcRewrite.source.replace(':path(', '(')}$`);
  assert.equal(pcRegex.test('/api/content'), true);
  assert.equal(pcRegex.test('/api/chat'), true);
  assert.equal(pcRegex.test('/api/files/abc-123.pdf'), true);
  assert.equal(pcRegex.test('/api/student-chat'), false);
  assert.equal(pcRegex.test('/api/student-chat/'), false);

  // Verify SPA fallback matches /lab and /faculty while excluding /api/*.
  const spaRegex = new RegExp(`^${spaRewrite.source}$`);
  assert.equal(spaRegex.test('/'), true);
  assert.equal(spaRegex.test('/lab'), true);
  assert.equal(spaRegex.test('/faculty'), true);
  assert.equal(spaRegex.test('/api'), false);
  assert.equal(spaRegex.test('/api/student-chat'), false);
  assert.equal(spaRegex.test('/api/content'), false);

  const assetHeader = cfg.headers.find((h) => h.source.startsWith('/assets/'));
  assert.ok(assetHeader);
  assert.deepEqual(assetHeader.headers, [
    { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }
  ]);
});
