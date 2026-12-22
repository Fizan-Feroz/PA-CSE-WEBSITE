// Placement and higher-studies records: counts only, never student names. Pure functions, shared
// by the faculty panel and the public section, so the totals read the same in both places.
import { PLACEMENT_KINDS, academicYearOf } from '../../../shared/nba.js';

export const KIND_OPTIONS = Object.entries(PLACEMENT_KINDS).map(([value, label]) => ({ value, label }));

const CTC_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;
const companyKey = (name) => String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export const companyLabel = (kind) => (kind === 'higher-studies' ? 'University / programme' : 'Company');

export function isPlacementRecord(item) {
  return Boolean(item) && typeof item === 'object' && typeof item.academicYear === 'string'
    && typeof item.company === 'string' && Object.hasOwn(PLACEMENT_KINDS, item.kind)
    && Number.isFinite(item.offers);
}

// Newest first.
export function yearsWithRecords(records) {
  const years = new Set((Array.isArray(records) ? records : []).filter(isPlacementRecord).map((r) => r.academicYear));
  return [...years].sort((a, b) => b.localeCompare(a));
}

// The current academic year (June to May) and the ones before it, newest first.
export function recentAcademicYears(now = new Date(), count = 6) {
  const current = academicYearOf(now.toISOString().slice(0, 10));
  const start = Number(current.slice(0, 4));
  return Array.from({ length: count }, (_, i) => {
    const y = start - i;
    return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  });
}

export function recordsForYear(records, year) {
  return (Array.isArray(records) ? records : [])
    .filter((r) => isPlacementRecord(r) && r.academicYear === year)
    .sort((a, b) => (a.kind === b.kind ? b.offers - a.offers || a.company.localeCompare(b.company)
      : Object.keys(PLACEMENT_KINDS).indexOf(a.kind) - Object.keys(PLACEMENT_KINDS).indexOf(b.kind)));
}

// offers: placement offers; companies: distinct recruiters (placements and internships);
// internships and higherStudies: counts; highestCtc: highest placement CTC in LPA, 0 when none given.
export function placementTotals(records, year) {
  const rows = recordsForYear(records, year);
  const sum = (kind) => rows.filter((r) => r.kind === kind).reduce((total, r) => total + r.offers, 0);
  const companies = new Set(rows.filter((r) => r.kind !== 'higher-studies').map((r) => companyKey(r.company)));
  const ctcs = rows.filter((r) => r.kind === 'placement' && r.ctcLpa).map((r) => Number(r.ctcLpa)).filter((n) => n > 0);
  return {
    offers: sum('placement'),
    companies: companies.size,
    internships: sum('internship'),
    higherStudies: sum('higher-studies'),
    highestCtc: ctcs.length ? Math.max(...ctcs) : 0
  };
}

export function emptyPlacementForm() {
  return { company: '', kind: 'placement', offers: '1', ctcLpa: '', notes: '' };
}

export function placementToForm(record) {
  return {
    company: record.company || '',
    kind: record.kind || 'placement',
    offers: String(record.offers ?? ''),
    ctcLpa: record.ctcLpa || '',
    notes: record.notes || ''
  };
}

// Returns the first problem as a sentence, or '' when the form can be submitted.
export function checkPlacementForm(form) {
  if (!String(form.company ?? '').trim()) {
    return form.kind === 'higher-studies' ? 'Fill in the university or programme.' : 'Fill in the company.';
  }
  if (!Object.hasOwn(PLACEMENT_KINDS, form.kind)) return 'Choose a kind.';
  const offers = String(form.offers ?? '').trim();
  if (!/^\d+$/.test(offers) || Number(offers) < 1) return 'Offers must be a whole number, 1 or more.';
  const ctc = String(form.ctcLpa ?? '').trim();
  if (form.kind !== 'higher-studies' && ctc && (!CTC_PATTERN.test(ctc) || !(Number(ctc) > 0))) {
    return 'CTC must be a number in lakhs per annum, like 4.5, or left empty.';
  }
  return '';
}

export function placementFields(form, academicYear) {
  return {
    academicYear,
    company: String(form.company).trim().replace(/\s+/g, ' '),
    kind: form.kind,
    offers: Number(String(form.offers).trim()),
    ctcLpa: form.kind === 'higher-studies' ? '' : String(form.ctcLpa ?? '').trim(),
    notes: String(form.notes ?? '').trim()
  };
}

export const PLACEMENT_LABELS = {
  academicYear: 'Academic year',
  company: 'Company / university',
  kind: 'Kind',
  offers: 'Offers',
  ctcLpa: 'CTC (LPA)',
  notes: 'Notes'
};

// Rows for the review card, with the kind spelt out.
export function placementReviewRows(fields) {
  return Object.entries(PLACEMENT_LABELS)
    .map(([key, label]) => [label, key === 'kind' ? PLACEMENT_KINDS[fields.kind] : fields[key]])
    .filter(([, value]) => value !== '' && value !== undefined);
}

// Header plus one row per record, oldest year first, for toCsv.
export function placementCsvRows(records) {
  const rows = (Array.isArray(records) ? records : []).filter(isPlacementRecord)
    .sort((a, b) => a.academicYear.localeCompare(b.academicYear) || a.kind.localeCompare(b.kind)
      || a.company.localeCompare(b.company));
  return [
    Object.values(PLACEMENT_LABELS),
    ...rows.map((r) => [r.academicYear, r.company, PLACEMENT_KINDS[r.kind], r.offers, r.ctcLpa || '', r.notes || ''])
  ];
}

export function formatLpa(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? `${String(n)} LPA` : '';
}
