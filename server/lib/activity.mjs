import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const ACTIVITY_ACTIONS = Object.freeze([
  'login',
  'login.failed',
  'password.change',
  'account.create',
  'account.update',
  'account.reset',
  'proposal.submit',
  'proposal.approve',
  'proposal.reject',
  'proposal.undo',
  'student.login',
  'student.login.failed',
  'student.password.change',
  'student.import',
  'student.update',
  'student.reset',
  'assignment.set',
  'classteacher.set',
  'material.download',
  'gallery.upload',
  'gallery.delete',
  'content.review',
  'alumni.approve',
  'alumni.reject',
  'alumni.decide',
  'feedback.create',
  'feedback.close',
  'feedback.delete',
  'registration.export',
  'registration.attendance',
  'event.register',
  'event.cancel'
]);

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('ok', 'denied')),
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_activity_log_at ON activity_log (at);
CREATE INDEX IF NOT EXISTS idx_activity_log_actor_id ON activity_log (actor, id DESC);
CREATE INDEX IF NOT EXISTS idx_activity_log_action_id ON activity_log (action, id DESC);
`;

function twelveMonthsAgoIso(nowMs) {
  const cutoff = new Date(nowMs);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 12);
  return cutoff.toISOString();
}

function mapRow(row) {
  return {
    id: Number(row.id),
    at: String(row.at),
    actor: String(row.actor),
    action: String(row.action),
    target: String(row.target),
    result: row.result === 'denied' ? 'denied' : 'ok',
    detail: String(row.detail || '')
  };
}

export function createActivityLog({ dataDir, now = () => Date.now() } = {}) {
  const isMemory = !dataDir;
  const dbPath = isMemory ? ':memory:' : path.join(path.resolve(dataDir), 'portal.db');
  let memDb = isMemory ? new DatabaseSync(':memory:') : null;
  let schemaReady = false;

  function initDb(db) {
    db.exec('PRAGMA busy_timeout = 5000');
    if (!isMemory) {
      db.exec('PRAGMA journal_mode = WAL');
    }
    db.exec(SCHEMA_SQL);
    schemaReady = true;
  }

  // The file is created on first use, not when the server object is built.
  if (memDb) initDb(memDb);

  function withDb(fn) {
    if (isMemory) {
      if (!memDb) {
        throw new Error('Activity database is closed.');
      }
      return fn(memDb);
    }

    if (!fs.existsSync(dbPath)) {
      schemaReady = false;
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout = 5000');
      if (!schemaReady) {
        initDb(db);
      }
      return fn(db);
    } finally {
      db.close();
    }
  }

  function prune() {
    const cutoffIso = twelveMonthsAgoIso(now());
    return withDb((db) => {
      const info = db.prepare('DELETE FROM activity_log WHERE at < ?').run(cutoffIso);
      return Number(info.changes) || 0;
    });
  }

  function log({ actor = '(unknown)', action, target = '', result = 'ok', detail = '', at } = {}) {
    try {
      const nowMs = now();
      const timestamp = typeof at === 'string' && at ? at : new Date(nowMs).toISOString();
      const cutoffIso = twelveMonthsAgoIso(nowMs);
      const cleanActor =
        typeof actor === 'string' && actor.trim() ? actor.trim().toLowerCase() : '(unknown)';
      const cleanAction = typeof action === 'string' ? action.trim() : '';
      const cleanTarget = typeof target === 'string' ? target.trim() : '';
      const cleanResult = result === 'denied' ? 'denied' : 'ok';
      const cleanDetail = typeof detail === 'string' ? detail : '';

      return withDb((db) => {
        db.prepare('DELETE FROM activity_log WHERE at < ?').run(cutoffIso);
        const info = db
          .prepare(
            'INSERT INTO activity_log (at, actor, action, target, result, detail) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(timestamp, cleanActor, cleanAction, cleanTarget, cleanResult, cleanDetail);

        return {
          id: Number(info.lastInsertRowid),
          at: timestamp,
          actor: cleanActor,
          action: cleanAction,
          target: cleanTarget,
          result: cleanResult,
          detail: cleanDetail
        };
      });
    } catch (err) {
      console.error('[activity] log write failed:', err?.message || err);
      return null;
    }
  }

  function query({ actor = '', action = '', from = '', to = '', limit = DEFAULT_LIMIT, before = null } = {}) {
    const conditions = [];
    const params = [];

    if (typeof actor === 'string' && actor.trim()) {
      conditions.push('actor = ?');
      params.push(actor.trim().toLowerCase());
    }
    if (typeof action === 'string' && action.trim()) {
      conditions.push('action = ?');
      params.push(action.trim());
    }
    if (typeof from === 'string' && from.trim()) {
      conditions.push('at >= ?');
      params.push(from.trim());
    }
    if (typeof to === 'string' && to.trim()) {
      conditions.push('at <= ?');
      params.push(to.trim());
    }
    if (before !== null && before !== undefined && Number.isInteger(before) && before > 0) {
      conditions.push('id < ?');
      params.push(before);
    }

    const safeLimit = Math.min(
      Math.max(Number.isInteger(limit) ? limit : DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT id, at, actor, action, target, result, detail FROM activity_log ${whereClause} ORDER BY id DESC LIMIT ?`;

    return withDb((db) => {
      const rows = db.prepare(sql).all(...params, safeLimit + 1);
      const hasMore = rows.length > safeLimit;
      const slice = hasMore ? rows.slice(0, safeLimit) : rows;
      const entries = slice.map(mapRow);
      const nextBefore = hasMore && entries.length > 0 ? entries[entries.length - 1].id : null;
      return { entries, nextBefore };
    });
  }

  function close() {
    if (memDb) {
      memDb.close();
      memDb = null;
    }
  }

  return {
    dbPath,
    log,
    query,
    prune,
    close
  };
}

export function safeRecordActivity(activity, entry) {
  if (!activity || typeof activity.log !== 'function') return null;
  try {
    const res = activity.log(entry);
    if (res && typeof res.catch === 'function') {
      res.catch((err) => {
        console.error('[activity] log write failed:', err?.message || err);
      });
    }
    return res;
  } catch (err) {
    console.error('[activity] log write failed:', err?.message || err);
    return null;
  }
}
