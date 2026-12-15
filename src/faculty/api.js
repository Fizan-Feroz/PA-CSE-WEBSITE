import {
  PERMISSIONS,
  GRANTABLE_PERMISSIONS,
  isActive,
  can
} from '../../shared/permissions.js';

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const TOKEN_STORAGE_KEY = 'pace_cse_faculty_id_token';
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

export function userCan(user, permission) {
  if (!isActive(user)) return false;
  if (Array.isArray(user?.effectivePermissions)) {
    return user.effectivePermissions.includes(permission);
  }
  return can(user, permission);
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/heic',
  'image/heif'
]);

const EXTENSION_MIME_MAP = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif'
};

export function sameUser(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  return Boolean(left && right && left === right);
}

export function decodeTokenPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token) {
  const payload = decodeTokenPayload(token);
  if (!payload || typeof payload.exp !== 'number') return false;
  return Date.now() >= payload.exp * 1000;
}

export function getStoredToken() {
  try {
    const token = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
    if (!token) return '';
    if (isTokenExpired(token)) {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

// Kept so requests still carry the session when sessionStorage is restricted.
let memoryToken = '';

export function storeToken(token) {
  memoryToken = token || '';
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // sessionStorage may be restricted; token remains in memory.
  }
}

export function clearStoredToken() {
  memoryToken = '';
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors.
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveMimeType(file) {
  const declared = (file?.type || '').toLowerCase();
  if (declared && ALLOWED_MIME_TYPES.has(declared)) {
    return declared === 'image/jpg' ? 'image/jpeg' : declared;
  }
  const extMatch = (file?.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  if (extMatch && EXTENSION_MIME_MAP[extMatch[1]]) {
    return EXTENSION_MIME_MAP[extMatch[1]];
  }
  return '';
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error(`Could not encode "${file.name}".`));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => {
      reject(new Error(`Failed to read "${file.name}".`));
    };
    reader.readAsDataURL(file);
  });
}

export async function readFilesAsAttachments(fileList, existing = []) {
  const files = Array.from(fileList || []);
  if (!files.length) return { added: [], error: '' };

  let runningTotal = existing.reduce((sum, item) => sum + (item.size || 0), 0);
  const candidates = [];

  for (const file of files) {
    const mimeType = resolveMimeType(file);
    if (!mimeType) {
      return {
        added: [],
        error: `Unsupported file "${file.name}". Attach PNG, JPG, WebP, HEIC, or PDF files only.`
      };
    }
    if (file.size === 0) {
      return {
        added: [],
        error: `File "${file.name}" is empty.`
      };
    }
    if (runningTotal + file.size > MAX_ATTACHMENT_BYTES) {
      return {
        added: [],
        error: `Total attachments exceed the 4 MB limit (${formatBytes(runningTotal + file.size)} selected).`
      };
    }
    runningTotal += file.size;
    candidates.push({ file, mimeType });
  }

  const added = await Promise.all(
    candidates.map(async ({ file, mimeType }, index) => {
      const data = await readFileAsBase64(file);
      return {
        localId: `${Date.now()}-${index}-${file.name}`,
        name: file.name,
        mimeType,
        size: file.size,
        data
      };
    })
  );

  return { added, error: '' };
}

export function canUserApprove(me, proposal) {
  if (!me || !proposal || proposal.status !== 'pending') return false;
  if (userCan(me, PERMISSIONS.APPROVE_ALL)) return true;
  if (proposal.needsRole === 'hod') return false;
  return sameUser(me.username, proposal.by?.username);
}

export function canUserUndo(me, latestEntry, allProposals = []) {
  if (!me || !latestEntry) return false;
  if (userCan(me, PERMISSIONS.APPROVE_ALL)) return true;
  if (!sameUser(me.username, latestEntry.by?.username)) return false;

  const linked = allProposals.find((p) => p?.id && p.id === latestEntry.proposalId);
  // The server is authoritative; this only hides UNDO when HOD was clearly needed.
  return linked?.needsRole !== 'hod' && latestEntry.needsRole !== 'hod';
}

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  let parsed = null;

  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const fallbackMessage = contentType.includes('text/html')
      ? 'Faculty API is not running at this origin. Start it with "npm start".'
      : rawText.slice(0, 200) || `Request failed with status ${response.status}`;
    const err = new Error(parsed?.error || fallbackMessage);
    err.status = response.status;
    err.code = typeof parsed?.code === 'string' ? parsed.code : '';
    throw err;
  }

  if (!parsed || typeof parsed !== 'object') {
    const err = new Error('Faculty API returned a non-JSON response. Check that "npm start" is running.');
    err.status = 502;
    err.code = '';
    throw err;
  }

  return parsed;
}

export function login({ username, password }) {
  return apiRequest('/api/faculty-login', {
    method: 'POST',
    body: { username, password }
  });
}

export function fetchMe(token) {
  return apiRequest('/api/me', { method: 'GET', token });
}

export function changeMyPassword(token, { currentPassword, newPassword }) {
  return apiRequest('/api/me/password', {
    method: 'POST',
    token,
    body: { currentPassword, newPassword }
  });
}

export function fetchAccounts(token) {
  return apiRequest('/api/accounts', { method: 'GET', token });
}

function cleanGrantablePermissions(permissions) {
  if (!Array.isArray(permissions)) return [];
  return Array.from(new Set(permissions.filter((p) => GRANTABLE_PERMISSIONS.includes(p))));
}

export function createAccount(token, { username, name, role, phone, directoryId, permissions }) {
  const payload = {
    username: String(username || '').trim().toLowerCase(),
    name: String(name || '').trim(),
    role
  };
  const trimmedPhone = typeof phone === 'string' ? phone.trim() : '';
  const trimmedDirectoryId = typeof directoryId === 'string' ? directoryId.trim() : '';
  const cleanPerms = cleanGrantablePermissions(permissions);

  if (trimmedPhone) payload.phone = trimmedPhone;
  if (trimmedDirectoryId) payload.directoryId = trimmedDirectoryId;
  if (cleanPerms.length > 0 && role !== 'hod') payload.permissions = cleanPerms;

  return apiRequest('/api/accounts', {
    method: 'POST',
    token,
    body: payload
  });
}

export function updateAccount(token, fields) {
  const payload = {
    username: String(fields?.username || '').trim().toLowerCase()
  };

  if (Object.hasOwn(fields, 'name')) payload.name = String(fields.name || '').trim();
  if (Object.hasOwn(fields, 'role')) payload.role = fields.role;
  if (Object.hasOwn(fields, 'phone')) payload.phone = String(fields.phone || '').trim();
  if (Object.hasOwn(fields, 'directoryId')) payload.directoryId = String(fields.directoryId || '').trim();
  if (Object.hasOwn(fields, 'permissions')) {
    payload.permissions =
      payload.role === 'hod' ? [] : cleanGrantablePermissions(fields.permissions);
  }
  if (Object.hasOwn(fields, 'active')) payload.active = Boolean(fields.active);

  return apiRequest('/api/accounts', {
    method: 'PATCH',
    token,
    body: payload
  });
}

export function resetAccountPassword(token, { username }) {
  return apiRequest('/api/accounts/reset', {
    method: 'POST',
    token,
    body: { username: String(username || '').trim().toLowerCase() }
  });
}

export function fetchLogs(token, { actor, action, from, to, limit, before } = {}) {
  const params = new URLSearchParams();
  if (actor && String(actor).trim()) params.set('actor', String(actor).trim());
  if (action && String(action).trim()) params.set('action', String(action).trim());
  if (from && String(from).trim()) params.set('from', String(from).trim());
  if (to && String(to).trim()) params.set('to', String(to).trim());
  if (limit !== undefined && limit !== null && limit !== '') params.set('limit', String(limit));
  if (before !== undefined && before !== null && before !== '') params.set('before', String(before));

  const query = params.toString();
  return apiRequest(query ? `/api/logs?${query}` : '/api/logs', { method: 'GET', token });
}

export async function fetchPublishedDirectory() {
  try {
    const res = await fetch('/api/content', { cache: 'no-store' });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
      return null;
    }
    const parsed = await res.json();
    const faculty = parsed?.collections?.faculty;
    return Array.isArray(faculty) ? faculty : null;
  } catch {
    return null;
  }
}

export function fetchProposals(token) {
  return apiRequest('/api/proposals', { method: 'GET', token });
}

export function sendChatMessage(token, { text, attachments }) {
  const cleanAttachments = (attachments || []).map(({ name, mimeType, data }) => ({
    name,
    mimeType,
    data
  }));
  return apiRequest('/api/chat', {
    method: 'POST',
    token,
    body: {
      text: text || '',
      attachments: cleanAttachments
    }
  });
}

export function decideProposal(token, { action, id }) {
  const payload = id ? { action, id } : { action };
  return apiRequest('/api/decide', {
    method: 'POST',
    token,
    body: payload
  });
}

// Teaching assignments, class teachers and student accounts (phase 2).
export function fetchAssignments(token) {
  return apiRequest('/api/assignments', { method: 'GET', token });
}

export function setAssignment(token, { section, courseCode, faculty }) {
  return apiRequest('/api/assignments', {
    method: 'PUT',
    token,
    body: { section, courseCode, faculty: faculty || '' }
  });
}

export function setClassTeacher(token, { section, faculty }) {
  return apiRequest('/api/class-teachers', {
    method: 'PUT',
    token,
    body: { section, faculty: faculty || '' }
  });
}

export function fetchStudents(token, { section } = {}) {
  const query = section ? `?section=${encodeURIComponent(section)}` : '';
  return apiRequest(`/api/students${query}`, { method: 'GET', token });
}

export function importStudents(token, { section, scheme, students }) {
  const body = { section, students };
  if (scheme) body.scheme = scheme;
  return apiRequest('/api/students/import', { method: 'POST', token, body });
}

export function updateStudent(token, { usn, ...fields }) {
  return apiRequest('/api/students', { method: 'PATCH', token, body: { usn, ...fields } });
}

export function resetStudentPassword(token, { usn }) {
  return apiRequest('/api/students/reset', { method: 'POST', token, body: { usn } });
}

export function fetchStudentActivity(token, { usn, limit, before } = {}) {
  return fetchLogs(token, { actor: `student:${String(usn || '').trim().toLowerCase()}`, limit, before });
}

// Announcements and events (phase 3). Submitting never publishes: it creates a pending
// proposal, and publishing goes through decideProposal when canApprove is true.
// The session is sent so that staff also get scheduled and expired notices.
export async function fetchContentCollections(token = getStoredToken() || memoryToken) {
  try {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch('/api/content', { cache: 'no-store', headers });
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
      return null;
    }
    const parsed = await res.json();
    const collections = parsed?.collections;
    return collections && typeof collections === 'object' ? collections : null;
  } catch {
    return null;
  }
}

export function submitContentOps(token, { ops, note }) {
  const body = { ops };
  if (note) body.note = note;
  return apiRequest('/api/submit', { method: 'POST', token, body });
}

// Gallery (phase 4). Uploads are stored right away but stay out of the public site until an
// album that uses them is approved through submitContentOps. Unused uploads are removed after 24 h.
export function uploadGalleryPhoto(token, { name, data, thumb }) {
  return apiRequest('/api/uploads', {
    method: 'POST',
    token,
    body: { name, data, thumb }
  });
}

// HOD only: deletes both files now and removes the photo from published albums.
export function deleteGalleryPhoto(token, { id }) {
  return apiRequest('/api/uploads', { method: 'DELETE', token, body: { id } });
}
