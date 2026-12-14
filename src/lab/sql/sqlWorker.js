// Runs inside the sandboxed data: URL ES module worker (imported as raw text,
// see SqlTab.jsx and runners/sandbox.js). sql.js is fetched at runtime from
// jsDelivr, so the WebAssembly engine never blocks the page and nothing extra is
// vendored into the site.
const CDN = 'https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/';
export const MAX_ROWS = 500;
export const MAX_STATEMENTS = 50;

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE students (
  usn TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  email TEXT
);

CREATE TABLE courses (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  credits INTEGER NOT NULL,
  semester INTEGER NOT NULL
);

CREATE TABLE enrollments (
  usn TEXT NOT NULL REFERENCES students (usn),
  code TEXT NOT NULL REFERENCES courses (code),
  marks INTEGER CHECK (marks BETWEEN 0 AND 100),
  PRIMARY KEY (usn, code)
);
`;

const SEED = `
INSERT INTO students (usn, name, semester, email) VALUES
  ('4PA22CS001', 'Aarav Shetty', 4, '4pa22cs001@pace.edu.in'),
  ('4PA22CS002', 'Diya Kamath', 4, '4pa22cs002@pace.edu.in'),
  ('4PA22CS003', 'Rohan Bhat', 4, '4pa22cs003@pace.edu.in'),
  ('4PA22CS004', 'Ayesha Hegde', 4, '4pa22cs004@pace.edu.in'),
  ('4PA22CS005', 'Nikhil Rao', 4, '4pa22cs005@pace.edu.in'),
  ('4PA22CS006', 'Sneha Prabhu', 4, '4pa22cs006@pace.edu.in'),
  ('4PA23CS001', 'Aditya Nayak', 3, '4pa23cs001@pace.edu.in'),
  ('4PA23CS002', 'Fathima Zohra', 3, '4pa23cs002@pace.edu.in'),
  ('4PA23CS003', 'Kiran Salian', 3, '4pa23cs003@pace.edu.in'),
  ('4PA23CS004', 'Meghana Kulkarni', 3, '4pa23cs004@pace.edu.in');

INSERT INTO courses (code, title, credits, semester) VALUES
  ('BCS301', 'Mathematics for Computer Science', 4, 3),
  ('BCS302', 'Digital Design & Computer Organization', 4, 3),
  ('BCS303', 'Operating Systems', 4, 3),
  ('BCS304', 'Data Structures and Applications', 4, 3),
  ('BCS401', 'Analysis & Design of Algorithms', 4, 4),
  ('BCS402', 'Microcontrollers', 3, 4),
  ('BCS403', 'Database Management Systems', 4, 4);

INSERT INTO enrollments (usn, code, marks) VALUES
  ('4PA22CS001', 'BCS401', 78),
  ('4PA22CS001', 'BCS402', 65),
  ('4PA22CS001', 'BCS403', 82),
  ('4PA22CS002', 'BCS401', 91),
  ('4PA22CS002', 'BCS402', 74),
  ('4PA22CS002', 'BCS403', 88),
  ('4PA22CS003', 'BCS401', 45),
  ('4PA22CS003', 'BCS402', 52),
  ('4PA22CS003', 'BCS403', 38),
  ('4PA22CS004', 'BCS401', 67),
  ('4PA22CS004', 'BCS402', NULL),
  ('4PA22CS004', 'BCS403', 71),
  ('4PA22CS005', 'BCS401', 84),
  ('4PA22CS005', 'BCS402', 80),
  ('4PA22CS005', 'BCS403', NULL),
  ('4PA22CS006', 'BCS401', 39),
  ('4PA22CS006', 'BCS402', 44),
  ('4PA23CS001', 'BCS301', 76),
  ('4PA23CS001', 'BCS302', 68),
  ('4PA23CS001', 'BCS303', 81),
  ('4PA23CS001', 'BCS304', 72),
  ('4PA23CS002', 'BCS301', 88),
  ('4PA23CS002', 'BCS302', 92),
  ('4PA23CS002', 'BCS303', 85),
  ('4PA23CS002', 'BCS304', 90),
  ('4PA23CS003', 'BCS301', 54),
  ('4PA23CS003', 'BCS302', 61),
  ('4PA23CS003', 'BCS303', 47),
  ('4PA23CS003', 'BCS304', 58),
  ('4PA23CS004', 'BCS301', 70),
  ('4PA23CS004', 'BCS302', NULL),
  ('4PA23CS004', 'BCS303', 66),
  ('4PA23CS004', 'BCS304', 63);
`;

function firstStatement(source) {
  let quote = '';
  let lineComment = false;
  let blockComment = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (char === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        i += 1;
      }
      continue;
    }
    if (quote) {
      if (char === quote) {
        if (next === quote) i += 1;
        else quote = '';
      }
      continue;
    }
    if (char === '-' && next === '-') {
      lineComment = true;
      i += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      blockComment = true;
      i += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      continue;
    }
    if (char === '[') {
      quote = ']';
      continue;
    }
    if (char === ';') {
      return source.slice(0, i + 1).trim();
    }
  }
  return source.trim();
}

// Steps a prepared statement at most `maxRows + 1` times so large cross-joins
// or recursive queries never materialise more than 501 rows in memory.
function stepBounded(stmt, maxRows = MAX_ROWS) {
  const columns = stmt.getColumnNames();
  const rows = [];
  let truncated = false;
  while (stmt.step()) {
    if (rows.length >= maxRows) {
      truncated = true;
      break;
    }
    rows.push(stmt.get());
  }
  return { columns, rows, truncated };
}

function queryBounded(db, sqlText, maxRows = MAX_ROWS) {
  for (const stmt of db.iterateStatements(sqlText)) {
    return stepBounded(stmt, maxRows);
  }
  return { columns: [], rows: [], truncated: false };
}

export function listTables(db) {
  const { rows: tableRows } = queryBounded(
    db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
    MAX_ROWS
  );
  return tableRows.map(([name]) => {
    const identifier = `"${String(name).replace(/"/g, '""')}"`;
    const { rows } = queryBounded(db, `SELECT COUNT(*) FROM ${identifier};`, 1);
    return {
      name: String(name),
      rows: rows.length ? Number(rows[0][0]) : 0
    };
  });
}

export function createSampleDatabase(SQL) {
  const db = new SQL.Database();
  db.run(SCHEMA);
  db.run(SEED);
  return db;
}

export function runStatementsOnDb(db, text) {
  const results = [];
  const iterator = db.iterateStatements(String(text || ''));
  let activeSql = '';
  let index = 0;

  try {
    for (const stmt of iterator) {
      index += 1;
      activeSql = stmt.getSQL().trim();
      if (index > MAX_STATEMENTS) {
        results.push({
          index,
          statement: activeSql,
          error: `A single run can contain at most ${MAX_STATEMENTS} statements.`
        });
        break;
      }
      const startedAt = Date.now();
      const { columns, rows, truncated } = stepBounded(stmt, MAX_ROWS);
      const durationMs = Date.now() - startedAt;
      if (columns.length > 0) {
        results.push({
          index,
          statement: activeSql,
          columns,
          rows,
          truncated,
          modified: 0,
          durationMs
        });
      } else {
        const norm = stmt.getNormalizedSQL();
        const isDml = /^(insert|update|delete|replace|with)\b/i.test(norm);
        const modified = isDml ? db.getRowsModified() : 0;
        results.push({
          index,
          statement: activeSql,
          columns: [],
          rows: [],
          truncated: false,
          modified,
          durationMs
        });
      }
      activeSql = '';
    }
  } catch (err) {
    const failingSql = activeSql || firstStatement(iterator.getRemainingSQL());
    results.push({
      index: activeSql ? index : index + 1,
      statement: failingSql,
      error: err && err.message ? String(err.message) : String(err)
    });
  }

  if (results.length === 0) {
    results.push({
      index: 0,
      statement: '',
      error: 'No SQL statements found. Write at least one SQL statement to run.'
    });
  }
  return results;
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  let SQL = null;
  let db = null;

  const resetDatabase = () => {
    if (db) db.close();
    db = createSampleDatabase(SQL);
  };

  const boot = (async () => {
    const response = await fetch(`${CDN}sql-wasm-browser.js`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching sql-wasm-browser.js`);
    }
    const script = await response.text();
    // Module workers cannot call importScripts; wrap the fetched sql.js UMD
    // bundle as a data: ES module (`let module;` satisfies strict-mode `module = undefined`).
    const mod = await import(`data:text/javascript,${encodeURIComponent(`let module;\n${script}\nexport default initSqlJs;`)}`);
    const factory = mod.default;
    if (typeof factory !== 'function') {
      throw new Error('sql.js did not expose initSqlJs.');
    }
    SQL = await factory({ locateFile: (file) => CDN + file });
    resetDatabase();
    self.postMessage({ type: 'ready' });
  })();

  boot.catch((err) => {
    self.postMessage({
      type: 'crash',
      message: `Could not load SQLite from the jsDelivr CDN: ${err && err.message ? err.message : err}`
    });
  });

  self.onmessage = async (event) => {
    const message = event.data || {};
    if (message.type !== 'run') return;
    try {
      await boot;
      if (message.action === 'reset') {
        resetDatabase();
        self.postMessage({ type: 'done', ok: true, reset: true, tables: listTables(db) });
        return;
      }
      const results = runStatementsOnDb(db, message.sql);
      self.postMessage({ type: 'done', ok: true, results, tables: listTables(db) });
    } catch (err) {
      self.postMessage({
        type: 'crash',
        message: err && err.message ? String(err.message) : String(err)
      });
    }
  };
}
