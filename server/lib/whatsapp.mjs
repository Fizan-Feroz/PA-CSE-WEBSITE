import crypto from 'node:crypto';
import { canSignIn, isActive } from '../../shared/permissions.js';
import { canApprove, isPlainObject } from './ops.mjs';
import { ALLOWED_MIME_EXT, MAX_ATTACHMENT_BYTES, PipelineError } from './pipeline.mjs';

const DEFAULT_GRAPH_API_VERSION = 'v21.0';
const GRAPH_API_BASE_URL = 'https://graph.facebook.com';
const DEDUPE_STORE_FILE = 'whatsapp-dedupe.json';
const DEDUPE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEDUPE_MAX_ENTRIES = 10000;
const MAX_WHATSAPP_TEXT_CHARS = 4096;
const MAX_INTERACTIVE_BODY_CHARS = 1024;
const MAX_BUTTON_TITLE_CHARS = 20;

export const UNKNOWN_SENDER_REPLY =
  'Sorry, this phone number is not registered on the PACE CSE faculty allowlist. Please contact the HOD for access.';

export const DISABLED_SENDER_REPLY =
  'Sorry, this account has been disabled. Please contact the HOD for access.';

export const UNSUPPORTED_MEDIA_REPLY =
  'Unsupported file type. Please send a PDF or an image (PNG, JPG, WebP, HEIC, HEIF).';

export const UNSUPPORTED_MESSAGE_REPLY =
  'Please send a text update, an image/PDF circular, or tap Approve/Reject on an active proposal.';

function truncateText(value, maxChars) {
  const str = String(value || '').trim();
  if (str.length <= maxChars) return str;
  if (maxChars <= 3) return str.slice(0, maxChars);
  return `${str.slice(0, maxChars - 3)}...`;
}

export function normalizeMediaMime(rawMime) {
  if (typeof rawMime !== 'string') return '';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  return base === 'image/jpg' ? 'image/jpeg' : base;
}

export function isAllowedWhatsAppMime(rawMime) {
  const mime = normalizeMediaMime(rawMime);
  return Boolean(mime && Object.hasOwn(ALLOWED_MIME_EXT, mime));
}

export function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (typeof appSecret !== 'string' || !appSecret) return false;
  if (typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const hex = signatureHeader.slice('sha256='.length).trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) {
    return false;
  }

  let bodyBuf;
  if (Buffer.isBuffer(rawBody)) {
    bodyBuf = rawBody;
  } else if (rawBody instanceof Uint8Array) {
    bodyBuf = Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
  } else if (typeof rawBody === 'string') {
    bodyBuf = Buffer.from(rawBody, 'utf8');
  } else {
    return false;
  }

  const actual = Buffer.from(hex, 'hex');
  const expected = crypto.createHmac('sha256', appSecret).update(bodyBuf).digest();
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function verifyVerifyToken(providedToken, expectedToken) {
  if (typeof providedToken !== 'string' || typeof expectedToken !== 'string') return false;
  if (!providedToken || !expectedToken) return false;
  const providedDigest = crypto.createHash('sha256').update(providedToken, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(expectedToken, 'utf8').digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function parseButtonAction(rawId) {
  if (typeof rawId !== 'string') return null;
  const trimmed = rawId.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(approve|reject):([^\s]+)$/);
  if (!match) {
    return { action: null, proposalId: null, rawId: trimmed };
  }
  return {
    action: match[1],
    proposalId: match[2],
    rawId: trimmed
  };
}

export function extractWebhookMessages(payload) {
  if (!isPlainObject(payload)) return [];
  if (payload.object !== undefined && payload.object !== 'whatsapp_business_account') {
    return [];
  }
  if (!Array.isArray(payload.entry)) return [];

  const events = [];

  for (const entry of payload.entry) {
    if (!isPlainObject(entry) || !Array.isArray(entry.changes)) continue;

    for (const change of entry.changes) {
      if (!isPlainObject(change)) continue;
      if (change.field !== undefined && change.field !== 'messages') continue;

      const value = change.value;
      if (!isPlainObject(value) || !Array.isArray(value.messages)) continue;

      const phoneNumberId =
        typeof value.metadata?.phone_number_id === 'string' ? value.metadata.phone_number_id : '';

      for (const msg of value.messages) {
        if (!isPlainObject(msg)) continue;
        const id = typeof msg.id === 'string' ? msg.id.trim() : '';
        const from = typeof msg.from === 'string' ? msg.from.trim() : '';
        const type = typeof msg.type === 'string' ? msg.type.trim() : '';
        if (!id || !from || !type) continue;

        let text = '';
        let media = null;
        let buttonAction = null;

        if (type === 'text') {
          text = typeof msg.text?.body === 'string' ? msg.text.body : '';
        } else if (type === 'image' && isPlainObject(msg.image)) {
          const mediaId = typeof msg.image.id === 'string' ? msg.image.id.trim() : '';
          if (mediaId) {
            media = {
              id: mediaId,
              mimeType: normalizeMediaMime(msg.image.mime_type),
              filename: `whatsapp-image-${mediaId}`
            };
          }
          text = typeof msg.image.caption === 'string' ? msg.image.caption : '';
        } else if (type === 'document' && isPlainObject(msg.document)) {
          const mediaId = typeof msg.document.id === 'string' ? msg.document.id.trim() : '';
          if (mediaId) {
            media = {
              id: mediaId,
              mimeType: normalizeMediaMime(msg.document.mime_type),
              filename:
                typeof msg.document.filename === 'string' && msg.document.filename.trim()
                  ? msg.document.filename.trim()
                  : `whatsapp-doc-${mediaId}`
            };
          }
          text = typeof msg.document.caption === 'string' ? msg.document.caption : '';
        } else if (type === 'interactive' && isPlainObject(msg.interactive)) {
          if (
            msg.interactive.type === 'button_reply' &&
            isPlainObject(msg.interactive.button_reply)
          ) {
            buttonAction = parseButtonAction(msg.interactive.button_reply.id);
          }
        } else if (type === 'button' && isPlainObject(msg.button)) {
          buttonAction = parseButtonAction(msg.button.payload);
        }

        events.push({
          id,
          from,
          type,
          text,
          media,
          buttonAction,
          phoneNumberId
        });
      }
    }
  }

  return events;
}

function assertSafeMediaUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('WhatsApp media URL is invalid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('WhatsApp media URL must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('WhatsApp media URL points to a disallowed host.');
  }
  return parsed.toString();
}

async function readBoundedBuffer(response, maxBytes) {
  const contentLength = response.headers?.get?.('content-length');
  if (contentLength !== null && contentLength !== undefined) {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new PipelineError(400, 'Attachment exceeds the 4 MB limit.');
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new PipelineError(400, 'Attachment exceeds the 4 MB limit.');
        }
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      }
    } finally {
      reader.releaseLock?.();
    }

    return Buffer.concat(chunks);
  }

  const buf = Buffer.from(await response.arrayBuffer());
  if (buf.length > maxBytes) {
    throw new PipelineError(400, 'Attachment exceeds the 4 MB limit.');
  }
  return buf;
}

function resolveAttachmentFilename(rawFilename, mimeType) {
  const ext = ALLOWED_MIME_EXT[mimeType] || 'bin';
  const clean = typeof rawFilename === 'string' ? rawFilename.trim() : '';
  if (!clean) return `attachment.${ext}`;
  const lower = clean.toLowerCase();
  if (lower.endsWith(`.${ext}`) || (ext === 'jpg' && lower.endsWith('.jpeg'))) {
    return clean;
  }
  return `${clean}.${ext}`;
}

export function createWhatsAppClient({
  token = process.env.WHATSAPP_TOKEN || '',
  phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  apiVersion = DEFAULT_GRAPH_API_VERSION,
  fetchImpl = fetch,
  maxMediaBytes = MAX_ATTACHMENT_BYTES
} = {}) {
  const cleanVersion = String(apiVersion || DEFAULT_GRAPH_API_VERSION).replace(/^\/+|\/+$/g, '');

  function getAuthToken() {
    const t = String(token || '').trim();
    if (!t) {
      throw new Error('WHATSAPP_TOKEN is not configured on the server.');
    }
    return t;
  }

  function getPhoneNumberId(overrideId) {
    const candidate = String(overrideId || phoneNumberId || '').trim();
    if (!candidate) {
      throw new Error('WHATSAPP_PHONE_NUMBER_ID is not configured on the server.');
    }
    if (!/^[A-Za-z0-9_-]+$/.test(candidate)) {
      throw new Error('Invalid WhatsApp phone number ID.');
    }
    return candidate;
  }

  async function postMessage(payload, overridePhoneId) {
    const authToken = getAuthToken();
    const activePhoneId = getPhoneNumberId(overridePhoneId);
    const url = `${GRAPH_API_BASE_URL}/${encodeURIComponent(cleanVersion)}/${encodeURIComponent(activePhoneId)}/messages`;

    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`WhatsApp Cloud API send failed (${response.status}): ${errText.slice(0, 200)}`);
    }

    return response.json().catch(() => ({}));
  }

  return {
    async sendText(to, body, options = {}) {
      const recipient = String(to || '').trim();
      if (!recipient) throw new Error('WhatsApp recipient is required.');
      return postMessage(
        {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipient,
          type: 'text',
          text: {
            preview_url: false,
            body: truncateText(body, MAX_WHATSAPP_TEXT_CHARS)
          }
        },
        options.phoneNumberId
      );
    },

    async sendApprovalButtons(
      to,
      bodyText,
      proposalId,
      { approveLabel = 'Approve', rejectLabel = 'Reject', phoneNumberId: overridePhoneId } = {}
    ) {
      const recipient = String(to || '').trim();
      if (!recipient) throw new Error('WhatsApp recipient is required.');
      if (typeof proposalId !== 'string' || !proposalId.trim()) {
        throw new Error('proposalId is required for approval buttons.');
      }

      return postMessage(
        {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipient,
          type: 'interactive',
          interactive: {
            type: 'button',
            body: {
              text: truncateText(bodyText, MAX_INTERACTIVE_BODY_CHARS)
            },
            action: {
              buttons: [
                {
                  type: 'reply',
                  reply: {
                    id: `approve:${proposalId}`,
                    title: truncateText(approveLabel, MAX_BUTTON_TITLE_CHARS)
                  }
                },
                {
                  type: 'reply',
                  reply: {
                    id: `reject:${proposalId}`,
                    title: truncateText(rejectLabel, MAX_BUTTON_TITLE_CHARS)
                  }
                }
              ]
            }
          }
        },
        overridePhoneId
      );
    },

    async downloadMedia(mediaId, { fallbackMimeType = '', fallbackFilename = '' } = {}) {
      const cleanId = String(mediaId || '').trim();
      if (!cleanId || !/^[\w-]+$/.test(cleanId)) {
        throw new Error('Invalid WhatsApp media ID.');
      }

      const authToken = getAuthToken();
      const metaUrl = `${GRAPH_API_BASE_URL}/${encodeURIComponent(cleanVersion)}/${encodeURIComponent(cleanId)}`;
      const metaRes = await fetchImpl(metaUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`
        },
        signal: AbortSignal.timeout(15000)
      });

      if (!metaRes.ok) {
        const errText = await metaRes.text().catch(() => '');
        throw new Error(`WhatsApp media lookup failed (${metaRes.status}): ${errText.slice(0, 200)}`);
      }

      const meta = await metaRes.json();
      if (!isPlainObject(meta) || typeof meta.url !== 'string' || !meta.url.trim()) {
        throw new Error('WhatsApp media metadata is missing a download URL.');
      }
      if (meta.file_size !== undefined) {
        const declaredSize = Number(meta.file_size);
        if (Number.isFinite(declaredSize) && declaredSize > maxMediaBytes) {
          throw new PipelineError(400, 'Attachment exceeds the 4 MB limit.');
        }
      }

      const safeUrl = assertSafeMediaUrl(meta.url);
      const binRes = await fetchImpl(safeUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${authToken}`
        },
        signal: AbortSignal.timeout(30000)
      });

      if (!binRes.ok) {
        throw new Error(`WhatsApp media download failed (${binRes.status}).`);
      }

      const candidates = [
        fallbackMimeType,
        meta.mime_type,
        binRes.headers?.get?.('content-type') || ''
      ]
        .map(normalizeMediaMime)
        .filter(Boolean);
      const mimeType =
        candidates.find((m) => m !== 'application/octet-stream') || candidates[0] || '';

      if (!isAllowedWhatsAppMime(mimeType)) {
        throw new PipelineError(400, UNSUPPORTED_MEDIA_REPLY);
      }

      const buffer = await readBoundedBuffer(binRes, maxMediaBytes);
      if (buffer.length === 0) {
        throw new PipelineError(400, 'Downloaded attachment is empty.');
      }

      return {
        name: resolveAttachmentFilename(fallbackFilename, mimeType),
        mimeType,
        data: buffer.toString('base64'),
        size: buffer.length
      };
    }
  };
}

function pruneDedupeMap(map, now) {
  const cutoff = now - DEDUPE_TTL_MS;
  const freshEntries = Object.entries(map).filter(
    ([, ts]) => typeof ts === 'number' && Number.isFinite(ts) && ts >= cutoff
  );
  if (freshEntries.length > DEDUPE_MAX_ENTRIES) {
    freshEntries.sort((a, b) => b[1] - a[1]);
    return Object.fromEntries(freshEntries.slice(0, DEDUPE_MAX_ENTRIES));
  }
  return Object.fromEntries(freshEntries);
}

export async function claimWhatsAppMessageId(store, messageId, now = Date.now()) {
  if (!store || typeof store.transact !== 'function') {
    throw new Error('store with transact() is required for durable deduplication.');
  }
  if (typeof messageId !== 'string' || !messageId.trim()) return false;

  return store.transact(async (tx) => {
    const current = await tx.readJson(DEDUPE_STORE_FILE, {});
    const map = isPlainObject(current) ? { ...current } : {};
    if (Object.hasOwn(map, messageId)) {
      return false;
    }
    map[messageId] = now;
    await tx.writeJson(DEDUPE_STORE_FILE, pruneDedupeMap(map, now));
    return true;
  });
}

export function buildApprovalPrompt(reply, proposal) {
  const safeSummary = truncateText(proposal.summary, 200);
  const footer = `\n\nProposal: ${safeSummary} (${proposal.id})\nTap Approve to publish or Reject to discard.`;
  const maxReplyLen = Math.max(80, MAX_INTERACTIVE_BODY_CHARS - footer.length);
  return `${truncateText(reply, maxReplyLen)}${footer}`;
}

export function buildHodQueueMessage(reply, proposal) {
  return `${reply}\n\nProposal "${proposal.summary}" (${proposal.id}) requires HOD approval and is waiting in the web queue (/faculty).`;
}

async function safeSendText(whatsapp, to, message, phoneNumberId) {
  if (!whatsapp || typeof whatsapp.sendText !== 'function') return;
  try {
    await whatsapp.sendText(to, message, { phoneNumberId });
  } catch (err) {
    console.error('[whatsapp] failed to send text reply:', err?.message || err);
  }
}

async function safeSendApprovalButtons(whatsapp, to, bodyText, proposalId, phoneNumberId) {
  if (!whatsapp || typeof whatsapp.sendApprovalButtons !== 'function') return;
  try {
    await whatsapp.sendApprovalButtons(to, bodyText, proposalId, { phoneNumberId });
  } catch (err) {
    console.error('[whatsapp] failed to send approval buttons:', err?.message || err);
  }
}

export function createWhatsAppProcessor({ store, pipeline, whatsapp, now = () => Date.now() }) {
  if (!store) throw new Error('store is required');
  if (!pipeline) throw new Error('pipeline is required');
  if (!whatsapp) throw new Error('whatsapp client is required');

  async function processMessage(event) {
    const claimed = await claimWhatsAppMessageId(store, event.id, now());
    if (!claimed) {
      return { skipped: true, reason: 'duplicate' };
    }

    const replyOptionsId = event.phoneNumberId || undefined;
    const user = await pipeline.findUser({ phone: event.from });
    if (!user) {
      await safeSendText(whatsapp, event.from, UNKNOWN_SENDER_REPLY, replyOptionsId);
      return { skipped: true, reason: 'unknown_sender' };
    }
    if (!isActive(user)) {
      await safeSendText(whatsapp, event.from, DISABLED_SENDER_REPLY, replyOptionsId);
      return { skipped: true, reason: 'disabled', status: 403 };
    }
    if (!canSignIn(user)) {
      await safeSendText(whatsapp, event.from, UNKNOWN_SENDER_REPLY, replyOptionsId);
      return { skipped: true, reason: 'unauthorized', status: 403 };
    }

    if (event.buttonAction) {
      const { action, proposalId } = event.buttonAction;
      if (!action || !proposalId) {
        await safeSendText(
          whatsapp,
          event.from,
          'Unrecognized action button. Please check the web queue at /faculty.',
          replyOptionsId
        );
        return { handled: 'unknown_button' };
      }

      const decided = await pipeline.decide({ user, action, id: proposalId });
      if (!decided.ok) {
        await safeSendText(
          whatsapp,
          event.from,
          `Could not ${action} proposal: ${decided.error}`,
          replyOptionsId
        );
        return { handled: action, ok: false };
      }

      const confirmMsg =
        action === 'approve'
          ? `Published! "${decided.proposal.summary}" is now live (version ${decided.version}).`
          : `Rejected proposal "${decided.proposal.summary}" (${decided.proposal.id}).`;
      await safeSendText(whatsapp, event.from, confirmMsg, replyOptionsId);
      return { handled: action, ok: true, proposalId };
    }

    if (event.type !== 'text' && event.type !== 'image' && event.type !== 'document') {
      await safeSendText(whatsapp, event.from, UNSUPPORTED_MESSAGE_REPLY, replyOptionsId);
      return { skipped: true, reason: 'unsupported_type' };
    }

    const attachments = [];
    if (event.media) {
      if (
        event.media.mimeType &&
        event.media.mimeType !== 'application/octet-stream' &&
        !isAllowedWhatsAppMime(event.media.mimeType)
      ) {
        await safeSendText(whatsapp, event.from, UNSUPPORTED_MEDIA_REPLY, replyOptionsId);
        return { skipped: true, reason: 'unsupported_media' };
      }

      try {
        const downloaded = await whatsapp.downloadMedia(event.media.id, {
          fallbackMimeType: event.media.mimeType,
          fallbackFilename: event.media.filename
        });
        attachments.push({
          name: downloaded.name,
          mimeType: downloaded.mimeType,
          data: downloaded.data
        });
      } catch (err) {
        const msg =
          err instanceof PipelineError
            ? err.message
            : 'Could not download your attachment from WhatsApp. Please try again.';
        await safeSendText(whatsapp, event.from, msg, replyOptionsId);
        return { skipped: true, reason: 'media_error' };
      }
    }

    try {
      const result = await pipeline.propose({
        user,
        text: event.text,
        attachments,
        source: 'whatsapp'
      });

      if (!result.proposal) {
        await safeSendText(whatsapp, event.from, result.reply, replyOptionsId);
        return { handled: 'reply_only' };
      }

      if (canApprove(user, result.proposal)) {
        const prompt = buildApprovalPrompt(result.reply, result.proposal);
        await safeSendApprovalButtons(
          whatsapp,
          event.from,
          prompt,
          result.proposal.id,
          replyOptionsId
        );
        return { handled: 'buttons_sent', proposalId: result.proposal.id };
      }

      await safeSendText(
        whatsapp,
        event.from,
        buildHodQueueMessage(result.reply, result.proposal),
        replyOptionsId
      );
      return { handled: 'hod_queue', proposalId: result.proposal.id };
    } catch (err) {
      const msg =
        err instanceof PipelineError
          ? err.message
          : 'Sorry, something went wrong while drafting your update.';
      await safeSendText(whatsapp, event.from, msg, replyOptionsId);
      return { handled: 'error', error: err?.message || String(err) };
    }
  }

  return async function processWebhookPayload(payload) {
    const events = extractWebhookMessages(payload);
    const outcomes = [];
    for (const event of events) {
      outcomes.push(await processMessage(event));
    }
    return outcomes;
  };
}
