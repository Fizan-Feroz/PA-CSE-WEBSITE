// Opt-in alumni directory: pending "please list me" requests, kept apart from published content.
// A request holds only what the person typed and when they agreed; no IP address or other trace.
import crypto from 'node:crypto';
import { validateRecord } from '../../shared/contentSchema.js';

export const ALUMNI_REQUESTS_FILE = 'alumni-requests.json';
export const ALUMNI_FIELD_LIMITS = { name: 80, company: 100, role: 80, city: 60, profileUrl: 300 };
export const MAX_PENDING_REQUESTS = 200;
export const MAX_REQUESTS_PER_HOUR = 20;
export const MAX_REQUESTS_PER_CLIENT_PER_HOUR = 3;
// Requests nobody decided on are dropped after this long, so personal data is not kept forever.
export const PENDING_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;
export const FIRST_BATCH_YEAR = 2000;

const HOUR_MS = 60 * 60 * 1000;
const SIGNUP_KEYS = new Set(['name', 'batch', 'company', 'role', 'city', 'profileUrl', 'consent', 'website']);
// Control characters (including newlines) never belong in these one-line fields.
const hasControlChars = (text) => [...text].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);

const LABELS = { name: 'Name', company: 'Company', role: 'Role', city: 'City', profileUrl: 'Profile link' };

export class AlumniInputError extends Error {}

const clean = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

// Same person, same batch: compares names without case or extra spaces.
export function requestKey(name, batch) {
  return `${clean(name).toLowerCase()}|${String(batch).trim()}`;
}

// Checks a public sign-up body. Returns { honeypot: true } for bot posts, else { fields }.
// Throws AlumniInputError with a sentence the person can act on.
export function parseSignup(body, { nowMs = Date.now() } = {}) {
  const unknown = Object.keys(body).filter((key) => !SIGNUP_KEYS.has(key));
  if (unknown.length > 0) throw new AlumniInputError(`Unknown field: ${unknown.join(', ')}.`);
  // A hidden field people never see; anything in it means a bot filled the form.
  if (body.website !== undefined && body.website !== '') return { honeypot: true };

  for (const key of ['name', 'company', 'role', 'city', 'profileUrl']) {
    if (body[key] !== undefined && typeof body[key] !== 'string') {
      throw new AlumniInputError(`${LABELS[key]} must be text.`);
    }
    if (typeof body[key] === 'string' && hasControlChars(body[key])) {
      throw new AlumniInputError(`${LABELS[key]} must be a single line of text.`);
    }
  }
  const fields = {
    name: clean(body.name),
    batch: clean(typeof body.batch === 'number' ? String(body.batch) : body.batch),
    company: clean(body.company),
    role: clean(body.role),
    city: clean(body.city),
    profileUrl: typeof body.profileUrl === 'string' ? body.profileUrl.trim() : ''
  };

  if (fields.name.length < 2) throw new AlumniInputError('Enter your name.');
  for (const [key, max] of Object.entries(ALUMNI_FIELD_LIMITS)) {
    if (fields[key].length > max) throw new AlumniInputError(`${LABELS[key]} can be at most ${max} characters.`);
  }
  const thisYear = new Date(nowMs).getUTCFullYear();
  const year = Number(fields.batch);
  if (!/^\d{4}$/.test(fields.batch) || year < FIRST_BATCH_YEAR || year > thisYear) {
    throw new AlumniInputError(`Batch must be the year you graduated, ${FIRST_BATCH_YEAR} to ${thisYear}.`);
  }
  if (fields.profileUrl) {
    let url = null;
    try {
      url = new URL(fields.profileUrl);
    } catch {
      url = null;
    }
    if (!url || url.protocol !== 'https:' || /\s/.test(fields.profileUrl) || url.username || url.password) {
      throw new AlumniInputError('Profile link must be a full https:// address, or left empty.');
    }
  }
  if (body.consent !== true) {
    throw new AlumniInputError('Tick the box to agree to being listed publicly.');
  }
  return { fields };
}

export function buildRequest(fields, nowMs) {
  const at = new Date(nowMs).toISOString();
  return { id: `alr-${crypto.randomUUID()}`, ...fields, consentAt: at, createdAt: at };
}

// The published directory entry for an approved request; consentAt is when they asked.
export function toAlumniRecord(request) {
  const record = {
    id: `alum-${String(request.id).replace(/^alr-/, '')}`,
    name: request.name,
    batch: request.batch,
    consentAt: request.consentAt
  };
  for (const key of ['company', 'role', 'city', 'profileUrl']) {
    if (request[key]) record[key] = request[key];
  }
  return record;
}

// Schema check (banned terms, url and batch rules) on the entry that approval would publish.
export function recordErrors(fields, nowMs) {
  return validateRecord('alumni', toAlumniRecord(buildRequest(fields, nowMs)));
}

export function activeRequests(list, nowMs) {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => {
    const created = Date.parse(item?.createdAt);
    return item && typeof item.id === 'string' && Number.isFinite(created) && nowMs - created < PENDING_RETENTION_MS;
  });
}

// Accepted sign-ups in the last hour, in memory only: overall and per client address.
export function createHourlyLimiter({
  now = () => Date.now(),
  total = MAX_REQUESTS_PER_HOUR,
  perClient = MAX_REQUESTS_PER_CLIENT_PER_HOUR,
  maxTracked = 5000
} = {}) {
  let recent = [];
  const byClient = new Map();

  function prune(at) {
    recent = recent.filter((time) => at - time < HOUR_MS);
    for (const [key, times] of byClient) {
      const kept = times.filter((time) => at - time < HOUR_MS);
      if (kept.length === 0) byClient.delete(key);
      else byClient.set(key, kept);
    }
  }

  return {
    allowed(client) {
      const at = now();
      prune(at);
      if (recent.length >= total) return false;
      return !client || (byClient.get(client)?.length || 0) < perClient;
    },
    record(client) {
      const at = now();
      recent.push(at);
      if (!client) return;
      if (byClient.size >= maxTracked && !byClient.has(client)) byClient.delete(byClient.keys().next().value);
      byClient.set(client, [...(byClient.get(client) || []), at]);
    }
  };
}
