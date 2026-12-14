import { GALLERY_FILE_PATTERN, isValidFileId } from '../lib/store.mjs';
import { errorResponse, handleHandlerError, SECURITY_HEADERS } from './http.mjs';

export function createFilesHandler({ store }) {
  return async function handleFiles(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }

    try {
      const url = new URL(request.url);
      const prefix = '/api/files/';
      if (!url.pathname.startsWith(prefix)) {
        return errorResponse(404, 'File not found.');
      }

      const rawSegment = url.pathname.slice(prefix.length);
      if (!rawSegment || rawSegment.includes('/') || rawSegment.includes('\\')) {
        return errorResponse(400, 'Invalid file identifier.');
      }

      let id;
      try {
        id = decodeURIComponent(rawSegment);
      } catch {
        return errorResponse(400, 'Malformed file identifier.');
      }

      if (!isValidFileId(id)) {
        return errorResponse(400, 'Invalid file identifier.');
      }

      const file = await store.getFile(id);
      if (!file) {
        return errorResponse(404, 'File not found.');
      }

      const safeFilename = String(file.name || id).replace(/[^\w.-]+/g, '_');

      return new Response(file.buffer, {
        status: 200,
        headers: {
          'Content-Type': file.mimeType || 'application/octet-stream',
          'Content-Length': String(file.buffer.length),
          'Content-Disposition': `inline; filename="${safeFilename}"`,
          // Gallery photos can be removed on request, so caches must not keep them for a year.
          'Cache-Control': GALLERY_FILE_PATTERN.test(id)
            ? 'public, max-age=3600'
            : 'public, max-age=31536000, immutable',
          ...SECURITY_HEADERS
        }
      });
    } catch (err) {
      return handleHandlerError(err);
    }
  };
}
