import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, MessageSquareText } from 'lucide-react';
import { fetchStudentSurveys, submitStudentSurvey } from '../feedback/api';
import { COURSE_EXIT_SCALE, MAX_STUDENT_COMMENT } from '../feedback/feedbackUtils';
import RatingScale from '../feedback/RatingScale';

// Open course exit surveys for the signed-in student's section. Hidden when there are none or the
// college server cannot be reached. Props: { token, onSessionExpired }.
const BUTTON_CLASS =
  'inline-flex items-center gap-1.5 rounded-[2px] border-2 border-[#111111] px-3 py-1.5 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

function SurveyForm({ survey, token, onDone, onSessionExpired }) {
  const [ratings, setRatings] = useState({});
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (survey.cos.some((co) => !ratings[co.id])) {
      setError('Rate every course outcome first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await submitStudentSurvey(token, survey.id, { ratings, comment: comment.trim() });
      onDone('Thank you, your answer is anonymous.');
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired?.('Your session ended. Sign in again to answer the survey.');
      } else if (err?.status === 409 && /already/i.test(err.message || '')) {
        onDone('You had already answered this survey.');
      } else {
        setError(err?.message || 'Could not send your answer. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 border-t-2 border-[#111111] pt-3" aria-label={`Feedback on ${survey.courseCode}`}>
      {survey.intro && <p className="whitespace-pre-line break-words font-sans text-xs text-[#111111]/80">{survey.intro}</p>}
      {survey.cos.map((co) => (
        <RatingScale
          key={co.id}
          name={`${survey.id}-${co.id}`}
          legend={
            <>
              How well did this course help you achieve <strong className="font-semibold">{co.id}</strong>: {co.text}?
            </>
          }
          scale={COURSE_EXIT_SCALE}
          value={ratings[co.id]}
          onChange={(value) => setRatings((current) => ({ ...current, [co.id]: value }))}
          disabled={busy}
        />
      ))}
      <div className="space-y-1">
        <label htmlFor={`${survey.id}-comment`} className="block font-tech text-[11px] font-bold uppercase tracking-wider">
          Comment (optional)
        </label>
        <textarea
          id={`${survey.id}-comment`}
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={MAX_STUDENT_COMMENT}
          className="w-full rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] px-3 py-2 font-sans text-sm focus:bg-[#F6F2EB] focus:outline-none"
        />
        <p className="font-sans text-[11px] text-[#111111]/70">
          {comment.length}/{MAX_STUDENT_COMMENT}. Leave out your name or anything that shows who you are.
        </p>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEF2F2] px-3 py-2 font-sans text-xs text-[#991B1B]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{error}</span>
        </p>
      )}
      <button type="submit" disabled={busy} className={`${BUTTON_CLASS} btn-print bg-[#102D69] text-[#F6F2EB]`}>
        {busy ? 'Sending...' : 'Send anonymously'}
      </button>
    </form>
  );
}

export default function FeedbackForms({ token, onSessionExpired }) {
  const [surveys, setSurveys] = useState([]);
  const [openId, setOpenId] = useState('');
  const [thanks, setThanks] = useState({});

  useEffect(() => {
    let cancelled = false;
    if (!token) return undefined;
    fetchStudentSurveys(token)
      .then((data) => {
        if (!cancelled) setSurveys(Array.isArray(data?.forms) ? data.forms : []);
      })
      .catch(() => {
        // Unreachable, signed out or not ready: the profile shows nothing here. The profile's
        // own requests deal with an ended session.
        if (!cancelled) setSurveys([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!surveys.length) return null;

  function markDone(id, message) {
    setSurveys((current) => current.map((s) => (s.id === id ? { ...s, answered: true } : s)));
    setThanks((current) => ({ ...current, [id]: message }));
    setOpenId('');
  }

  const waiting = surveys.filter((s) => !s.answered).length;

  return (
    <section aria-labelledby="student-feedback-title" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id="student-feedback-title" className="inline-flex items-center gap-1.5 font-tech text-xs font-bold uppercase tracking-wider text-[#111111]">
          <MessageSquareText className="h-3.5 w-3.5" />
          Course feedback
        </h3>
        {waiting > 0 && (
          <span className="rounded-[2px] border border-[#111111] bg-[#F5B700] px-1.5 py-0.5 font-tech text-[10px] font-bold uppercase tracking-wider">
            {waiting} waiting
          </span>
        )}
      </div>
      <p className="font-sans text-xs text-[#111111]/75">
        Anonymous: your teachers see only totals, never who answered. You can answer each survey once.
      </p>
      <ul className="space-y-2">
        {surveys.map((survey) => (
          <li key={survey.id} className="space-y-3 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#111111]/70">
                  <span className="font-mono">{survey.courseCode}</span>
                  {survey.courseTitle ? ` · ${survey.courseTitle}` : ''}
                </p>
                <p className="break-words font-sans text-sm font-semibold">{survey.title}</p>
                <p className="font-sans text-[11px] text-[#111111]/70">Open until {survey.closesAt}</p>
              </div>
              {survey.answered ? (
                <span className="inline-flex items-center gap-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] px-2 py-1 font-tech text-[11px] font-bold uppercase tracking-wider">
                  <Check className="h-3 w-3" /> Answered
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpenId((current) => (current === survey.id ? '' : survey.id))}
                  aria-expanded={openId === survey.id}
                  className={`${BUTTON_CLASS} ${openId === survey.id ? 'bg-[#E6DED4] text-[#111111]' : 'bg-[#102D69] text-[#F6F2EB]'}`}
                >
                  {openId === survey.id ? 'Hide' : 'Answer'}
                </button>
              )}
            </div>
            {thanks[survey.id] && (
              <p role="status" className="rounded-[2px] border-2 border-[#111111] bg-[#F0FDF4] px-3 py-2 font-sans text-xs text-[#166534]">
                {thanks[survey.id]}
              </p>
            )}
            {!survey.answered && openId === survey.id && (
              <SurveyForm
                survey={survey}
                token={token}
                onSessionExpired={onSessionExpired}
                onDone={(message) => markDone(survey.id, message)}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
