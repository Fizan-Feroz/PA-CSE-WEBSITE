// Hands a snippet from the study packs to the Lab. It is only placed in the
// editor; the student still has to press Run.
const DRAFT_KEY = 'pace_cse_lab_draft';

export function saveDraft(language, code) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ language, code }));
  } catch {
    // Storage blocked: the Lab opens with its sample instead.
  }
}

export function readDraft() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY));
  } catch {
    return null;
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}
