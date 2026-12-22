// HOD appearance settings: pure helpers, no React. Defaults equal the site as it was before settings existed.
import { ACCENT_PRESETS, APPEARANCE_DEFAULTS, HOME_SECTIONS } from '../../shared/contentSchema.js';

const KNOWN = HOME_SECTIONS.map((s) => s.id);
const LOCKED = HOME_SECTIONS.filter((s) => s.locked).map((s) => s.id);

export const withAppearanceDefaults = (appearance) => ({ ...APPEARANCE_DEFAULTS, ...(appearance && typeof appearance === 'object' ? appearance : {}) });

/** Every section id in display order: the saved order first, any section it misses after, in default order. */
function orderedIds(appearance) {
  const order = withAppearanceDefaults(appearance).sectionOrder;
  const saved = Array.isArray(order) ? order : [];
  const seen = new Set();
  const out = [];
  for (const id of [...saved, ...KNOWN]) {
    if (KNOWN.includes(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  // The hero always opens the page and the footer always closes it.
  return ['hero', ...out.filter((id) => id !== 'hero' && id !== 'footer'), 'footer'];
}

export function isSectionVisible(appearance, id) {
  if (!KNOWN.includes(id)) return true;
  if (LOCKED.includes(id)) return true;
  const hidden = withAppearanceDefaults(appearance).hiddenSections;
  return !(Array.isArray(hidden) && hidden.includes(id));
}

// Anchors that live inside a section of another name.
const PARENT_SECTION = { 'events-section': 'projects-section', 'timetable-panel': 'student-hub-section' };

/** False when a link, button or search result would lead to a section the HOD has hidden. */
export const isTargetVisible = (appearance, target) => {
  const id = String(target || '').replace(/^#/, '');
  return isSectionVisible(appearance, PARENT_SECTION[id] || id);
};

/** Visible section ids, in order. Hero, notices hub and footer are always included. */
export function sectionOrder(appearance) {
  return orderedIds(appearance).filter((id) => isSectionVisible(appearance, id));
}

/** Sets the accent colour variables on <html>. The default preset removes them so index.css applies. */
export function applyAccent(appearance, root = document.documentElement) {
  const preset = ACCENT_PRESETS[withAppearanceDefaults(appearance).accent];
  if (!preset || preset === ACCENT_PRESETS.cobalt) {
    root.style.removeProperty('--cobalt');
    root.style.removeProperty('--cobalt-light');
    return;
  }
  root.style.setProperty('--cobalt', preset.cobalt);
  root.style.setProperty('--cobalt-light', preset.cobaltLight);
}

/** The banner to show today, or null when it is empty or past its last day (YYYY-MM-DD, inclusive). */
export function activeBanner(appearance, now = new Date()) {
  const banner = withAppearanceDefaults(appearance).banner;
  if (!banner || typeof banner.text !== 'string' || !banner.text.trim()) return null;
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  if (banner.until && today > banner.until) return null;
  return banner;
}

const LABELS = Object.fromEntries(HOME_SECTIONS.map((s) => [s.id, s.label]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Rows [label, "before -> after"] for what the form changes. */
export function appearanceDiffRows(before, after) {
  const rows = [];
  const show = (v) => (v === '' || v === undefined ? '(empty)' : Array.isArray(v) ? v.map((id) => LABELS[id] || id).join(', ') || '(none)' : String(v));
  const add = (label, a, b) => { if (!same(a, b)) rows.push([label, `${show(a)} -> ${show(b)}`]); };
  add('Accent colour', before.accent, after.accent);
  add('Headline intro', before.headline, after.headline);
  add('Banner text', before.banner.text, after.banner.text);
  add('Banner tone', before.banner.tone, after.banner.tone);
  add('Banner until', before.banner.until, after.banner.until);
  add('Section order', before.sectionOrder, after.sectionOrder);
  add('Hidden sections', before.hiddenSections, after.hiddenSections);
  return rows;
}
