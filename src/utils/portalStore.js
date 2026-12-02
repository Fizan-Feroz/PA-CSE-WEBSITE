// Client-side portal state & Local AI Vision parser
// Persists customizations to browser localStorage with JSON export support.

const STORAGE_KEY = 'pace_cse_portal_overrides_v1';

export function loadPortalOverrides() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { timetables: null, courses: null };
    return JSON.parse(raw);
  } catch {
    return { timetables: null, courses: null };
  }
}

export function savePortalOverrides(overrides) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent('pace-portal-updated'));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPortalOverrides() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('pace-portal-updated'));
  } catch {
    // Ignore
  }
}

export async function fetchLivePortalData(defaultTimetables, defaultCourses) {
  const local = loadPortalOverrides();
  return {
    timetables: local.timetables || defaultTimetables,
    courses: local.courses || defaultCourses,
    source: 'local'
  };
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve({ dataUrl: result, base64 });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function parseTimetableImageWithOllama({ base64, model = 'llama3.2-vision', sectionName = 'CSE-A' }) {
  const prompt = `Extract the college class timetable from this image for section "${sectionName}".
Return ONLY valid JSON matching this exact structure, with no markdown fences or extra text:
{
  "section": "${sectionName}",
  "semester": "Semester X",
  "room": "Room / Block",
  "schedule": [
    { "day": "MON", "slots": ["09:00 Subject (Code)", "10:00 Subject", "11:15 Subject", "02:00 Lab (LAB-101)"] }
  ]
}`;

  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        {
          role: 'user',
          content: prompt,
          images: [base64]
        }
      ]
    })
  });

  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}. Ensure model "${model}" is pulled.`);
  }

  const data = await res.json();
  const content = data?.message?.content || '';
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('Could not find valid JSON in model response.');
  }
  return JSON.parse(jsonMatch[0]);
}
