import fs from 'node:fs/promises';
import path from 'node:path';
import { errorResponse, SECURITY_HEADERS } from './http.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf'
};

function isInsideDir(targetPath, dirPath) {
  return targetPath === dirPath || targetPath.startsWith(dirPath + path.sep);
}

function cacheHeaderFor(relSegments, fileName) {
  if (relSegments[0] === 'assets') {
    return 'public, max-age=31536000, immutable';
  }
  if (fileName === 'index.html' || fileName === 'sw.js') {
    return 'no-cache';
  }
  return 'public, max-age=3600';
}

async function resolveSafeFile(candidate, realDist, realData) {
  const stat = await fs.stat(candidate);
  if (!stat.isFile()) return null;

  const realTarget = await fs.realpath(candidate);
  if (!isInsideDir(realTarget, realDist)) return null;
  if (realData && isInsideDir(realTarget, realData)) return null;

  return { path: realTarget, size: stat.size };
}

export function createStaticHandler({ distDir, dataDir }) {
  const distRoot = path.resolve(distDir);
  const dataRoot = dataDir ? path.resolve(dataDir) : null;

  return async function handleStatic(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return errorResponse(405, 'Method not allowed.');
    }

    const url = new URL(request.url);
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      return errorResponse(400, 'Malformed URL path.');
    }

    if (decodedPath.includes('\0') || decodedPath.includes('\\')) {
      return errorResponse(400, 'Invalid path.');
    }

    const rawSegments = decodedPath.split('/').filter(Boolean);
    for (const seg of rawSegments) {
      if (seg === '.' || seg === '..' || seg.startsWith('.')) {
        return errorResponse(403, 'Forbidden path.');
      }
    }

    let realDist;
    try {
      realDist = await fs.realpath(distRoot);
    } catch {
      return new Response('Frontend build not found. Run "npm run build" first.', {
        status: 404,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          ...SECURITY_HEADERS
        }
      });
    }

    let realData = null;
    if (dataRoot) {
      try {
        realData = await fs.realpath(dataRoot);
      } catch {
        realData = dataRoot;
      }
    }

    const relSegments = rawSegments.length === 0 ? ['index.html'] : rawSegments;
    const candidate = path.resolve(distRoot, ...relSegments);

    if (!isInsideDir(candidate, distRoot)) {
      return errorResponse(403, 'Forbidden path.');
    }
    if (dataRoot && isInsideDir(candidate, dataRoot)) {
      return errorResponse(403, 'Forbidden path.');
    }

    let target = null;
    let servedRel = relSegments;

    try {
      target = await resolveSafeFile(candidate, realDist, realData);
    } catch {
      target = null;
    }

    // SPA fallback only for extensionless navigation routes (never for missing assets).
    if (!target && !path.extname(relSegments[relSegments.length - 1] || '')) {
      const spaPath = path.resolve(distRoot, 'index.html');
      try {
        target = await resolveSafeFile(spaPath, realDist, realData);
        servedRel = ['index.html'];
      } catch {
        target = null;
      }
    }

    if (!target) {
      return errorResponse(404, 'Not found.');
    }

    const fileName = servedRel[servedRel.length - 1];
    const ext = path.extname(fileName).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const body = await fs.readFile(target.path);

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(body.length),
        'Cache-Control': cacheHeaderFor(servedRel, fileName),
        ...SECURITY_HEADERS
      }
    });
  };
}
