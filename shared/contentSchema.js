// Validation for the faculty-editable content collections. Pure ESM: runs in node and the browser.
import { ACADEMIC_YEAR, ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_OWNERS, academicYearOf } from './nba.js';
import { LAB_SIM_IDS, checkExerciseParams } from './labSims.js';

export const COLLECTIONS = {
  notices: { idField: 'id', kind: 'list', hodOnly: false },
  events: { idField: 'id', kind: 'list', hodOnly: false },
  timetables: { idField: 'section', kind: 'list', hodOnly: false },
  projects: { idField: 'id', kind: 'list', hodOnly: false },
  guides: { idField: 'id', kind: 'list', hodOnly: false },
  faculty: { idField: 'id', kind: 'list', hodOnly: true },
  courses: { idField: 'code', kind: 'list', hodOnly: true },
  collegeInfo: { idField: null, kind: 'object', hodOnly: true },
  // Photos of people: the HOD approves every change.
  gallery: { idField: 'id', kind: 'list', hodOnly: true },
  labs: { idField: 'id', kind: 'list', hodOnly: true },
  quickLinks: { idField: 'id', kind: 'list', hodOnly: true },
  milestones: { idField: 'id', kind: 'list', hodOnly: true },
  // NBA records and department outcomes (see shared/nba.js).
  achievements: { idField: 'id', kind: 'list', hodOnly: false },
  // Counts only: placement records never carry student names.
  placements: { idField: 'id', kind: 'list', hodOnly: true },
  outcomes: { idField: null, kind: 'object', hodOnly: true },
  labExercises: { idField: 'id', kind: 'list', hodOnly: false },
  // Opt-in alumni; the HOD publishes each entry after the person asked to be listed.
  alumni: { idField: 'id', kind: 'list', hodOnly: true },
  // How the public site looks: accent colour, headline, banner, section order. HOD only.
  appearance: { idField: null, kind: 'object', hodOnly: true }
};

// --- Appearance settings (see src/settings/appearance.js) ---
// Accent presets recolour the cobalt of buttons and bars. Each `cobalt` and `cobaltLight` must keep
// at least 4.5:1 against paper-50 text (tests/appearance.test.mjs proves it).
export const ACCENT_PRESETS = {
  cobalt: { label: 'Heritage cobalt', cobalt: '#102D69', cobaltLight: '#163A96' },
  maroon: { label: 'Maroon', cobalt: '#6B1D2A', cobaltLight: '#8A2538' },
  forest: { label: 'Forest green', cobalt: '#1B5233', cobaltLight: '#256B43' },
  plum: { label: 'Plum', cobalt: '#4E2A6B', cobaltLight: '#673789' },
  slate: { label: 'Slate', cobalt: '#2B3A48', cobaltLight: '#3C5064' }
};
export const BANNER_TONES = ['info', 'notice', 'warning'];
// Sections of the home page in today's order. `locked` ones can move but never be hidden.
export const HOME_SECTIONS = [
  { id: 'hero', label: 'Hero', locked: true },
  { id: 'outcomes-section', label: 'Outcomes' },
  { id: 'student-hub-section', label: 'Student hub and notices', locked: true },
  { id: 'curriculum-section', label: 'Curriculum' },
  { id: 'local-ai-section', label: 'Local AI' },
  { id: 'lab-section', label: 'CSE Lab teaser' },
  { id: 'timeline-observatory', label: 'Timeline' },
  { id: 'faculty-section', label: 'Faculty' },
  { id: 'labs-section', label: 'Laboratories' },
  { id: 'projects-section', label: 'Projects and events' },
  { id: 'achievements-section', label: 'Achievements' },
  { id: 'placements-section', label: 'Placements' },
  { id: 'alumni-section', label: 'Alumni' },
  { id: 'gallery-section', label: 'Gallery' },
  { id: 'footer', label: 'Footer', locked: true }
];
export const APPEARANCE_DEFAULTS = {
  accent: 'cobalt',
  headline: '',
  banner: { text: '', tone: 'info', until: '' },
  sectionOrder: HOME_SECTIONS.map((s) => s.id),
  hiddenSections: []
};

// Section ids a notice button can scroll to; keep in step with the page.
const NOTICE_TARGETS = ['student-hub-section', 'curriculum-section', 'faculty-section', 'labs-section',
  'events-section', 'gallery-section', 'projects-section', 'local-ai-section', 'lab-section', 'timeline-observatory'];
const BANNED_TERMS = ['prize pool', 'admit one', 'entry pass', 'hackathon clock'];
const SAFE_URL = /^(https?:\/\/\S+|mailto:\S+|#[\w-]*|\/api\/files\/(?!\.+$)[\w.-]+)$/i;

// Field types: 'text' (non-empty string), 'string' (may be empty), 'url', 'number' (a trailing '?'
// makes a field optional, so records saved before it existed stay valid),
// [type] (array of type), { field: type } (object with exactly these fields).
const textFields = (names) => Object.fromEntries(names.split(' ').map((n) => [n, 'text']));

const SCHEMAS = {
  labs: {
    ...textFields('id code name purpose hardware capacity inCharge'),
    activeTools: ['text']
  },
  quickLinks: { ...textFields('id label sub tag'), url: 'url' },
  milestones: textFields('id year title phase desc'),
  gallery: {
    ...textFields('id title date'),
    description: 'string?',
    eventId: 'string?',
    photos: [{ id: 'text', url: 'url', thumbUrl: 'url', caption: 'string' }]
  },
  notices: {
    ...textFields('id category priority date title summary actionText targetId'),
    audience: 'string?', publishAt: 'string?', expiresAt: 'string?', pinned: 'string?'
  },
  events: {
    ...textFields('id title date venue type description'),
    startDate: 'string?', endDate: 'string?', posterUrl: 'url?',
    // Individual student registration: 'open', 'closed' or '' (none). capacity: seats; 0 or absent = no limit.
    registration: 'string?', capacity: 'number?'
  },
  timetables: {
    ...textFields('section semester room'),
    schedule: [{ day: 'text', slots: ['text'] }]
  },
  projects: {
    ...textFields('id title team domain status description'),
    technologies: ['text']
  },
  guides: {
    ...textFields('id title level domain summary duration'),
    prerequisites: ['text'],
    stack: ['text'],
    steps: [{ title: 'text', detail: 'text', code: 'string' }],
    resources: [{ label: 'text', url: 'url' }]
  },
  faculty: {
    ...textFields('id name designation department qualification experience specialization email office'),
    publications: 'number',
    tags: ['text']
  },
  courses: {
    ...textFields('code title semester scheme'),
    credits: 'number',
    topics: ['text'],
    materials: [{ ...textFields('id type title format'), url: 'url', content: 'string' }]
  },
  collegeInfo: {
    ...textFields('name shortName department'),
    established: 'number',
    ...textFields('trust affiliation approvals accreditation principal vicePrincipalAndHod campusAddress coordinates'),
    contact: { ...textFields('phone admissions email hodEmail admissionEmail'), website: 'url' },
    vision: 'text',
    mission: ['text'],
    associations: [textFields('name fullName role')]
  },
  appearance: {
    accent: 'text',
    headline: 'string',
    banner: { text: 'string', tone: 'text', until: 'string' },
    sectionOrder: ['text'],
    hiddenSections: ['string']
  },
  achievements: {
    ...textFields('id title category owner people date academicYear'),
    description: 'string',
    evidenceUrl: 'url?',
    nbaCriterion: 'string?'
  },
  placements: {
    ...textFields('id academicYear company kind'),
    offers: 'number',
    ctcLpa: 'string?',
    notes: 'string?'
  },
  outcomes: {
    peos: [textFields('id text')],
    pos: [textFields('id text')],
    psos: [textFields('id text')]
  },
  labExercises: {
    ...textFields('id title sim'),
    params: 'string',
    instructions: 'string',
    course: 'string?',
    dueDate: 'string?'
  },
  alumni: {
    ...textFields('id name batch consentAt'),
    company: 'string?',
    role: 'string?',
    city: 'string?',
    profileUrl: 'url?'
  }
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function check(value, type, path, errors) {
  if (Array.isArray(type)) {
    if (!Array.isArray(value)) errors.push(`${path}: must be an array`);
    else value.forEach((item, i) => check(item, type[0], `${path}[${i}]`, errors));
  } else if (typeof type === 'object') {
    if (!isPlainObject(value)) {
      errors.push(`${path}: must be an object`);
      return;
    }
    const prefix = path ? `${path}.` : '';
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(type, key)) errors.push(`${prefix}${key}: unknown field`);
    }
    for (const [key, fieldType] of Object.entries(type)) {
      const optional = typeof fieldType === 'string' && fieldType.endsWith('?');
      if (!Object.hasOwn(value, key)) {
        if (!optional) errors.push(`${prefix}${key}: required`);
      } else check(value[key], optional ? fieldType.slice(0, -1) : fieldType, `${prefix}${key}`, errors);
    }
  } else if (type === 'number') {
    if (!Number.isFinite(value) || value < 0) errors.push(`${path}: must be a non-negative number`);
  } else if (typeof value !== 'string') {
    errors.push(`${path}: must be a string`);
  } else {
    if (type === 'text' && !value.trim()) errors.push(`${path}: must not be empty`);
    if (type === 'url' && value && !SAFE_URL.test(value)) {
      errors.push(`${path}: url must be http(s), mailto, #anchor, /api/files/... or empty`);
    }
    const flat = value.toLowerCase().replace(/\s+/g, ' ');
    for (const term of BANNED_TERMS) {
      if (flat.includes(term)) errors.push(`${path}: contains banned term "${term}"`);
    }
  }
}

const isDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// Both dates optional; when given they are ISO days in order.
function checkDates(record, fromKey, toKey, errors) {
  for (const key of [fromKey, toKey]) {
    if (record[key] && !isDate(record[key])) errors.push(`${key}: must be YYYY-MM-DD`);
  }
  if (isDate(record[fromKey]) && isDate(record[toKey]) && record[toKey] < record[fromKey]) {
    errors.push(`${toKey}: must not be before ${fromKey}`);
  }
}

function checkNoticeExtras(record, errors) {
  checkDates(record, 'publishAt', 'expiresAt', errors);
  if (record.audience && !/^(everyone|sem-[1-8]|CSE-[1-8][A-Z])$/.test(record.audience)) {
    errors.push('audience: must be everyone, sem-1 to sem-8, or a section like CSE-5A');
  }
  if (record.pinned && record.pinned !== 'yes') errors.push('pinned: must be "yes" or empty');
}

const MAX_PHOTOS = 60;
const UPLOADED = /^\/api\/files\/(?!\.+$)[\w.-]+$/;

// Only files uploaded to this server, so an album never loads pictures from elsewhere.
function checkPhotos(record, errors) {
  if (!Array.isArray(record.photos)) return;
  if (record.photos.length === 0 || record.photos.length > MAX_PHOTOS) {
    errors.push(`photos: an album needs 1 to ${MAX_PHOTOS} photos`);
  }
  for (const photo of record.photos) {
    for (const key of ['url', 'thumbUrl']) {
      if (typeof photo?.[key] === 'string' && !UPLOADED.test(photo[key])) {
        errors.push(`photos.${key}: must be an uploaded file`);
        return;
      }
    }
  }
}

function checkEventRegistration(record, errors) {
  if (typeof record.registration === 'string' && !['', 'open', 'closed'].includes(record.registration)) {
    errors.push('registration: must be "open", "closed" or empty');
  }
  if (Object.hasOwn(record, 'capacity') && Number.isFinite(record.capacity)
    && (!Number.isInteger(record.capacity) || record.capacity > 100000)) {
    errors.push('capacity: must be a whole number up to 100000 (0 for no limit)');
  }
}

// --- NBA record checks: one function per collection, each owned by its feature. ---

function checkAchievement(record, errors) {
  checkDates(record, 'date', 'date', errors);
  if (typeof record.category === 'string' && !Object.hasOwn(ACHIEVEMENT_CATEGORIES, record.category)) {
    errors.push(`category: must be one of ${Object.keys(ACHIEVEMENT_CATEGORIES).join(', ')}`);
  }
  if (typeof record.owner === 'string' && !Object.hasOwn(ACHIEVEMENT_OWNERS, record.owner)) {
    errors.push(`owner: must be one of ${Object.keys(ACHIEVEMENT_OWNERS).join(', ')}`);
  }
  if (typeof record.academicYear === 'string') {
    if (!ACADEMIC_YEAR.test(record.academicYear)) {
      errors.push('academicYear: must look like 2025-26');
    } else if (isDate(record.date) && record.academicYear !== academicYearOf(record.date)) {
      errors.push(`academicYear: must be ${academicYearOf(record.date)} for date ${record.date}`);
    }
  }
}

function checkPlacement(record, errors) {
  // Keep in step with PLACEMENT_KINDS and ACADEMIC_YEAR in shared/nba.js (tests check this).
  const kinds = ['placement', 'internship', 'higher-studies'];
  if (typeof record.kind === 'string' && !kinds.includes(record.kind)) {
    errors.push(`kind: must be one of ${kinds.join(', ')}`);
  }
  const year = typeof record.academicYear === 'string' ? /^(\d{4})-(\d{2})$/.exec(record.academicYear) : null;
  if (typeof record.academicYear === 'string' && (!year || (Number(year[1]) + 1) % 100 !== Number(year[2]))) {
    errors.push('academicYear: must be like 2025-26');
  }
  if (typeof record.offers === 'number' && !(Number.isInteger(record.offers) && record.offers >= 1)) {
    errors.push('offers: must be a whole number, 1 or more');
  }
  const ctc = record.ctcLpa;
  if (typeof ctc === 'string' && ctc !== '') {
    if (record.kind === 'higher-studies') errors.push('ctcLpa: leave empty for higher studies');
    else if (!/^\d{1,3}(\.\d{1,2})?$/.test(ctc) || !(Number(ctc) > 0)) {
      errors.push('ctcLpa: must be a positive number in lakhs per annum, like 4.5, or empty');
    }
  }
}

function checkOutcomes(record, errors) {
  const OUTCOME_PREFIXES = { peos: 'PEO', pos: 'PO', psos: 'PSO' };
  const MAX_OUTCOME_TEXT = 600;
  for (const [key, prefix] of Object.entries(OUTCOME_PREFIXES)) {
    const pattern = new RegExp(`^${prefix}[1-9]\\d*$`);
    if (!Array.isArray(record[key])) continue;
    const seen = new Set();
    record[key].forEach((item, i) => {
      if (!isPlainObject(item)) return;
      if (typeof item.id === 'string') {
        if (!pattern.test(item.id)) errors.push(`${key}[${i}].id: must look like ${prefix}1`);
        if (seen.has(item.id)) errors.push(`${key}[${i}].id: duplicate id ${item.id}`);
        seen.add(item.id);
      }
      if (typeof item.text === 'string' && item.text.length > MAX_OUTCOME_TEXT) {
        errors.push(`${key}[${i}].text: must be at most ${MAX_OUTCOME_TEXT} characters`);
      }
    });
  }
}

function checkLabExercise(record, errors) {
  checkDates(record, 'dueDate', 'dueDate', errors);
  if (typeof record.sim === 'string' && !LAB_SIM_IDS.includes(record.sim)) {
    errors.push(`sim: must be one of ${LAB_SIM_IDS.join(', ')}`);
  }
  const problem = typeof record.params === 'string' ? checkExerciseParams(record.params) : '';
  if (problem) errors.push(`params: ${problem}`);
  if (typeof record.course === 'string' && record.course.length > 20) errors.push('course: at most 20 characters');
  if (typeof record.title === 'string' && record.title.length > 200) errors.push('title: at most 200 characters');
  if (typeof record.instructions === 'string' && record.instructions.length > 4000) {
    errors.push('instructions: at most 4000 characters');
  }
}

function checkAlumni(record, errors) {
  const batch = typeof record.batch === 'string' ? record.batch : '';
  if (typeof record.batch === 'string' && (!/^\d{4}$/.test(batch) || Number(batch) < 2000 || Number(batch) > 2100)) {
    errors.push('batch: must be a four-digit graduation year');
  }
  if (typeof record.consentAt === 'string' && record.consentAt.trim()
    && (!/^\d{4}-\d{2}-\d{2}T/.test(record.consentAt) || Number.isNaN(Date.parse(record.consentAt)))) {
    errors.push('consentAt: must be an ISO date and time');
  }
  if (typeof record.profileUrl === 'string' && record.profileUrl && !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(record.profileUrl)) {
    errors.push('profileUrl: must start with https:// or be empty');
  }
  const limits = { name: 80, company: 100, role: 80, city: 60, profileUrl: 300 };
  for (const [key, max] of Object.entries(limits)) {
    if (typeof record[key] === 'string' && record[key].length > max) errors.push(`${key}: at most ${max} characters`);
  }
}

function checkAppearance(record, errors) {
  if (typeof record.accent === 'string' && !Object.hasOwn(ACCENT_PRESETS, record.accent)) {
    errors.push(`accent: must be one of ${Object.keys(ACCENT_PRESETS).join(', ')}`);
  }
  if (typeof record.headline === 'string' && record.headline.length > 120) errors.push('headline: at most 120 characters');
  const banner = record.banner;
  if (isPlainObject(banner)) {
    if (typeof banner.text === 'string' && banner.text.length > 200) errors.push('banner.text: at most 200 characters');
    if (typeof banner.tone === 'string' && !BANNER_TONES.includes(banner.tone)) {
      errors.push(`banner.tone: must be one of ${BANNER_TONES.join(', ')}`);
    }
    if (typeof banner.until === 'string' && banner.until && !isDate(banner.until)) errors.push('banner.until: must be YYYY-MM-DD or empty');
  }
  const ids = HOME_SECTIONS.map((s) => s.id);
  const locked = HOME_SECTIONS.filter((s) => s.locked).map((s) => s.id);
  if (Array.isArray(record.sectionOrder)) {
    const seen = new Set();
    for (const id of record.sectionOrder) {
      if (!ids.includes(id)) errors.push(`sectionOrder: unknown section "${String(id)}"`);
      else if (seen.has(id)) errors.push(`sectionOrder: "${id}" is listed twice`);
      seen.add(id);
    }
  }
  if (Array.isArray(record.hiddenSections)) {
    for (const id of record.hiddenSections) {
      if (locked.includes(id)) errors.push(`hiddenSections: "${id}" cannot be hidden`);
      else if (!ids.includes(id)) errors.push(`hiddenSections: unknown section "${String(id)}"`);
    }
  }
}

export function validateRecord(collection, record) {
  if (!Object.hasOwn(SCHEMAS, collection)) return [`${collection}: unknown collection`];
  if (!isPlainObject(record)) return [`${collection}: record must be an object`];
  const errors = [];
  check(record, SCHEMAS[collection], '', errors);
  if (collection === 'notices' && !NOTICE_TARGETS.includes(record.targetId)) {
    errors.push(`targetId: must be one of ${NOTICE_TARGETS.join(', ')}`);
  }
  if (collection === 'notices') checkNoticeExtras(record, errors);
  if (collection === 'events') checkDates(record, 'startDate', 'endDate', errors);
  if (collection === 'events') checkEventRegistration(record, errors);
  if (collection === 'gallery') checkPhotos(record, errors);
  if (collection === 'achievements') checkAchievement(record, errors);
  if (collection === 'placements') checkPlacement(record, errors);
  if (collection === 'outcomes') checkOutcomes(record, errors);
  if (collection === 'appearance') checkAppearance(record, errors);
  if (collection === 'labExercises') checkLabExercise(record, errors);
  if (collection === 'alumni') checkAlumni(record, errors);
  const { idField } = COLLECTIONS[collection];
  const label = idField && typeof record[idField] === 'string' ? `${collection}/${record[idField]}` : collection;
  return errors.map((error) => `${label} ${error}`);
}

export function validateContent(collections) {
  if (!isPlainObject(collections)) return ['content: must be an object'];
  return Object.entries(collections).flatMap(([key, value]) => {
    if (!Object.hasOwn(COLLECTIONS, key) || COLLECTIONS[key].kind === 'object') return validateRecord(key, value);
    if (!Array.isArray(value)) return [`${key}: must be an array`];
    const { idField } = COLLECTIONS[key];
    const seen = new Set();
    return value.flatMap((record) => {
      const errors = validateRecord(key, record);
      const id = record?.[idField];
      if (seen.has(id)) errors.push(`${key}/${id}: duplicate ${idField}`);
      if (typeof id === 'string') seen.add(id);
      return errors;
    });
  });
}
