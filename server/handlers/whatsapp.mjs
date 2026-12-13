import { isPlainObject } from '../lib/ops.mjs';
import {
  createWhatsAppProcessor,
  verifyVerifyToken,
  verifyWebhookSignature
} from '../lib/whatsapp.mjs';
import {
  errorResponse,
  handleHandlerError,
  jsonResponse,
  SECURITY_HEADERS
} from './http.mjs';

export const WHATSAPP_MAX_BODY_BYTES = 1024 * 1024;

export function createWhatsAppHandler({
  store,
  pipeline,
  whatsapp,
  verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || '',
  appSecret = process.env.WHATSAPP_APP_SECRET || '',
  maxBodyBytes = WHATSAPP_MAX_BODY_BYTES,
  now
} = {}) {
  const processWebhookPayload = createWhatsAppProcessor({
    store,
    pipeline,
    whatsapp,
    now
  });

  const pendingTasks = new Set();

  function scheduleProcessing(payload) {
    const task = new Promise((resolve) => {
      setImmediate(() => {
        Promise.resolve()
          .then(() => processWebhookPayload(payload))
          .catch((err) => {
            console.error('[whatsapp] webhook processing error:', err?.message || err);
          })
          .finally(resolve);
      });
    });
    pendingTasks.add(task);
    task.finally(() => pendingTasks.delete(task));
  }

  async function handleWhatsApp(request) {
    if (request.method === 'GET') {
      const expectedToken = String(verifyToken || '').trim();
      if (!expectedToken) {
        return errorResponse(500, 'WhatsApp verify token is not configured on the server.');
      }

      const url = new URL(request.url);
      const mode = url.searchParams.get('hub.mode') || '';
      const token = url.searchParams.get('hub.verify_token') || '';
      const challenge = url.searchParams.get('hub.challenge');

      if (mode !== 'subscribe' || !verifyVerifyToken(token, expectedToken)) {
        return errorResponse(403, 'Webhook verification failed.');
      }
      if (typeof challenge !== 'string' || challenge.length === 0) {
        return errorResponse(400, 'Missing hub.challenge.');
      }

      return new Response(challenge, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          ...SECURITY_HEADERS
        }
      });
    }

    if (request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const secret = String(appSecret || '');
      if (!secret) {
        return errorResponse(500, 'WhatsApp webhook app secret is not configured on the server.');
      }

      let rawBody;
      try {
        rawBody = Buffer.from(await request.arrayBuffer());
      } catch {
        return errorResponse(400, 'Could not read request body.');
      }

      if (rawBody.length > maxBodyBytes) {
        return errorResponse(413, 'Request body exceeds size limit.');
      }
      if (rawBody.length === 0) {
        return errorResponse(400, 'Request body is required.');
      }

      const signature = request.headers.get('x-hub-signature-256');
      if (!verifyWebhookSignature(rawBody, signature, secret)) {
        return errorResponse(401, 'Invalid webhook signature.');
      }

      let payload;
      try {
        payload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        return errorResponse(400, 'Request body must be valid JSON.');
      }

      if (!isPlainObject(payload)) {
        return errorResponse(400, 'Request body must be a JSON object.');
      }

      scheduleProcessing(payload);
      return jsonResponse({ ok: true }, 200);
    } catch (err) {
      return handleHandlerError(err);
    }
  }

  handleWhatsApp.drain = async function drain() {
    while (pendingTasks.size > 0) {
      await Promise.all([...pendingTasks]);
    }
  };

  return handleWhatsApp;
}
