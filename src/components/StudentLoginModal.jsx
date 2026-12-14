import React, { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { X, IdCard, LogOut, AlertTriangle, RotateCcw } from 'lucide-react';
import { VTU_SCHEMES, SCHEME_IDS } from '../data/vtuSchemes';
import { parseUsn, schemeForBatch, semesterForBatch, PACE_COLLEGE_CODE, CSE_BRANCH_CODE } from '../utils/usn';
import { studentLogin, fetchStudentMe } from '../student/api';
import { getStudentToken, setStudentToken, clearStudentSession } from '../student/session';
import StudentPasswordForm from '../student/StudentPasswordForm';

// My profile loads only when a signed-in student opens it.
const StudentProfile = lazy(() => import('../student/StudentProfile'));

const BUTTON_PRIMARY =
  'inline-flex items-center gap-1.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] px-4 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-[#F6F2EB] shadow-print-sm transition-all hover:-translate-x-px hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
const BUTTON_SECONDARY =
  'inline-flex items-center gap-1.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-[#111111] hover:bg-[#DCD2C6] cursor-pointer disabled:opacity-50';

// "Sign in with USN". Two ways in:
//  - USN + password: checked by the college server; the session lasts this tab only.
//  - "Just show my courses": browser only, no password, nothing sent anywhere.
// If the server cannot be reached, the box switches to browser-only mode.
export default function StudentLoginModal({ isOpen, onClose, profile, onSave }) {
  if (!isOpen) return null;
  return <StudentLoginPanel onClose={onClose} profile={profile} onSave={onSave} />;
}

function StudentLoginPanel({ onClose, profile, onSave }) {
  const [usnInput, setUsnInput] = useState(profile?.usn || '');
  const [password, setPassword] = useState('');
  const [schemeChoice, setSchemeChoice] = useState(profile?.scheme || '');
  const [semesterChoice, setSemesterChoice] = useState(profile?.semester ? String(profile.semester) : '');
  const [mode, setMode] = useState('signin'); // signin | browser
  const [view, setView] = useState('form'); // form | profile
  const [token, setToken] = useState(() => getStudentToken());
  const [account, setAccount] = useState(null);
  const [forced, setForced] = useState(null); // { token, student } while a temporary password must be replaced
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { tone: 'error' | 'warn' | 'info', text }
  const inputRef = useRef(null);
  // Mirrors `forced` for the unmount cleanup below, which runs on every way of closing.
  const forcedRef = useRef(null);
  const ids = useId();

  function holdForced(value) {
    forcedRef.current = value;
    setForced(value);
  }

  // Closing while a temporary password must be replaced ends the college session.
  useEffect(() => () => {
    if (forcedRef.current) clearStudentSession();
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Confirm the stored college session still works and show whose it is.
  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    fetchStudentMe(token)
      .then((data) => {
        if (cancelled) return;
        const student = data?.student || null;
        setAccount(student);
        // A session left from an earlier tab still owes a new password.
        if (student?.mustChangePassword) holdForced({ token, student });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          clearStudentSession();
          setToken('');
          setAccount(null);
          setNotice({ tone: 'warn', text: 'Your college session has ended. Sign in again to continue.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const parsed = useMemo(() => parseUsn(usnInput), [usnInput]);
  const detected = useMemo(() => {
    if (!parsed.ok) return null;
    return { scheme: schemeForBatch(parsed.batchYear), semester: semesterForBatch(parsed.batchYear) };
  }, [parsed]);

  const scheme = schemeChoice || detected?.scheme || '';
  const semester = Number(semesterChoice) || detected?.semester || 0;
  const notCse = parsed.ok && parsed.branch !== CSE_BRANCH_CODE;
  const otherCollege = parsed.ok && parsed.college !== PACE_COLLEGE_CODE;
  const canSave = parsed.ok && !notCse;
  const canSignIn = canSave && Boolean(password) && !busy;

  function finishSignIn(student, fallbackUsn) {
    const sem = Number(student?.semester);
    onSave({
      usn: student?.usn || fallbackUsn,
      scheme: VTU_SCHEMES[student?.scheme] ? student.scheme : undefined,
      semester: sem >= 3 && sem <= 8 ? sem : undefined,
      // Notices aimed at one section need it.
      section: student?.section || undefined
    });
    onClose();
  }

  async function handleSignIn(event) {
    event.preventDefault();
    if (!canSignIn) return;
    setBusy(true);
    setNotice(null);
    try {
      const data = await studentLogin({ usn: parsed.usn, password });
      if (!data?.token) throw new Error('The college server did not return a session. Try again.');
      setPassword('');
      if (data.student?.mustChangePassword) {
        // The temporary token is held in memory only until the new password is saved.
        holdForced({ token: data.token, student: data.student });
        return;
      }
      setStudentToken(data.token);
      finishSignIn(data.student, parsed.usn);
    } catch (err) {
      if (err?.unreachable) {
        setMode('browser');
        setNotice({
          tone: 'warn',
          text: 'The college server could not be reached, so sign-in is unavailable right now. Browser-only mode is on: your USN is only saved in this browser.'
        });
      } else {
        setNotice({ tone: 'error', text: err?.message || 'Sign in failed. Check your USN and password.' });
      }
    } finally {
      setBusy(false);
    }
  }

  // Browser only: no password, no request, and any college session in this tab is dropped.
  function handleBrowserOnly(event) {
    event?.preventDefault();
    if (!canSave) return;
    clearStudentSession();
    setToken('');
    setAccount(null);
    onSave({
      usn: parsed.usn,
      // Only store overrides; otherwise the semester keeps advancing by date
      scheme: schemeChoice || undefined,
      semester: semesterChoice ? Number(semesterChoice) : undefined
    });
    onClose();
  }

  function handleSignOutEverything() {
    clearStudentSession();
    setToken('');
    setAccount(null);
    onSave(null);
    onClose();
  }

  function handleSignOutCollege() {
    clearStudentSession();
    setToken('');
    setAccount(null);
    setNotice({ tone: 'info', text: 'Signed out of the college account. Your courses stay shown in this browser.' });
  }

  const semesterNote = (() => {
    if (!detected) return '';
    if (detected.semester > 8) return 'This batch has finished semester 8.';
    if (detected.semester < 3) return 'First year is common to all branches; the courses here start at semester 3.';
    return '';
  })();

  const titleId = `${ids}-title`;
  const signedIn = Boolean(token) && !forced;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/80 p-4 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative z-10 max-h-[90vh] w-full ${view === 'profile' ? 'max-w-lg' : 'max-w-md'} overflow-y-auto rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print-cobalt`}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b-2 border-[#111111] bg-[#E6DED4] px-4 py-3">
          <div className="flex items-center gap-2">
            <IdCard className="h-4 w-4 text-[#102D69]" />
            <span id={titleId} className="font-tech text-sm font-bold uppercase tracking-wider text-[#111111]">
              {view === 'profile' ? 'My profile' : 'Sign in with USN'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center rounded-[2px] bg-[#111111] px-2 py-1 text-[#F6F2EB] hover:bg-[#102D69] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {view === 'profile' && token ? (
          <div className="p-5">
            <Suspense fallback={<p className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">Loading your profile...</p>}>
              <StudentProfile
                token={token}
                onClose={() => setView('form')}
                onSignOut={handleSignOutEverything}
                onSessionExpired={() => {
                  clearStudentSession();
                  setToken('');
                  setAccount(null);
                  setView('form');
                  setNotice({ tone: 'warn', text: 'Your college session has ended. Sign in again to continue.' });
                }}
                onPasswordChanged={(result) => {
                  if (result?.token) {
                    setStudentToken(result.token);
                    setToken(result.token);
                  }
                }}
              />
            </Suspense>
          </div>
        ) : forced ? (
          <div className="space-y-4 bg-[#E6DED4] p-5">
            <p className="rounded-[2px] border-2 border-[#111111] bg-[#F5B700]/20 px-3 py-2 font-sans text-xs leading-relaxed text-[#111111]/85">
              You signed in with a temporary password. Choose a new one to continue. Your USN is saved in this browser to show your courses.
            </p>
            <StudentPasswordForm
              token={forced.token}
              forced
              onChanged={(result) => {
                const nextToken = result?.token || forced.token;
                setStudentToken(nextToken);
                holdForced(null);
                finishSignIn({ ...forced.student, ...(result?.student || {}), mustChangePassword: false }, parsed.usn);
              }}
              onSessionExpired={() => {
                clearStudentSession();
                holdForced(null);
                setNotice({ tone: 'warn', text: 'Your sign-in expired. Sign in again to continue.' });
              }}
            />
            <button type="button" onClick={() => { clearStudentSession(); holdForced(null); }} className={BUTTON_SECONDARY}>
              Cancel
            </button>
          </div>
        ) : (
          <form onSubmit={mode === 'signin' ? handleSignIn : handleBrowserOnly} className="space-y-4 bg-[#E6DED4] p-5">
            {notice && (
              <p
                role={notice.tone === 'error' ? 'alert' : 'status'}
                className={`flex items-start gap-2 rounded-[2px] border-2 border-[#111111] px-3 py-2 font-sans text-xs leading-relaxed ${
                  notice.tone === 'error' ? 'bg-[#FEF2F2] text-[#991B1B]' : notice.tone === 'warn' ? 'bg-[#F5B700]/25 text-[#111111]' : 'bg-[#F0FDF4] text-[#166534]'
                }`}
              >
                {notice.tone !== 'info' && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                <span className="break-words">{notice.text}</span>
              </p>
            )}

            {signedIn ? (
              <div className="space-y-3">
                <p className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-sans text-sm text-[#111111]">
                  Signed in to the college account as <strong>{account?.name || 'student'}</strong>
                  {(account?.usn || profile?.usn) && <span className="font-mono"> · {account?.usn || profile?.usn}</span>}.
                  Your session lasts only this tab.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setView('profile')} className={BUTTON_PRIMARY}>
                    My profile
                  </button>
                  <button type="button" onClick={handleSignOutCollege} className={BUTTON_SECONDARY}>
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out of college account
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="rounded-[2px] border-2 border-[#111111] bg-[#F5B700]/20 px-3 py-2 font-sans text-[11px] leading-relaxed text-[#111111]/85">
                  {mode === 'signin' ? (
                    <>
                      &ldquo;Just show my courses&rdquo; skips sign-in and sends nothing. To sign in, your USN and password are
                      sent over a secure connection to the college server to check them. The password is not stored in this
                      browser, and the sign-in lasts only this tab. Your USN is saved in this browser to show your courses.
                    </>
                  ) : (
                    <>
                      Your USN is saved only in this browser, to show your semester&apos;s courses. There is no password and
                      nothing is sent to the college or anyone else.
                    </>
                  )}
                </p>
              </>
            )}

            {!signedIn && (
              <div>
                <label htmlFor={`${ids}-usn`} className="mb-1 block font-tech text-xs font-bold uppercase tracking-wider text-[#111111]">
                  University Seat Number
                </label>
                <input
                  ref={inputRef}
                  id={`${ids}-usn`}
                  value={usnInput}
                  onChange={(event) => setUsnInput(event.target.value)}
                  placeholder="4PA25CS012"
                  autoComplete="username"
                  spellCheck="false"
                  maxLength={14}
                  className="w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-mono text-lg font-bold uppercase tracking-widest text-[#111111] shadow-print-sm outline-none focus:border-[#102D69]"
                />
                {usnInput && !parsed.ok && <p className="mt-1 font-sans text-xs text-[#111111]/70">{parsed.error}</p>}
              </div>
            )}

            {!signedIn && parsed.ok && (
              <div className="space-y-3">
                <dl className="grid grid-cols-3 border-2 border-[#111111] bg-[#F6F2EB] text-center">
                  {[
                    { k: 'Admitted', v: String(parsed.admissionYear) },
                    { k: 'Entry', v: parsed.lateral ? 'Lateral' : 'Regular' },
                    { k: 'Branch', v: parsed.branch }
                  ].map((cell, i) => (
                    <div key={cell.k} className={`px-2 py-2 ${i > 0 ? 'border-l-2 border-[#111111]' : ''}`}>
                      <dt className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/60">{cell.k}</dt>
                      <dd className="font-heading text-2xl font-bold leading-none text-[#102D69]">{cell.v}</dd>
                    </div>
                  ))}
                </dl>

                {notCse && (
                  <p className="font-sans text-xs text-[#111111]">
                    This USN is for branch {parsed.branch}. This site lists Computer Science &amp; Engineering (CS) courses only.
                  </p>
                )}
                {otherCollege && !notCse && (
                  <p className="font-sans text-xs text-[#111111]/70">
                    College code {parsed.college} is not PACE ({PACE_COLLEGE_CODE}); the VTU courses still apply.
                  </p>
                )}

                {mode === 'signin' && !notCse && (
                  <div className="space-y-1">
                    <label htmlFor={`${ids}-password`} className="block font-tech text-xs font-bold uppercase tracking-wider text-[#111111]">
                      Password
                    </label>
                    <input
                      id={`${ids}-password`}
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Your college password"
                      className="w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-sans text-sm text-[#111111] outline-none focus:border-[#102D69]"
                    />
                    <p className="font-sans text-[11px] text-[#111111]/70">Trouble signing in? Ask the department office.</p>
                  </div>
                )}

                {!notCse && mode === 'browser' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor={`${ids}-scheme`} className="mb-1 block font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                        Scheme
                      </label>
                      <select
                        id={`${ids}-scheme`}
                        value={schemeChoice}
                        onChange={(event) => setSchemeChoice(event.target.value)}
                        className="w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1.5 font-tech text-sm font-bold text-[#111111] cursor-pointer"
                      >
                        <option value="">
                          Auto{detected?.scheme ? ` (${VTU_SCHEMES[detected.scheme].name})` : ''}
                        </option>
                        {SCHEME_IDS.map((id) => (
                          <option key={id} value={id}>{VTU_SCHEMES[id].name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`${ids}-sem`} className="mb-1 block font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]">
                        Semester
                      </label>
                      <select
                        id={`${ids}-sem`}
                        value={semesterChoice}
                        onChange={(event) => setSemesterChoice(event.target.value)}
                        className="w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2 py-1.5 font-tech text-sm font-bold text-[#111111] cursor-pointer"
                      >
                        <option value="">
                          Auto{detected && detected.semester >= 3 && detected.semester <= 8 ? ` (Sem ${detected.semester})` : ''}
                        </option>
                        {[3, 4, 5, 6, 7, 8].map((s) => (
                          <option key={s} value={s}>Sem {s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {!notCse && semesterNote && !semesterChoice && mode === 'browser' && (
                  <p className="font-sans text-xs text-[#111111]/70">{semesterNote}</p>
                )}
                {!notCse && !scheme && mode === 'browser' && (
                  <p className="font-sans text-xs text-[#111111]/70">
                    Batches before 2022 follow an older scheme that this site does not list. Pick a scheme to see its courses.
                  </p>
                )}
                {!notCse && scheme && semester >= 3 && semester <= 8 && (
                  <p className="font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
                    Showing: Sem {semester} · {VTU_SCHEMES[scheme].name}
                  </p>
                )}
              </div>
            )}

            {!signedIn && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {mode === 'signin' ? (
                  <>
                    <button type="submit" disabled={!canSignIn} className={BUTTON_PRIMARY}>
                      {busy ? 'Signing in...' : 'Sign in'}
                    </button>
                    <button type="button" onClick={handleBrowserOnly} disabled={!canSave || busy} className={BUTTON_SECONDARY}>
                      Just show my courses
                    </button>
                  </>
                ) : (
                  <>
                    <button type="submit" disabled={!canSave} className={BUTTON_PRIMARY}>
                      Show my courses
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setNotice(null);
                      }}
                      className={BUTTON_SECONDARY}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Try college sign-in again
                    </button>
                  </>
                )}
              </div>
            )}
          </form>
        )}

        {profile && view === 'form' && (
          <div className="flex items-center justify-between gap-2 border-t-2 border-[#111111] bg-[#F6F2EB] px-4 py-3">
            <button type="button" onClick={handleSignOutEverything} className={BUTTON_SECONDARY}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
