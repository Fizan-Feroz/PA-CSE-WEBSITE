// Browser-side helpers for the attainment panel. Only the course SETUP is ever stored or
// exported here; marks stay in React state and are gone when the page closes.
import { normalizeSetup, setupStorageKey } from '../../../../shared/attainment.js';

const PREFIX = 'pace-cse-attainment-setup:';

export function saveSetupLocal(setup) {
  const clean = normalizeSetup(setup);
  const key = setupStorageKey(clean);
  localStorage.setItem(key, JSON.stringify({ ...clean, savedAt: new Date().toISOString() }));
  return key;
}

export function loadSetupLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeSetup(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function removeSetupLocal(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage may be blocked; nothing to remove then.
  }
}

// [{ key, label, savedAt }] for every saved setup in this browser, newest first.
export function listSavedSetups() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(PREFIX)) continue;
      try {
        const s = JSON.parse(localStorage.getItem(key) || '{}');
        out.push({
          key,
          label: `${s.courseCode || '?'} · ${s.section || '?'} · ${s.kind === 'lab' ? 'Lab' : 'Theory'}${s.batch ? ` · ${s.batch}` : ''}`,
          savedAt: typeof s.savedAt === 'string' ? s.savedAt : ''
        });
      } catch {
        // Skip a damaged entry.
      }
    }
  } catch {
    return [];
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function downloadText(text, fileName, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function fileStem(setup) {
  const part = (v) => String(v || '').trim().replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return ['attainment', part(setup.courseCode), part(setup.section), setup.kind === 'lab' ? 'lab' : 'theory']
    .filter(Boolean)
    .join('-');
}

export function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsText(file);
  });
}
