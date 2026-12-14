import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { GraduationCap, AlertTriangle, RefreshCw, Upload, KeyRound, Printer, X } from 'lucide-react';
import { PERMISSIONS } from '../../shared/permissions.js';
import { SECTION_PATTERN, parseUsn, schemeForBatch } from '../../shared/usn.js';
import { SCHEME_IDS, VTU_SCHEMES } from '../data/vtuSchemes.js';
import PasswordSlips from '../slips/PasswordSlips';
import {
  userCan,
  fetchAssignments,
  fetchStudents,
  importStudents,
  updateStudent,
  resetStudentPassword,
  fetchStudentActivity
} from './api';
import { routeApiError, getActionLabel, formatDateTime } from './portalUtils';
import { normalizeSection, parseStudentCsv } from './classUtils';

const IMPORT_BATCH_SIZE = 100;
const LOG_PAGE_SIZE = 50;

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export default function StudentsPanel({ token, me, onSessionExpired, onPasswordChangeRequired }) {
  const canManageAll = userCan(me, PERMISSIONS.MANAGE_ALL_STUDENTS);

  const [sectionInput, setSectionInput] = useState('');
  const [activeSection, setActiveSection] = useState('');
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [knownSections, setKnownSections] = useState([]);

  const [importText, setImportText] = useState('');
  const [importScheme, setImportScheme] = useState('');
  const [importReport, setImportReport] = useState(null);

  // Temporary passwords are held only until the slips are closed.
  const [pendingSlips, setPendingSlips] = useState(null);
  const [slipsOpen, setSlipsOpen] = useState(false);
  const [slipsTitle, setSlipsTitle] = useState('');

  const [editUsn, setEditUsn] = useState('');
  const [editName, setEditName] = useState('');
  const [editSection, setEditSection] = useState('');
  const [editActive, setEditActive] = useState(true);

  const [logUsn, setLogUsn] = useState('');
  const [logEntries, setLogEntries] = useState([]);
  const [logNext, setLogNext] = useState(null);
  const [logLoading, setLogLoading] = useState(false);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  useEffect(() => {
    let cancelled = false;
    fetchAssignments(token)
      .then((data) => {
        if (cancelled) return;
        const set = new Set();
        for (const row of data?.assignments || []) set.add(row.section);
        for (const row of data?.classTeachers || []) set.add(row.section);
        setKnownSections([...set].sort());
      })
      .catch(() => {
        // The section list is a convenience; typing a section still works.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const loadStudents = useCallback(
    (section) => {
      setLoading(true);
      setErrorMessage('');
      return fetchStudents(token, { section })
        .then((data) => setStudents(Array.isArray(data?.students) ? data.students : []))
        .catch((err) => {
          setStudents([]);
          handleError(err);
        })
        .finally(() => setLoading(false));
    },
    [token, handleError]
  );

  function handleLoadSection(event) {
    event.preventDefault();
    const section = normalizeSection(sectionInput);
    if (!SECTION_PATTERN.test(section)) {
      setErrorMessage('Enter a section such as CSE-5A.');
      return;
    }
    setActiveSection(section);
    setNotice('');
    setEditUsn('');
    setLogUsn('');
    loadStudents(section);
  }

  function refreshActive() {
    if (activeSection) loadStudents(activeSection);
  }

  function offerSlips(slips, title) {
    setPendingSlips(slips);
    setSlipsTitle(title);
    setSlipsOpen(true);
  }

  function closeSlips() {
    setSlipsOpen(false);
    setPendingSlips(null);
    setSlipsTitle('');
  }

  async function handleFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setImportText(await file.text());
    } catch {
      setErrorMessage('Could not read that file. Try pasting the list instead.');
    }
  }

  async function handleImport() {
    const section = activeSection || normalizeSection(sectionInput);
    if (!SECTION_PATTERN.test(section)) {
      setErrorMessage('Choose a section first (for example CSE-5A).');
      return;
    }
    const rows = parseStudentCsv(importText);
    if (!rows.length) {
      setErrorMessage('Paste or choose a CSV with one usn,name pair per line.');
      return;
    }
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    const total = { created: [], updated: [], errors: [] };
    try {
      for (let start = 0; start < rows.length; start += IMPORT_BATCH_SIZE) {
        const batch = rows.slice(start, start + IMPORT_BATCH_SIZE);
        const result = await importStudents(token, {
          section,
          scheme: importScheme || undefined,
          students: batch
        });
        total.created.push(...(result?.created || []));
        total.updated.push(...(result?.updated || []));
        // The server numbers rows from 1 within each request; shift them to the whole list.
        total.errors.push(...(result?.errors || []).map((e) => ({ ...e, row: (e.row ?? 0) + start })));
      }
      // Temporary passwords live only in pendingSlips, never in this report.
      setImportReport({ errors: total.errors });
      setImportText('');
      setNotice(
        `Imported ${total.created.length} new and updated ${total.updated.length} student(s)` +
          (total.errors.length ? `; ${total.errors.length} row(s) need fixing.` : '.')
      );
      if (total.created.length) {
        offerSlips(
          total.created.map((s) => ({ usn: s.usn, name: s.name, temporaryPassword: s.temporaryPassword })),
          `Password slips · ${section}`
        );
      }
      if (activeSection === section) await loadStudents(section);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(student) {
    setEditUsn(student.usn);
    setEditName(student.name || '');
    setEditSection(student.section || activeSection);
    setEditActive(student.active !== false);
    setNotice('');
    setErrorMessage('');
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    const section = normalizeSection(editSection);
    if (!SECTION_PATTERN.test(section)) {
      setErrorMessage('Enter a section such as CSE-5A.');
      return;
    }
    setBusy(true);
    setErrorMessage('');
    try {
      await updateStudent(token, { usn: editUsn, name: editName.trim(), section, active: editActive });
      setNotice(`Saved ${editUsn}.`);
      setEditUsn('');
      await loadStudents(activeSection);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(student) {
    setBusy(true);
    setErrorMessage('');
    try {
      await updateStudent(token, { usn: student.usn, active: student.active === false });
      setNotice(student.active === false ? `Enabled ${student.usn}.` : `Disabled ${student.usn}.`);
      await loadStudents(activeSection);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleReset(student) {
    if (!window.confirm(`Reset the password for ${student.usn}? The old password stops working.`)) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await resetStudentPassword(token, { usn: student.usn });
      setNotice(`Password reset for ${student.usn}.`);
      offerSlips(
        [{ usn: student.usn, name: student.name, temporaryPassword: result?.temporaryPassword || '' }],
        `Password slip · ${student.usn}`
      );
      await loadStudents(activeSection);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  const loadLog = useCallback(
    (usn, before = null) => {
      setLogLoading(true);
      return fetchStudentActivity(token, { usn, limit: LOG_PAGE_SIZE, before })
        .then((data) => {
          const more = Array.isArray(data?.entries) ? data.entries : [];
          setLogEntries((prev) => (before ? [...prev, ...more] : more));
          setLogNext(data?.nextBefore ?? null);
        })
        .catch(handleError)
        .finally(() => setLogLoading(false));
    },
    [token, handleError]
  );

  function openLog(student) {
    setLogUsn(student.usn);
    setLogEntries([]);
    setLogNext(null);
    loadLog(student.usn);
  }

  const schemeOptions = useMemo(() => SCHEME_IDS.map((id) => ({ id, name: VTU_SCHEMES[id].name })), []);
  const importPreview = useMemo(() => parseStudentCsv(importText), [importText]);
  const invalidCount = useMemo(
    () => importPreview.filter((row) => !parseUsn(row.usn).ok).length,
    [importPreview]
  );
  const suggestedScheme = importPreview.length && parseUsn(importPreview[0].usn).ok
    ? schemeForBatch(parseUsn(importPreview[0].usn).batchYear)
    : null;

  return (
    <section
      aria-labelledby="students-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>STUDENT ACCOUNTS</span>
          </div>
          <h2 id="students-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Students
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            {canManageAll
              ? 'You can manage students in every class.'
              : 'You can manage students in the classes where you are class teacher.'}
          </p>
        </div>
      </div>

      <form onSubmit={handleLoadSection} className="flex flex-wrap items-end gap-2">
        <datalist id="students-section-list">
          {knownSections.map((s) => <option key={s} value={s} />)}
        </datalist>
        <div className="space-y-1 min-w-[10rem]">
          <label htmlFor="students-section" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Section</label>
          <input id="students-section" list="students-section-list" value={sectionInput} onChange={(e) => setSectionInput(e.target.value)} placeholder="CSE-5A" autoComplete="off" className={FIELD_CLASS} />
        </div>
        <button type="submit" disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Show students</span>
        </button>
      </form>

      {errorMessage && (
        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] text-xs text-[#166534] font-medium flex flex-wrap items-center justify-between gap-2">
          <span className="break-words">{notice}</span>
          {pendingSlips?.length > 0 && (
            <span className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setSlipsOpen(true)} className={`${BUTTON_CLASS} bg-[#F5B700] text-[#111111]`}>
                <Printer className="w-3.5 h-3.5" />
                <span>Password slips ({pendingSlips.length})</span>
              </button>
              <button type="button" onClick={closeSlips} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                <X className="w-3.5 h-3.5" />
                <span>Dismiss</span>
              </button>
            </span>
          )}
        </div>
      )}

      {activeSection && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {activeSection} · {students.length} student(s)
            </h3>
            <button type="button" onClick={refreshActive} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {loading ? (
            <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading students...</p>
          ) : students.length ? (
            <div className="overflow-x-auto border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB]">
              <table className="w-full text-sm">
                <thead className="bg-[#E6DED4] text-left">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">USN</th>
                    <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Name</th>
                    <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Scheme</th>
                    <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Status</th>
                    <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.usn} className="border-t border-[#111111]/30 align-top">
                      <td className="px-3 py-2 font-mono">{s.usn}</td>
                      <td className="px-3 py-2">{s.name}</td>
                      <td className="px-3 py-2 font-mono text-xs">{s.scheme || '—'}</td>
                      <td className="px-3 py-2 text-xs">
                        {s.active === false ? 'Disabled' : 'Active'}
                        {s.mustChangePassword && <span className="block text-[#111111]/70">Must change password</span>}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button type="button" onClick={() => startEdit(s)} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>Edit</button>
                          <button type="button" onClick={() => toggleActive(s)} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                            {s.active === false ? 'Enable' : 'Disable'}
                          </button>
                          <button type="button" onClick={() => handleReset(s)} disabled={busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Reset</span>
                          </button>
                          <button type="button" onClick={() => openLog(s)} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>Log</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#111111]/70">No students in this section yet. Import a list below.</p>
          )}

          {editUsn && (
            <form onSubmit={handleSaveEdit} className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 grid gap-3 sm:grid-cols-4 items-end">
              <div className="sm:col-span-4 font-mono text-xs font-bold">Editing {editUsn}</div>
              <div className="space-y-1">
                <label htmlFor="edit-name" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Name</label>
                <input id="edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} className={FIELD_CLASS} />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-section" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Section</label>
                <input id="edit-section" list="students-section-list" value={editSection} onChange={(e) => setEditSection(e.target.value)} className={FIELD_CLASS} />
              </div>
              <label className="flex items-center gap-2 font-tech text-xs font-bold uppercase tracking-wider">
                <input type="checkbox" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} className="w-4 h-4" />
                Active
              </label>
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>Save</button>
                <button type="button" onClick={() => setEditUsn('')} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>Cancel</button>
              </div>
            </form>
          )}

          {logUsn && (
            <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-tech text-xs font-bold uppercase tracking-wider">Activity for {logUsn}</h4>
                <button type="button" onClick={() => setLogUsn('')} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>Close log</button>
              </div>
              {logEntries.length ? (
                <ul className="divide-y divide-[#111111]/20 text-xs">
                  {logEntries.map((entry) => (
                    <li key={entry.id ?? `${entry.at}-${entry.action}`} className="py-1.5">
                      <span className="font-semibold">{getActionLabel(entry.action)}</span>
                      <span className="block text-[#111111]/70">{formatDateTime(entry.at)}{entry.target ? ` · ${entry.target}` : ''}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#111111]/70">{logLoading ? 'Loading...' : 'No activity yet.'}</p>
              )}
              {logNext !== null && logNext !== undefined && (
                <button type="button" onClick={() => loadLog(logUsn, logNext)} disabled={logLoading} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                  Load older
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 space-y-3">
        <h3 className="font-tech text-sm font-bold uppercase tracking-wider">Import students</h3>
        <p className="text-xs text-[#111111]/75">
          One student per line: <span className="font-mono">usn,name</span>. A header row is fine. Up to 100 per batch; larger lists are sent in batches.
          Existing students keep their password.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="import-file" className="block font-tech text-[11px] font-bold uppercase tracking-wider">CSV file</label>
            <input id="import-file" type="file" accept=".csv,text/csv" onChange={handleFile} className="block w-full text-xs" />
          </div>
          <div className="space-y-1">
            <label htmlFor="import-scheme" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Scheme</label>
            <select id="import-scheme" value={importScheme} onChange={(e) => setImportScheme(e.target.value)} className={FIELD_CLASS}>
              <option value="">Auto{suggestedScheme ? ` (${VTU_SCHEMES[suggestedScheme]?.name || suggestedScheme})` : ' (from batch year)'}</option>
              {schemeOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="import-text" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Or paste the list</label>
          <textarea id="import-text" rows={5} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={'usn,name\n4PA25CS012,Asha Rao'} className={`${FIELD_CLASS} font-mono text-xs`} />
          {importPreview.length > 0 && (
            <p className="text-xs text-[#111111]/75">
              {importPreview.length} row(s) ready{invalidCount ? `; ${invalidCount} do not look like a USN and will be reported` : ''}.
            </p>
          )}
        </div>
        <button type="button" onClick={handleImport} disabled={busy || !importPreview.length} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
          <Upload className="w-3.5 h-3.5" />
          <span>Import into {activeSection || 'section'}</span>
        </button>

        {importReport?.errors?.length > 0 && (
          <div className="border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] space-y-1">
            <p className="font-tech font-bold uppercase tracking-wider">Rows not imported</p>
            <ul className="list-disc pl-5">
              {importReport.errors.map((e, i) => (
                <li key={`${e.row}-${i}`} className="break-words">Row {e.row}{e.usn ? ` (${e.usn})` : ''}: {e.error}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {slipsOpen && pendingSlips?.length > 0 && (
        <PasswordSlips slips={pendingSlips} title={slipsTitle} onClose={closeSlips} />
      )}
    </section>
  );
}
