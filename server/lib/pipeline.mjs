import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { can, canSignIn, isActive, PERMISSIONS } from '../../shared/permissions.js';
import {
  isCoordinator,
  normalizePhone,
  toPublicAccount,
  withoutCoordinatorExtras
} from './accounts.mjs';
import { COLLECTIONS } from '../../shared/contentSchema.js';
import { safeRecordActivity } from './activity.mjs';
import { missingPhotoError } from './uploads.mjs';
import {
  validateOps,
  requiredRole,
  canApprove,
  applyOps,
  buildPreview,
  sameUser,
  isPlainObject
} from './ops.mjs';

export { normalizePhone };

export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;
export const MAX_ATTACHMENT_COUNT = 10;
export const MAX_MESSAGE_CHARS = 20000;
export const MAX_SUBMIT_OPS = 20;
export const MAX_SUBMIT_NOTE_CHARS = 1000;
// What the submission forms (POST /api/submit) may change.
const COORDINATOR_COLLECTIONS = ['notices', 'events', 'gallery', 'achievements'];
const SUBMIT_COLLECTIONS = [
  'notices', 'events', 'gallery', 'labs', 'quickLinks', 'milestones', 'collegeInfo',
  'achievements', 'placements', 'outcomes', 'labExercises', 'alumni', 'appearance'
];

export const HTTP_STATUS = Symbol('httpStatus');

const COLLECTION_FILES = {
  notices: 'notices.json',
  events: 'events.json',
  timetables: 'timetables.json',
  projects: 'projects.json',
  guides: 'guides.json',
  faculty: 'faculty.json',
  courses: 'courses.json',
  collegeInfo: 'collegeInfo.json',
  gallery: 'gallery.json',
  labs: 'labs.json',
  quickLinks: 'quickLinks.json',
  milestones: 'milestones.json',
  achievements: 'achievements.json',
  placements: 'placements.json',
  outcomes: 'outcomes.json',
  labExercises: 'labExercises.json',
  alumni: 'alumni.json',
  appearance: 'appearance.json'
};

export const ALLOWED_MIME_EXT = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif'
};

export class PipelineError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'PipelineError';
    this.status = status;
    if (code) {
      this.code = code;
    }
  }
}

export async function loadBaseContent(contentDir) {
  const dir =
    contentDir ||
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/data/content');
  const entries = await Promise.all(
    Object.entries(COLLECTION_FILES).map(async ([key, filename]) => {
      const raw = await fs.readFile(path.join(dir, filename), 'utf8');
      return [key, JSON.parse(raw)];
    })
  );
  return Object.fromEntries(entries);
}

export function overlayPublishedContent(baseContent, publishedCollections) {
  const next = structuredClone(baseContent);
  if (!isPlainObject(publishedCollections)) return next;

  for (const key of Object.keys(COLLECTION_FILES)) {
    if (!Object.hasOwn(publishedCollections, key)) continue;
    const val = publishedCollections[key];
    if (COLLECTIONS[key]?.kind === 'object') {
      if (isPlainObject(val)) {
        next[key] = { ...next[key], ...structuredClone(val) };
      }
    } else if (Array.isArray(val)) {
      next[key] = structuredClone(val);
    }
  }
  return next;
}

function normalizeAttachments(rawAttachments) {
  if (rawAttachments === undefined || rawAttachments === null) return [];
  if (!Array.isArray(rawAttachments)) {
    throw new PipelineError(400, 'attachments must be an array.');
  }
  if (rawAttachments.length > MAX_ATTACHMENT_COUNT) {
    throw new PipelineError(400, `Too many attachments (max ${MAX_ATTACHMENT_COUNT}).`);
  }

  let totalBytes = 0;
  const prepared = [];

  for (const item of rawAttachments) {
    if (!isPlainObject(item)) {
      throw new PipelineError(400, 'Each attachment must be an object.');
    }
    const rawMime = typeof item.mimeType === 'string' ? item.mimeType.trim().toLowerCase() : '';
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const ext = ALLOWED_MIME_EXT[mimeType];
    if (!ext) {
      throw new PipelineError(
        400,
        `Unsupported attachment MIME type "${rawMime || 'unknown'}". Only PNG, JPG, WebP, HEIC, HEIF, and PDF are allowed.`
      );
    }

    if (typeof item.data !== 'string' || !item.data.trim()) {
      throw new PipelineError(400, 'Attachment data must be a non-empty base64 string.');
    }
    const maxEncodedChars = Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 64;
    if (item.data.length > maxEncodedChars * 2) {
      throw new PipelineError(400, 'Total attachments exceed the 4 MB limit.');
    }
    const cleanBase64 = item.data.replace(/\s+/g, '');
    if (cleanBase64.length > maxEncodedChars) {
      throw new PipelineError(400, 'Total attachments exceed the 4 MB limit.');
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64) || cleanBase64.length % 4 !== 0) {
      throw new PipelineError(400, `Attachment "${item.name || 'file'}" contains invalid base64 data.`);
    }

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      throw new PipelineError(400, `Attachment "${item.name || 'file'}" is empty.`);
    }

    totalBytes += buffer.length;
    if (totalBytes > MAX_ATTACHMENT_BYTES) {
      throw new PipelineError(400, 'Total attachments exceed the 4 MB limit.');
    }

    const id = `${crypto.randomUUID()}.${ext}`;
    prepared.push({
      id,
      url: `/api/files/${id}`,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `attachment.${ext}`,
      mimeType,
      size: buffer.length,
      base64: cleanBase64,
      buffer
    });
  }

  return prepared;
}

function collectReferencedStrings(value, out = new Set()) {
  if (typeof value === 'string') {
    out.add(value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectReferencedStrings(item, out));
  } else if (isPlainObject(value)) {
    Object.values(value).forEach((v) => collectReferencedStrings(v, out));
  }
  return out;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (typeof a === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

function findCurrentRecord(content, collection, id) {
  if (COLLECTIONS[collection]?.kind === 'object') return content[collection];
  const idField = collection === 'timetables' ? 'section' : collection === 'courses' ? 'code' : 'id';
  const list = content[collection];
  if (!Array.isArray(list)) return undefined;
  return list.find((item) => item?.[idField] === id);
}

function checkStaleness(proposal, currentContent) {
  if (!Array.isArray(proposal.preview)) return '';
  const checked = new Set();

  for (const item of proposal.preview) {
    const key = `${item.collection}:${item.id ?? ''}`;
    if (checked.has(key)) continue;
    checked.add(key);

    const live = findCurrentRecord(currentContent, item.collection, item.id);
    if (item.op === 'add') {
      if (live !== undefined) {
        return `Proposal is stale: ${item.collection}/${item.id} already exists.`;
      }
    } else if (item.op === 'update' || item.op === 'remove') {
      if (live === undefined) {
        return `Proposal is stale: ${item.collection}/${item.id || ''} no longer exists.`;
      }
      if (!deepEqual(live, item.before)) {
        return `Proposal is stale: ${item.collection}/${item.id || ''} changed after this proposal was drafted.`;
      }
    }
  }
  return '';
}

// One line for history and WhatsApp, e.g. 'add notice "Lab timings"'.
function describeOps(preview) {
  const text = preview
    .map((item) => {
      const title = (item.after || item.before)?.title || item.id;
      const what = `${item.op} ${item.collection.replace(/s$/, '')}`;
      // Single-record collections (college info, appearance) have no id to name.
      return title ? `${what} "${title}"` : what;
    })
    .join(', ');
  return text.length > 200 ? `${text.slice(0, 197)}...` : text;
}

function failResult(status, error) {
  const result = { ok: false, error };
  Object.defineProperty(result, HTTP_STATUS, { value: status, enumerable: false });
  return result;
}

export function createPipeline({ store, agent, baseContent, activity = null, assignedCourses = null }) {
  if (!store) throw new Error('store is required');
  if (!baseContent) throw new Error('baseContent is required');

  async function findUser(query) {
    return withoutCoordinatorExtras(await findEntry(query));
  }

  async function findEntry({ username, phone } = {}) {
    const allowlist = await store.getAllowlist();
    if (!Array.isArray(allowlist)) return null;

    if (typeof username === 'string' && username.trim()) {
      const target = username.trim().toLowerCase();
      return (
        allowlist.find(
          (entry) =>
            entry &&
            typeof entry.username === 'string' &&
            entry.username.trim().toLowerCase() === target
        ) || null
      );
    }

    const targetPhone = normalizePhone(phone);
    if (targetPhone) {
      return (
        allowlist.find(
          (entry) => entry && normalizePhone(entry.phone) === targetPhone
        ) || null
      );
    }

    return null;
  }

  // Without content.approveAll, course changes are limited to the courses assigned this term.
  async function unassignedCourses(user, ops) {
    if (!assignedCourses || can(user, PERMISSIONS.APPROVE_ALL)) return [];
    const codes = (Array.isArray(ops) ? ops : [])
      .filter((op) => op?.collection === 'courses')
      .map((op) => op.id);
    if (codes.length === 0) return [];
    const assigned = new Set(await assignedCourses(user.username));
    return [...new Set(codes)].filter((code) => !assigned.has(code));
  }

  function denyUnassigned(user, action, target) {
    safeRecordActivity(activity, {
      actor: user.username,
      action,
      target,
      result: 'denied',
      detail: 'course_not_assigned'
    });
  }

  const unassignedMessage = (codes) =>
    `You can only change courses assigned to you. Not assigned: ${codes.join(', ')}.`;

  async function getPublishedContent() {
    const state = await store.getContent();
    return {
      version: Number(state?.version) || 0,
      collections: isPlainObject(state?.collections) ? state.collections : {}
    };
  }

  function assertCanSubmit(user) {
    if (!isActive(user) || !can(user, PERMISSIONS.SUBMIT_CONTENT)) {
      if (user?.username) {
        safeRecordActivity(activity, {
          actor: user.username,
          action: 'proposal.submit',
          target: '',
          result: 'denied',
          detail: 'forbidden'
        });
      }
      throw new PipelineError(403, 'Authorized user is required.');
    }
  }

  // The one path to a pending proposal, for AI drafts and the submission forms alike.
  // Returns { errors } when the ops fail validation, else { proposal }.
  async function createProposal({
    user,
    ops,
    content,
    source,
    message,
    summary = '',
    attachments = []
  }) {
    const validation = validateOps(ops, content);
    if (!validation.ok) return { errors: validation.errors };

    if (isCoordinator(user) && ops.some((op) => !COORDINATOR_COLLECTIONS.includes(op.collection))) {
      throw new PipelineError(403, 'Coordinators can only submit notices, events and gallery albums.');
    }

    const unassigned = await unassignedCourses(user, ops);
    if (unassigned.length > 0) {
      denyUnassigned(user, 'proposal.submit', '');
      throw new PipelineError(403, unassignedMessage(unassigned));
    }

    // Server computes role and preview independently of model output.
    const preview = buildPreview(content, ops);
    const needsRole = requiredRole(ops, preview);

    // Save any uploaded attachments whose /api/files/:id URL was referenced in ops.
    const referenced = collectReferencedStrings(ops);
    for (const att of attachments) {
      if (referenced.has(att.url)) {
        await store.saveFile({
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          buffer: att.buffer
        });
      }
    }

    const proposal = {
      id: `prop-${crypto.randomUUID()}`,
      status: 'pending',
      createdAt: new Date().toISOString(),
      by: {
        username: user.username,
        name: user.name,
        role: user.role
      },
      source,
      message,
      summary: summary || describeOps(preview),
      ops: structuredClone(ops),
      preview,
      needsRole
    };

    await store.transact(async (tx) => {
      // Checked under the lock, so the unused-upload cleanup cannot run in between.
      const missing = await missingPhotoError(tx, preview);
      if (missing) throw new PipelineError(400, missing);
      const proposals = await tx.readProposals();
      proposals.push(proposal);
      await tx.writeProposals(proposals);
    });

    const opsSummary = ops.map((o) => `${o.op}:${o.collection}`).join(',');
    safeRecordActivity(activity, {
      actor: user.username,
      action: 'proposal.submit',
      target: proposal.id,
      result: 'ok',
      detail: `source=${source}; ops=${opsSummary}; needsRole=${needsRole}`
    });

    return { proposal };
  }

  async function submit({ user, ops, note }) {
    assertCanSubmit(user);
    if (note !== undefined && typeof note !== 'string') {
      throw new PipelineError(400, 'note must be a string.');
    }
    const message = (note || '').trim();
    if (message.length > MAX_SUBMIT_NOTE_CHARS) {
      throw new PipelineError(400, `note exceeds ${MAX_SUBMIT_NOTE_CHARS} characters.`);
    }
    if (!Array.isArray(ops) || ops.length === 0 || ops.length > MAX_SUBMIT_OPS) {
      throw new PipelineError(400, `ops must be a list of 1 to ${MAX_SUBMIT_OPS} operations.`);
    }
    if (!ops.every((op) => isPlainObject(op) && SUBMIT_COLLECTIONS.includes(op.collection))) {
      throw new PipelineError(400, 'Only notices, events and gallery albums can be submitted here.');
    }

    const publishedState = await getPublishedContent();
    const content = overlayPublishedContent(baseContent, publishedState.collections);
    const { errors, proposal } = await createProposal({
      user,
      ops,
      content,
      source: 'form',
      message
    });
    if (errors) throw new PipelineError(400, errors.join('; '));

    return { proposal, canApprove: canApprove(user, proposal) };
  }

  async function propose({ user, text = '', attachments = [], source = 'web' }) {
    assertCanSubmit(user);
    if (source !== 'web' && source !== 'whatsapp') {
      throw new PipelineError(400, 'Invalid proposal source.');
    }

    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (cleanText.length > MAX_MESSAGE_CHARS) {
      throw new PipelineError(400, `Message exceeds ${MAX_MESSAGE_CHARS} characters.`);
    }

    const preparedAttachments = normalizeAttachments(attachments);
    if (!cleanText && preparedAttachments.length === 0) {
      throw new PipelineError(400, 'Provide a message or at least one image/PDF attachment.');
    }

    if (!agent || typeof agent.proposeOps !== 'function') {
      throw new PipelineError(500, 'Content agent is not configured.');
    }

    const publishedState = await getPublishedContent();
    const currentContent = overlayPublishedContent(baseContent, publishedState.collections);

    let agentResult;
    try {
      agentResult = await agent.proposeOps({
        text: cleanText,
        attachments: preparedAttachments,
        content: currentContent,
        source
      });
    } catch (err) {
      // Surface the cause (bad key, unknown model, quota) instead of a bare 500.
      console.error('[pipeline] AI request failed:', err?.message || err);
      const status = /\((\d{3})\)/.exec(String(err?.message))?.[1];
      throw new PipelineError(502, status
        ? `The AI service returned error ${status}. Check GEMINI_API_KEY, GEMINI_MODEL and quota.`
        : 'The AI service did not respond properly. Check the server log and try again.');
    }

    const reply =
      typeof agentResult?.reply === 'string' && agentResult.reply.trim()
        ? agentResult.reply.trim()
        : 'Reviewed your request.';
    const summary =
      typeof agentResult?.summary === 'string' ? agentResult.summary.trim() : '';
    const ops = Array.isArray(agentResult?.ops) ? agentResult.ops : [];

    if (ops.length === 0) {
      return { reply, proposal: null };
    }

    const { errors, proposal } = await createProposal({
      user,
      ops,
      content: currentContent,
      source,
      message: cleanText,
      summary: summary || 'Proposed content update',
      attachments: preparedAttachments
    });
    if (errors) {
      return {
        reply: `${reply}\n\nNo proposal was created because the drafted change failed validation: ${errors.join('; ')}`,
        proposal: null
      };
    }

    return { reply, proposal };
  }

  async function decide({ user, action, id }) {
    if (
      !isActive(user) ||
      (!can(user, PERMISSIONS.APPROVE_OWN) && !can(user, PERMISSIONS.APPROVE_ALL))
    ) {
      if (user?.username && (action === 'approve' || action === 'reject' || action === 'undo')) {
        safeRecordActivity(activity, {
          actor: user.username,
          action: `proposal.${action}`,
          target: typeof id === 'string' ? id : '',
          result: 'denied',
          detail: 'forbidden'
        });
      }
      return failResult(403, 'Authorized user is required.');
    }
    if (action !== 'approve' && action !== 'reject' && action !== 'undo') {
      return failResult(400, 'Action must be "approve", "reject", or "undo".');
    }

    return store.transact(async (tx) => {
      if (action === 'undo') {
        const history = await tx.readHistory();
        const published = await tx.readContent();
        const snapshots = await tx.readSnapshots();
        const proposals = await tx.readProposals();

        if (!Array.isArray(history) || history.length === 0 || !(Number(published?.version) > 0)) {
          return failResult(400, 'No published updates to undo.');
        }

        const sorted = [...history].sort(
          (a, b) => (Number(b?.version) || 0) - (Number(a?.version) || 0)
        );
        const latest = sorted[0];
        const linked = proposals.find((p) => p?.id && p.id === latest.proposalId);
        const neededRole = linked ? requiredRole(linked.ops, linked.preview) : latest.needsRole || 'hod';
        const undoTarget = latest.proposalId || `version:${latest.version}`;

        if (!can(user, PERMISSIONS.APPROVE_ALL)) {
          if (neededRole === 'hod') {
            safeRecordActivity(activity, {
              actor: user.username,
              action: 'proposal.undo',
              target: undoTarget,
              result: 'denied',
              detail: 'forbidden'
            });
            return failResult(403, 'Only HOD can undo an HOD-level update.');
          }
          if (!can(user, PERMISSIONS.APPROVE_OWN) || !sameUser(user.username, latest.by?.username)) {
            safeRecordActivity(activity, {
              actor: user.username,
              action: 'proposal.undo',
              target: undoTarget,
              result: 'denied',
              detail: 'forbidden'
            });
            return failResult(403, 'You can only undo your own published updates.');
          }
        }

        const versionKey = String(latest.version);
        const snapshot = snapshots?.[versionKey];
        if (!snapshot || !isPlainObject(snapshot.collections)) {
          return failResult(500, 'Snapshot for the latest version is missing.');
        }

        const restoredState = {
          version: Number(snapshot.version) || 0,
          collections: structuredClone(snapshot.collections)
        };
        const nextHistory = history.filter((entry) => entry?.version !== latest.version);
        const nextSnapshots = { ...snapshots };
        delete nextSnapshots[versionKey];

        await tx.writeContent(restoredState);
        await tx.writeHistory(nextHistory);
        await tx.writeSnapshots(nextSnapshots);

        safeRecordActivity(activity, {
          actor: user.username,
          action: 'proposal.undo',
          target: undoTarget,
          result: 'ok',
          detail: `version=${latest.version}->${restoredState.version}`
        });

        return {
          ok: true,
          version: restoredState.version
        };
      }

      if (typeof id !== 'string' || !id.trim()) {
        return failResult(400, 'Proposal id is required.');
      }

      const proposals = await tx.readProposals();
      const index = proposals.findIndex((p) => p?.id === id);
      if (index === -1) {
        return failResult(400, 'Proposal not found.');
      }

      const proposal = proposals[index];
      if (proposal.status !== 'pending') {
        return failResult(400, `Proposal is already ${proposal.status}.`);
      }

      const computedRole = requiredRole(proposal.ops, proposal.preview);
      if (!canApprove(user, { ...proposal, needsRole: computedRole })) {
        safeRecordActivity(activity, {
          actor: user.username,
          action: `proposal.${action}`,
          target: proposal.id,
          result: 'denied',
          detail: 'forbidden'
        });
        return failResult(403, 'You do not have permission to decide on this proposal.');
      }

      const unassigned = action === 'approve' ? await unassignedCourses(user, proposal.ops) : [];
      if (unassigned.length > 0) {
        denyUnassigned(user, 'proposal.approve', proposal.id);
        return failResult(403, unassignedMessage(unassigned));
      }

      const now = new Date().toISOString();

      if (action === 'reject') {
        const updatedProposal = {
          ...proposal,
          needsRole: computedRole,
          status: 'rejected',
          rejectedAt: now,
          rejectedBy: { username: user.username, name: user.name }
        };
        proposals[index] = updatedProposal;
        await tx.writeProposals(proposals);
        safeRecordActivity(activity, {
          actor: user.username,
          action: 'proposal.reject',
          target: updatedProposal.id,
          result: 'ok',
          detail: ''
        });
        return { ok: true, proposal: updatedProposal };
      }

      // action === 'approve'
      const publishedState = await tx.readContent();
      const existingCollections = isPlainObject(publishedState?.collections)
        ? publishedState.collections
        : {};
      const currentVersion = Number(publishedState?.version) || 0;
      const currentContent = overlayPublishedContent(baseContent, existingCollections);

      const staleError = checkStaleness(proposal, currentContent);
      if (staleError) {
        return failResult(400, staleError);
      }

      const recheck = validateOps(proposal.ops, currentContent);
      if (!recheck.ok) {
        return failResult(400, `Proposal failed validation at approval: ${recheck.errors.join('; ')}`);
      }

      const missing = await missingPhotoError(tx, buildPreview(currentContent, proposal.ops));
      if (missing) {
        return failResult(400, missing);
      }

      const nextContent = applyOps(currentContent, proposal.ops);
      const nextCollections = structuredClone(existingCollections);
      for (const op of proposal.ops) {
        nextCollections[op.collection] = structuredClone(nextContent[op.collection]);
      }

      const nextVersion = currentVersion + 1;
      const history = await tx.readHistory();
      const snapshots = await tx.readSnapshots();

      const updatedProposal = {
        ...proposal,
        needsRole: computedRole,
        status: 'published',
        publishedAt: now,
        publishedVersion: nextVersion,
        approvedBy: { username: user.username, name: user.name }
      };
      proposals[index] = updatedProposal;

      snapshots[String(nextVersion)] = {
        version: currentVersion,
        collections: structuredClone(existingCollections)
      };

      history.push({
        version: nextVersion,
        at: now,
        by: { username: proposal.by.username, name: proposal.by.name },
        approvedBy: { username: user.username, name: user.name },
        summary: proposal.summary,
        proposalId: proposal.id,
        needsRole: computedRole
      });

      await tx.writeSnapshots(snapshots);
      await tx.writeContent({ version: nextVersion, collections: nextCollections });
      await tx.writeHistory(history);
      await tx.writeProposals(proposals);

      safeRecordActivity(activity, {
        actor: user.username,
        action: 'proposal.approve',
        target: updatedProposal.id,
        result: 'ok',
        detail: `version=${nextVersion}`
      });

      return {
        ok: true,
        proposal: updatedProposal,
        version: nextVersion
      };
    });
  }

  async function listFor(user) {
    if (!canSignIn(user)) {
      throw new PipelineError(403, 'Authorized user is required.');
    }

    const [proposals, history] = await Promise.all([
      store.getProposals(),
      store.getHistory()
    ]);

    const sortedProposals = [...(Array.isArray(proposals) ? proposals : [])].sort((a, b) =>
      String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''))
    );

    const mine = sortedProposals.filter((p) => sameUser(p?.by?.username, user.username));
    const pending = can(user, PERMISSIONS.APPROVE_ALL)
      ? sortedProposals.filter((p) => p?.status === 'pending')
      : mine.filter((p) => p?.status === 'pending');

    return {
      me: toPublicAccount(user),
      mine,
      pending,
      // Coordinators see only their own published updates.
      history: (Array.isArray(history) ? history : []).filter(
        (entry) => !isCoordinator(user) || sameUser(entry?.by?.username, user.username)
      )
    };
  }

  return {
    getPublishedContent,
    propose,
    submit,
    decide,
    listFor,
    findUser
  };
}
