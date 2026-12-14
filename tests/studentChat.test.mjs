import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudentResponder } from '../server/lib/studentBalancer.mjs';
import { createStudentChatHandler } from '../server/handlers/studentChat.mjs';
import { createApp, createNodeServer, getListenConfig } from '../server/index.mjs';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
const geminiOk = () => json({ candidates: [{ content: { parts: [{ text: 'from gemini' }] } }] });
const localOk = (content = 'from local') => json({ message: { content } });

function setup({ local = localOk, gemini = geminiOk, env = {}, apiKey = 'test-key', secret, now } = {}) {
  const calls = { local: 0, gemini: 0, bodies: [] };
  const fetchImpl = async (url, init) => {
    const kind = url.includes('googleapis') ? 'gemini' : 'local';
    calls[kind] += 1;
    calls.bodies.push(init.body);
    return kind === 'gemini' ? gemini(init) : local(init);
  };
  const ask = createStudentResponder({
    apiKey,
    secret,
    env: { OLLAMA_MODEL: 'qwen3:8b', ...env },
    fetchImpl,
    now
  });
  return { ask, calls };
}

function gate() {
  let open;
  const opened = new Promise((resolve) => { open = resolve; });
  return { open, local: async () => { await opened; return localOk(); } };
}

const q = { query: 'What is paging?' };

test('a free local model answers, and the USN is not sent', async () => {
  const { ask, calls } = setup();
  const answer = await ask({ ...q, usn: '4PA22CS001' });
  assert.equal(answer.provider, 'local');
  assert.equal(answer.model, 'qwen3:8b');
  assert.equal(calls.gemini, 0);
  assert.ok(!calls.bodies[0].includes('4PA22CS001'));
});

test('without Ollama settings and without a secret, local dev goes to Gemini', async () => {
  const { ask, calls } = setup({ env: { OLLAMA_MODEL: '' } });
  assert.equal((await ask(q)).provider, 'gemini');
  assert.equal(calls.local, 0);
});

test('default concurrency is 2 parallel local calls before queueing or failing', async () => {
  const g = gate();
  const { ask, calls } = setup({
    local: g.local,
    env: { LOCAL_QUEUE_MAX: '0', STUDENT_GEMINI_FALLBACK: 'off' }
  });
  const first = ask(q);
  const second = ask(q);
  try {
    await Promise.resolve();
    assert.equal(calls.local, 2);
    await assert.rejects(ask(q), { status: 503 });
    assert.equal(calls.gemini, 0);
  } finally {
    g.open();
  }
  assert.equal((await first).provider, 'local');
  assert.equal((await second).provider, 'local');
});

test('a busy model queues, then overflows to Gemini when fallback is on', async () => {
  const g = gate();
  const { ask, calls } = setup({
    local: g.local,
    env: { LOCAL_MAX_CONCURRENT: '1', LOCAL_QUEUE_MAX: '1', LOCAL_QUEUE_WAIT_MS: '5000' }
  });
  const first = ask(q);
  const queued = ask(q);
  assert.equal((await ask(q)).provider, 'gemini');
  g.open();
  assert.equal((await first).provider, 'local');
  assert.equal((await queued).provider, 'local');
  assert.equal(calls.local, 2);
  assert.equal((await ask(q)).provider, 'local', 'the slot is free again');
});

test('a queued question that waits too long goes to Gemini when fallback is on', async () => {
  const g = gate();
  const { ask } = setup({ local: g.local, env: { LOCAL_QUEUE_WAIT_MS: '20' } });
  const first = ask(q);
  const second = ask(q);
  assert.equal((await ask(q)).provider, 'gemini');
  g.open();
  await Promise.all([first, second]);
});

test('queue timeout never steals another waiter or leaks a slot', async () => {
  const g = gate();
  const { ask, calls } = setup({
    local: g.local,
    env: {
      LOCAL_MAX_CONCURRENT: '1',
      LOCAL_QUEUE_MAX: '2',
      LOCAL_QUEUE_WAIT_MS: '20',
      STUDENT_GEMINI_FALLBACK: 'off'
    }
  });
  const active = ask(q);
  const waiterA = ask(q);
  await new Promise((resolve) => setTimeout(resolve, 10));
  const waiterB = ask(q);
  await Promise.all([
    assert.rejects(waiterA, { status: 503 }),
    assert.rejects(waiterB, { status: 503 })
  ]);
  g.open();
  assert.equal((await active).provider, 'local');
  assert.equal((await ask(q)).provider, 'local');
  assert.equal(calls.local, 2);
});

test('a failed model falls back to Gemini when on and is skipped until cooldown ends', async () => {
  let time = 1000;
  let broken = true;
  const { ask, calls } = setup({
    local: () => { if (broken) throw new Error('ECONNREFUSED'); return localOk(); },
    now: () => time
  });
  assert.equal((await ask(q)).provider, 'gemini');
  assert.equal((await ask(q)).provider, 'gemini');
  assert.equal(calls.local, 1);
  broken = false;
  time += 30001;
  assert.equal((await ask(q)).provider, 'local');
});

test('PC_SHARED_SECRET defaults STUDENT_GEMINI_FALLBACK to off even when GEMINI_API_KEY is set', async () => {
  let time = 1000;
  let broken = true;
  const { ask, calls } = setup({
    apiKey: 'faculty-desk-gemini-key',
    env: { PC_SHARED_SECRET: 'pc-secret' },
    local: () => { if (broken) return json({}, 500); return localOk(); },
    now: () => time
  });

  await assert.rejects(ask(q), { status: 503 });
  assert.equal(calls.local, 1);
  assert.equal(calls.gemini, 0);

  // During cooldown it fails fast with 503 without calling Ollama or Gemini.
  await assert.rejects(ask(q), { status: 503 });
  assert.equal(calls.local, 1);
  assert.equal(calls.gemini, 0);

  broken = false;
  time += 30001;
  assert.equal((await ask(q)).provider, 'local');
  assert.equal(calls.gemini, 0);
});

test('PC_SHARED_SECRET with no Ollama settings and STUDENT_GEMINI_FALLBACK off never calls Gemini', async () => {
  const { ask, calls } = setup({
    apiKey: 'faculty-desk-gemini-key',
    env: { OLLAMA_MODEL: '', PC_SHARED_SECRET: 'pc-secret' }
  });
  await assert.rejects(ask(q), { status: 503 });
  assert.equal(calls.gemini, 0);
});

test('STUDENT_GEMINI_FALLBACK=on explicitly allows Gemini even when PC_SHARED_SECRET is set', async () => {
  const { ask, calls } = setup({
    apiKey: 'test-key',
    env: { PC_SHARED_SECRET: 'pc-secret', STUDENT_GEMINI_FALLBACK: 'on' },
    local: () => json({}, 500)
  });
  assert.equal((await ask(q)).provider, 'gemini');
  assert.equal(calls.gemini, 1);
});

test('LOCAL_TIMEOUT_MS aborts a hanging local model, triggers cooldown, and frees the slot', async () => {
  let time = 1000;
  let hang = true;
  let sawAbort = false;
  const { ask, calls } = setup({
    env: {
      LOCAL_MAX_CONCURRENT: '1',
      LOCAL_TIMEOUT_MS: '25',
      LOCAL_COOLDOWN_MS: '500',
      STUDENT_GEMINI_FALLBACK: 'off'
    },
    local: (init) => {
      if (hang) {
        return new Promise(() => {
          init.signal?.addEventListener('abort', () => { sawAbort = true; });
        });
      }
      return localOk('recovered');
    },
    now: () => time
  });

  await assert.rejects(ask(q), { status: 503 });
  assert.equal(sawAbort, true);
  assert.equal(calls.gemini, 0);

  hang = false;
  time += 501;
  const answer = await ask(q);
  assert.equal(answer.reply, 'recovered');
});

test('think blocks are stripped from local replies', async () => {
  const { ask } = setup({ local: () => localOk('<think>hmm</think>\nPaging splits memory.') });
  assert.equal((await ask(q)).reply, 'Paging splits memory.');
});

test('503 when both providers fail, or the queue is full with no Gemini key', async () => {
  const both = setup({ local: () => json({}, 500), gemini: () => json({}, 500) });
  await assert.rejects(both.ask(q), { status: 503 });

  const g = gate();
  const { ask } = setup({ local: g.local, apiKey: '', env: { LOCAL_QUEUE_MAX: '0' } });
  const first = ask(q);
  const second = ask(q);
  await assert.rejects(ask(q), { status: 503 });
  g.open();
  await Promise.all([first, second]);
});

test('errors never leak internal secrets, keys, URLs, or stack messages', async () => {
  const secretLeak = 'AIzaSuperSecretKey12345';
  const internalHost = 'http://127.0.0.1:11434/secret-internal';
  const bothFail = setup({
    local: () => { throw new Error(`connect ECONNREFUSED ${internalHost}`); },
    gemini: () => json({ error: { message: `API key ${secretLeak} rejected` } }, 400)
  });
  await assert.rejects(bothFail.ask(q), (err) => {
    assert.equal(err.status, 503);
    assert.ok(!err.message.includes(secretLeak));
    assert.ok(!err.message.includes('127.0.0.1'));
    assert.ok(!err.message.includes('ECONNREFUSED'));
    assert.ok(!err.message.includes('Gemini'));
    return true;
  });

  const noKey = setup({ apiKey: '', env: { OLLAMA_MODEL: '' } });
  await assert.rejects(noKey.ask(q), (err) => {
    assert.equal(err.status, 503);
    assert.ok(!err.message.includes('GEMINI_API_KEY'));
    return true;
  });
});

test('empty or non-string questions are rejected with 400', async () => {
  await assert.rejects(setup().ask({ query: '  ' }), { status: 400 });
  await assert.rejects(setup().ask({ query: { nested: true } }), { status: 400 });
  await assert.rejects(setup().ask(null), { status: 400 });
});

test('handler checks x-pc-secret with timingSafeEqual before reading the question body', async () => {
  let askCalled = false;
  let bodyRead = false;
  const handler = createStudentChatHandler({
    secret: 'college-pc-secret',
    ask: async () => {
      askCalled = true;
      return { reply: 'ok', provider: 'local', model: 'qwen3:8b' };
    }
  });

  const makeLazyRequest = (secretHeader) => {
    const req = new Request('http://127.0.0.1/api/student-chat', {
      method: 'POST',
      headers: secretHeader === undefined ? {} : { 'x-pc-secret': secretHeader },
      body: JSON.stringify({ query: 'Sensitive student question' })
    });
    req.text = async () => {
      bodyRead = true;
      return '{"query":"Sensitive student question"}';
    };
    return req;
  };

  const missingRes = await handler(makeLazyRequest(undefined));
  assert.equal(missingRes.status, 403);
  assert.equal(bodyRead, false);
  assert.equal(askCalled, false);

  const wrongLenRes = await handler(makeLazyRequest('wrong'));
  assert.equal(wrongLenRes.status, 403);
  assert.equal(bodyRead, false);
  assert.equal(askCalled, false);

  const wrongSameLenRes = await handler(makeLazyRequest('college-pc-secreX'));
  assert.equal(wrongSameLenRes.status, 403);
  assert.equal(bodyRead, false);
  assert.equal(askCalled, false);

  const okRes = await handler(makeLazyRequest('college-pc-secret'));
  assert.equal(okRes.status, 200);
  assert.equal(bodyRead, true);
  assert.equal(askCalled, true);
  assert.deepEqual(await okRes.json(), { reply: 'ok', provider: 'local', model: 'qwen3:8b' });
});

test('handler suppresses unexpected 500 error details and strips usn', async () => {
  let received;
  const handler = createStudentChatHandler({
    secret: '',
    env: {},
    ask: async (input) => {
      received = input;
      throw new Error('secret internal crash details');
    }
  });

  const res = await handler(
    new Request('http://127.0.0.1/api/student-chat', {
      method: 'POST',
      body: JSON.stringify({ query: 'What is TCP?', usn: '4PA22CS001' })
    })
  );
  assert.equal(res.status, 500);
  assert.equal('usn' in received, false);
  assert.deepEqual(await res.json(), { error: 'Internal server error.' });
});

test('getListenConfig preserves default behaviour when HOST is unset and uses HOST when set', () => {
  assert.deepEqual(getListenConfig({}), { port: 8787 });
  assert.deepEqual(getListenConfig({ PORT: '9000', HOST: '  ' }), { port: 9000 });
  assert.deepEqual(getListenConfig({ PORT: '8787', HOST: '127.0.0.1' }), {
    port: 8787,
    host: '127.0.0.1'
  });
});

test('createApp + createNodeServer enforces PC secret, Ollama-only 503, and HOST listen', async () => {
  let geminiCalled = 0;
  let ollamaMode = 'ok';
  const app = await createApp({
    store: { dataDir: '.' },
    baseContent: {},
    verifyToken: async () => null,
    geminiApiKey: 'faculty-desk-key',
    pcSharedSecret: 'pc-shared-token',
    studentEnv: { OLLAMA_MODEL: 'qwen3:8b', LOCAL_COOLDOWN_MS: '0' },
    studentFetch: async (url) => {
      if (url.includes('googleapis')) {
        geminiCalled += 1;
        return geminiOk();
      }
      if (ollamaMode === 'fail') return json({}, 500);
      return localOk('Paging answer');
    }
  });

  const port = Number(process.env.ORCH_PORT_BASE) || 20435;
  const server = createNodeServer(app, { port });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

  try {
    const base = `http://127.0.0.1:${port}/api/student-chat`;

    const badSecret = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pc-secret': 'nope' },
      body: JSON.stringify({ query: 'What is paging?' })
    });
    assert.equal(badSecret.status, 403);

    const badQuery = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pc-secret': 'pc-shared-token' },
      body: JSON.stringify({ query: '   ' })
    });
    assert.equal(badQuery.status, 400);

    const good = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pc-secret': 'pc-shared-token' },
      body: JSON.stringify({ query: 'What is paging?', usn: '4PA22CS001' })
    });
    assert.equal(good.status, 200);
    assert.deepEqual(await good.json(), {
      reply: 'Paging answer',
      provider: 'local',
      model: 'qwen3:8b'
    });

    ollamaMode = 'fail';
    const down = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pc-secret': 'pc-shared-token' },
      body: JSON.stringify({ query: 'What is paging?' })
    });
    assert.equal(down.status, 503);
    assert.equal(geminiCalled, 0);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
