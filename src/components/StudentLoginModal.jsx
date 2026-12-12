import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X, IdCard, LogOut } from 'lucide-react';
import { VTU_SCHEMES, SCHEME_IDS } from '../data/vtuSchemes';
import { parseUsn, schemeForBatch, semesterForBatch, PACE_COLLEGE_CODE, CSE_BRANCH_CODE } from '../utils/usn';

// "Sign in with USN": remembers the student's USN in this browser so the
// site can show their semester's courses. No password, nothing is verified
// or sent anywhere.
export default function StudentLoginModal({ isOpen, onClose, profile, onSave }) {
  if (!isOpen) return null;
  return <StudentLoginPanel onClose={onClose} profile={profile} onSave={onSave} />;
}

function StudentLoginPanel({ onClose, profile, onSave }) {
  const [usnInput, setUsnInput] = useState(profile?.usn || '');
  const [schemeChoice, setSchemeChoice] = useState(profile?.scheme || '');
  const [semesterChoice, setSemesterChoice] = useState(profile?.semester ? String(profile.semester) : '');
  const inputRef = useRef(null);
  const ids = useId();

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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

  function handleSubmit(event) {
    event.preventDefault();
    if (!canSave) return;
    onSave({
      usn: parsed.usn,
      // Only store overrides; otherwise the semester keeps advancing by date
      scheme: schemeChoice || undefined,
      semester: semesterChoice ? Number(semesterChoice) : undefined
    });
    onClose();
  }

  function handleSignOut() {
    onSave(null);
    onClose();
  }

  const semesterNote = (() => {
    if (!detected) return '';
    if (detected.semester > 8) return 'This batch has finished semester 8.';
    if (detected.semester < 3) return 'First year is common to all branches; the courses here start at semester 3.';
    return '';
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/80 p-4 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} />

      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        className="relative z-10 w-full max-w-md overflow-hidden rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print-cobalt"
      >
        <div className="flex items-center justify-between border-b-2 border-[#111111] bg-[#E6DED4] px-4 py-3">
          <div className="flex items-center gap-2">
            <IdCard className="h-4 w-4 text-[#102D69]" />
            <span id={`${ids}-title`} className="font-tech text-sm font-bold uppercase tracking-wider text-[#111111]">
              Sign in with USN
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

        <div className="space-y-4 bg-[#E6DED4] p-5">
          <p className="rounded-[2px] border-2 border-[#111111] bg-[#F5B700]/20 px-3 py-2 font-sans text-[11px] leading-relaxed text-[#111111]/85">
            Your USN is saved only in this browser, to show your semester&apos;s courses. There is no password and
            nothing is sent to the college or anyone else.
          </p>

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
              autoComplete="off"
              spellCheck="false"
              maxLength={14}
              className="w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-2 font-mono text-lg font-bold uppercase tracking-widest text-[#111111] shadow-print-sm outline-none focus:border-[#102D69]"
            />
            {usnInput && !parsed.ok && (
              <p className="mt-1 font-sans text-xs text-[#111111]/70">{parsed.error}</p>
            )}
          </div>

          {parsed.ok && (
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

              {!notCse && (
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

              {!notCse && semesterNote && !semesterChoice && (
                <p className="font-sans text-xs text-[#111111]/70">{semesterNote}</p>
              )}
              {!notCse && !scheme && (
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
        </div>

        <div className="flex items-center justify-between gap-2 border-t-2 border-[#111111] bg-[#F6F2EB] px-4 py-3">
          {profile ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-[#111111] hover:bg-[#DCD2C6] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          ) : <span />}
          <button
            type="submit"
            disabled={!canSave}
            className="inline-flex items-center gap-1.5 rounded-[2px] border-2 border-[#111111] bg-[#102D69] px-4 py-1.5 font-tech text-xs font-bold uppercase tracking-wider text-[#F6F2EB] shadow-print-sm transition-all hover:-translate-x-px hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
