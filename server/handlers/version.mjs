import { execFileSync } from 'node:child_process';

import { errorResponse, jsonResponse } from './http.mjs';

const SHORT_SHA = /^[0-9a-f]{4,40}$/i;

// Reads the checked-out commit once. No shell; a missing git or a non-repo folder falls back to
// GIT_COMMIT (set by a deploy) or 'unknown'.
export function readServerCommit(rootDir, env = process.env, exec = execFileSync) {
  try {
    const out = String(
      exec('git', ['rev-parse', '--short', 'HEAD'], {
        cwd: rootDir,
        timeout: 3000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        windowsHide: true
      })
    ).trim();
    if (SHORT_SHA.test(out)) return out.toLowerCase();
  } catch {
    // Fall through to the environment.
  }
  const fromEnv = String(env.GIT_COMMIT || '').trim();
  if (SHORT_SHA.test(fromEnv)) return fromEnv.slice(0, 7).toLowerCase();
  return 'unknown';
}

/**
 * GET/HEAD /api/version: public, returns { commit, startedAt } for the running server so the
 * faculty portal can tell whether the college PC has pulled the latest code.
 */
export function createVersionHandler({ rootDir, now = () => new Date(), commit } = {}) {
  const info = {
    commit: commit || readServerCommit(rootDir || process.cwd()),
    startedAt: new Date(now()).toISOString()
  };

  return async function handleVersion(request) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/api/version') {
      return errorResponse(404, 'Not found.');
    }
    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers: jsonResponse(info).headers });
    }
    if (request.method !== 'GET') {
      const response = errorResponse(405, 'Method not allowed.');
      response.headers.set('Allow', 'GET, HEAD');
      return response;
    }
    return jsonResponse(info);
  };
}
