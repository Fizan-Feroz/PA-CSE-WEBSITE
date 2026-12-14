// Browser side of the USN helpers: the shared rules plus the saved profile.
import { parseUsn } from '../../shared/usn.js';

export {
  CSE_BRANCH_CODE, PACE_COLLEGE_CODE, coursesFor, currentTerm, currentYearGroups, describeStudent,
  findCourse, normalizeUsn, parseUsn, schemeForBatch, SECTION_PATTERN, semesterForBatch, semesterOfSection, termId
} from '../../shared/usn.js';

// Saved in this browser only
const STORAGE_KEY = 'pace-cse-student';

export function loadStudentProfile() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const profile = raw ? JSON.parse(raw) : null;
    return profile && parseUsn(profile.usn).ok ? profile : null;
  } catch {
    return null;
  }
}

export function saveStudentProfile(profile) {
  try {
    if (profile) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked (private mode); the profile then lasts this visit.
  }
}
