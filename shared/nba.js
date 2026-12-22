// Shared settings for the NBA records (achievements, placements, outcomes, alumni). Pure ESM.

// Student names are personal data. They stay off public pages until the college gives written
// approval for publishing student data; then set this to true.
export const STUDENT_NAMES_APPROVED = false;

export const ACHIEVEMENT_CATEGORIES = {
  publication: 'Publication',
  fdp: 'FDP / workshop attended',
  hackathon: 'Hackathon / competition',
  certification: 'Certification',
  award: 'Award',
  patent: 'Patent',
  grant: 'Funded project / grant',
  other: 'Other'
};

export const ACHIEVEMENT_OWNERS = { faculty: 'Faculty', student: 'Student' };

export const PLACEMENT_KINDS = {
  placement: 'Placement offer',
  internship: 'Internship',
  'higher-studies': 'Higher studies'
};

// Academic years run June to May, written like 2025-26.
export const ACADEMIC_YEAR = /^\d{4}-\d{2}$/;

export function academicYearOf(isoDate) {
  const [y, m] = String(isoDate).split('-').map(Number);
  if (!y || !m) return '';
  const start = m >= 6 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

// CSV with quoting, for exports that open in Excel.
export function toCsv(rows) {
  const cell = (v) => {
    const text = v === null || v === undefined ? '' : String(v);
    // A leading = + - @ would run as a formula in Excel.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
