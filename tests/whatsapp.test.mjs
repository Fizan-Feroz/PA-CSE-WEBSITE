import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createFileStore } from '../server/lib/store.mjs';
import { loadBaseContent } from '../server/lib/pipeline.mjs';
import {
  createWhatsAppClient,
  verifyVerifyToken,
  verifyWebhookSignature
} from '../server/lib/whatsapp.mjs';
import { createApp, createNodeServer } from '../server/index.mjs';

const baseContent = await loadBaseContent();
const sampleNotice = baseContent.notices[0];
const sampleCourse = baseContent.courses[0];

const APP_SECRET = 'test-meta-app-secret-12345';
const VERIFY_TOKEN = 'test-meta-verify-token-abcde';
const WA_TOKEN = 'test-wa-bearer-token';
const WA_PHONE_ID = '100200300400';

const hodUser = {
  username: 'hod_cs@pace.edu.in',
  phone: '+919876543210',
  name: 'Dr. Sharmila Kumari M.',
  role: 'hod'
};
const facultyA = {
  username: 'alice@pace.edu.in',
  phone: '+919876543211',
  name: 'Prof. Alice',
  role: 'faculty'
};
const facultyB = {
  username: 'bob@pace.edu.in',
  phone: '+919876543212',
  name: 'Prof. Bob',
  role: 'faculty'
};

let tempRoot = '';
let dataDir = '';
let distDir = '';
let store;
let portCounter = 0;

function nextPort() {
  const base = Number(process.env.ORCH_PORT_BASE) || 20130;
  const port = base + (portCounter % 10);
  portCounter += 1;
  return port;
}

function signPayload(rawBody, secret = APP_SECRET) {
  const digest = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return `sha256=${digest}`;
}

function makeTextWebhook({ from, id, body, phoneNumberId = WA_PHONE_ID }) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '15550001111',
                phone_number_id: phoneNumberId
              },
              messages: [
                {
                  from,
                  id,
                  timestamp: '1734100000',
                  type: 'text',
                  text: { body }
                }
              ]
            }
          }
        ]
      }
    ]
  };
}

function makeInteractiveWebhook({ from, id, buttonId, title = 'Approve', phoneNumberId = WA_PHONE_ID }) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { phone_number_id: phoneNumberId },
              messages: [
                {
                  from,
                  id,
                  timestamp: '1734100010',
                  type: 'interactive',
                  interactive: {
                    type: 'button_reply',
                    button_reply: {
                      id: buttonId,
                      title
                    }
                  }
                }
              ]
            }
          }
        ]
      }
    ]
  };
}

function createMockWhatsAppClient() {
  const sentTexts = [];
  const sentButtons = [];
  const downloads = [];

  return {
    sentTexts,
    sentButtons,
    downloads,
    async sendText(to, body, options) {
      sentTexts.push({ to, body, options });
      return { messages: [{ id: `wamid.out.${sentTexts.length}` }] };
    },
    async sendApprovalButtons(to, bodyText, proposalId, options) {
      sentButtons.push({ to, bodyText, proposalId, options });
      return { messages: [{ id: `wamid.btn.${sentButtons.length}` }] };
    },
    async downloadMedia(mediaId, opts) {
      downloads.push({ mediaId, opts });
      return {
        name: opts?.fallbackFilename || 'mock.pdf',
        mimeType: opts?.fallbackMimeType || 'application/pdf',
        data: Buffer.from('%PDF-1.4\n%mock\n').toString('base64'),
        size: 15
      };
    }
  };
}

async function withServer(app, fn) {
  const port = nextPort();
  const server = createNodeServer(app, { port });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function postSignedWebhook(baseUrl, payload, secret = APP_SECRET, customSignature) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const sig = customSignature === undefined ? signPayload(raw, secret) : customSignature;
  const headers = { 'Content-Type': 'application/json' };
  if (sig !== null) {
    headers['X-Hub-Signature-256'] = sig;
  }
  return fetch(`${baseUrl}/api/whatsapp`, {
    method: 'POST',
    headers,
    body: raw
  });
}

beforeEach(async () => {
  const baseTmp = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(baseTmp, { recursive: true });
  tempRoot = await fs.mkdtemp(path.join(baseTmp, 'pace-cse-wa-test-'));
  dataDir = path.join(tempRoot, 'data');
  distDir = path.join(tempRoot, 'dist');
  await fs.mkdir(distDir, { recursive: true });
  await fs.writeFile(path.join(distDir, 'index.html'), '<!doctype html><html><body>SPA</body></html>', 'utf8');
  store = createFileStore(dataDir);
  await store.setAllowlist([hodUser, facultyA, facultyB]);
});

afterEach(async () => {
  if (tempRoot) {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test('signature and verify-token helpers reject invalid inputs fail-closed', () => {
  const raw = Buffer.from('{"hello":"world"}', 'utf8');
  const validSig = signPayload(raw, APP_SECRET);

  assert.equal(verifyWebhookSignature(raw, validSig, APP_SECRET), true);
  assert.equal(verifyWebhookSignature(raw, validSig.toUpperCase().replace('SHA256=', 'sha256='), APP_SECRET), true);
  assert.equal(verifyWebhookSignature(raw, 'sha256=deadbeef', APP_SECRET), false);
  assert.equal(verifyWebhookSignature(raw, '', APP_SECRET), false);
  assert.equal(verifyWebhookSignature(raw, validSig, ''), false);
  assert.equal(verifyWebhookSignature(Buffer.from('{"hello":"tampered"}', 'utf8'), validSig, APP_SECRET), false);

  assert.equal(verifyVerifyToken(VERIFY_TOKEN, VERIFY_TOKEN), true);
  assert.equal(verifyVerifyToken('wrong', VERIFY_TOKEN), false);
  assert.equal(verifyVerifyToken('', ''), false);
});

test('GET /api/whatsapp handles verify-token handshake and fails closed on mismatch or missing config', async () => {
  const waMock = createMockWhatsAppClient();
  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET
  });

  await withServer(app, async (baseUrl) => {
    const okRes = await fetch(
      `${baseUrl}/api/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(VERIFY_TOKEN)}&hub.challenge=challenge-9988`
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(await okRes.text(), 'challenge-9988');

    const badTokenRes = await fetch(
      `${baseUrl}/api/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=123`
    );
    assert.equal(badTokenRes.status, 403);

    const badModeRes = await fetch(
      `${baseUrl}/api/whatsapp?hub.mode=unsubscribe&hub.verify_token=${encodeURIComponent(VERIFY_TOKEN)}&hub.challenge=123`
    );
    assert.equal(badModeRes.status, 403);

    const noChallengeRes = await fetch(
      `${baseUrl}/api/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(VERIFY_TOKEN)}`
    );
    assert.equal(noChallengeRes.status, 400);
  });

  const unconfiguredApp = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: '',
    whatsappAppSecret: ''
  });
  await withServer(unconfiguredApp, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/whatsapp?hub.mode=subscribe&hub.verify_token=x&hub.challenge=y`);
    assert.equal(res.status, 500);
  });
});

test('POST /api/whatsapp rejects missing or invalid X-Hub-Signature-256 without calling AI', async () => {
  let aiCalls = 0;
  const waMock = createMockWhatsAppClient();
  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent: {
      async proposeOps() {
        aiCalls += 1;
        return { reply: 'Should not run', summary: 'Nope', ops: [] };
      }
    }
  });

  await withServer(app, async (baseUrl) => {
    const payload = makeTextWebhook({ from: '919876543211', id: 'wamid.bad-1', body: 'Post holiday' });

    const noSig = await postSignedWebhook(baseUrl, payload, APP_SECRET, null);
    assert.equal(noSig.status, 401);

    const wrongSecret = await postSignedWebhook(baseUrl, payload, 'wrong-secret');
    assert.equal(wrongSecret.status, 401);

    const badHex = await postSignedWebhook(baseUrl, payload, APP_SECRET, `sha256=${'0'.repeat(64)}`);
    assert.equal(badHex.status, 401);

    await app.drain();
    assert.equal(aiCalls, 0);
    assert.deepEqual(await store.getProposals(), []);
  });
});

test('POST /api/whatsapp returns 200 fast and processes after responding', async () => {
  let agentStarted = false;
  let agentFinished = false;
  let releaseAgent;
  const gate = new Promise((resolve) => {
    releaseAgent = resolve;
  });

  const waMock = createMockWhatsAppClient();
  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent: {
      async proposeOps() {
        agentStarted = true;
        await gate;
        agentFinished = true;
        return {
          reply: 'Drafted notice.',
          summary: 'Add holiday notice',
          ops: [
            {
              op: 'add',
              collection: 'notices',
              id: 'not-wa-fast',
              fields: { ...sampleNotice, id: 'not-wa-fast', title: 'Holiday Notice' }
            }
          ]
        };
      }
    }
  });

  await withServer(app, async (baseUrl) => {
    const payload = makeTextWebhook({ from: '919876543211', id: 'wamid.fast-1', body: 'Holiday tomorrow' });
    const res = await postSignedWebhook(baseUrl, payload);
    assert.equal(res.status, 200);

    // HTTP response returns before background AI processing completes (or even starts).
    assert.equal(agentFinished, false);
    assert.equal(agentStarted, false);

    releaseAgent();
    await app.drain();

    assert.equal(agentStarted, true);
    assert.equal(agentFinished, true);
    const proposals = await store.getProposals();
    assert.equal(proposals.length, 1);
    assert.equal(proposals[0].source, 'whatsapp');
    assert.equal(waMock.sentButtons.length, 1);
  });
});

test('unknown phone number gets short refusal and zero AI calls', async () => {
  let aiCalls = 0;
  const waMock = createMockWhatsAppClient();
  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent: {
      async proposeOps() {
        aiCalls += 1;
        return { reply: 'Should not run', summary: '', ops: [] };
      }
    }
  });

  await withServer(app, async (baseUrl) => {
    const payload = makeTextWebhook({ from: '919999999999', id: 'wamid.unk-1', body: 'Delete all notices' });
    const res = await postSignedWebhook(baseUrl, payload);
    assert.equal(res.status, 200);
    await app.drain();

    assert.equal(aiCalls, 0);
    assert.deepEqual(await store.getProposals(), []);
    assert.equal(waMock.sentTexts.length, 1);
    assert.equal(waMock.sentTexts[0].to, '919999999999');
    assert.match(waMock.sentTexts[0].body, /not registered|allowlist/i);
  });
});

test('same payload twice (and across server restart) creates only one proposal via durable dedupe', async () => {
  let aiCalls = 0;
  const waMock = createMockWhatsAppClient();
  const agent = {
    async proposeOps({ text }) {
      aiCalls += 1;
      return {
        reply: 'Prepared notice.',
        summary: text,
        ops: [
          {
            op: 'add',
            collection: 'notices',
            id: `not-dup-${aiCalls}`,
            fields: { ...sampleNotice, id: `not-dup-${aiCalls}`, title: text }
          }
        ]
      };
    }
  };

  const app1 = await createApp({
    dataDir,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent
  });

  const payload = makeTextWebhook({ from: '919876543211', id: 'wamid.dedupe-1', body: 'IA-2 schedule' });

  await withServer(app1, async (baseUrl) => {
    const [r1, r2] = await Promise.all([
      postSignedWebhook(baseUrl, payload),
      postSignedWebhook(baseUrl, payload)
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    await app1.drain();
  });

  assert.equal(aiCalls, 1);
  assert.equal((await store.getProposals()).length, 1);
  assert.equal(waMock.sentButtons.length, 1);

  // Restart a fresh app pointing at the same DATA_DIR: message id remains deduped on disk.
  const app2 = await createApp({
    dataDir,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent
  });

  await withServer(app2, async (baseUrl) => {
    const r3 = await postSignedWebhook(baseUrl, payload);
    assert.equal(r3.status, 200);
    await app2.drain();
  });

  assert.equal(aiCalls, 1);
  assert.equal((await store.getProposals()).length, 1);
  assert.equal(waMock.sentButtons.length, 1);
});

test('faculty confirm or reject their own proposals via interactive buttons; HOD-only waits in web queue', async () => {
  let aiCalls = 0;
  let mode = 'faculty-notice';
  const waMock = createMockWhatsAppClient();

  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent: {
      async proposeOps() {
        aiCalls += 1;
        if (mode === 'faculty-notice') {
          return {
            reply: 'Drafted notice update.',
            summary: 'Add Lab Notice',
            ops: [
              {
                op: 'add',
                collection: 'notices',
                id: `not-btn-${aiCalls}`,
                fields: { ...sampleNotice, id: `not-btn-${aiCalls}`, title: 'Lab Schedule Updated' }
              }
            ]
          };
        }
        return {
          reply: 'Drafted faculty office change.',
          summary: 'Update faculty office',
          ops: [
            {
              op: 'update',
              collection: 'faculty',
              id: baseContent.faculty[0].id,
              fields: { office: 'Academic Block B, Room 202' }
            }
          ]
        };
      }
    }
  });

  await withServer(app, async (baseUrl) => {
    // 1. FacultyA drafts a faculty-level notice -> receives Approve/Reject buttons.
    await postSignedWebhook(
      baseUrl,
      makeTextWebhook({ from: '919876543211', id: 'wamid.flow-1', body: 'Post lab notice' })
    );
    await app.drain();

    assert.equal(waMock.sentButtons.length, 1);
    const propId = waMock.sentButtons[0].proposalId;
    assert.equal(waMock.sentButtons[0].to, '919876543211');

    // 2. FacultyB cannot approve FacultyA's proposal via button spoof.
    await postSignedWebhook(
      baseUrl,
      makeInteractiveWebhook({
        from: '919876543212',
        id: 'wamid.flow-2',
        buttonId: `approve:${propId}`
      })
    );
    await app.drain();

    assert.equal((await app.pipeline.getPublishedContent()).version, 0);
    assert.match(waMock.sentTexts.at(-1).body, /permission/i);

    // 3. FacultyA clicks Approve -> published without calling AI.
    const callsBeforeApprove = aiCalls;
    await postSignedWebhook(
      baseUrl,
      makeInteractiveWebhook({
        from: '919876543211',
        id: 'wamid.flow-3',
        buttonId: `approve:${propId}`
      })
    );
    await app.drain();

    assert.equal(aiCalls, callsBeforeApprove);
    const published = await app.pipeline.getPublishedContent();
    assert.equal(published.version, 1);
    assert.match(waMock.sentTexts.at(-1).body, /Published/i);

    // 4. FacultyB drafts a notice and clicks Reject -> rejected without publishing.
    await postSignedWebhook(
      baseUrl,
      makeTextWebhook({ from: '919876543212', id: 'wamid.flow-4', body: 'Draft notice B' })
    );
    await app.drain();
    const propBId = waMock.sentButtons[1].proposalId;

    await postSignedWebhook(
      baseUrl,
      makeInteractiveWebhook({
        from: '919876543212',
        id: 'wamid.flow-5',
        buttonId: `reject:${propBId}`,
        title: 'Reject'
      })
    );
    await app.drain();

    const proposalsAfterReject = await store.getProposals();
    const rejectedProp = proposalsAfterReject.find((p) => p.id === propBId);
    assert.equal(rejectedProp.status, 'rejected');
    assert.equal((await app.pipeline.getPublishedContent()).version, 1);

    // 5. HOD-only proposal by facultyA -> no Approve/Reject buttons, tells sender it waits in web queue.
    mode = 'hod-only';
    const buttonsBeforeHod = waMock.sentButtons.length;
    await postSignedWebhook(
      baseUrl,
      makeTextWebhook({ from: '919876543211', id: 'wamid.flow-6', body: 'Move HOD office' })
    );
    await app.drain();

    assert.equal(waMock.sentButtons.length, buttonsBeforeHod);
    const lastText = waMock.sentTexts.at(-1);
    assert.equal(lastText.to, '919876543211');
    assert.match(lastText.body, /HOD approval/i);
    assert.match(lastText.body, /web queue/i);
  });
});

test('createWhatsAppClient handles Cloud API calls, media downloads, SSRF checks, and end-to-end PDF attachments', async () => {
  const pdfBytes = Buffer.from('%PDF-1.4\n%whatsapp-test\n');
  const fetchLog = [];

  const mockFetch = async (url, init = {}) => {
    fetchLog.push({ url, method: init.method, headers: init.headers, body: init.body });
    if (url === 'https://graph.facebook.com/v21.0/media-pdf-1') {
      return {
        ok: true,
        async json() {
          return {
            id: 'media-pdf-1',
            url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1',
            mime_type: 'application/pdf',
            file_size: pdfBytes.length
          };
        }
      };
    }
    if (url === 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1') {
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/pdf', 'content-length': String(pdfBytes.length) }),
        async arrayBuffer() {
          return pdfBytes;
        }
      };
    }
    if (url === 'https://graph.facebook.com/v21.0/media-ssrf') {
      return {
        ok: true,
        async json() {
          return {
            id: 'media-ssrf',
            url: 'http://127.0.0.1:8787/secret',
            mime_type: 'application/pdf'
          };
        }
      };
    }
    if (url === `https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`) {
      return {
        ok: true,
        async json() {
          return { messages: [{ id: 'wamid.sent.1' }] };
        }
      };
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const client = createWhatsAppClient({
    token: WA_TOKEN,
    phoneNumberId: WA_PHONE_ID,
    fetchImpl: mockFetch
  });

  await assert.rejects(() => client.downloadMedia('media-ssrf'), /HTTPS|disallowed/i);

  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: client,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent: {
      async proposeOps({ attachments }) {
        assert.equal(attachments.length, 1);
        assert.equal(attachments[0].mimeType, 'application/pdf');
        return {
          reply: 'Attached syllabus PDF to course.',
          summary: 'Add syllabus PDF',
          ops: [
            {
              op: 'update',
              collection: 'courses',
              id: sampleCourse.code,
              fields: {
                materials: [
                  ...sampleCourse.materials,
                  {
                    id: 'mat-wa-pdf-1',
                    type: 'Notes',
                    title: 'WhatsApp Uploaded Notes',
                    format: 'PDF',
                    url: attachments[0].url,
                    content: ''
                  }
                ]
              }
            }
          ]
        };
      }
    }
  });

  await withServer(app, async (baseUrl) => {
    const docWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'waba-1',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: { phone_number_id: WA_PHONE_ID },
                messages: [
                  {
                    from: '919876543211',
                    id: 'wamid.pdf-1',
                    timestamp: '1734100020',
                    type: 'document',
                    document: {
                      id: 'media-pdf-1',
                      mime_type: 'application/pdf',
                      filename: 'module1.pdf',
                      caption: 'Attach this PDF to the first course'
                    }
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    const res = await postSignedWebhook(baseUrl, docWebhook);
    assert.equal(res.status, 200);
    await app.drain();

    const proposals = await store.getProposals();
    assert.equal(proposals.length, 1);
    const savedUrl = proposals[0].ops[0].fields.materials.at(-1).url;
    assert.match(savedUrl, /^\/api\/files\/[\w-]+\.pdf$/);

    const fileRes = await fetch(`${baseUrl}${savedUrl}`);
    assert.equal(fileRes.status, 200);
    assert.deepEqual(Buffer.from(await fileRes.arrayBuffer()), pdfBytes);

    const outboundCall = fetchLog.find((c) => c.url.endsWith(`/${WA_PHONE_ID}/messages`));
    assert.ok(outboundCall);
    const outboundBody = JSON.parse(outboundCall.body);
    assert.equal(outboundBody.type, 'interactive');
    assert.equal(outboundBody.interactive.action.buttons[0].reply.id, `approve:${proposals[0].id}`);
    assert.equal(outboundBody.interactive.action.buttons[1].reply.id, `reject:${proposals[0].id}`);
  });
});

test('unsupported WhatsApp message types, unsupported MIME types, and >4 MB media skip AI call', async () => {
  let aiCalls = 0;
  const waMock = createMockWhatsAppClient();
  const oversizedFetch = async (url) => {
    if (url === 'https://graph.facebook.com/v21.0/media-huge') {
      return {
        ok: true,
        async json() {
          return {
            id: 'media-huge',
            url: 'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=huge',
            mime_type: 'application/pdf',
            file_size: 5 * 1024 * 1024
          };
        }
      };
    }
    if (url === `https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`) {
      return {
        ok: true,
        async json() {
          return { messages: [{ id: 'wamid.err.1' }] };
        }
      };
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  // First test unsupported message type & unsupported MIME via mock client.
  const app = await createApp({
    store,
    baseContent,
    distDir,
    whatsappClient: waMock,
    whatsappVerifyToken: VERIFY_TOKEN,
    whatsappAppSecret: APP_SECRET,
    agent: {
      async proposeOps() {
        aiCalls += 1;
        return { reply: 'Should not run', summary: '', ops: [] };
      }
    }
  });

  await withServer(app, async (baseUrl) => {
    await postSignedWebhook(baseUrl, {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  { from: '919876543211', id: 'wamid.audio-1', type: 'audio', audio: { id: 'a1' } },
                  {
                    from: '919876543211',
                    id: 'wamid.zip-1',
                    type: 'document',
                    document: { id: 'z1', mime_type: 'application/zip', filename: 'archive.zip' }
                  }
                ]
              }
            }
          ]
        }
      ]
    });
    await app.drain();

    assert.equal(aiCalls, 0);
    assert.equal(waMock.downloads.length, 0);
    assert.equal(waMock.sentTexts.length, 2);
    assert.match(waMock.sentTexts[0].body, /text update/i);
    assert.match(waMock.sentTexts[1].body, /Unsupported file type/i);
  });

  // Also test >4 MB media rejection via real createWhatsAppClient.
  const realClient = createWhatsAppClient({
    token: WA_TOKEN,
    phoneNumberId: WA_PHONE_ID,
    fetchImpl: oversizedFetch
  });
  await assert.rejects(() => realClient.downloadMedia('media-huge'), /4 MB limit/i);
});
