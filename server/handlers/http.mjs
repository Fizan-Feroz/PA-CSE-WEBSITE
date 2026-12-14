import { AuthError } from '../lib/auth.mjs';
import { PipelineError } from '../lib/pipeline.mjs';
import { isPlainObject } from '../lib/ops.mjs';

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN'
};

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  });
}

export function errorResponse(status, message, code) {
  const payload = { error: String(message || 'Request failed.') };
  if (code) {
    payload.code = code;
  }
  return jsonResponse(payload, status);
}

export async function parseJsonBody(request, maxBytes = 256 * 1024) {
  let raw;
  try {
    raw = await request.text();
  } catch {
    throw new PipelineError(400, 'Could not read request body.');
  }

  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new PipelineError(413, 'Request body exceeds size limit.');
  }
  if (!raw.trim()) {
    throw new PipelineError(400, 'Request body is required.');
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new PipelineError(400, 'Request body must be valid JSON.');
  }

  if (!isPlainObject(parsed)) {
    throw new PipelineError(400, 'Request body must be a JSON object.');
  }
  return parsed;
}

export function handleHandlerError(err) {
  if (err instanceof AuthError || err instanceof PipelineError) {
    return errorResponse(err.status, err.message, err.code);
  }
  const message = err instanceof Error ? err.message : 'Internal server error.';
  console.error('[server] handler error:', message);
  return errorResponse(500, 'Internal server error.');
}
