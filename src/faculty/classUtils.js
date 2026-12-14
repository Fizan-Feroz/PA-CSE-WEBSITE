import { semesterOfSection } from '../../shared/usn.js';
import { VTU_SCHEMES } from '../data/vtuSchemes.js';

export function normalizeSection(value) {
  return String(value || '').trim().toUpperCase();
}

// Every course code offered in this section's semester, in either scheme.
export function courseOptionsForSection(section) {
  const semester = semesterOfSection(normalizeSection(section));
  if (!semester || semester < 3 || semester > 8) return [];
  const seen = new Map();
  for (const scheme of Object.values(VTU_SCHEMES)) {
    for (const course of scheme.semesters?.[semester] || []) {
      if (!seen.has(course.code)) seen.set(course.code, course);
    }
  }
  return [...seen.values()].sort((a, b) => a.code.localeCompare(b.code));
}

// Accepts "usn,name" lines, with or without a header row. Commas after the first stay in the name.
export function parseStudentCsv(text) {
  const rows = [];
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const [rawUsn, ...rest] = trimmed.split(',');
    const usn = rawUsn.trim().replace(/^"|"$/g, '');
    const name = rest.join(',').trim().replace(/^"|"$/g, '');
    if (index === 0 && usn.toLowerCase() === 'usn') return;
    rows.push({ usn, name });
  });
  return rows;
}
