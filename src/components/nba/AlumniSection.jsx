import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Send, Users } from 'lucide-react';
import { useDepartmentData } from '../../context/DepartmentContextCore';
import { sendAlumniSignup } from '../../faculty/nba/alumniApi';
import {
  ALUMNI_FIELD_LIMITS,
  FIRST_BATCH_YEAR,
  alumniLine,
  checkAlumniForm,
  groupAlumniByBatch,
  safeProfileUrl
} from '../../faculty/nba/alumniUtils';

const THIS_YEAR = new Date().getFullYear();
const EMPTY_FORM = { name: '', batch: '', company: '', role: '', city: '', profileUrl: '', consent: false, website: '' };

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';

function SignupForm({ hodEmail }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [status, setStatus] = useState('idle'); // idle | sending | sent | unavailable
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  async function handleSubmit(event) {
    event.preventDefault();
    const issue = checkAlumniForm(form, THIS_YEAR);
    if (issue) {
      setProblem(issue);
      return;
    }
    setProblem('');
    setStatus('sending');
    try {
      const result = await sendAlumniSignup({
        name: form.name.trim(),
        batch: form.batch.trim(),
        company: form.company.trim(),
        role: form.role.trim(),
        city: form.city.trim(),
        profileUrl: form.profileUrl.trim(),
        consent: form.consent,
        website: form.website
      });
      setMessage(result.message || 'Thank you. The department will review your request.');
      setStatus('sent');
      setForm(EMPTY_FORM);
    } catch (err) {
      if (err?.unreachable) {
        setStatus('unavailable');
        return;
      }
      setStatus('idle');
      setProblem(err?.message || 'Something went wrong. Try again.');
    }
  }

  if (status === 'sent') {
    return (
      <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#F0FDF4] text-xs text-[#166534] font-medium flex items-start gap-2">
        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
    );
  }
  if (status === 'unavailable') {
    return (
      <div role="status" className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] text-xs font-medium flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#102D69]" />
        <span>
          The form is unavailable right now. Please try again later
          {hodEmail ? <>, or write to <a className="underline text-[#102D69]" href={`mailto:${hodEmail}`}>{hodEmail}</a></> : null}.
        </span>
      </div>
    );
  }

  const field = (key, label, extra = {}) => (
    <div className="space-y-1 min-w-0">
      <label htmlFor={`alumni-${key}`} className={LABEL_CLASS}>{label}</label>
      <input
        id={`alumni-${key}`}
        type="text"
        value={form[key]}
        maxLength={ALUMNI_FIELD_LIMITS[key]}
        onChange={(event) => update(key, event.target.value)}
        className={FIELD_CLASS}
        {...extra}
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Ask to be listed as an alumnus" className="space-y-3 min-w-0 relative">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {field('name', 'Name', { autoComplete: 'name', required: true })}
        {field('batch', `Batch (graduation year, ${FIRST_BATCH_YEAR}–${THIS_YEAR})`, {
          inputMode: 'numeric', maxLength: 4, placeholder: 'e.g. 2018', required: true
        })}
        {field('role', 'Role (optional)', { autoComplete: 'organization-title' })}
        {field('company', 'Company (optional)', { autoComplete: 'organization' })}
        {field('city', 'City (optional)')}
        {field('profileUrl', 'Profile link (optional, https://)', { type: 'url', inputMode: 'url', placeholder: 'https://' })}
      </div>
      {/* Left empty by people; bots that fill every field are ignored by the server. */}
      <div aria-hidden="true" className="absolute -left-[10000px] top-0 w-px h-px overflow-hidden">
        <label htmlFor="alumni-hp">Leave this field empty</label>
        <input id="alumni-hp" type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update('website', e.target.value)} />
      </div>
      <label htmlFor="alumni-consent" className="flex items-start gap-2 text-xs leading-relaxed cursor-pointer">
        <input
          id="alumni-consent"
          type="checkbox"
          checked={form.consent}
          onChange={(event) => update('consent', event.target.checked)}
          className="mt-0.5 w-4 h-4 shrink-0 accent-[#102D69]"
        />
        <span>
          I agree that my name, graduation batch, and the role, company, city and profile link I filled in above will be
          shown publicly in the alumni list on this website once the department approves my request. Nothing else is
          shown. I can ask to be removed at any time
          {hodEmail ? <> by writing to <span className="font-mono">{hodEmail}</span></> : null}.
        </span>
      </label>
      {problem && (
        <p role="alert" className="text-xs text-[#991B1B] font-medium flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{problem}</span>
        </p>
      )}
      <button
        type="submit"
        disabled={status === 'sending'}
        className="btn-print inline-flex items-center gap-1.5 px-4 py-2 rounded-[2px] border-2 border-[#111111] bg-[#102D69] text-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Send className="w-3.5 h-3.5" />
        <span>{status === 'sending' ? 'Sending...' : 'Ask to be listed'}</span>
      </button>
    </form>
  );
}

// Opt-in directory: only people who asked to be listed and were approved by the HOD.
export default function AlumniSection() {
  const { alumni, collegeInfo } = useDepartmentData();
  const groups = useMemo(() => groupAlumniByBatch(alumni), [alumni]);
  const [formOpen, setFormOpen] = useState(false);
  const hodEmail = collegeInfo?.contact?.hodEmail || '';
  const listed = groups.length > 0;

  if (!listed) {
    return (
      <section id="alumni-section" className="py-8 border-t-2 border-[#111111] bg-[#F6F2EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-4 sm:p-5 space-y-3">
            <div>
              <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                ALUMNI
              </span>
              <h2 className="font-heading text-2xl sm:text-3xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
                Studied CSE at PACE? Ask to be listed
              </h2>
            </div>
            <SignupForm hodEmail={hodEmail} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="alumni-section" className="py-12 sm:py-16 border-t-2 border-[#111111] bg-[#F6F2EB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <span className="font-tech text-xs font-bold tracking-widest text-[#102D69] uppercase flex items-center gap-1.5">
            <Users className="w-4 h-4" />
            ALUMNI DIRECTORY
          </span>
          <h2 className="font-heading text-3xl sm:text-5xl font-bold text-[#111111] tracking-wide uppercase mt-1 leading-none">
            WHERE OUR GRADUATES ARE
          </h2>
          <p className="font-sans text-xs sm:text-sm text-[#111111]/70 max-w-xl mt-2 font-medium">
            Former students who asked to be listed. Each entry is shown with the person&apos;s consent.
          </p>
        </div>

        <div className="space-y-6">
          {groups.map(([batch, people]) => (
            <div key={batch}>
              <h3 className="font-heading text-3xl font-bold text-[#102D69] leading-none mb-3">BATCH {batch}</h3>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {people.map((entry) => {
                  const url = safeProfileUrl(entry.profileUrl);
                  return (
                    <li key={entry.id} className="bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-4 min-w-0">
                      <p className="font-tech text-base font-bold uppercase text-[#111111] leading-snug break-words">{entry.name}</p>
                      {alumniLine(entry) && <p className="font-sans text-xs text-[#111111]/80 mt-1 break-words">{alumniLine(entry)}</p>}
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="inline-flex items-center gap-1 mt-2 font-tech text-xs font-bold uppercase tracking-wider text-[#102D69] underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Profile
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 bg-[#E6DED4] border-2 border-[#111111] shadow-print-sm rounded-[2px] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">Studied CSE at PACE? Ask to be listed</h3>
            {!formOpen && (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                aria-expanded={formOpen}
                className="btn-print px-3 py-1.5 rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Open the form
              </button>
            )}
          </div>
          {formOpen && <SignupForm hodEmail={hodEmail} />}
        </div>
      </div>
    </section>
  );
}
