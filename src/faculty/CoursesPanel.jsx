import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BookOpen, AlertTriangle, RefreshCw, Save, Trash2 } from 'lucide-react';
import { PERMISSIONS } from '../../shared/permissions.js';
import { SECTION_PATTERN } from '../../shared/usn.js';
import { normalizeSection, courseOptionsForSection } from './classUtils';
import { userCan, fetchAssignments, setAssignment, setClassTeacher } from './api';
import { routeApiError } from './portalUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export default function CoursesPanel({ token, me, onSessionExpired, onPasswordChangeRequired }) {
  const canManage = userCan(me, PERMISSIONS.MANAGE_CLASSES);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [assignSection, setAssignSection] = useState('');
  const [assignCourse, setAssignCourse] = useState('');
  const [assignFaculty, setAssignFaculty] = useState('');
  const [teacherSection, setTeacherSection] = useState('');
  const [teacherFaculty, setTeacherFaculty] = useState('');

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const reload = useCallback(() => {
    setLoading(true);
    setErrorMessage('');
    return fetchAssignments(token)
      .then((result) => setData(result))
      .catch(handleError)
      .finally(() => setLoading(false));
  }, [token, handleError]);

  // First load: state is only set from the promise callbacks, never synchronously in the effect.
  useEffect(() => {
    let cancelled = false;
    fetchAssignments(token)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleError]);

  const knownSections = useMemo(() => {
    const set = new Set();
    for (const row of data?.assignments || []) set.add(row.section);
    for (const row of data?.classTeachers || []) set.add(row.section);
    return [...set].sort();
  }, [data]);

  const assignOptions = useMemo(() => courseOptionsForSection(assignSection), [assignSection]);
  const facultyList = data?.faculty || [];

  async function runChange(action, successText) {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      await action();
      setNotice(successText);
      const fresh = await fetchAssignments(token);
      setData(fresh);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function handleAssign(event) {
    event.preventDefault();
    const section = normalizeSection(assignSection);
    if (!SECTION_PATTERN.test(section)) {
      setErrorMessage('Enter a section such as CSE-5A.');
      return;
    }
    if (!assignCourse || !assignFaculty) {
      setErrorMessage('Choose a course and a faculty member.');
      return;
    }
    runChange(
      () => setAssignment(token, { section, courseCode: assignCourse, faculty: assignFaculty }),
      `Assigned ${assignCourse} in ${section}.`
    ).then(() => {
      setAssignCourse('');
      setAssignFaculty('');
    });
  }

  function handleRemoveAssignment(row) {
    runChange(
      () => setAssignment(token, { section: row.section, courseCode: row.courseCode, faculty: '' }),
      `Removed ${row.courseCode} from ${row.section}.`
    );
  }

  function handleClassTeacher(event) {
    event.preventDefault();
    const section = normalizeSection(teacherSection);
    if (!SECTION_PATTERN.test(section)) {
      setErrorMessage('Enter a section such as CSE-5A.');
      return;
    }
    runChange(
      () => setClassTeacher(token, { section, faculty: teacherFaculty }),
      teacherFaculty ? `Class teacher saved for ${section}.` : `Class teacher removed from ${section}.`
    ).then(() => setTeacherFaculty(''));
  }

  const term = data?.term || '';
  const termLabel = term ? term.replace('-', ' ').toUpperCase() : '';

  return (
    <section
      aria-labelledby="courses-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>TEACHING ASSIGNMENTS</span>
          </div>
          <h2 id="courses-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Courses &amp; class teachers
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            {termLabel ? `Current term: ${termLabel}. ` : ''}
            {canManage
              ? 'You can assign courses and class teachers.'
              : 'Read-only: ask someone with class permission to change assignments.'}
          </p>
        </div>
        <button
          type="button"
          onClick={reload}
          disabled={loading || busy}
          className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {errorMessage && (
        <div role="alert" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] text-xs text-[#991B1B] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMessage}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] text-xs text-[#166534] font-medium">
          {notice}
        </div>
      )}

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading assignments...</p>}

      {canManage && data && (
        <div className="grid gap-4 md:grid-cols-2">
          <form onSubmit={handleAssign} className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 space-y-3">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">Assign a course</h3>
            <datalist id="courses-section-list">
              {knownSections.map((s) => <option key={s} value={s} />)}
            </datalist>
            <div className="space-y-1">
              <label htmlFor="assign-section" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Section</label>
              <input id="assign-section" list="courses-section-list" value={assignSection} onChange={(e) => setAssignSection(e.target.value)} placeholder="CSE-5A" autoComplete="off" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1">
              <label htmlFor="assign-course" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Course</label>
              <select id="assign-course" value={assignCourse} onChange={(e) => setAssignCourse(e.target.value)} disabled={!assignOptions.length} className={FIELD_CLASS}>
                <option value="">{assignOptions.length ? 'Choose a course' : 'Enter a section first (semester 3-8)'}</option>
                {assignOptions.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.title}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="assign-faculty" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Faculty</label>
              <select id="assign-faculty" value={assignFaculty} onChange={(e) => setAssignFaculty(e.target.value)} className={FIELD_CLASS}>
                <option value="">Choose faculty</option>
                {facultyList.map((f) => <option key={f.username} value={f.username}>{f.name || f.username}</option>)}
              </select>
            </div>
            <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Save className="w-3.5 h-3.5" />
              <span>Assign course</span>
            </button>
          </form>

          <form onSubmit={handleClassTeacher} className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 space-y-3">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">Class teacher</h3>
            <div className="space-y-1">
              <label htmlFor="teacher-section" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Section</label>
              <input id="teacher-section" list="courses-section-list" value={teacherSection} onChange={(e) => setTeacherSection(e.target.value)} placeholder="CSE-5A" autoComplete="off" className={FIELD_CLASS} />
            </div>
            <div className="space-y-1">
              <label htmlFor="teacher-faculty" className="block font-tech text-[11px] font-bold uppercase tracking-wider">Class teacher</label>
              <select id="teacher-faculty" value={teacherFaculty} onChange={(e) => setTeacherFaculty(e.target.value)} className={FIELD_CLASS}>
                <option value="">No class teacher (remove)</option>
                {facultyList.map((f) => <option key={f.username} value={f.username}>{f.name || f.username}</option>)}
              </select>
            </div>
            <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Save className="w-3.5 h-3.5" />
              <span>Save class teacher</span>
            </button>
          </form>
        </div>
      )}

      {data && (
        <div className="space-y-4">
          <div>
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider mb-2">Class teachers</h3>
            {data.classTeachers?.length ? (
              <div className="overflow-x-auto border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB]">
                <table className="w-full text-sm">
                  <thead className="bg-[#E6DED4] text-left">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Section</th>
                      <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Class teacher</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.classTeachers.map((row) => (
                      <tr key={row.section} className="border-t border-[#111111]/30">
                        <td className="px-3 py-2 font-mono">{row.section}</td>
                        <td className="px-3 py-2">{row.facultyName || row.faculty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-[#111111]/70">No class teachers assigned this term.</p>
            )}
          </div>

          <div>
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider mb-2">Course assignments</h3>
            {data.assignments?.length ? (
              <div className="overflow-x-auto border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB]">
                <table className="w-full text-sm">
                  <thead className="bg-[#E6DED4] text-left">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Section</th>
                      <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Course</th>
                      <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider">Faculty</th>
                      {canManage && <th scope="col" className="px-3 py-2 font-tech text-xs uppercase tracking-wider"><span className="sr-only">Actions</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.assignments.map((row) => (
                      <tr key={`${row.section}-${row.courseCode}`} className="border-t border-[#111111]/30 align-top">
                        <td className="px-3 py-2 font-mono">{row.section}</td>
                        <td className="px-3 py-2">
                          <span className="font-mono font-bold">{row.courseCode}</span>
                          <span className="block text-xs text-[#111111]/75">{row.title} · {row.scheme}</span>
                        </td>
                        <td className="px-3 py-2">{row.facultyName || row.faculty}</td>
                        {canManage && (
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveAssignment(row)}
                              disabled={busy}
                              aria-label={`Remove ${row.courseCode} from ${row.section}`}
                              className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B]`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-[#111111]/70">No courses assigned this term.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
