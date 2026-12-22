// Accuracy checklist for public claims. Faculty confirm or flag each record before an NBA visit;
// a mark only holds while the record is unchanged (it carries a hash of the record).
import crypto from 'node:crypto';

import { COLLECTIONS } from '../../shared/contentSchema.js';
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_OWNERS, PLACEMENT_KINDS } from '../../shared/nba.js';
import { isPlainObject } from './ops.mjs';

export const REVIEW_FILE = 'content-review.json';
export const REVIEW_STATUSES = ['unchecked', 'confirmed', 'flagged'];
export const MAX_REVIEW_NOTE_CHARS = 500;
// The single collegeInfo object is one item with this id.
export const COLLEGE_INFO_ID = 'collegeInfo';

// List collections in the order the checklist shows them; collegeInfo comes last.
export const REVIEW_LIST_COLLECTIONS = [
  'projects',
  'labs',
  'milestones',
  'timetables',
  'events',
  'faculty',
  'achievements',
  'placements'
];
export const REVIEW_COLLECTIONS = [...REVIEW_LIST_COLLECTIONS, 'collegeInfo'];

const MAX_TEXT_CHARS = 320;

const str = (value) => (value === null || value === undefined ? '' : String(value).trim());

function joinParts(parts) {
  const text = parts.map(str).filter(Boolean).join(' · ');
  return text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS - 1)}…` : text;
}

// JSON with sorted keys, so the hash does not change when only key order does.
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

export function recordHash(record) {
  return crypto.createHash('sha256').update(stableStringify(record)).digest('hex').slice(0, 24);
}

export function reviewKey(collection, id) {
  return `${collection}/${id}`;
}

function countSlots(schedule) {
  if (!Array.isArray(schedule)) return { days: 0, slots: 0 };
  return {
    days: schedule.length,
    slots: schedule.reduce((sum, day) => sum + (Array.isArray(day?.slots) ? day.slots.length : 0), 0)
  };
}

// { label, text } for one record: the claim a reviewer has to confirm.
export function describeRecord(collection, record) {
  const r = isPlainObject(record) ? record : {};
  switch (collection) {
    case 'projects':
      return {
        label: str(r.title) || str(r.id),
        text: joinParts([r.status, r.team, r.domain])
      };
    case 'labs':
      return {
        label: joinParts([r.code, r.name]) || str(r.id),
        text: joinParts([
          r.hardware && `Hardware: ${r.hardware}`,
          r.capacity && `Capacity: ${r.capacity}`,
          r.inCharge && `In charge: ${r.inCharge}`
        ])
      };
    case 'milestones':
      return { label: joinParts([r.year, r.title]) || str(r.id), text: joinParts([r.desc]) };
    case 'timetables': {
      const { days, slots } = countSlots(r.schedule);
      return {
        label: joinParts([r.section, r.semester]) || str(r.section),
        text: joinParts([r.room, `${days} days, ${slots} periods`])
      };
    }
    case 'events':
      return { label: str(r.title) || str(r.id), text: joinParts([r.date, r.venue, r.type]) };
    case 'faculty':
      return {
        label: str(r.name) || str(r.id),
        text: joinParts([
          r.designation,
          r.qualification,
          r.experience,
          Number.isFinite(r.publications) ? `${r.publications} publications` : ''
        ])
      };
    case 'achievements':
      return {
        label: str(r.title) || str(r.id),
        text: joinParts([
          ACHIEVEMENT_CATEGORIES[r.category] || r.category,
          ACHIEVEMENT_OWNERS[r.owner] || r.owner,
          r.people,
          r.date
        ])
      };
    case 'placements':
      return {
        label: joinParts([r.company, r.academicYear]) || str(r.id),
        text: joinParts([
          PLACEMENT_KINDS[r.kind] || r.kind,
          Number.isFinite(r.offers) ? `${r.offers} ${r.offers === 1 ? 'offer' : 'offers'}` : '',
          r.ctcLpa && `CTC ${r.ctcLpa} LPA`
        ])
      };
    case 'collegeInfo':
      return {
        label: str(r.name) || 'College information',
        text: joinParts([
          r.accreditation,
          r.affiliation,
          r.approvals,
          Number.isFinite(r.established) ? `Established ${r.established}` : '',
          r.principal && `Principal: ${r.principal}`,
          r.vicePrincipalAndHod && `HOD: ${r.vicePrincipalAndHod}`
        ])
      };
    default:
      return { label: str(r.id), text: '' };
  }
}

// [{ collection, id, record }] for every checkable record in the content.
export function reviewableRecords(content) {
  const source = isPlainObject(content) ? content : {};
  const out = [];
  for (const collection of REVIEW_LIST_COLLECTIONS) {
    const idField = COLLECTIONS[collection]?.idField || 'id';
    const list = Array.isArray(source[collection]) ? source[collection] : [];
    const seen = new Set();
    for (const record of list) {
      const id = isPlainObject(record) ? str(record[idField]) : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ collection, id, record });
    }
  }
  if (isPlainObject(source.collegeInfo)) {
    out.push({ collection: 'collegeInfo', id: COLLEGE_INFO_ID, record: source.collegeInfo });
  }
  return out;
}

export function findReviewable(content, collection, id) {
  return reviewableRecords(content).find((e) => e.collection === collection && e.id === id) || null;
}

export function normalizeMarks(raw) {
  const marks = isPlainObject(raw) && isPlainObject(raw.marks) ? raw.marks : {};
  return Object.fromEntries(Object.entries(marks).filter(([, mark]) => isPlainObject(mark)));
}

// { items, counts } for the checklist. A mark whose hash no longer matches is unchecked again.
export function buildReviewList(content, rawMarks) {
  const marks = normalizeMarks(rawMarks);
  const counts = { unchecked: 0, confirmed: 0, flagged: 0 };
  const items = reviewableRecords(content).map(({ collection, id, record }) => {
    const { label, text } = describeRecord(collection, record);
    const mark = marks[reviewKey(collection, id)];
    const hash = recordHash(record);
    const current = mark && mark.hash === hash && (mark.status === 'confirmed' || mark.status === 'flagged');
    const item = current
      ? {
          collection,
          id,
          label,
          text,
          status: mark.status,
          note: str(mark.note),
          by: str(mark.by?.name) || str(mark.by?.username),
          at: str(mark.at)
        }
      : { collection, id, label, text, status: 'unchecked', note: '', by: '', at: '' };
    // Marked before, but the record has changed since then.
    if (mark && !current && mark.hash !== hash) item.changedSinceReview = true;
    counts[item.status] += 1;
    return item;
  });
  return { items, counts };
}

// Checks a POST body. Returns { error } or { collection, id, status, note }.
export function parseReviewInput(body) {
  const collection = typeof body?.collection === 'string' ? body.collection.trim() : '';
  if (!REVIEW_COLLECTIONS.includes(collection)) {
    return { error: `collection must be one of: ${REVIEW_COLLECTIONS.join(', ')}.` };
  }
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id || id.length > 200) return { error: 'id is required.' };
  const status = typeof body.status === 'string' ? body.status.trim() : '';
  if (!REVIEW_STATUSES.includes(status)) {
    return { error: 'status must be confirmed, flagged or unchecked.' };
  }
  if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') {
    return { error: 'note must be text.' };
  }
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length > MAX_REVIEW_NOTE_CHARS) {
    return { error: `note must be ${MAX_REVIEW_NOTE_CHARS} characters or fewer.` };
  }
  return { collection, id, status, note };
}

// Next stored state after one mark. Marks for records that no longer exist are dropped.
export function applyReviewMark(rawState, { content, collection, id, status, note, user, at }) {
  const liveKeys = new Set(reviewableRecords(content).map((e) => reviewKey(e.collection, e.id)));
  const marks = Object.fromEntries(
    Object.entries(normalizeMarks(rawState)).filter(([key]) => liveKeys.has(key))
  );
  const key = reviewKey(collection, id);
  if (status === 'unchecked') {
    delete marks[key];
  } else {
    const entry = findReviewable(content, collection, id);
    marks[key] = {
      hash: recordHash(entry?.record),
      status,
      note,
      by: { username: str(user?.username), name: str(user?.name) || str(user?.username) },
      at
    };
  }
  return { version: 1, marks };
}
