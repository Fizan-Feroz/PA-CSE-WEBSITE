// Validation for the faculty-editable content collections. Pure ESM: runs in node and the browser.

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
  milestones: { idField: 'id', kind: 'list', hodOnly: true }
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
    startDate: 'string?', endDate: 'string?', posterUrl: 'url?'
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
  if (collection === 'gallery') checkPhotos(record, errors);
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
