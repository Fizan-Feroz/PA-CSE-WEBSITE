// VTU University Seat Number, term and section helpers. Used by the browser and the server.
// A USN reads <region digit><college code><admission year><branch><roll>,
// e.g. 4PA25CS012: region 4, college PA (PACE), admitted 2025, branch CS, roll 012.
// Rolls 400-499 are lateral-entry (diploma) students, who join in semester 3.
//
// Nothing here is authentication.

import { VTU_SCHEMES } from '../src/data/vtuSchemes.js';

const USN_PATTERN = /^([1-9])([A-Z]{2})(\d{2})([A-Z]{2})(\d{3})$/;
export const PACE_COLLEGE_CODE = 'PA';
export const CSE_BRANCH_CODE = 'CS';

// Which scheme a batch follows, by the year it started semester 1. The
// 2025 scheme applies to batches admitted from 2025-26; earlier batches back
// to 2022 follow the 2022 scheme. Students can correct this in the sign-in panel.
export function schemeForBatch(batchYear) {
  if (batchYear >= 2025) return '2025';
  if (batchYear >= 2022) return '2022';
  return null;
}

export function normalizeUsn(value) {
  return String(value || '').replace(/[\s-]/g, '').toUpperCase();
}

export function parseUsn(value) {
  const usn = normalizeUsn(value);
  const match = USN_PATTERN.exec(usn);
  if (!match) return { ok: false, usn, error: 'A USN looks like 4PA25CS012: 10 characters.' };
  const [, region, college, yy, branch, roll] = match;
  const admissionYear = 2000 + Number(yy);
  const rollNumber = Number(roll);
  const lateral = rollNumber >= 400 && rollNumber < 500;
  return {
    ok: true,
    usn,
    region,
    college,
    branch,
    roll,
    admissionYear,
    lateral,
    // Lateral entrants join the batch that started a year earlier
    batchYear: lateral ? admissionYear - 1 : admissionYear
  };
}

// VTU terms: odd semesters run roughly Aug-Jan, even semesters Feb-Jul.
export function currentTerm(now = new Date()) {
  const month = now.getMonth();
  const year = now.getFullYear();
  if (month >= 7) return { academicYear: year, odd: true };
  if (month === 0) return { academicYear: year - 1, odd: true };
  return { academicYear: year - 1, odd: false };
}

export function semesterForBatch(batchYear, now = new Date()) {
  const { academicYear, odd } = currentTerm(now);
  return (academicYear - batchYear) * 2 + (odd ? 1 : 2);
}

// Everything the hero needs to know about a student, from a saved profile.
export function describeStudent(profile, now = new Date()) {
  if (!profile?.usn) return null;
  const parsed = parseUsn(profile.usn);
  if (!parsed.ok) return null;
  const detectedSemester = semesterForBatch(parsed.batchYear, now);
  const detectedScheme = schemeForBatch(parsed.batchYear);
  const semester = profile.semester || detectedSemester;
  const scheme = profile.scheme || detectedScheme;
  let status = 'ok';
  if (parsed.branch !== CSE_BRANCH_CODE) status = 'other-branch';
  else if (semester > 8) status = 'alumni';
  else if (semester < 3) status = 'first-year';
  else if (!scheme || !VTU_SCHEMES[scheme]) status = 'old-scheme';
  return { ...parsed, semester, scheme, detectedSemester, detectedScheme, status };
}

// The three year groups currently in semesters 3-8, for visitors without a USN.
export function currentYearGroups(now = new Date()) {
  const { academicYear, odd } = currentTerm(now);
  return [2, 3, 4].map((year) => {
    const batchYear = academicYear - (year - 1);
    return {
      year,
      label: `${year === 2 ? '2nd' : year === 3 ? '3rd' : '4th'} year`,
      semester: (year - 1) * 2 + (odd ? 1 : 2),
      scheme: schemeForBatch(batchYear)
    };
  });
}

export function coursesFor(scheme, semester) {
  return VTU_SCHEMES[scheme]?.semesters?.[semester] || [];
}

// Academic term id for teaching assignments, for example "2026-odd".
export function termId(now = new Date()) {
  const { academicYear, odd } = currentTerm(now);
  return `${academicYear}-${odd ? 'odd' : 'even'}`;
}

// Sections are named as in timetables.json: CSE-3A is semester 3, section A.
export const SECTION_PATTERN = /^CSE-([1-8])([A-Z])$/;

export function semesterOfSection(section) {
  const match = SECTION_PATTERN.exec(String(section || ''));
  return match ? Number(match[1]) : null;
}

// The course with this code in that semester, in either scheme (or the given one).
export function findCourse(semester, code, scheme) {
  for (const id of scheme ? [scheme] : Object.keys(VTU_SCHEMES)) {
    const course = coursesFor(id, semester).find((c) => c.code === code);
    if (course) return { ...course, scheme: id };
  }
  return null;
}
