import React, { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Square } from 'lucide-react';
import { createRunner } from '../runners/sandbox.js';
import workerSource from './sqlWorker.js?raw';

const BUTTON = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-ink font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const LABEL = 'block font-tech text-xs font-bold uppercase tracking-wider text-cobalt mb-1';
const PICK = 'lab-rule flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 py-2 text-left text-sm font-medium hover:text-cobalt hover:underline underline-offset-4 disabled:opacity-40 disabled:cursor-default';
const BOX = 'rounded-[2px] border-2 border-ink font-mono text-xs leading-5';
const RUN_TIMEOUT_MS = 10000;

const INITIAL_TABLES = [
  { name: 'courses', rows: 7 },
  { name: 'enrollments', rows: 33 },
  { name: 'students', rows: 10 }
];

const SAMPLE_SQL = `-- Ctrl+Enter (or Cmd+Enter) runs everything.
-- The database is the DBMS lab sample: students, courses, enrollments.
SELECT s.usn, s.name, c.title, e.marks
FROM enrollments AS e
JOIN students AS s ON s.usn = e.usn
JOIN courses AS c ON c.code = e.code
WHERE c.code = 'BCS403'
ORDER BY e.marks DESC;`;

const EXAMPLES = [
  {
    label: 'All students',
    sql: 'SELECT usn, name, semester FROM students ORDER BY usn;'
  },
  {
    label: 'Class toppers',
    sql: `SELECT s.name, c.title, e.marks
FROM enrollments AS e
JOIN students AS s ON s.usn = e.usn
JOIN courses AS c ON c.code = e.code
WHERE e.marks IS NOT NULL
ORDER BY e.marks DESC
LIMIT 5;`
  },
  {
    label: 'Average marks',
    sql: `SELECT c.code, c.title, ROUND(AVG(e.marks), 1) AS avg_marks, COUNT(e.marks) AS graded
FROM courses AS c
LEFT JOIN enrollments AS e ON e.code = c.code AND e.marks IS NOT NULL
GROUP BY c.code, c.title
ORDER BY avg_marks DESC;`
  },
  {
    label: 'Update a mark',
    sql: `UPDATE enrollments
SET marks = 90
WHERE usn = '4PA22CS003' AND code = 'BCS403';`
  },
  {
    label: 'New table',
    sql: `CREATE TABLE attendance (
  usn TEXT NOT NULL REFERENCES students (usn),
  held_on TEXT NOT NULL,
  present INTEGER NOT NULL CHECK (present IN (0, 1)),
  PRIMARY KEY (usn, held_on)
);

INSERT INTO attendance (usn, held_on, present) VALUES
  ('4PA22CS001', '2026-08-03', 1),
  ('4PA22CS002', '2026-08-03', 1),
  ('4PA22CS003', '2026-08-03', 0);

SELECT usn, held_on, present FROM attendance ORDER BY usn;`
  }
];

function cellText(value) {
  return value === null ? 'NULL' : String(value);
}

function ResultCard({ result }) {
  return (
    <div className="lab-rule space-y-3 pt-4">
      <div>
        <span className={LABEL}>Statement {result.index}</span>
        <pre className="font-mono text-xs leading-5 whitespace-pre-wrap break-words">{result.statement}</pre>
      </div>
      {result.error ? (
        <pre className={`${BOX} bg-paper-50 text-danger p-2 whitespace-pre-wrap`}>{result.error}</pre>
      ) : result.columns.length > 0 ? (
        <>
          <div className="overflow-auto max-h-80 rounded-[2px] border-2 border-ink">
            <table className="w-full border-collapse text-left font-mono text-xs">
              <thead>
                <tr className="bg-paper">
                  {result.columns.map((column, columnIndex) => (
                    <th key={`${column}-${columnIndex}`} className="border-b-2 border-ink px-2 py-1 font-bold uppercase tracking-wide">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="odd:bg-paper-50 even:bg-paper/60">
                    {row.map((value, columnIndex) => (
                      <td
                        key={`${columnIndex}-${result.columns[columnIndex] ?? columnIndex}`}
                        className={`border-b border-ink/20 px-2 py-1 align-top ${value === null ? 'italic text-ink/65' : ''}`}
                      >
                        {cellText(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-ink/75">
            {result.truncated
              ? `More than ${result.rows.length} rows, showing the first ${result.rows.length}`
              : `${result.rows.length} row${result.rows.length === 1 ? '' : 's'}`}
            {`, ${result.durationMs} ms`}
          </p>
        </>
      ) : (
        <p className="text-sm text-ink/75">
          Statement ran: {result.modified} row{result.modified === 1 ? '' : 's'} changed, {result.durationMs} ms
        </p>
      )}
    </div>
  );
}

export default function SqlTab() {
  const [sql, setSql] = useState(SAMPLE_SQL);
  const [tables, setTables] = useState(INITIAL_TABLES);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('');
  const [fatal, setFatal] = useState('');
  const [running, setRunning] = useState(false);
  const runnerRef = useRef(null);
  const aliveRef = useRef(false);
  const runIdRef = useRef(0);
  const mountedRef = useRef(true);
  const gutterRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      aliveRef.current = false;
      runnerRef.current?.stop();
      runnerRef.current = null;
    };
  }, []);

  function getRunner() {
    if (!runnerRef.current) {
      runnerRef.current = createRunner(workerSource, {
        keepAlive: true,
        runTimeoutMs: RUN_TIMEOUT_MS
      });
    }
    return runnerRef.current;
  }

  function handleSandboxFailure(runId, error, stopVerb) {
    // sandbox.js destroys the iframe on Stop, timeout, or worker crash.
    aliveRef.current = false;
    setTables(INITIAL_TABLES);
    const message = String(error || 'The SQL engine could not start.');
    if (message === 'Stopped.') {
      setResults([{
        key: `note-${runId}`,
        index: 0,
        statement: '',
        note: `You stopped the ${stopVerb}. The worker was terminated and the sample database will be rebuilt on the next run.`
      }]);
    } else if (message.startsWith('Stopped after ')) {
      setResults([{
        key: `note-${runId}`,
        index: 0,
        statement: '',
        note: `${message} The worker was terminated and the sample database will be rebuilt on the next run.`
      }]);
    } else {
      setFatal(message);
    }
  }

  async function run() {
    if (running) return;
    const text = sql.trim();
    if (!text) {
      setFatal('Write at least one SQL statement before running.');
      return;
    }
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    setFatal('');
    setResults([]);
    setRunning(true);
    setStatus('Starting SQLite...');
    const output = await getRunner().run(
      { action: 'run', sql: text },
      (nextStatus) => {
        if (mountedRef.current && runId === runIdRef.current) setStatus(nextStatus);
      }
    );
    if (!mountedRef.current || runId !== runIdRef.current) return;
    setRunning(false);
    setStatus('');
    if (output?.ok) {
      aliveRef.current = true;
      setResults((output.results || []).map((item, i) => ({
        ...item,
        key: `result-${runId}-${item.index}-${i}`
      })));
      if (output.tables) setTables(output.tables);
      return;
    }
    handleSandboxFailure(runId, output?.error, 'run');
  }

  function stop() {
    if (!running) return;
    aliveRef.current = false;
    runnerRef.current?.stop();
  }

  async function reset() {
    if (running) return;
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    setFatal('');
    setResults([]);
    setRunning(true);
    setStatus(aliveRef.current ? 'Resetting database...' : 'Rebuilding sample database...');
    const output = await getRunner().run(
      { action: 'reset' },
      (nextStatus) => {
        if (mountedRef.current && runId === runIdRef.current) {
          setStatus(nextStatus === 'Running...' ? 'Resetting database...' : nextStatus);
        }
      }
    );
    if (!mountedRef.current || runId !== runIdRef.current) return;
    setRunning(false);
    if (output?.ok) {
      aliveRef.current = true;
      if (output.tables) setTables(output.tables);
      setStatus('Database reset to the sample tables.');
      return;
    }
    setStatus('');
    handleSandboxFailure(runId, output?.error, 'reset');
  }

  function loadQuery(text) {
    if (running) return;
    setSql(text);
    setFatal('');
  }

  function handleKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      run();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      // execCommand keeps the browser's undo history for the textarea.
      document.execCommand('insertText', false, '  ');
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  }

  return (
    <section className="lab-desk space-y-6" aria-labelledby="sql-title">
      <div>
        <h2 id="sql-title" className="font-heading font-bold uppercase">SQL playground</h2>
        <p className="mt-2 max-w-2xl text-sm text-ink/75">
          Query a small student database in your browser. Changes last until you reset it, stop a run, hit the 10 second limit or reload the page.
        </p>
      </div>

      <div className="lab-rule grid gap-8 pt-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] lg:gap-10">
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button type="button" className={`${BUTTON} bg-saffron hover:bg-saffron-dark`} onClick={run} disabled={running}>
              <Play className="w-3.5 h-3.5" /> Run
            </button>
            <button type="button" className={`${BUTTON} bg-paper-50 hover:bg-saffron`} onClick={stop} disabled={!running}>
              <Square className="w-3.5 h-3.5" /> Stop
            </button>
            <button type="button" className={`${BUTTON} bg-paper-50 hover:bg-saffron`} onClick={reset} disabled={running}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset database
            </button>
            <p role="status" className="text-sm font-medium text-ink/75">{status}</p>
          </div>
          <div className="flex rounded-[2px] border-2 border-ink bg-paper-50">
            <pre ref={gutterRef} aria-hidden="true" className="h-80 overflow-hidden select-none text-right py-3 px-3 bg-paper font-mono text-sm leading-6 text-ink/65">
              {sql.split('\n').map((_, i) => i + 1).join('\n')}
            </pre>
            <textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={handleKeyDown}
              onScroll={(e) => { if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop; }}
              aria-label="SQL statements"
              spellCheck={false}
              wrap="off"
              className="flex-1 min-w-0 h-80 resize-none py-3 px-3 bg-transparent font-mono text-sm leading-6 whitespace-pre"
            />
          </div>
          <p className="mt-2 text-sm text-ink/75">
            Ctrl+Enter also runs. End each statement with a semicolon. Up to 500 rows are shown per statement.
          </p>
        </div>

        <div className="grid min-w-0 content-start gap-6 sm:grid-cols-2 lg:grid-cols-1">
          <div>
            <h3 className={LABEL}>Sample tables</h3>
            {tables.length === 0 && <p className="text-sm text-ink/75">No tables</p>}
            {tables.map((table) => (
              <button key={table.name} type="button" disabled={running} onClick={() => loadQuery(`SELECT * FROM "${table.name}";`)} className={PICK}>
                <span className="min-w-0 break-all font-mono">{table.name}</span>
                <span className="shrink-0 text-ink/75">{table.rows} row{table.rows === 1 ? '' : 's'}</span>
              </button>
            ))}
          </div>
          <div>
            <h3 className={LABEL}>Example queries</h3>
            {EXAMPLES.map((example) => (
              <button key={example.label} type="button" disabled={running} onClick={() => loadQuery(example.sql)} className={PICK}>
                {example.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {fatal && (
        <pre className={`${BOX} bg-paper-50 text-danger p-3 whitespace-pre-wrap`}>{fatal}</pre>
      )}

      {results.length > 0 && (
        <div className="space-y-6">
          {results.map((result) => (
            result.note
              ? <pre key={result.key} className={`${BOX} bg-paper-50 p-3 whitespace-pre-wrap`}>{result.note}</pre>
              : <ResultCard key={result.key} result={result} />
          ))}
        </div>
      )}
    </section>
  );
}
