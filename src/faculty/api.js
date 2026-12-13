export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const TOKEN_STORAGE_KEY = 'pace_cse_faculty_id_token';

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

export function sameEmail(a, b) {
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

export function storeToken(token) {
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
  if (me.role === 'hod') return true;
  if (proposal.needsRole === 'hod') return false;
  return sameEmail(me.email, proposal.by?.email);
}

export function canUserUndo(me, latestEntry, allProposals = []) {
  if (!me || !latestEntry) return false;
  if (me.role === 'hod') return true;
  if (!sameEmail(me.email, latestEntry.by?.email)) return false;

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
    throw err;
  }

  if (!parsed || typeof parsed !== 'object') {
    const err = new Error('Faculty API returned a non-JSON response. Check that "npm start" is running.');
    err.status = 502;
    throw err;
  }

  return parsed;
}

export function loginWithEmailPassword({ email, password }) {
  return apiRequest('/api/faculty-login', {
    method: 'POST',
    body: { email, password }
  });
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
