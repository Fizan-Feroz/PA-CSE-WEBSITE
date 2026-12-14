// Form helpers for the Announcements and Events screens. Pure functions only, so the
// rules (what a record looks like, which fields a submit sends) are easy to read and test.
import { formatEventRange, parseEventDate } from '../../shared/events.js';
import { todayIso } from '../../shared/notices.js';

// Keep in step with NOTICE_TARGETS in shared/contentSchema.js (not exported there).
export const NOTICE_TARGET_OPTIONS = [
  { value: 'student-hub-section', label: 'Student hub' },
  { value: 'curriculum-section', label: 'Curriculum vault' },
  { value: 'faculty-section', label: 'Faculty directory' },
  { value: 'labs-section', label: 'Labs' },
  { value: 'events-section', label: 'Events' },
  { value: 'projects-section', label: 'Projects' },
  { value: 'local-ai-section', label: 'Local AI' },
  { value: 'lab-section', label: 'CSE Lab' },
  { value: 'timeline-observatory', label: 'Timeline' }
];

export const AUDIENCE_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  ...Array.from({ length: 8 }, (_, index) => ({ value: `sem-${index + 1}`, label: `Semester ${index + 1}` })),
  ...Array.from({ length: 8 }, (_, index) => ['A', 'B'].map((letter) => `CSE-${index + 1}${letter}`))
    .flat()
    .map((section) => ({ value: section, label: `Section ${section}` }))
];

export const EVENT_TYPE_SUGGESTIONS = [
  'National Conference',
  'Hands-on Workshop',
  'Guest Lecture',
  'Symposium',
  'Programme',
  'Competition'
];

const NOTICE_TEXT_FIELDS = ['category', 'priority', 'title', 'summary', 'actionText'];
const EVENT_TEXT_FIELDS = ['title', 'venue', 'type', 'description'];

export function newRecordId(prefix, now = Date.now()) {
  return `${prefix}-${now}`;
}

export function todayLabel(now = new Date()) {
  return formatEventRange(todayIso(now));
}

export function emptyNotice() {
  return {
    category: '',
    priority: '',
    title: '',
    summary: '',
    actionText: '',
    targetId: 'events-section',
    audience: 'everyone',
    publishAt: '',
    expiresAt: '',
    pinned: false
  };
}

export function noticeToForm(record) {
  return {
    ...emptyNotice(),
    category: record.category || '',
    priority: record.priority || '',
    title: record.title || '',
    summary: record.summary || '',
    actionText: record.actionText || '',
    targetId: record.targetId || 'events-section',
    audience: record.audience || 'everyone',
    publishAt: record.publishAt || '',
    expiresAt: record.expiresAt || '',
    pinned: record.pinned === 'yes'
  };
}

// Returns the first problem as a sentence, or '' when the form can be submitted.
export function checkNoticeForm(form) {
  for (const key of NOTICE_TEXT_FIELDS) {
    if (!String(form[key] ?? '').trim()) return `Fill in ${labelFor(key)}.`;
  }
  if (form.publishAt && !parseEventDate(form.publishAt)) return 'Publish-from date is not a valid date.';
  if (form.expiresAt && !parseEventDate(form.expiresAt)) return 'Expiry date is not a valid date.';
  if (form.publishAt && form.expiresAt && form.expiresAt < form.publishAt) {
    return 'The expiry date cannot be before the publish-from date.';
  }
  return '';
}

// The fields sent to the server. `date` is today for a new notice; an edit keeps the
// date it was first published with (pass it as `keepDate`).
export function noticeFields(form, { keepDate } = {}) {
  return {
    category: form.category.trim(),
    priority: form.priority.trim(),
    date: keepDate || todayLabel(),
    title: form.title.trim(),
    summary: form.summary.trim(),
    actionText: form.actionText.trim(),
    targetId: form.targetId,
    audience: form.audience || 'everyone',
    publishAt: form.publishAt || '',
    expiresAt: form.expiresAt || '',
    pinned: form.pinned ? 'yes' : ''
  };
}

export function emptyEvent() {
  return { title: '', startDate: '', endDate: '', venue: '', type: '', description: '', posterUrl: '' };
}

export function eventToForm(record) {
  return {
    ...emptyEvent(),
    title: record.title || '',
    startDate: record.startDate || '',
    endDate: record.endDate || '',
    venue: record.venue || '',
    type: record.type || '',
    description: record.description || '',
    posterUrl: record.posterUrl || ''
  };
}

export function checkEventForm(form) {
  for (const key of EVENT_TEXT_FIELDS) {
    if (!String(form[key] ?? '').trim()) return `Fill in ${labelFor(key)}.`;
  }
  if (!form.startDate || !parseEventDate(form.startDate)) return 'Choose a valid start date.';
  if (form.endDate && !parseEventDate(form.endDate)) return 'End date is not a valid date.';
  if (form.endDate && form.endDate < form.startDate) return 'The end date cannot be before the start date.';
  if (form.posterUrl && !/^https?:\/\/\S+$/i.test(form.posterUrl.trim())) {
    return 'Poster link must start with http:// or https://, or be left empty.';
  }
  return '';
}

// Events store the display text in `date`, generated from the ISO days.
export function eventFields(form) {
  return {
    title: form.title.trim(),
    date: formatEventRange(form.startDate, form.endDate),
    venue: form.venue.trim(),
    type: form.type.trim(),
    description: form.description.trim(),
    startDate: form.startDate,
    endDate: form.endDate || '',
    posterUrl: form.posterUrl.trim()
  };
}

export function addOp(collection, id, fields) {
  return { op: 'add', collection, id, fields };
}

export function updateOp(collection, id, fields) {
  return { op: 'update', collection, id, fields };
}

export function removeOp(collection, id) {
  return { op: 'remove', collection, id };
}

// Rows for the review card, so the approver sees what will be published.
export function summarizeFields(fields, labels) {
  return Object.entries(labels)
    .map(([key, label]) => [label, fields[key] ?? ''])
    .filter(([, value]) => value !== '' && value !== false);
}

export const NOTICE_LABELS = {
  category: 'Category',
  priority: 'Priority',
  date: 'Date text',
  title: 'Title',
  summary: 'Summary',
  actionText: 'Button text',
  targetId: 'Button goes to',
  audience: 'Audience',
  publishAt: 'Show from',
  expiresAt: 'Show until',
  pinned: 'Pinned'
};

export const EVENT_LABELS = {
  title: 'Title',
  date: 'Dates',
  venue: 'Venue',
  type: 'Type',
  description: 'Description',
  posterUrl: 'Poster link'
};

function labelFor(key) {
  const words = {
    category: 'a category',
    priority: 'a priority',
    title: 'a title',
    summary: 'a summary',
    actionText: 'button text',
    venue: 'a venue',
    type: 'a type',
    description: 'a description'
  };
  return words[key] || key;
}
