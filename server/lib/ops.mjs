import { COLLECTIONS, validateRecord, validateContent } from '../../shared/contentSchema.js';
import { can, PERMISSIONS } from '../../shared/permissions.js';

const VALID_OPS = new Set(['add', 'update', 'remove']);
const ALLOWED_OP_KEYS = new Set(['op', 'collection', 'id', 'fields']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function sameUser(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  return Boolean(left && right && left === right);
}

export function hasForbiddenKeys(value, seen = new Set()) {
  if (!value || typeof value !== 'object') return false;
  if (seen.has(value)) return false;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeys(item, seen));
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeys(value[key], seen)) return true;
  }
  return false;
}

function mergeFields(base, patch) {
  const next = structuredClone(base);
  for (const [key, val] of Object.entries(patch)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    next[key] = structuredClone(val);
  }
  return next;
}

function cloneFields(fields) {
  const next = {};
  for (const [key, val] of Object.entries(fields)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    next[key] = structuredClone(val);
  }
  return next;
}

function validateAndStep(working, ops) {
  const errors = [];
  const preview = [];

  if (!Array.isArray(ops) || ops.length === 0) {
    errors.push('ops must be a non-empty array');
    return { errors, preview };
  }

  ops.forEach((op, index) => {
    const prefix = `ops[${index}]`;

    if (!isPlainObject(op)) {
      errors.push(`${prefix}: operation must be an object`);
      return;
    }
    if (hasForbiddenKeys(op)) {
      errors.push(`${prefix}: contains forbidden property name`);
      return;
    }
    for (const key of Object.keys(op)) {
      if (!ALLOWED_OP_KEYS.has(key)) {
        errors.push(`${prefix}: unknown property "${key}"`);
      }
    }

    if (typeof op.op !== 'string' || !VALID_OPS.has(op.op)) {
      errors.push(`${prefix}: op must be "add", "update", or "remove"`);
      return;
    }
    if (typeof op.collection !== 'string' || !Object.hasOwn(COLLECTIONS, op.collection)) {
      errors.push(`${prefix}: unknown collection "${String(op.collection)}"`);
      return;
    }

    const meta = COLLECTIONS[op.collection];

    if (meta.kind === 'object') {
      if (op.op !== 'update') {
        errors.push(`${prefix}: ${op.collection} only supports "update"`);
        return;
      }
      if (op.id !== undefined && op.id !== null && op.id !== '' && op.id !== op.collection) {
        errors.push(`${prefix}: ${op.collection} does not accept id "${String(op.id)}"`);
        return;
      }
      if (!isPlainObject(op.fields) || Object.keys(op.fields).length === 0) {
        errors.push(`${prefix}: fields must be a non-empty object`);
        return;
      }
      const existing = working[op.collection];
      if (!isPlainObject(existing)) {
        errors.push(`${prefix}: missing base ${op.collection} record`);
        return;
      }
      const before = structuredClone(existing);
      const updated = mergeFields(existing, op.fields);
      const recErrors = validateRecord(op.collection, updated);
      if (recErrors.length > 0) {
        errors.push(...recErrors);
        return;
      }
      working[op.collection] = updated;
      preview.push({
        collection: op.collection,
        id: null,
        op: 'update',
        before,
        after: structuredClone(updated)
      });
      return;
    }

    // List collection
    const idField = meta.idField;
    if (typeof op.id !== 'string' || !op.id.trim()) {
      errors.push(`${prefix}: id must be a non-empty string`);
      return;
    }
    const list = Array.isArray(working[op.collection]) ? working[op.collection] : null;
    if (!list) {
      errors.push(`${prefix}: collection "${op.collection}" is not an array`);
      return;
    }

    const existingIndex = list.findIndex((item) => item?.[idField] === op.id);

    if (op.op === 'add') {
      if (existingIndex !== -1) {
        errors.push(`${op.collection}/${op.id}: already exists`);
        return;
      }
      if (!isPlainObject(op.fields) || Object.keys(op.fields).length === 0) {
        errors.push(`${prefix}: fields must be a non-empty object`);
        return;
      }
      if (Object.hasOwn(op.fields, idField) && op.fields[idField] !== op.id) {
        errors.push(`${prefix}: fields.${idField} must match op.id`);
        return;
      }
      const record = { [idField]: op.id, ...cloneFields(op.fields) };
      const recErrors = validateRecord(op.collection, record);
      if (recErrors.length > 0) {
        errors.push(...recErrors);
        return;
      }
      list.push(record);
      preview.push({
        collection: op.collection,
        id: op.id,
        op: 'add',
        before: null,
        after: structuredClone(record)
      });
      return;
    }

    if (op.op === 'update') {
      if (existingIndex === -1) {
        errors.push(`${op.collection}/${op.id}: not found`);
        return;
      }
      if (!isPlainObject(op.fields) || Object.keys(op.fields).length === 0) {
        errors.push(`${prefix}: fields must be a non-empty object`);
        return;
      }
      if (Object.hasOwn(op.fields, idField) && op.fields[idField] !== op.id) {
        errors.push(`${prefix}: cannot change ${idField}`);
        return;
      }
      const before = structuredClone(list[existingIndex]);
      const updated = mergeFields(list[existingIndex], op.fields);
      const recErrors = validateRecord(op.collection, updated);
      if (recErrors.length > 0) {
        errors.push(...recErrors);
        return;
      }
      list[existingIndex] = updated;
      preview.push({
        collection: op.collection,
        id: op.id,
        op: 'update',
        before,
        after: structuredClone(updated)
      });
      return;
    }

    // remove
    if (op.fields !== undefined && op.fields !== null && !isPlainObject(op.fields)) {
      errors.push(`${prefix}: fields on remove must be omitted or null`);
      return;
    }
    if (existingIndex === -1) {
      errors.push(`${op.collection}/${op.id}: not found`);
      return;
    }
    const before = structuredClone(list[existingIndex]);
    list.splice(existingIndex, 1);
    preview.push({
      collection: op.collection,
      id: op.id,
      op: 'remove',
      before,
      after: null
    });
  });

  if (errors.length === 0) {
    const contentErrors = validateContent(working);
    errors.push(...contentErrors);
  }

  return { errors, preview };
}

export function validateOps(ops, content) {
  if (!isPlainObject(content)) {
    return { ok: false, errors: ['content must be an object'] };
  }
  const working = structuredClone(content);
  const { errors } = validateAndStep(working, ops);
  return { ok: errors.length === 0, errors };
}

function dropsMaterials(preview) {
  if (!Array.isArray(preview)) return false;
  return preview.some((item) => {
    if (item?.collection !== 'courses' || item.op !== 'update') return false;
    const kept = new Set((item.after?.materials || []).map((m) => m?.id));
    return (item.before?.materials || []).some((m) => !kept.has(m?.id));
  });
}

export function requiredRole(ops, preview) {
  if (!Array.isArray(ops) || ops.length === 0) return 'hod';
  if (dropsMaterials(preview)) return 'hod';

  for (const op of ops) {
    if (!isPlainObject(op)) return 'hod';
    if (op.op === 'remove') return 'hod';
    if (op.op !== 'add' && op.op !== 'update') return 'hod';
    if (typeof op.collection !== 'string' || !Object.hasOwn(COLLECTIONS, op.collection)) {
      return 'hod';
    }

    const meta = COLLECTIONS[op.collection];
    if (op.collection === 'courses') {
      if (op.op !== 'update' || !isPlainObject(op.fields)) return 'hod';
      const keys = Object.keys(op.fields);
      if (!keys.includes('materials')) return 'hod';
      for (const key of keys) {
        if (key === 'materials') continue;
        if (key === 'code' && op.fields.code === op.id) continue;
        return 'hod';
      }
      continue;
    }

    if (meta.hodOnly) {
      return 'hod';
    }
  }

  return 'faculty';
}

export function canApprove(user, proposal) {
  if (!isPlainObject(user) || !isPlainObject(proposal)) return false;
  if (proposal.status !== 'pending') return false;
  if (!can(user, PERMISSIONS.APPROVE_OWN) && !can(user, PERMISSIONS.APPROVE_ALL)) return false;

  const opsRole = Array.isArray(proposal.ops) ? requiredRole(proposal.ops, proposal.preview) : 'hod';
  const needed = proposal.needsRole === 'hod' || opsRole === 'hod' ? 'hod' : 'faculty';

  if (can(user, PERMISSIONS.APPROVE_ALL)) return true;
  if (needed === 'hod') return false;
  return can(user, PERMISSIONS.APPROVE_OWN) && sameUser(user.username, proposal.by?.username);
}

export function applyOps(content, ops) {
  if (!isPlainObject(content)) {
    throw new Error('content must be an object');
  }
  const working = structuredClone(content);
  const { errors } = validateAndStep(working, ops);
  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }
  return working;
}

export function buildPreview(content, ops) {
  if (!isPlainObject(content)) {
    throw new Error('content must be an object');
  }
  const working = structuredClone(content);
  const { errors, preview } = validateAndStep(working, ops);
  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }
  return preview;
}
