import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFileStore } from './lib/store.mjs';
import { createAuthenticator, createStudentAuthenticator } from './lib/auth.mjs';
import { createStudentStore } from './lib/students.mjs';
import { createAssignmentsHandler } from './handlers/assignments.mjs';
import { createStudentsHandler } from './handlers/students.mjs';
import { createStudentPortalHandler } from './handlers/studentPortal.mjs';
import { createActivityLog } from './lib/activity.mjs';
import { createGeminiAgent } from './lib/agent.mjs';
import { createPipeline, loadBaseContent, overlayPublishedContent } from './lib/pipeline.mjs';
import { createWhatsAppClient } from './lib/whatsapp.mjs';
import { createContentHandler } from './handlers/content.mjs';
import { createChatHandler, CHAT_MAX_BODY_BYTES } from './handlers/chat.mjs';
import { createFacultyLoginHandler } from './handlers/facultyLogin.mjs';
import { createMeHandler } from './handlers/me.mjs';
import { createAccountsHandler } from './handlers/accounts.mjs';
import { createLogsHandler } from './handlers/logs.mjs';
import { createStudentChatHandler } from './handlers/studentChat.mjs';
import { createProposalsHandler } from './handlers/proposals.mjs';
import { createSubmitHandler } from './handlers/submit.mjs';
import { createUploadsHandler, UPLOADS_MAX_BODY_BYTES } from './handlers/uploads.mjs';
import { cleanupUnusedUploads } from './lib/uploads.mjs';
import { createDecideHandler, DECIDE_MAX_BODY_BYTES } from './handlers/decide.mjs';
import { createFilesHandler } from './handlers/files.mjs';
import { createWhatsAppHandler, WHATSAPP_MAX_BODY_BYTES } from './handlers/whatsapp.mjs';
import { createStaticHandler } from './handlers/static.mjs';
import { createVersionHandler } from './handlers/version.mjs';
import { createContentReviewHandler } from './handlers/contentReview.mjs';
import { createFeedbackHandler } from './handlers/feedback.mjs';
import { createRegistrationsHandler } from './handlers/registrations.mjs';
import { createAlumniSignupHandler } from './handlers/alumniSignup.mjs';
import { errorResponse, SECURITY_HEADERS } from './handlers/http.mjs';
import { checkRoute, createViewerResolver, findRoute } from './lib/routePolicy.mjs';

const DEFAULT_PORT = 8787;
const DEFAULT_API_BODY_BYTES = 1024 * 1024;
const DEFAULT_GALLERY_LIMIT_MB = 1024;
// One person's share of the gallery when GALLERY_USER_LIMIT_MB is not set.
const DEFAULT_GALLERY_USER_SHARE = 0.2;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch (err) {
      console.warn('[server] could not load .env:', err.message);
    }
  }
}

function getBodyLimit(pathname) {
  if (pathname === '/api/chat') return CHAT_MAX_BODY_BYTES;
  if (pathname === '/api/decide') return DECIDE_MAX_BODY_BYTES;
  if (pathname === '/api/whatsapp') return WHATSAPP_MAX_BODY_BYTES;
  if (pathname === '/api/uploads') return UPLOADS_MAX_BODY_BYTES;
  return DEFAULT_API_BODY_BYTES;
}

function readNodeRequestBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader !== undefined) {
      const declared = Number(contentLengthHeader);
      if (!Number.isFinite(declared) || declared < 0 || declared > maxBytes) {
        const err = new Error('Request body exceeds size limit.');
        err.status = 413;
        req.destroy();
        reject(err);
        return;
      }
    }

    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Request body exceeds size limit.');
        err.status = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function sendWebResponse(res, webRes, method) {
  const headers = {};
  webRes.headers.forEach((value, key) => {
    headers[key] = value;
  });

  if (method === 'HEAD') {
    res.writeHead(webRes.status, headers);
    res.end();
    return;
  }

  const body = Buffer.from(await webRes.arrayBuffer());
  res.writeHead(webRes.status, headers);
  res.end(body);
}

export async function createApp({
  dataDir = process.env.DATA_DIR || path.join(ROOT_DIR, 'data'),
  distDir = process.env.DIST_DIR || path.join(ROOT_DIR, 'dist'),
  contentDir,
  store: customStore,
  agent: customAgent,
  activity: customActivity,
  students: customStudents,
  // Limits faculty course changes to their assigned courses. The server entrypoint turns it on.
  enforceCourseAssignments = false,
  galleryLimitMb = process.env.GALLERY_LIMIT_MB,
  galleryUserLimitMb = process.env.GALLERY_USER_LIMIT_MB,
  baseContent: customBaseContent,
  verifyToken,
  now = () => Date.now(),
  geminiApiKey = process.env.GEMINI_API_KEY || '',
  geminiModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash',
  pcSharedSecret,
  studentEnv = process.env,
  studentFetch = fetch,
  whatsappToken = process.env.WHATSAPP_TOKEN || '',
  whatsappPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  whatsappAppSecret = process.env.WHATSAPP_APP_SECRET || '',
  whatsappVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN || '',
  whatsappClient,
  whatsappFetch = fetch,
  extraHandlers = {}
} = {}) {
  const store = customStore || createFileStore(dataDir);
  const baseContent = customBaseContent || (await loadBaseContent(contentDir));
  const activity = customActivity || createActivityLog({ dataDir: store.dataDir, now });
  const agent =
    customAgent ||
    createGeminiAgent({
      apiKey: geminiApiKey,
      model: geminiModel
    });

  const students = customStudents || createStudentStore({ dataDir: store.dataDir, now });
  const pipeline = createPipeline({
    store,
    agent,
    baseContent,
    activity,
    assignedCourses: enforceCourseAssignments ? students.assignedCourses : null
  });
  const auth = createAuthenticator({
    findUser: pipeline.findUser,
    verifyToken,
    now
  });

  const whatsapp =
    whatsappClient ||
    createWhatsAppClient({
      token: whatsappToken,
      phoneNumberId: whatsappPhoneNumberId,
      fetchImpl: whatsappFetch
    });

  const getFacultyDirectory = async () => {
    const published = await pipeline.getPublishedContent();
    return overlayPublishedContent(baseContent, published.collections).faculty;
  };

  const studentAuth = createStudentAuthenticator({ findStudent: students.getStudent, now });
  const resolveViewer = createViewerResolver({ auth, studentAuth });
  const handleContent = createContentHandler({ pipeline, resolveViewer, now });
  const handleFacultyLogin = createFacultyLoginHandler({
    findUser: pipeline.findUser,
    activity,
    now
  });
  const { handleMe, handlePasswordChange: handleMePassword } = createMeHandler({
    auth,
    store,
    activity,
    now
  });
  const { handleAccounts, handleAccountsReset } = createAccountsHandler({
    auth,
    store,
    activity,
    getFacultyDirectory,
    now
  });
  const handleLogs = createLogsHandler({ auth, activity, isOwnStudent: students.isOwnStudent });
  const { handleAssignments, handleClassTeachers } = createAssignmentsHandler({
    auth,
    store,
    students,
    activity
  });
  const studentPortal = createStudentPortalHandler({
    auth: studentAuth,
    students,
    activity,
    now
  });
  const { handleStudents, handleStudentsImport, handleStudentsReset } = createStudentsHandler({
    auth,
    students,
    activity,
    onReset: studentPortal.clearLockout
  });
  const studentRoutes = {
    '/api/assignments': handleAssignments,
    '/api/class-teachers': handleClassTeachers,
    '/api/students': handleStudents,
    '/api/students/import': handleStudentsImport,
    '/api/students/reset': handleStudentsReset,
    '/api/student-login': studentPortal.handleLogin,
    '/api/student/me': studentPortal.handleMe,
    '/api/student/me/password': studentPortal.handlePassword,
    '/api/student/logs': studentPortal.handleLogs,
    '/api/student/events': studentPortal.handleEvents
  };
  const handleChat = createChatHandler({ auth, pipeline });
  const handleStudentChat = createStudentChatHandler({
    apiKey: geminiApiKey,
    model: studentEnv.GEMINI_MODEL || undefined,
    secret: pcSharedSecret,
    env: studentEnv,
    fetchImpl: studentFetch
  });
  const handleProposals = createProposalsHandler({ auth, pipeline });
  const handleDecide = createDecideHandler({ auth, pipeline });
  const handleSubmit = createSubmitHandler({ auth, pipeline });
  const handleFiles = createFilesHandler({ store });
  const limitMb = Number(galleryLimitMb) > 0 ? Number(galleryLimitMb) : DEFAULT_GALLERY_LIMIT_MB;
  const userLimitMb = Math.min(
    Number(galleryUserLimitMb) > 0 ? Number(galleryUserLimitMb) : limitMb * DEFAULT_GALLERY_USER_SHARE,
    limitMb
  );
  const handleUploads = createUploadsHandler({
    auth,
    store,
    activity,
    limitBytes: limitMb * 1024 * 1024,
    userLimitBytes: userLimitMb * 1024 * 1024,
    now
  });
  const handleWhatsApp = createWhatsAppHandler({
    store,
    pipeline,
    whatsapp,
    verifyToken: whatsappVerifyToken,
    appSecret: whatsappAppSecret
  });
  // NBA records and portal extras. Each handler owns its own data file under DATA_DIR.
  const extraDeps = { auth, studentAuth, store, students, activity, pipeline, baseContent, now, rootDir: ROOT_DIR };
  const handleVersion = createVersionHandler(extraDeps);
  const handleContentReview = createContentReviewHandler(extraDeps);
  const handleFeedback = createFeedbackHandler(extraDeps);
  const handleRegistrations = createRegistrationsHandler(extraDeps);
  const handleAlumniSignup = createAlumniSignupHandler(extraDeps);
  const prefixRoutes = [
    ['/api/version', handleVersion],
    ['/api/content-review', handleContentReview],
    ['/api/feedback', handleFeedback],
    ['/api/registrations', handleRegistrations],
    ['/api/alumni-signup', handleAlumniSignup]
  ];
  const handleStatic = createStaticHandler({ distDir, dataDir: store.dataDir || dataDir });

  async function handleRequest(request) {
    const url = new URL(request.url);
    const { pathname } = url;
    let viewer = null;

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      // A path the caller added through extraHandlers is theirs to protect, unless the table lists it.
      const listed = findRoute(pathname, request.method).known;
      if (listed || !Object.hasOwn(extraHandlers, pathname)) {
        const verdict = await checkRoute({ pathname, method: request.method, resolveViewer, request });
        if (verdict.status) {
          const refusal = errorResponse(verdict.status, verdict.message, verdict.code);
          if (verdict.allow) refusal.headers.set('Allow', verdict.allow);
          return refusal;
        }
        viewer = verdict.viewer;
      }
    }

    if (Object.hasOwn(studentRoutes, pathname)) {
      return studentRoutes[pathname](request);
    }
    if (pathname === '/api/content') {
      return handleContent(request, viewer);
    }
    if (pathname === '/api/faculty-login') {
      return handleFacultyLogin(request);
    }
    if (pathname === '/api/me') {
      return handleMe(request);
    }
    if (pathname === '/api/me/password') {
      return handleMePassword(request);
    }
    if (pathname === '/api/accounts') {
      return handleAccounts(request);
    }
    if (pathname === '/api/accounts/reset') {
      return handleAccountsReset(request);
    }
    if (pathname === '/api/logs') {
      return handleLogs(request);
    }
    if (pathname === '/api/chat') {
      return handleChat(request);
    }
    if (pathname === '/api/student-chat') {
      return handleStudentChat(request);
    }
    if (pathname === '/api/proposals') {
      return handleProposals(request);
    }
    if (pathname === '/api/submit') {
      return handleSubmit(request);
    }
    if (pathname === '/api/uploads') {
      return handleUploads(request);
    }
    if (pathname === '/api/decide') {
      return handleDecide(request);
    }
    if (pathname === '/api/whatsapp') {
      if (Object.hasOwn(extraHandlers, pathname)) {
        return extraHandlers[pathname](request, { store, pipeline, auth, whatsapp });
      }
      return handleWhatsApp(request);
    }
    if (pathname.startsWith('/api/files/')) {
      return handleFiles(request);
    }
    for (const [prefix, handler] of prefixRoutes) {
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return handler(request);
    }
    if (Object.hasOwn(extraHandlers, pathname)) {
      return extraHandlers[pathname](request, { store, pipeline, auth });
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return errorResponse(404, 'API endpoint not found.');
    }

    return handleStatic(request);
  }

  return {
    store,
    pipeline,
    auth,
    activity,
    whatsapp,
    drain: handleWhatsApp.drain,
    students,
    cleanupUploads: () => cleanupUnusedUploads({ store, baseContent, now }),
    close: () => {
      activity?.close?.();
      students.close?.();
      for (const [, handler] of prefixRoutes) handler.close?.();
    },
    handleRequest
  };
}

export function createNodeServer(app, { port = Number(process.env.PORT) || DEFAULT_PORT } = {}) {
  const server = http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const host = req.headers.host || `127.0.0.1:${port}`;
    try {
      // The client controls Host and the path; parsing must not escape this try.
      const targetUrl = new URL(`http://${host}${req.url || '/'}`);

      const headers = new Headers();
      for (const [key, val] of Object.entries(req.headers)) {
        if (Array.isArray(val)) {
          val.forEach((v) => headers.append(key, v));
        } else if (val !== undefined) {
          headers.set(key, val);
        }
      }

      let body;
      if (method !== 'GET' && method !== 'HEAD') {
        body = await readNodeRequestBody(req, getBodyLimit(targetUrl.pathname));
      }

      const request = new Request(targetUrl, {
        method,
        headers,
        body
      });

      const response = await app.handleRequest(request);
      await sendWebResponse(res, response, method);
    } catch (err) {
      if (err?.status === 413) {
        const payload = JSON.stringify({ error: err.message });
        res.writeHead(413, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS
        });
        res.end(payload);
        return;
      }

      console.error('[server] request error:', err?.message || err);
      if (!res.headersSent) {
        const payload = JSON.stringify({ error: 'Internal server error.' });
        res.writeHead(500, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS
        });
        res.end(payload);
      } else {
        res.end();
      }
    }
  });

  server.requestTimeout = 60000;
  return server;
}

export function getListenConfig(env = process.env) {
  const port = Number(env.PORT) || DEFAULT_PORT;
  const host = String(env.HOST || '').trim();
  return host ? { port, host } : { port };
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  loadLocalEnv();
  const listenConfig = getListenConfig(process.env);
  const app = await createApp({ enforceCourseAssignments: true });
  const server = createNodeServer(app, { port: listenConfig.port });

  const onListening = () => {
    const displayHost = listenConfig.host || 'localhost';
    console.log(
      `[pa-cse-server] listening on http://${displayHost}:${listenConfig.port} (DATA_DIR=${app.store.dataDir})`
    );
  };

  if (listenConfig.host) {
    server.listen(listenConfig.port, listenConfig.host, onListening);
  } else {
    server.listen(listenConfig.port, onListening);
  }

  const cleanup = () =>
    app.cleanupUploads().catch((err) => console.error('[uploads] cleanup failed:', err?.message || err));
  cleanup();
  setInterval(cleanup, CLEANUP_INTERVAL_MS).unref();

  const shutdown = () => {
    server.close(async () => {
      await app.drain();
      app.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
