// Display helpers for the opt-in alumni directory. Pure functions.

export const ALUMNI_FIELD_LIMITS = { name: 80, company: 100, role: 80, city: 60, profileUrl: 300 };
export const FIRST_BATCH_YEAR = 2000;

function isEntry(item) {
  return Boolean(item) && typeof item === 'object' && typeof item.name === 'string' && typeof item.batch === 'string';
}

// [[batch, entries sorted by name]], newest batch first.
export function groupAlumniByBatch(list) {
  const groups = new Map();
  for (const entry of (Array.isArray(list) ? list : []).filter(isEntry)) {
    if (!groups.has(entry.batch)) groups.set(entry.batch, []);
    groups.get(entry.batch).push(entry);
  }
  return [...groups]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([batch, people]) => [batch, people.sort((a, b) => a.name.localeCompare(b.name))]);
}

// "Role at Company · City", leaving out what was not given.
export function alumniLine(entry) {
  const job = entry.role && entry.company ? `${entry.role} at ${entry.company}` : entry.role || entry.company || '';
  return [job, entry.city].filter(Boolean).join(' · ');
}

// Only https links are shown or sent; anything else is dropped.
export function safeProfileUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return '';
  try {
    return new URL(url.trim()).protocol === 'https:' ? url.trim() : '';
  } catch {
    return '';
  }
}

// Checks the public form before it is sent. Returns '' or one sentence.
export function checkAlumniForm(form, nowYear) {
  const name = String(form.name ?? '').trim();
  if (name.length < 2) return 'Enter your name.';
  const batch = String(form.batch ?? '').trim();
  if (!/^\d{4}$/.test(batch) || Number(batch) < FIRST_BATCH_YEAR || Number(batch) > nowYear) {
    return `Batch is the year you graduated, ${FIRST_BATCH_YEAR} to ${nowYear}.`;
  }
  for (const [key, max] of Object.entries(ALUMNI_FIELD_LIMITS)) {
    if (String(form[key] ?? '').trim().length > max) return `Keep ${key === 'profileUrl' ? 'the profile link' : key} under ${max + 1} characters.`;
  }
  if (String(form.profileUrl ?? '').trim() && !safeProfileUrl(form.profileUrl)) {
    return 'The profile link must be a full https:// address, or left empty.';
  }
  if (form.consent !== true) return 'Tick the box to agree to being listed.';
  return '';
}
