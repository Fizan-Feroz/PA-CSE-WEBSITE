// Gallery photo uploads. The browser resizes and re-encodes to JPEG before sending.
import crypto from 'node:crypto';

import { can, PERMISSIONS } from '../../shared/permissions.js';
import { safeRecordActivity } from '../lib/activity.mjs';
import { hasForbiddenKeys } from '../lib/ops.mjs';
import { GALLERY_ID_PATTERN } from '../lib/store.mjs';
import { removePhoto } from '../lib/uploads.mjs';
import { errorResponse, handleHandlerError, jsonResponse, parseJsonBody } from './http.mjs';

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_THUMB_BYTES = 200 * 1024;
export const UPLOADS_PER_HOUR = 200;
const base64Length = (bytes) => Math.ceil(bytes / 3) * 4;
// Both pictures as base64, plus room for the name and JSON punctuation.
export const UPLOADS_MAX_BODY_BYTES =
  base64Length(MAX_PHOTO_BYTES) + base64Length(MAX_THUMB_BYTES) + 8 * 1024;

const HOUR_MS = 60 * 60 * 1000;

// Returns { buffer } or { error, status }.
function decodeJpeg(value, label, maxBytes) {
  const fail = (error, status = 400) => ({ error, status });
  const tooBig = () => fail(`${label} is larger than ${Math.round(maxBytes / 1024)} KB.`, 413);
  if (typeof value !== 'string' || !value) return fail(`${label} must be a base64 JPEG.`);
  if (value.length > base64Length(maxBytes)) return tooBig();
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return fail(`${label} is not valid base64.`);
  }
  const buffer = Buffer.from(value, 'base64');
  if (buffer.length > maxBytes) return tooBig();
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    return fail(`${label} is not a JPEG image.`);
  }
  return { buffer };
}

export function createUploadsHandler({
  auth,
  store,
  activity,
  limitBytes,
  userLimitBytes = limitBytes,
  now = () => Date.now()
}) {
  const recent = new Map(); // username -> upload times in the last hour; a restart clears it.

  const record = (user, action, target, result = 'ok', detail = '') =>
    safeRecordActivity(activity, { actor: user.username, action, target, result, detail });

  async function upload(user, body) {
    const data = decodeJpeg(body.data, 'Photo', MAX_PHOTO_BYTES);
    if (data.error) return errorResponse(data.status, data.error);
    const thumb = decodeJpeg(body.thumb, 'Thumbnail', MAX_THUMB_BYTES);
    if (thumb.error) return errorResponse(thumb.status, thumb.error);

    // Checked and reserved in one step, so parallel requests cannot pass the limit together.
    const times = (recent.get(user.username) || []).filter((at) => now() - at < HOUR_MS);
    if (times.length >= UPLOADS_PER_HOUR) {
      return errorResponse(429, `Upload limit reached (${UPLOADS_PER_HOUR} an hour). Try again later.`);
    }
    recent.set(user.username, [...times, now()]);

    const id = `gal-${crypto.randomUUID()}`;
    const saved = await store.saveGalleryPhoto({
      id,
      data: data.buffer,
      thumb: thumb.buffer,
      limitBytes,
      owner: user.username,
      // The HOD manages the gallery, so only the total cap applies to them.
      ownerLimitBytes: can(user, PERMISSIONS.MANAGE_ACCOUNTS) ? limitBytes : userLimitBytes
    });
    if (saved === 'owner-limit') {
      const mb = Number((userLimitBytes / (1024 * 1024)).toFixed(1));
      return errorResponse(507, `Your gallery storage limit of ${mb} MB is reached. Ask the HOD to remove some of your photos.`);
    }
    if (!saved) {
      return errorResponse(507, 'Gallery storage is full. Ask the HOD to remove old photos.');
    }
    record(user, 'gallery.upload', id);
    return jsonResponse({ id, url: `/api/files/${id}.jpg`, thumbUrl: `/api/files/${id}-thumb.jpg` });
  }

  async function remove(user, body) {
    const { id } = body;
    if (typeof id !== 'string' || !GALLERY_ID_PATTERN.test(id)) {
      return errorResponse(400, 'A photo id is required.');
    }
    const result = await removePhoto({ store, id });
    if (!result) return errorResponse(404, 'Photo not found.');
    record(user, 'gallery.delete', id, 'ok', `albums=${result.albums}`);
    return jsonResponse({ ok: true, albums: result.albums });
  }

  return async function handleUploads(request) {
    if (request.method !== 'POST' && request.method !== 'DELETE') {
      return errorResponse(405, 'Method not allowed.');
    }
    try {
      const user = await auth(request);
      const deleting = request.method === 'DELETE';
      if (deleting ? !can(user, PERMISSIONS.MANAGE_ACCOUNTS) : !can(user, PERMISSIONS.SUBMIT_CONTENT)) {
        record(user, deleting ? 'gallery.delete' : 'gallery.upload', '', 'denied', 'forbidden');
        return errorResponse(403, deleting ? 'Only the HOD can delete photos.' : 'You cannot upload photos.');
      }
      const body = await parseJsonBody(request, UPLOADS_MAX_BODY_BYTES);
      if (hasForbiddenKeys(body)) return errorResponse(400, 'Request contains forbidden property name.');
      return await (deleting ? remove(user, body) : upload(user, body));
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
