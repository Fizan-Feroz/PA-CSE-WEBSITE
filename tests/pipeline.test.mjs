import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createFileStore } from '../server/lib/store.mjs';
import { createPipeline, loadBaseContent } from '../server/lib/pipeline.mjs';
import { verifyGoogleIdToken } from '../server/lib/auth.mjs';
import { createGeminiAgent } from '../server/lib/agent.mjs';
import { createApp, createNodeServer } from '../server/index.mjs';

const baseContent = await loadBaseContent();
const sampleNotice = baseContent.notices[0];
const sampleCourse = baseContent.courses[0];

const hodUser = {
  email: 'hod_cs@pace.edu.in',
  phone: '+919876543210',
  name: 'Dr. Sharmila Kumari M.',
  role: 'hod'
};
const facultyA = {
  email: 'alice@pace.edu.in',
  phone: '+919876543211',
  name: 'Prof. Alice',
  role: 'faculty'
};
const facultyB = {
  email: 'bob@pace.edu.in',
  phone: '+919876543212',
  name: 'Prof. Bob',
  role: 'faculty'
};

let tempRoot = '';
let dataDir = '';
let distDir = '';
let store;

beforeEach(async () => {
  const baseTmp = process.env.ORCH_TMP || os.tmpdir();
  await fs.mkdir(baseTmp, { recursive: true });
  tempRoot = await fs.mkdtemp(path.join(baseTmp, 'pace-cse-test-'));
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

test('invalid ops from agent do not create a proposal', async () => {
  const pipeline = createPipeline({
    store,
    baseContent,
    agent: {
      async proposeOps() {
        return {
          reply: 'Here is a bogus draft.',
          summary: 'Bad notice',
          ops: [{ op: 'add', collection: 'bogus', id: 'x-1', fields: { title: 'Nope' } }]
        };
      }
    }
  });

  const res = await pipeline.propose({ user: facultyA, text: 'Add bogus item', source: 'web' });
  assert.equal(res.proposal, null);
  assert.match(res.reply, /failed validation/i);
  assert.deepEqual(await store.getProposals(), []);
});

test('faculty approves own proposal, double approve fails, then undo restores base state', async () => {
  const pipeline = createPipeline({
    store,
    baseContent,
    agent: {
      async proposeOps() {
        return {
          reply: 'Drafted notice update.',
          summary: 'Add IA-2 notice',
          ops: [
            {
              op: 'add',
              collection: 'notices',
              id: 'not-99',
              fields: { ...sampleNotice, id: 'not-99', title: 'IA-2 Exam Schedule' }
            }
          ]
        };
      }
    }
  });

  const drafted = await pipeline.propose({
    user: facultyA,
    text: 'Add IA-2 exam notice',
    source: 'web'
  });
  assert.ok(drafted.proposal);
  assert.equal(drafted.proposal.needsRole, 'faculty');
  assert.equal(drafted.proposal.status, 'pending');

  // Another faculty member cannot approve facultyA's proposal.
  const otherTry = await pipeline.decide({
    user: facultyB,
    action: 'approve',
    id: drafted.proposal.id
  });
  assert.equal(otherTry.ok, false);

  // Concurrent double-approve: exactly one succeeds, one fails.
  const [first, second] = await Promise.all([
    pipeline.decide({ user: facultyA, action: 'approve', id: drafted.proposal.id }),
    pipeline.decide({ user: facultyA, action: 'approve', id: drafted.proposal.id })
  ]);
  const successes = [first, second].filter((r) => r.ok);
  const failures = [first, second].filter((r) => !r.ok);
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  assert.equal(successes[0].version, 1);

  // Sequential double-approve also fails.
  const third = await pipeline.decide({
    user: hodUser,
    action: 'approve',
    id: drafted.proposal.id
  });
  assert.equal(third.ok, false);

  // Only touched collection ('notices') is in published collections.
  const published = await pipeline.getPublishedContent();
  assert.equal(published.version, 1);
  assert.deepEqual(Object.keys(published.collections), ['notices']);
  assert.equal(published.collections.notices.at(-1).id, 'not-99');

  // Another faculty cannot undo facultyA's version.
  const badUndo = await pipeline.decide({ user: facultyB, action: 'undo' });
  assert.equal(badUndo.ok, false);

  // FacultyA can undo their own non-HOD version.
  const undone = await pipeline.decide({ user: facultyA, action: 'undo' });
  assert.equal(undone.ok, true);
  assert.equal(undone.version, 0);

  const afterUndo = await pipeline.getPublishedContent();
  assert.equal(afterUndo.version, 0);
  assert.deepEqual(afterUndo.collections, {});
});

test('faculty cannot approve or undo hod-only proposal, and stale proposals are rejected', async () => {
  let mode = 'hod';
  const pipeline = createPipeline({
    store,
    baseContent,
    agent: {
      async proposeOps() {
        if (mode === 'hod') {
          return {
            reply: 'Drafted faculty office edit.',
            summary: 'Update faculty office',
            ops: [
              {
                op: 'update',
                collection: 'faculty',
                id: baseContent.faculty[0].id,
                fields: { office: 'Academic Block A, Room 101' }
              }
            ]
          };
        }
        return {
          reply: 'Drafted notice edit.',
          summary: 'Update not-1 title',
          ops: [
            {
              op: 'update',
              collection: 'notices',
              id: sampleNotice.id,
              fields: { title: mode === 'edit-1' ? 'Title v1' : 'Title v2' }
            }
          ]
        };
      }
    }
  });

  // HOD-only proposal drafted by facultyA.
  const hodDraft = await pipeline.propose({ user: facultyA, text: 'Move HOD office', source: 'web' });
  assert.equal(hodDraft.proposal.needsRole, 'hod');

  // FacultyA cannot approve their own HOD-only proposal.
  const facultyApprove = await pipeline.decide({
    user: facultyA,
    action: 'approve',
    id: hodDraft.proposal.id
  });
  assert.equal(facultyApprove.ok, false);

  // HOD approves it.
  const hodApprove = await pipeline.decide({
    user: hodUser,
    action: 'approve',
    id: hodDraft.proposal.id
  });
  assert.equal(hodApprove.ok, true);
  assert.equal(hodApprove.version, 1);

  // Author (facultyA) still cannot undo an HOD-only version.
  const facultyUndo = await pipeline.decide({ user: facultyA, action: 'undo' });
  assert.equal(facultyUndo.ok, false);

  // HOD can undo it.
  const hodUndo = await pipeline.decide({ user: hodUser, action: 'undo' });
  assert.equal(hodUndo.ok, true);
  assert.equal(hodUndo.version, 0);

  // Stale proposal check: two proposals modifying same notice.
  mode = 'edit-1';
  const prop1 = await pipeline.propose({ user: facultyA, text: 'Edit 1', source: 'web' });
  mode = 'edit-2';
  const prop2 = await pipeline.propose({ user: facultyB, text: 'Edit 2', source: 'web' });

  const approve1 = await pipeline.decide({ user: facultyA, action: 'approve', id: prop1.proposal.id });
  assert.equal(approve1.ok, true);

  const approve2 = await pipeline.decide({ user: facultyB, action: 'approve', id: prop2.proposal.id });
  assert.equal(approve2.ok, false);
  assert.match(approve2.error, /stale/i);
});

test('listFor scopes pending queue properly between faculty and hod', async () => {
  const pipeline = createPipeline({
    store,
    baseContent,
    agent: {
      async proposeOps({ text }) {
        const id = text.includes('B') ? 'not-202' : 'not-201';
        return {
          reply: 'Drafted.',
          summary: text,
          ops: [{ op: 'add', collection: 'notices', id, fields: { ...sampleNotice, id, title: text } }]
        };
      }
    }
  });

  await pipeline.propose({ user: facultyA, text: 'Notice A', source: 'web' });
  await pipeline.propose({ user: facultyB, text: 'Notice B', source: 'web' });

  const listA = await pipeline.listFor(facultyA);
  assert.equal(listA.pending.length, 1);
  assert.equal(listA.pending[0].summary, 'Notice A');

  const listHod = await pipeline.listFor(hodUser);
  assert.equal(listHod.pending.length, 2);
});

test('verifyGoogleIdToken checks aud, email_verified, and expiry', async () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const mockFetch = (payload, ok = true) => async () => ({
    ok,
    async json() {
      return payload;
    }
  });

  const valid = await verifyGoogleIdToken('tok-ok', {
    clientId: 'client-123',
    fetchImpl: mockFetch({
      aud: 'client-123',
      email: 'Alice@pace.edu.in',
      email_verified: 'true',
      name: 'Prof. Alice',
      exp: String(futureExp)
    })
  });
  assert.deepEqual(valid, { email: 'alice@pace.edu.in', name: 'Prof. Alice' });

  await assert.rejects(
    () =>
      verifyGoogleIdToken('tok-bad-aud', {
        clientId: 'client-123',
        fetchImpl: mockFetch({
          aud: 'other-client',
          email: 'alice@pace.edu.in',
          email_verified: true,
          exp: futureExp
        })
      }),
    /audience mismatch/i
  );

  await assert.rejects(
    () =>
      verifyGoogleIdToken('tok-unverified', {
        clientId: 'client-123',
        fetchImpl: mockFetch({
          aud: 'client-123',
          email: 'alice@pace.edu.in',
          email_verified: false,
          exp: futureExp
        })
      }),
    /not verified/i
  );

  await assert.rejects(
    () =>
      verifyGoogleIdToken('tok-expired', {
        clientId: 'client-123',
        fetchImpl: mockFetch({
          aud: 'client-123',
          email: 'alice@pace.edu.in',
          email_verified: true,
          exp: Math.floor(Date.now() / 1000) - 60
        })
      }),
    /expired/i
  );
});

test('createGeminiAgent calls Gemini REST with responseSchema and parses response', async () => {
  let capturedUrl = '';
  let capturedBody = null;
  const agent = createGeminiAgent({
    apiKey: 'test-key',
    model: 'gemini-2.5-flash',
    fetchImpl: async (url, init) => {
      capturedUrl = url;
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        async json() {
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        reply: 'Prepared notice.',
                        summary: 'New notice',
                        ops: []
                      })
                    }
                  ]
                }
              }
            ]
          };
        }
      };
    }
  });

  const out = await agent.proposeOps({
    text: 'Post holiday notice',
    attachments: [],
    content: baseContent
  });
  assert.match(capturedUrl, /gemini-2\.5-flash:generateContent$/);
  assert.equal(capturedBody.generationConfig.responseMimeType, 'application/json');
  assert.ok(capturedBody.generationConfig.responseSchema.properties.ops);
  assert.deepEqual(out, { reply: 'Prepared notice.', summary: 'New notice', ops: [] });
});

test('HTTP server handles auth, attachment limits, file serving with nosniff, and blocks traversal', async () => {
  const tokenMap = new Map([
    ['token-alice', { email: facultyA.email, name: facultyA.name }],
    ['token-outsider', { email: 'outsider@example.com', name: 'Outsider' }]
  ]);

  const app = await createApp({
    store,
    baseContent,
    distDir,
    googleClientId: 'test-client',
    verifyToken: async (token) => {
      const user = tokenMap.get(token);
      if (!user) throw new Error('Bad token');
      return user;
    },
    agent: {
      async proposeOps({ attachments }) {
        const pdfUrl = attachments[0]?.url || '';
        return {
          reply: 'Added PDF material to course.',
          summary: 'Add PDF notes',
          ops: [
            {
              op: 'update',
              collection: 'courses',
              id: sampleCourse.code,
              fields: {
                materials: [
                  ...sampleCourse.materials,
                  {
                    id: 'mat-uploaded-1',
                    type: 'Notes',
                    title: 'Uploaded Module Notes',
                    format: 'PDF',
                    url: pdfUrl,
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

  const port = Number(process.env.ORCH_PORT_BASE) || 20125;
  const server = createNodeServer(app, { port });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

  try {
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Unauthenticated /api/proposals -> 401
    const noAuth = await fetch(`${baseUrl}/api/proposals`);
    assert.equal(noAuth.status, 401);

    // 2. Non-allowlisted Google account -> 403
    const outsiderRes = await fetch(`${baseUrl}/api/proposals`, {
      headers: { Authorization: 'Bearer token-outsider' }
    });
    assert.equal(outsiderRes.status, 403);

    // 3. Oversized attachment (>4 MB) -> 400
    const oversizedBase64 = Buffer.alloc(4 * 1024 * 1024 + 32, 65).toString('base64');
    const bigRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text: 'Attach big PDF',
        attachments: [{ name: 'big.pdf', mimeType: 'application/pdf', data: oversizedBase64 }]
      })
    });
    assert.equal(bigRes.status, 400);

    // 4. Unsupported MIME type (SVG) -> 400
    const svgRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text: 'Attach SVG',
        attachments: [
          {
            name: 'evil.svg',
            mimeType: 'image/svg+xml',
            data: Buffer.from('<svg></svg>').toString('base64')
          }
        ]
      })
    });
    assert.equal(svgRes.status, 400);

    // 5. Valid PDF upload -> proposal created & file served publicly with nosniff
    const pdfBytes = Buffer.from('%PDF-1.4\n%test\n');
    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-alice',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text: 'Attach these module notes to the first course',
        attachments: [
          {
            name: 'notes.pdf',
            mimeType: 'application/pdf',
            data: pdfBytes.toString('base64')
          }
        ]
      })
    });
    assert.equal(chatRes.status, 200);
    const chatJson = await chatRes.json();
    assert.ok(chatJson.proposal);
    assert.equal(chatJson.proposal.needsRole, 'faculty');

    const uploadedUrl = chatJson.proposal.ops[0].fields.materials.at(-1).url;
    assert.match(uploadedUrl, /^\/api\/files\/[\w-]+\.pdf$/);

    const fileRes = await fetch(`${baseUrl}${uploadedUrl}`);
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(fileRes.headers.get('content-type'), 'application/pdf');
    assert.deepEqual(Buffer.from(await fileRes.arrayBuffer()), pdfBytes);

    // 6. Path traversal attempts on /api/files and static handler are blocked
    for (const badPath of [
      '/api/files/..%2Fallowlist.json',
      '/api/files/notes.pdf.meta.json',
      '/../data/allowlist.json',
      '/.env',
      '/assets/missing.js'
    ]) {
      const res = await fetch(`${baseUrl}${badPath}`);
      assert.ok(res.status >= 400 && res.status < 500, `Expected 4xx for ${badPath}, got ${res.status}`);
    }

    // 7. SPA fallback serves index.html on /faculty
    const spaRes = await fetch(`${baseUrl}/faculty`);
    assert.equal(spaRes.status, 200);
    assert.match(await spaRes.text(), /SPA/);
    assert.equal(spaRes.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
