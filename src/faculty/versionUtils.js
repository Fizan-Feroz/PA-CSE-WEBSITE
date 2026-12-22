// Helpers for the faculty portal's version badge. Kept free of React so tests can import them.

export const GITHUB_MAIN_URL = 'https://api.github.com/repos/Fizan-Feroz/PA-CSE-WEBSITE/commits/main';
export const GITHUB_CACHE_KEY = 'pace-cse:github-main-sha';
export const GITHUB_CACHE_MS = 10 * 60 * 1000;

const SHA = /^[0-9a-f]{4,40}$/i;

export function isKnownCommit(value) {
  return typeof value === 'string' && SHA.test(value);
}

/**
 * True when two commit ids point at the same commit. Short ids can differ in length (git lengthens
 * them when needed), so one being a prefix of the other counts as the same. Unknown ids never match.
 */
export function sameCommit(a, b) {
  if (!isKnownCommit(a) || !isKnownCommit(b)) return false;
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.startsWith(y) || y.startsWith(x);
}

export function shortSha(value) {
  return isKnownCommit(value) ? value.slice(0, 7).toLowerCase() : '';
}

// Returns the cached main sha when it is younger than GITHUB_CACHE_MS, else ''.
export function readCachedMainSha(storage, nowMs) {
  try {
    const parsed = JSON.parse(storage?.getItem(GITHUB_CACHE_KEY) || 'null');
    if (parsed && isKnownCommit(parsed.sha) && nowMs - Number(parsed.at) < GITHUB_CACHE_MS && nowMs >= Number(parsed.at)) {
      return parsed.sha;
    }
  } catch {
    // Treat unreadable storage as empty.
  }
  return '';
}

export function writeCachedMainSha(storage, sha, nowMs) {
  try {
    storage?.setItem(GITHUB_CACHE_KEY, JSON.stringify({ sha, at: nowMs }));
  } catch {
    // Storage full or blocked: the badge just fetches again next time.
  }
}

/**
 * Builds the badge's warning lines from the three commits. `pc` and `main` may be '' while loading
 * or after a failed fetch; no warning is shown for what is unknown.
 */
export function versionWarnings({ build, pc, main }) {
  const warnings = [];
  if (isKnownCommit(build) && isKnownCommit(pc) && !sameCommit(build, pc)) {
    warnings.push('Site build and college PC run different commits.');
  }
  if (isKnownCommit(pc) && isKnownCommit(main) && !sameCommit(pc, main)) {
    warnings.push('College PC is behind main.');
  }
  return warnings;
}
