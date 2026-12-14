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

// Site content (phase 5): College info, Labs, Quick links and Milestones. Every change is
// submitted as an op and waits for HOD approval. Field rules follow shared/contentSchema.js.
const SITE_URL_PATTERN = /^(https?:\/\/\S+|mailto:\S+|#[\w-]*)$/i;

// A descriptor: key (dots for nested objects), label, and optional kind/required/wide/multiline.
// kind: 'lines' (array, one item per line), 'number', 'url'. Keep in step with the schema.
const COLLEGE_FIELDS = [
  { key: 'name', label: 'College name', required: true, wide: true },
  { key: 'shortName', label: 'Short name', required: true },
  { key: 'department', label: 'Department', required: true, wide: true },
  { key: 'established', label: 'Established (year)', kind: 'number', required: true },
  { key: 'trust', label: 'Trust', required: true, wide: true },
  { key: 'affiliation', label: 'Affiliation', required: true, wide: true },
  { key: 'approvals', label: 'Approvals', required: true, wide: true },
  { key: 'accreditation', label: 'Accreditation', required: true, wide: true },
  { key: 'principal', label: 'Principal', required: true },
  { key: 'vicePrincipalAndHod', label: 'Vice-Principal and HOD', required: true },
  { key: 'campusAddress', label: 'Campus address', required: true, multiline: true, wide: true },
  { key: 'coordinates', label: 'Coordinates', required: true },
  { key: 'contact.phone', label: 'Phone', required: true },
  { key: 'contact.admissions', label: 'Admissions phone', required: true },
  { key: 'contact.email', label: 'Email', required: true },
  { key: 'contact.hodEmail', label: 'HOD email', required: true },
  { key: 'contact.admissionEmail', label: 'Admission email', required: true },
  { key: 'contact.website', label: 'Website (https://)', kind: 'url' },
  { key: 'vision', label: 'Vision', required: true, multiline: true, wide: true },
  { key: 'mission', label: 'Mission (one point per line)', kind: 'lines', wide: true, multiline: true }
];

export const SITE_COLLECTIONS = {
  collegeInfo: { label: 'College info', heading: 'College info', single: true, fields: COLLEGE_FIELDS },
  labs: {
    label: 'Labs',
    heading: 'Lab',
    prefix: 'lab',
    titleKey: 'name',
    summaryKeys: ['code', 'inCharge'],
    fields: [
      { key: 'code', label: 'Lab code', required: true },
      { key: 'name', label: 'Name', required: true, wide: true },
      { key: 'purpose', label: 'Purpose', required: true, multiline: true, wide: true },
      { key: 'hardware', label: 'Hardware', required: true, multiline: true, wide: true },
      { key: 'capacity', label: 'Capacity', required: true },
      { key: 'inCharge', label: 'In charge', required: true },
      { key: 'activeTools', label: 'Active tools (one per line)', kind: 'lines', wide: true }
    ]
  },
  quickLinks: {
    label: 'Quick links',
    heading: 'Quick link',
    prefix: 'link',
    titleKey: 'label',
    summaryKeys: ['sub', 'url'],
    fields: [
      { key: 'label', label: 'Label', required: true },
      { key: 'sub', label: 'Sub-text', required: true },
      { key: 'url', label: 'Link (https://, mailto: or #section)', kind: 'url', wide: true },
      { key: 'tag', label: 'Tag', required: true }
    ]
  },
  milestones: {
    label: 'Milestones',
    heading: 'Milestone',
    prefix: 'ms',
    titleKey: 'title',
    summaryKeys: ['year', 'phase'],
    fields: [
      { key: 'year', label: 'Year', required: true },
      { key: 'title', label: 'Title', required: true, wide: true },
      { key: 'phase', label: 'Phase', required: true },
      { key: 'desc', label: 'Description', required: true, multiline: true, wide: true }
    ]
  }
};

const valueAt = (node, path) => path.reduce((at, key) => (at == null ? undefined : at[key]), node);

function setAt(target, path, value) {
  let node = target;
  for (const key of path.slice(0, -1)) {
    node[key] = node[key] || {};
    node = node[key];
  }
  node[path[path.length - 1]] = value;
}

// Lines in, one trimmed item per non-empty line out.
export function splitLines(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

// Form text: arrays are joined by newlines so they can be edited one per line.
const asText = (value) => (Array.isArray(value) ? value.join('\n') : String(value ?? ''));

// Display text: arrays are joined with a middle dot.
const displayText = (value) => (Array.isArray(value) ? value.join(' · ') : String(value ?? ''));

export function siteRecordToForm(descriptors, record = {}) {
  const form = {};
  for (const field of descriptors) {
    const value = valueAt(record, field.key.split('.'));
    form[field.key] = field.kind === 'lines' ? asText(value) : String(value ?? '');
  }
  return form;
}

// Returns the first problem as a sentence, or '' when the form can be submitted.
export function checkSiteForm(descriptors, form) {
  for (const field of descriptors) {
    const value = String(form[field.key] ?? '').trim();
    if (field.required && !value) return `Fill in ${field.label.toLowerCase()}.`;
    if (value && field.kind === 'url' && !SITE_URL_PATTERN.test(value)) {
      return `${field.label} must start with https://, mailto: or #, or be left empty.`;
    }
    if (value && field.kind === 'number' && !(Number.isFinite(Number(value)) && Number(value) >= 0)) {
      return `${field.label} must be a number, 0 or more.`;
    }
  }
  return '';
}

// The record as the server should store it (nested objects and arrays rebuilt from the form).
export function siteFields(descriptors, form) {
  const out = {};
  for (const field of descriptors) {
    const raw = String(form[field.key] ?? '');
    let value;
    if (field.kind === 'lines') value = splitLines(raw);
    else if (field.kind === 'number') value = Number(raw.trim());
    else value = raw.trim();
    setAt(out, field.key.split('.'), value);
  }
  return out;
}

// Rows for the review card: only the fields that differ from the original (all, when adding).
export function siteDiffRows(descriptors, fields, original) {
  return descriptors
    .map((field) => {
      const path = field.key.split('.');
      const next = asText(valueAt(fields, path));
      const prev = original ? asText(valueAt(original, path)) : '';
      return { label: field.label, value: next, changed: next !== prev };
    })
    .filter((row) => row.changed)
    .map((row) => [row.label, row.value || '(cleared)']);
}

// Rows for the read-only summary: every field that has a value.
export function siteDisplayRows(descriptors, record) {
  return descriptors
    .map((field) => [field.label, displayText(valueAt(record, field.key.split('.')))])
    .filter(([, value]) => value !== '');
}

export function siteSummary(config, record) {
  return config.summaryKeys.map((key) => displayText(record[key])).filter(Boolean).join(' · ');
}

// College info is one object, so its update op has no id.
export function collegeUpdateOp(fields) {
  return { op: 'update', collection: 'collegeInfo', fields };
}
