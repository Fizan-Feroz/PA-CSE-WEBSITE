// Individual student registrations for department events, kept in DATA_DIR/registrations.db.
// Holds USNs only; names and sections are read from the student records when a list is shown.
// Nothing here may be copied into content.json, a public API or any AI prompt.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS registration (
  eventId TEXT NOT NULL,
  usn TEXT NOT NULL,
  registeredAt TEXT NOT NULL,
  attended INTEGER NOT NULL DEFAULT 0,
  attendedAt TEXT NOT NULL DEFAULT '',
  attendedBy TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (eventId, usn)
);
CREATE INDEX IF NOT EXISTS idx_registration_usn ON registration (usn);
`;

function mapRow(row) {
  return {
    eventId: String(row.eventId),
    usn: String(row.usn),
    registeredAt: String(row.registeredAt),
    attended: Boolean(row.attended),
    attendedAt: String(row.attendedAt || ''),
    attendedBy: String(row.attendedBy || '')
  };
}

export function createRegistrationStore({ dataDir, now = () => Date.now() } = {}) {
  const dbPath = dataDir ? path.join(path.resolve(dataDir), 'registrations.db') : ':memory:';
  let memDb = null;
  if (!dataDir) {
    memDb = new DatabaseSync(':memory:');
    memDb.exec(SCHEMA_SQL);
  }

  function open(fn) {
    if (!dataDir) {
      if (!memDb) throw new Error('Registration database is closed.');
      return fn(memDb);
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout = 5000');
      db.exec('PRAGMA journal_mode = WAL');
      db.exec(SCHEMA_SQL);
      return fn(db);
    } finally {
      db.close();
    }
  }

  // Reading never creates the database file; the first write does.
  function read(fn, empty) {
    if (dataDir && !fs.existsSync(dbPath)) return empty;
    return open(fn);
  }

  // fn is synchronous, so a capacity check and its insert cannot be split by another request.
  function transaction(fn) {
    return open((db) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn(db);
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    });
  }

  const stamp = () => new Date(now()).toISOString();

  return {
    dbPath,

    // capacity: a positive integer, or null for no limit.
    register({ eventId, usn, capacity = null }) {
      return transaction((db) => {
        const existing = db.prepare('SELECT 1 FROM registration WHERE eventId = ? AND usn = ?').get(eventId, usn);
        if (existing) return { ok: false, reason: 'duplicate' };
        if (Number.isInteger(capacity) && capacity > 0) {
          const { count } = db.prepare('SELECT COUNT(*) AS count FROM registration WHERE eventId = ?').get(eventId);
          if (Number(count) >= capacity) return { ok: false, reason: 'full' };
        }
        const at = stamp();
        db.prepare('INSERT INTO registration (eventId, usn, registeredAt) VALUES (?, ?, ?)').run(eventId, usn, at);
        return { ok: true, registration: { eventId, usn, registeredAt: at, attended: false } };
      });
    },

    cancel({ eventId, usn }) {
      return transaction((db) => {
        const row = db.prepare('SELECT * FROM registration WHERE eventId = ? AND usn = ?').get(eventId, usn);
        if (!row) return { ok: false, reason: 'not_registered' };
        if (row.attended) return { ok: false, reason: 'attended' };
        db.prepare('DELETE FROM registration WHERE eventId = ? AND usn = ?').run(eventId, usn);
        return { ok: true };
      });
    },

    get(eventId, usn) {
      return read((db) => {
        const row = db.prepare('SELECT * FROM registration WHERE eventId = ? AND usn = ?').get(eventId, usn);
        return row ? mapRow(row) : null;
      }, null);
    },

    listForEvent(eventId) {
      return read(
        (db) =>
          db
            .prepare('SELECT * FROM registration WHERE eventId = ? ORDER BY registeredAt, usn')
            .all(eventId)
            .map(mapRow),
        []
      );
    },

    listForStudent(usn) {
      return read(
        (db) =>
          db.prepare('SELECT * FROM registration WHERE usn = ? ORDER BY registeredAt').all(usn).map(mapRow),
        []
      );
    },

    // { [eventId]: { registered, attended } }
    counts() {
      return read((db) => {
        const rows = db
          .prepare(
            'SELECT eventId, COUNT(*) AS registered, SUM(attended) AS attended FROM registration GROUP BY eventId'
          )
          .all();
        return Object.fromEntries(
          rows.map((row) => [
            String(row.eventId),
            { registered: Number(row.registered) || 0, attended: Number(row.attended) || 0 }
          ])
        );
      }, {});
    },

    // Marks only students already registered for the event. Returns the USNs that changed.
    setAttendance({ eventId, usns, attended, by }) {
      return transaction((db) => {
        const select = db.prepare('SELECT attended FROM registration WHERE eventId = ? AND usn = ?');
        const update = db.prepare(
          'UPDATE registration SET attended = ?, attendedAt = ?, attendedBy = ? WHERE eventId = ? AND usn = ?'
        );
        const at = attended ? stamp() : '';
        const changed = [];
        const unknown = [];
        for (const usn of usns) {
          const row = select.get(eventId, usn);
          if (!row) {
            unknown.push(usn);
            continue;
          }
          if (Boolean(row.attended) === attended) continue;
          update.run(attended ? 1 : 0, at, attended ? by : '', eventId, usn);
          changed.push(usn);
        }
        return { changed, unknown };
      });
    },

    close() {
      memDb?.close();
      memDb = null;
    }
  };
}
