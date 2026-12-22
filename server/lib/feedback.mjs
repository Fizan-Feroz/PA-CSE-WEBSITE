// Feedback forms and their anonymous answers, kept in DATA_DIR/feedback.db.
//
// Two kinds of form:
// - 'course-exit': a course's students rate how well it helped them reach each CO (1-3).
// - 'stakeholder': alumni, employers, parents or others rate up to 15 statements (1-5) on a public link.
//
// Anonymity: an answer is stored with no USN, no time and a random id, in a table ordered by that
// id, so neither its content nor its position says who sent it. Who has already answered a course
// exit survey is kept apart, as an HMAC-SHA256 of the USN under a secret kept in DATA_DIR. That
// table only answers "has this student answered this form?"; nothing here returns who answered.
// None of this data may go to an AI model or a public API.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { todayIso } from '../../shared/notices.js';
import { SECTION_PATTERN } from '../../shared/usn.js';

export const FEEDBACK_KINDS = ['course-exit', 'stakeholder'];
export const STAKEHOLDER_AUDIENCES = ['alumni', 'employer', 'parent', 'other'];
export const COURSE_EXIT_SCALE = 3;
export const STAKEHOLDER_SCALE = 5;
export const MAX_COS = 12;
export const MAX_QUESTIONS = 15;
export const MAX_ITEM_CHARS = 300;
export const MAX_TITLE_CHARS = 150;
export const MAX_INTRO_CHARS = 1000;
export const MAX_COURSE_EXIT_COMMENT = 500;
export const MAX_STAKEHOLDER_COMMENT = 1000;
// Results stay hidden below this many answers until the form closes, so that one student's
// ratings cannot be picked out in a small class.
export const MIN_RESPONSES_FOR_RESULTS = 5;
export const TIME_ZONE = 'Asia/Kolkata';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TERM_PATTERN = /^\d{4}-\d{2} (odd|even)$/;
const COURSE_CODE_PATTERN = /^[0-9A-Z]{4,12}$/;
const CO_ID_PATTERN = /^CO([1-9]|1[0-9])$/;
const FORM_ID_PATTERN = /^fb-[0-9a-f]{16}$/;
const SECRET_FILE = 'feedback-secret.key';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS form (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  owner TEXT NOT NULL,
  ownerName TEXT NOT NULL DEFAULT '',
  courseCode TEXT NOT NULL DEFAULT '',
  section TEXT NOT NULL DEFAULT '',
  term TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '',
  intro TEXT NOT NULL DEFAULT '',
  items TEXT NOT NULL,
  opensAt TEXT NOT NULL,
  closesAt TEXT NOT NULL,
  closedAt TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS response (
  formId TEXT NOT NULL,
  id TEXT NOT NULL,
  ratings TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (formId, id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS answered (
  formId TEXT NOT NULL,
  voter TEXT NOT NULL,
  PRIMARY KEY (formId, voter)
) WITHOUT ROWID;
`;

export class FeedbackError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'FeedbackError';
    this.status = status;
  }
}

export const isFormId = (value) => typeof value === 'string' && FORM_ID_PATTERN.test(value);

const cleanText = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
// Comments keep their line breaks; other control characters go.
const cleanComment = (value) =>
  typeof value === 'string'
    ? value
        .replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]+/g, ' ')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
        .trim()
    : '';

function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function formStatus(form, today) {
  if (form.closedAt || today > form.closesAt) return 'closed';
  if (today < form.opensAt) return 'upcoming';
  return 'open';
}

// Checks a create or edit body. Returns { value } with only the stored fields, or { error }.
export function validateFormInput(kind, body) {
  if (!FEEDBACK_KINDS.includes(kind)) return { error: 'kind must be course-exit or stakeholder.' };
  const title = cleanText(body.title);
  if (!title || title.length > MAX_TITLE_CHARS) return { error: `title must be 1 to ${MAX_TITLE_CHARS} characters.` };
  const opensAt = typeof body.opensAt === 'string' ? body.opensAt.trim() : '';
  const closesAt = typeof body.closesAt === 'string' ? body.closesAt.trim() : '';
  if (!isRealDate(opensAt) || !isRealDate(closesAt)) return { error: 'opensAt and closesAt must be dates (YYYY-MM-DD).' };
  if (closesAt < opensAt) return { error: 'closesAt must be on or after opensAt.' };
  const intro = cleanComment(body.intro);
  if (intro.length > MAX_INTRO_CHARS) return { error: `intro must be at most ${MAX_INTRO_CHARS} characters.` };

  if (kind === 'course-exit') {
    const courseCode = cleanText(body.courseCode).toUpperCase();
    if (!COURSE_CODE_PATTERN.test(courseCode)) return { error: 'courseCode must look like BCS501.' };
    const section = cleanText(body.section).toUpperCase();
    if (!SECTION_PATTERN.test(section)) return { error: 'section must look like CSE-5A.' };
    const term = cleanText(body.term).toLowerCase();
    if (!TERM_PATTERN.test(term)) return { error: 'term must look like 2025-26 odd.' };
    if (!Array.isArray(body.cos) || body.cos.length < 1 || body.cos.length > MAX_COS) {
      return { error: `cos must list 1 to ${MAX_COS} course outcomes.` };
    }
    const cos = [];
    for (const co of body.cos) {
      const id = cleanText(co?.id).toUpperCase();
      const text = cleanText(co?.text);
      if (!CO_ID_PATTERN.test(id)) return { error: 'Each CO id must look like CO1.' };
      if (!text || text.length > MAX_ITEM_CHARS) return { error: `Each CO text must be 1 to ${MAX_ITEM_CHARS} characters.` };
      if (cos.some((c) => c.id === id)) return { error: `${id} is listed twice.` };
      cos.push({ id, text });
    }
    return { value: { kind, title, intro, courseCode, section, term, audience: '', items: cos, opensAt, closesAt } };
  }

  const audience = cleanText(body.audience).toLowerCase();
  if (!STAKEHOLDER_AUDIENCES.includes(audience)) return { error: 'audience must be alumni, employer, parent or other.' };
  if (!Array.isArray(body.questions) || body.questions.length < 1 || body.questions.length > MAX_QUESTIONS) {
    return { error: `questions must list 1 to ${MAX_QUESTIONS} statements.` };
  }
  const questions = [];
  for (const question of body.questions) {
    const text = cleanText(typeof question === 'string' ? question : question?.text);
    if (!text || text.length > MAX_ITEM_CHARS) return { error: `Each question must be 1 to ${MAX_ITEM_CHARS} characters.` };
    questions.push({ text });
  }
  return { value: { kind, title, intro, courseCode: '', section: '', term: '', audience, items: questions, opensAt, closesAt } };
}

function mapForm(row, responseCount) {
  if (!row) return null;
  let items = [];
  try {
    items = JSON.parse(row.items);
  } catch {
    items = [];
  }
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    owner: row.owner,
    ownerName: row.ownerName,
    courseCode: row.courseCode,
    section: row.section,
    term: row.term,
    audience: row.audience,
    intro: row.intro,
    items: Array.isArray(items) ? items : [],
    opensAt: row.opensAt,
    closesAt: row.closesAt,
    closedAt: row.closedAt || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    responseCount: Number(responseCount) || 0
  };
}

const round2 = (n) => Math.round(n * 100) / 100;

// Per-item averages from stored answers. Each answer's ratings line up with form.items.
export function summarize(form, responses) {
  const scale = form.kind === 'course-exit' ? COURSE_EXIT_SCALE : STAKEHOLDER_SCALE;
  const items = form.items.map((item, index) => {
    const distribution = Object.fromEntries(Array.from({ length: scale }, (_, i) => [i + 1, 0]));
    let sum = 0;
    let count = 0;
    for (const response of responses) {
      const rating = response.ratings[index];
      if (Number.isInteger(rating) && rating >= 1 && rating <= scale) {
        distribution[rating] += 1;
        sum += rating;
        count += 1;
      }
    }
    return { ...item, average: count ? round2(sum / count) : null, count, distribution };
  });
  return { items, comments: responses.map((r) => r.comment).filter(Boolean) };
}

function loadSecret(dataDir) {
  if (!dataDir) return crypto.randomBytes(32);
  const file = path.join(path.resolve(dataDir), SECRET_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  } catch (err) {
    if (err?.code !== 'EEXIST') throw err;
  }
  const hex = fs.readFileSync(file, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error(`${SECRET_FILE} is damaged; restore it from a backup.`);
  return Buffer.from(hex, 'hex');
}

export function createFeedbackStore({ dataDir, now = () => Date.now() } = {}) {
  const dbPath = dataDir ? path.join(path.resolve(dataDir), 'feedback.db') : ':memory:';
  let memDb = null;
  if (!dataDir) {
    memDb = new DatabaseSync(':memory:');
    memDb.exec(SCHEMA_SQL);
  }
  let secret = null;

  const today = () => todayIso(new Date(now()), TIME_ZONE);
  const stamp = () => new Date(now()).toISOString();

  // Same USN, same form store: same key. Without the secret the key does not reveal the USN.
  function voterKey(usn) {
    secret ||= loadSecret(dataDir);
    return crypto.createHmac('sha256', secret).update(String(usn).trim().toUpperCase()).digest('hex');
  }

  function open(fn) {
    if (!dataDir) {
      if (!memDb) throw new Error('Feedback database is closed.');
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

  const countOf = (db, id) =>
    Number(db.prepare('SELECT COUNT(*) AS n FROM response WHERE formId = ?').get(id).n) || 0;
  const getIn = (db, id) => {
    const row = db.prepare('SELECT * FROM form WHERE id = ?').get(id);
    return row ? mapForm(row, countOf(db, id)) : null;
  };

  function mustBeOpen(form) {
    if (!form) throw new FeedbackError(404, 'Form not found.');
    const status = formStatus(form, today());
    if (status === 'upcoming') throw new FeedbackError(409, `This form opens on ${form.opensAt}.`);
    if (status === 'closed') throw new FeedbackError(409, 'This form is closed.');
  }

  function cleanRatings(form, raw) {
    const scale = form.kind === 'course-exit' ? COURSE_EXIT_SCALE : STAKEHOLDER_SCALE;
    // Course exit answers come keyed by CO id; stakeholder answers as a list in question order.
    const values =
      form.kind === 'course-exit'
        ? form.items.map((co) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw[co.id] : undefined))
        : Array.isArray(raw) && raw.length === form.items.length
          ? raw
          : null;
    if (!values || values.some((v) => !Number.isInteger(v) || v < 1 || v > scale)) {
      throw new FeedbackError(
        400,
        form.kind === 'course-exit'
          ? `Rate every CO from 1 to ${scale}.`
          : `Rate every statement from 1 to ${scale}.`
      );
    }
    return values;
  }

  function insertResponse(db, formId, ratings, comment) {
    db.prepare('INSERT INTO response (formId, id, ratings, comment) VALUES (?, ?, ?, ?)').run(
      formId,
      crypto.randomBytes(16).toString('hex'),
      JSON.stringify(ratings),
      comment
    );
  }

  return {
    dbPath,
    today,
    voterKey,

    getForm: (id) => (isFormId(id) ? read((db) => getIn(db, id), null) : null),

    // owner: null lists every form.
    listForms(owner = null) {
      return read((db) => {
        const rows = owner
          ? db.prepare('SELECT * FROM form WHERE owner = ? ORDER BY createdAt DESC, id').all(owner)
          : db.prepare('SELECT * FROM form ORDER BY createdAt DESC, id').all();
        return rows.map((row) => mapForm(row, countOf(db, row.id)));
      }, []);
    },

    // Open course exit surveys for one section, each marked with whether this student answered.
    openSurveysFor(section, usn) {
      const voter = voterKey(usn);
      const day = today();
      return read((db) => {
        const rows = db
          .prepare(
            "SELECT * FROM form WHERE kind = 'course-exit' AND section = ? AND closedAt IS NULL AND opensAt <= ? AND closesAt >= ? ORDER BY closesAt, id"
          )
          .all(section, day, day);
        const answered = db.prepare('SELECT 1 FROM answered WHERE formId = ? AND voter = ?');
        return rows.map((row) => ({ ...mapForm(row, 0), answered: Boolean(answered.get(row.id, voter)) }));
      }, []);
    },

    createForm(value, { owner, ownerName = '' }) {
      const id = `fb-${crypto.randomBytes(8).toString('hex')}`;
      const at = stamp();
      return transaction((db) => {
        db.prepare(
          `INSERT INTO form (id, kind, title, owner, ownerName, courseCode, section, term, audience, intro, items,
             opensAt, closesAt, closedAt, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
        ).run(
          id,
          value.kind,
          value.title,
          owner,
          ownerName,
          value.courseCode,
          value.section,
          value.term,
          value.audience,
          value.intro,
          JSON.stringify(value.items),
          value.opensAt,
          value.closesAt,
          at,
          at
        );
        return getIn(db, id);
      });
    },

    // check(form) throws to refuse; it runs inside the transaction with the current row.
    updateForm(id, value, check = () => {}) {
      return transaction((db) => {
        const form = getIn(db, id);
        if (!form) throw new FeedbackError(404, 'Form not found.');
        check(form);
        if (form.kind !== value.kind) throw new FeedbackError(400, 'The kind of a form cannot change.');
        if (form.responseCount > 0) throw new FeedbackError(409, 'This form already has answers and can no longer be edited.');
        if (form.closedAt) throw new FeedbackError(409, 'This form was closed and can no longer be edited.');
        db.prepare(
          `UPDATE form SET title = ?, courseCode = ?, section = ?, term = ?, audience = ?, intro = ?, items = ?,
             opensAt = ?, closesAt = ?, updatedAt = ? WHERE id = ?`
        ).run(
          value.title,
          value.courseCode,
          value.section,
          value.term,
          value.audience,
          value.intro,
          JSON.stringify(value.items),
          value.opensAt,
          value.closesAt,
          stamp(),
          id
        );
        return getIn(db, id);
      });
    },

    closeForm(id, check = () => {}) {
      return transaction((db) => {
        const form = getIn(db, id);
        if (!form) throw new FeedbackError(404, 'Form not found.');
        check(form);
        if (formStatus(form, today()) === 'closed') throw new FeedbackError(409, 'This form is already closed.');
        const at = stamp();
        db.prepare('UPDATE form SET closedAt = ?, updatedAt = ? WHERE id = ?').run(at, at, id);
        return getIn(db, id);
      });
    },

    deleteForm(id, check = () => {}) {
      return transaction((db) => {
        const form = getIn(db, id);
        if (!form) throw new FeedbackError(404, 'Form not found.');
        check(form);
        if (form.responseCount > 0) throw new FeedbackError(409, 'A form with answers cannot be deleted. Close it instead.');
        db.prepare('DELETE FROM answered WHERE formId = ?').run(id);
        db.prepare('DELETE FROM form WHERE id = ?').run(id);
        return form;
      });
    },

    // One answer per student: the "answered" row and the answer are written together or not at all.
    submitCourseExit(id, student, { ratings, comment }) {
      const voter = voterKey(student.usn);
      return transaction((db) => {
        const form = getIn(db, id);
        if (!form || form.kind !== 'course-exit') throw new FeedbackError(404, 'Survey not found.');
        if (form.section !== student.section) throw new FeedbackError(403, 'This survey is for another class.');
        mustBeOpen(form);
        const values = cleanRatings(form, ratings);
        const text = cleanComment(comment);
        if (text.length > MAX_COURSE_EXIT_COMMENT) {
          throw new FeedbackError(400, `Comment must be at most ${MAX_COURSE_EXIT_COMMENT} characters.`);
        }
        if (db.prepare('SELECT 1 FROM answered WHERE formId = ? AND voter = ?').get(id, voter)) {
          throw new FeedbackError(409, 'You have already answered this survey.');
        }
        db.prepare('INSERT INTO answered (formId, voter) VALUES (?, ?)').run(id, voter);
        insertResponse(db, id, values, text);
        return { ok: true };
      });
    },

    submitStakeholder(id, { ratings, comment }) {
      return transaction((db) => {
        const form = getIn(db, id);
        if (!form || form.kind !== 'stakeholder') throw new FeedbackError(404, 'Form not found.');
        mustBeOpen(form);
        const values = cleanRatings(form, ratings);
        const text = cleanComment(comment);
        if (text.length > MAX_STAKEHOLDER_COMMENT) {
          throw new FeedbackError(400, `Comment must be at most ${MAX_STAKEHOLDER_COMMENT} characters.`);
        }
        insertResponse(db, id, values, text);
        return { ok: true };
      });
    },

    // { form, visible, items, comments }. Hidden results carry no ratings and no comments.
    results(id) {
      return read((db) => {
        const form = getIn(db, id);
        if (!form) return null;
        const visible = form.responseCount >= MIN_RESPONSES_FOR_RESULTS || formStatus(form, today()) === 'closed';
        const responses = visible
          ? db
              .prepare('SELECT ratings, comment FROM response WHERE formId = ? ORDER BY id')
              .all(id)
              .map((row) => {
                let ratings = [];
                try {
                  ratings = JSON.parse(row.ratings);
                } catch {
                  ratings = [];
                }
                return { ratings: Array.isArray(ratings) ? ratings : [], comment: row.comment };
              })
          : [];
        return { form, visible, ...summarize(form, responses) };
      }, null);
    },

    close() {
      memDb?.close();
      memDb = null;
    }
  };
}
