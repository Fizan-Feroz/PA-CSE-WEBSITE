// Teaching assignments, class teachers and student profiles, kept in DATA_DIR/portal.db.
// None of it may be copied into content.json or any AI prompt.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { termId } from '../../shared/usn.js';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS assignment (
  term TEXT NOT NULL,
  section TEXT NOT NULL,
  courseCode TEXT NOT NULL,
  scheme TEXT NOT NULL,
  faculty TEXT NOT NULL,
  UNIQUE (term, section, courseCode)
);
CREATE TABLE IF NOT EXISTS classTeacher (
  term TEXT NOT NULL,
  section TEXT NOT NULL,
  faculty TEXT NOT NULL,
  UNIQUE (term, section)
);
CREATE TABLE IF NOT EXISTS student (
  usn TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  section TEXT NOT NULL,
  scheme TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  mustChangePassword INTEGER NOT NULL DEFAULT 1,
  pwVersion INTEGER NOT NULL DEFAULT 0,
  passwordHash TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
`;

const STUDENT_FIELDS = ['name', 'section', 'scheme', 'active', 'mustChangePassword', 'pwVersion', 'passwordHash'];

function mapStudent(row) {
  if (!row) return null;
  return {
    ...row,
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.mustChangePassword),
    pwVersion: Number(row.pwVersion)
  };
}

export function createStudentStore({ dataDir, now = () => Date.now() } = {}) {
  const dbPath = dataDir ? path.join(path.resolve(dataDir), 'portal.db') : ':memory:';
  let memDb = null;
  if (!dataDir) {
    memDb = new DatabaseSync(':memory:');
    memDb.exec(SCHEMA_SQL);
  }

  const term = () => termId(new Date(now()));

  function open(fn) {
    if (!dataDir) {
      if (!memDb) throw new Error('Student database is closed.');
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
    return open((db) => fn(queries(db)));
  }

  // fn must be synchronous, so a permission check and its write cannot be split by another request.
  function transaction(fn) {
    return open((db) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn(queries(db));
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    });
  }

  function queries(db) {
    const getStudent = (usn) => mapStudent(db.prepare('SELECT * FROM student WHERE usn = ?').get(usn));

    return {
      getStudent,

      // sections: null for everyone, otherwise only those sections
      listStudents(sections = null) {
        if (sections && sections.length === 0) return [];
        const where = sections ? `WHERE section IN (${sections.map(() => '?').join(',')})` : '';
        return db
          .prepare(`SELECT * FROM student ${where} ORDER BY section, usn`)
          .all(...(sections || []))
          .map(mapStudent);
      },

      insertStudent({ usn, name, section, scheme, passwordHash }) {
        const at = new Date(now()).toISOString();
        db.prepare(
          'INSERT INTO student (usn, name, section, scheme, passwordHash, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(usn, name, section, scheme, passwordHash, at, at);
      },

      updateStudent(usn, patch) {
        const keys = STUDENT_FIELDS.filter((key) => Object.hasOwn(patch, key));
        const values = keys.map((key) => (typeof patch[key] === 'boolean' ? Number(patch[key]) : patch[key]));
        const assignments = [...keys, 'updatedAt'].map((key) => `${key} = ?`).join(', ');
        db.prepare(`UPDATE student SET ${assignments} WHERE usn = ?`).run(
          ...values,
          new Date(now()).toISOString(),
          usn
        );
        return getStudent(usn);
      },

      ownSections(username) {
        return db
          .prepare('SELECT section FROM classTeacher WHERE term = ? AND faculty = ? ORDER BY section')
          .all(term(), username)
          .map((row) => row.section);
      },

      listAssignments() {
        return db
          .prepare(
            'SELECT section, courseCode, scheme, faculty FROM assignment WHERE term = ? ORDER BY section, courseCode'
          )
          .all(term())
          .map((row) => ({ ...row }));
      },

      listClassTeachers() {
        return db
          .prepare('SELECT section, faculty FROM classTeacher WHERE term = ? ORDER BY section')
          .all(term())
          .map((row) => ({ ...row }));
      },

      assignedCourses(username) {
        return db
          .prepare('SELECT DISTINCT courseCode FROM assignment WHERE term = ? AND faculty = ?')
          .all(term(), username)
          .map((row) => row.courseCode);
      },

      setAssignment({ section, courseCode, scheme, faculty }) {
        db.prepare('DELETE FROM assignment WHERE term = ? AND section = ? AND courseCode = ?').run(
          term(),
          section,
          courseCode
        );
        if (!faculty) return;
        db.prepare(
          'INSERT INTO assignment (term, section, courseCode, scheme, faculty) VALUES (?, ?, ?, ?, ?)'
        ).run(term(), section, courseCode, scheme, faculty);
      },

      setClassTeacher({ section, faculty }) {
        db.prepare('DELETE FROM classTeacher WHERE term = ? AND section = ?').run(term(), section);
        if (!faculty) return;
        db.prepare('INSERT INTO classTeacher (term, section, faculty) VALUES (?, ?, ?)').run(
          term(),
          section,
          faculty
        );
      }
    };
  }

  const normalize = (username) => String(username || '').trim().toLowerCase();
  const ownSections = (username) => read((q) => q.ownSections(normalize(username)), []);
  const getStudent = (usn) => read((q) => q.getStudent(usn), null);

  return {
    dbPath,
    term,
    transaction,
    getStudent,
    ownSections,
    listStudents: (sections) => read((q) => q.listStudents(sections), []),
    listAssignments: () => read((q) => q.listAssignments(), []),
    listClassTeachers: () => read((q) => q.listClassTeachers(), []),
    assignedCourses: (username) => read((q) => q.assignedCourses(normalize(username)), []),
    // Is this faculty member the class teacher of that student's section this term?
    isOwnStudent(username, usn) {
      const student = getStudent(usn);
      return Boolean(student) && ownSections(username).includes(student.section);
    },
    close() {
      memDb?.close();
      memDb = null;
    }
  };
}
