import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check } from 'lucide-react';
import { fetchPublicForm, submitPublicForm } from './api';
import { AUDIENCE_LABELS, MAX_PUBLIC_COMMENT, STAKEHOLDER_SCALE } from './feedbackUtils';
import RatingScale from './RatingScale';

const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-sm font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

function Notice({ title, children }) {
  return (
    <div className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-5 space-y-2">
      <h2 className="font-heading text-3xl font-bold uppercase leading-none">{title}</h2>
      <div className="font-sans text-sm text-[#111111]/80">{children}</div>
    </div>
  );
}

export default function PublicFeedbackPage({ formId }) {
  const [state, setState] = useState({ loading: true, form: null, error: '' });
  const [ratings, setRatings] = useState([]);
  const [comment, setComment] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchPublicForm(formId)
      .then((data) => {
        if (!cancelled) setState({ loading: false, form: data?.form || null, error: '' });
      })
      .catch((err) => {
        if (cancelled) return;
        const error = err?.status === 404 && !err.unreachable
          ? 'This feedback form does not exist. Check the link you were sent.'
          : 'The department server could not be reached. Try again in a little while.';
        setState({ loading: false, form: null, error });
      });
    return () => {
      cancelled = true;
    };
  }, [formId]);

  useEffect(() => {
    if (state.form?.title) document.title = `${state.form.title} · CSE, PACE`;
  }, [state.form?.title]);

  const { form } = state;
  const questions = form?.questions || [];

  async function handleSubmit(event) {
    event.preventDefault();
    if (questions.some((_, i) => !ratings[i])) {
      setSendError('Please rate every statement.');
      return;
    }
    setBusy(true);
    setSendError('');
    try {
      await submitPublicForm(formId, { ratings: questions.map((_, i) => ratings[i]), comment: comment.trim(), website });
      setSent(true);
      window.scrollTo?.({ top: 0 });
    } catch (err) {
      setSendError(err?.message || 'Could not send your feedback. Try again.');
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (state.loading) {
    body = <p className="font-tech text-sm font-bold uppercase tracking-widest text-[#102D69]">Loading the form...</p>;
  } else if (state.error) {
    body = <Notice title="Form not available">{state.error}</Notice>;
  } else if (sent) {
    body = (
      <Notice title="Thank you">
        <p className="inline-flex items-center gap-1.5">
          <Check className="w-4 h-4" /> Your feedback has reached the Department of CSE. It is anonymous.
        </p>
      </Notice>
    );
  } else if (form.status !== 'open') {
    body = (
      <Notice title={form.title}>
        {form.status === 'upcoming'
          ? `This form opens on ${form.opensAt}. Please come back then.`
          : 'This form is closed and no longer takes answers. Thank you for your interest.'}
      </Notice>
    );
  } else {
    body = (
      <form onSubmit={handleSubmit} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-6 space-y-6">
        <div className="space-y-2">
          <span className="inline-block font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            Feedback from {AUDIENCE_LABELS[form.audience] || 'stakeholders'}
          </span>
          <h2 className="font-heading text-4xl font-bold uppercase leading-[0.9] tracking-tight break-words">{form.title}</h2>
          {form.intro && <p className="font-sans text-sm text-[#111111]/80 whitespace-pre-line break-words">{form.intro}</p>}
          <p className="font-sans text-xs text-[#111111]/70">
            Anonymous: no name, email or sign-in is asked for. Open until {form.closesAt}.
          </p>
        </div>

        <ol className="space-y-5">
          {questions.map((question, index) => (
            <li key={index} className="border-t-2 border-[#111111] pt-4">
              <RatingScale
                name={`q${index}`}
                legend={
                  <>
                    <span className="font-tech font-bold mr-1.5">{index + 1}.</span>
                    {question}
                  </>
                }
                scale={STAKEHOLDER_SCALE}
                value={ratings[index]}
                onChange={(value) =>
                  setRatings((current) => {
                    const next = [...current];
                    next[index] = value;
                    return next;
                  })
                }
                disabled={busy}
              />
            </li>
          ))}
        </ol>

        <div className="space-y-1 border-t-2 border-[#111111] pt-4">
          <label htmlFor="public-feedback-comment" className="block font-tech text-[11px] font-bold uppercase tracking-wider">
            Anything else you would like to tell us? (optional)
          </label>
          <textarea
            id="public-feedback-comment"
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={MAX_PUBLIC_COMMENT}
            className="w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]"
          />
          <p className="font-sans text-[11px] text-[#111111]/70">{comment.length}/{MAX_PUBLIC_COMMENT}</p>
        </div>

        {/* Left empty by people; bots that fill it are ignored. */}
        <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
          <label htmlFor="public-feedback-website">Website</label>
          <input id="public-feedback-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        {sendError && (
          <p role="alert" className="flex items-start gap-2 p-3 border-2 border-[#111111] rounded-[2px] bg-[#FEF2F2] font-sans text-xs text-[#991B1B]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{sendError}</span>
          </p>
        )}

        <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
          {busy ? 'Sending...' : 'Send feedback'}
        </button>
      </form>
    );
  }

  return (
    <div className="min-h-screen bg-[#E6DED4] text-[#111111]">
      <header className="border-b-2 border-[#111111] bg-[#F6F2EB]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl sm:text-4xl font-bold uppercase leading-none tracking-wide">Department of CSE</h1>
            <p className="font-tech text-[11px] font-semibold uppercase tracking-widest text-[#111111]/70">
              P.A. College of Engineering, Mangaluru · Stakeholder feedback
            </p>
          </div>
          <a href="/" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider">
            <ArrowLeft className="w-3.5 h-3.5" /> Department site
          </a>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 relative">{body}</main>
    </div>
  );
}
