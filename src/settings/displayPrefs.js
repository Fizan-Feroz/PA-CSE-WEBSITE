// Visitor display settings: saved in this browser only, applied as data attributes on <html>.
const KEY = 'pace-display-settings';
// Fired whenever the settings are applied, so animation can stop or start at once.
export const SETTINGS_EVENT = 'pace-display-settings';

export const TEXT_SIZES = ['normal', 'large', 'larger'];
export const MOTION = ['system', 'reduce', 'full'];
export const SPACING = ['normal', 'compact'];
export const DEFAULT_SETTINGS = { textSize: 'normal', contrast: false, motion: 'system', spacing: 'normal' };

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

export function cleanSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    textSize: pick(r.textSize, TEXT_SIZES, DEFAULT_SETTINGS.textSize),
    contrast: r.contrast === true,
    motion: pick(r.motion, MOTION, DEFAULT_SETTINGS.motion),
    spacing: pick(r.spacing, SPACING, DEFAULT_SETTINGS.spacing)
  };
}

export function loadSettings() {
  try {
    return cleanSettings(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    const clean = cleanSettings(settings);
    if (JSON.stringify(clean) === JSON.stringify(DEFAULT_SETTINGS)) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    // Storage blocked: the choice still applies until the page closes.
  }
}

/** True when animation should stop: the visitor asked, or they left it on "system" and the OS asks. */
export function motionReduced(settings = loadSettings()) {
  if (settings.motion === 'reduce') return true;
  if (settings.motion === 'full') return false;
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function applySettings(settings = loadSettings(), root = document.documentElement) {
  root.dataset.textSize = settings.textSize;
  root.dataset.contrast = settings.contrast ? 'high' : 'normal';
  root.dataset.motion = settings.motion;
  root.dataset.spacing = settings.spacing;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SETTINGS_EVENT));
}

// Runs on import, before the first render, on every route.
if (typeof document !== 'undefined') applySettings();
