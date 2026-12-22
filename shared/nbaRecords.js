// Helpers for the achievements register and the outcomes page. Pure ESM: runs in node and the browser.
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_OWNERS, academicYearOf } from './nba.js';

// ---------- Achievements ----------

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function categoryLabel(key) {
  return Object.hasOwn(ACHIEVEMENT_CATEGORIES, key) ? ACHIEVEMENT_CATEGORIES[key] : String(key || '');
}

export function ownerLabel(key) {
  return Object.hasOwn(ACHIEVEMENT_OWNERS, key) ? ACHIEVEMENT_OWNERS[key] : String(key || '');
}

// Newest first by ISO date; ties keep the stored order.
export function sortAchievements(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => isRecord(record))
    .sort((a, b) => {
      const first = String(a.record.date || '');
      const second = String(b.record.date || '');
      if (first !== second) return first < second ? 1 : -1;
      return a.index - b.index;
    })
    .map(({ record }) => record);
}

// filters: { year, owner, category }; an empty value means "all".
export function filterAchievements(list, { year = '', owner = '', category = '' } = {}) {
  return sortAchievements(list).filter(
    (record) =>
      (!year || record.academicYear === year) &&
      (!owner || record.owner === owner) &&
      (!category || record.category === category)
  );
}

// Academic years present in the records, newest first.
export function achievementYears(list) {
  const years = new Set();
  for (const record of Array.isArray(list) ? list : []) {
    if (isRecord(record) && typeof record.academicYear === 'string' && record.academicYear) {
      years.add(record.academicYear);
    }
  }
  return [...years].sort().reverse();
}

// [{ year, items }] newest year first, items newest first.
export function groupByAcademicYear(list) {
  const groups = new Map();
  for (const record of sortAchievements(list)) {
    const year = record.academicYear || academicYearOf(record.date) || 'Undated';
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(record);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === b ? 0 : a < b ? 1 : -1))
    .map(([year, items]) => ({ year, items }));
}

// { category: count } in ACHIEVEMENT_CATEGORIES order, only categories that have records.
export function categoryCounts(list) {
  const counts = {};
  for (const record of Array.isArray(list) ? list : []) {
    if (isRecord(record) && record.category) counts[record.category] = (counts[record.category] || 0) + 1;
  }
  const ordered = {};
  for (const key of Object.keys(ACHIEVEMENT_CATEGORIES)) if (counts[key]) ordered[key] = counts[key];
  for (const key of Object.keys(counts)) if (!ordered[key]) ordered[key] = counts[key];
  return ordered;
}

// What the public page shows for "who": student names only once publishing them is approved.
export function publicPeople(record, namesApproved) {
  if (record?.owner === 'student' && !namesApproved) return 'Student achievement';
  return String(record?.people || '');
}

export const ACHIEVEMENT_CSV_HEADERS = [
  'Academic year', 'Owner', 'People', 'Category', 'Title', 'Date', 'NBA criterion', 'Evidence', 'Description'
];

// Rows for toCsv, header first. Columns follow what an NBA SAR table asks for.
export function achievementCsvRows(list, { origin = '' } = {}) {
  const evidence = (url) => {
    const text = String(url || '');
    return origin && text.startsWith('/') ? `${origin}${text}` : text;
  };
  return [
    ACHIEVEMENT_CSV_HEADERS,
    ...sortAchievements(list).map((record) => [
      record.academicYear || '',
      ownerLabel(record.owner),
      record.people || '',
      categoryLabel(record.category),
      record.title || '',
      record.date || '',
      record.nbaCriterion || '',
      evidence(record.evidenceUrl),
      record.description || ''
    ])
  ];
}

export function emptyAchievementForm() {
  return {
    title: '',
    category: '',
    owner: 'faculty',
    people: '',
    date: '',
    description: '',
    evidenceUrl: '',
    nbaCriterion: ''
  };
}

export function achievementToForm(record = {}) {
  const form = emptyAchievementForm();
  for (const key of Object.keys(form)) {
    if (typeof record[key] === 'string') form[key] = record[key];
  }
  return form;
}

const EVIDENCE_URL = /^(https?:\/\/\S+|\/api\/files\/(?!\.+$)[\w.-]+)$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Returns the first problem as a sentence, or '' when the form can be submitted.
export function checkAchievementForm(form) {
  if (!String(form.title || '').trim()) return 'Fill in a title.';
  if (!Object.hasOwn(ACHIEVEMENT_CATEGORIES, form.category)) return 'Choose a category.';
  if (!Object.hasOwn(ACHIEVEMENT_OWNERS, form.owner)) return 'Choose whose achievement it is.';
  if (!String(form.people || '').trim()) return 'Fill in who it belongs to (names, or a team).';
  if (!ISO_DATE.test(String(form.date || '')) || !academicYearOf(form.date)) return 'Choose a valid date.';
  const url = String(form.evidenceUrl || '').trim();
  if (url && !EVIDENCE_URL.test(url)) {
    return 'Evidence link must start with https:// (for example a Drive link) or /api/files/, or be left empty.';
  }
  return '';
}

// The record fields as stored; academicYear always comes from the date.
export function achievementFields(form) {
  const fields = {
    title: form.title.trim(),
    category: form.category,
    owner: form.owner,
    people: form.people.trim(),
    date: form.date,
    academicYear: academicYearOf(form.date),
    description: String(form.description || '').trim()
  };
  const url = String(form.evidenceUrl || '').trim();
  const criterion = String(form.nbaCriterion || '').trim();
  fields.evidenceUrl = url;
  fields.nbaCriterion = criterion;
  return fields;
}

export const ACHIEVEMENT_LABELS = {
  title: 'Title',
  category: 'Category',
  owner: 'Owner',
  people: 'People',
  date: 'Date',
  academicYear: 'Academic year',
  description: 'Description',
  evidenceUrl: 'Evidence',
  nbaCriterion: 'NBA criterion'
};

// Review-card rows: changed fields only (all filled fields when adding), with readable values.
export function achievementDiffRows(fields, original) {
  const shown = (key, value) => {
    if (key === 'category') return categoryLabel(value);
    if (key === 'owner') return ownerLabel(value);
    return String(value ?? '');
  };
  return Object.entries(ACHIEVEMENT_LABELS)
    .filter(([key]) => (original ? String(fields[key] ?? '') !== String(original[key] ?? '') : fields[key]))
    .map(([key, label]) => [label, shown(key, fields[key]) || '(cleared)']);
}

// ---------- Outcomes (PEO, PO, PSO) ----------

export const OUTCOME_LISTS = [
  { key: 'peos', prefix: 'PEO', label: 'Programme Educational Objectives', short: 'PEOs' },
  { key: 'pos', prefix: 'PO', label: 'Programme Outcomes', short: 'POs' },
  { key: 'psos', prefix: 'PSO', label: 'Programme Specific Outcomes', short: 'PSOs' }
];

export const OUTCOME_TEXT_MAX = 600;

// Short titles of the twelve POs in NBA's earlier SAR format. Titles only: the official
// statements must be pasted in by faculty from the SAR format their visit uses.
export const NBA_PO_HEADINGS = [
  'Engineering knowledge',
  'Problem analysis',
  'Design/development of solutions',
  'Conduct investigations of complex problems',
  'Modern tool usage',
  'The engineer and society',
  'Environment and sustainability',
  'Ethics',
  'Individual and team work',
  'Communication',
  'Project management and finance',
  'Life-long learning'
];

// Any value in, { peos, pos, psos } of { id, text } out.
export function normalizeOutcomes(value) {
  const out = {};
  for (const { key } of OUTCOME_LISTS) {
    const list = isRecord(value) && Array.isArray(value[key]) ? value[key] : [];
    out[key] = list
      .filter(isRecord)
      .map((item) => ({ id: String(item.id ?? ''), text: String(item.text ?? '') }));
  }
  return out;
}

export function hasOutcomes(value) {
  const outcomes = normalizeOutcomes(value);
  return OUTCOME_LISTS.some(({ key }) => outcomes[key].length > 0);
}

// Ids follow the order on the page: PO1, PO2, ...
export function numberOutcomes(prefix, texts) {
  return texts.map((text, index) => ({ id: `${prefix}${index + 1}`, text: String(text ?? '').trim() }));
}

// Returns the first problem as a sentence, or ''. lists: { peos: [text], pos: [text], psos: [text] }.
export function checkOutcomeTexts(lists) {
  for (const { key, prefix } of OUTCOME_LISTS) {
    const texts = Array.isArray(lists?.[key]) ? lists[key] : [];
    for (let i = 0; i < texts.length; i += 1) {
      const text = String(texts[i] ?? '').trim();
      if (!text) return `${prefix}${i + 1} is empty. Fill it in or remove it.`;
      if (text.length > OUTCOME_TEXT_MAX) {
        return `${prefix}${i + 1} is ${text.length} characters; keep it to ${OUTCOME_TEXT_MAX}.`;
      }
    }
  }
  return '';
}

export function outcomesFromTexts(lists) {
  const out = {};
  for (const { key, prefix } of OUTCOME_LISTS) {
    out[key] = numberOutcomes(prefix, Array.isArray(lists?.[key]) ? lists[key] : []);
  }
  return out;
}

// Review-card rows: one per id that was added, changed or removed.
export function outcomeDiffRows(next, current) {
  const after = normalizeOutcomes(next);
  const before = normalizeOutcomes(current);
  const rows = [];
  for (const { key } of OUTCOME_LISTS) {
    const old = new Map(before[key].map((item) => [item.id, item.text]));
    const seen = new Set();
    for (const item of after[key]) {
      seen.add(item.id);
      if (old.get(item.id) !== item.text) rows.push([item.id, item.text]);
    }
    for (const item of before[key]) {
      if (!seen.has(item.id)) rows.push([item.id, '(removed)']);
    }
  }
  return rows;
}

export function outcomesUpdateOp(outcomes) {
  return { op: 'update', collection: 'outcomes', fields: normalizeOutcomes(outcomes) };
}
