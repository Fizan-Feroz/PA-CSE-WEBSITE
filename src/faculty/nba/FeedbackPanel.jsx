import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Copy,
  Download,
  Lock,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X
} from 'lucide-react';
import { fetchAssignments } from '../api';
import { copyToClipboard, routeApiError } from '../portalUtils';
import {
  closeFeedbackForm,
  createFeedbackForm,
  deleteFeedbackForm,
  fetchFeedbackForm,
  fetchFeedbackForms,
  fetchFeedbackResults,
  updateFeedbackForm
} from '../../feedback/api';
import {
  AUDIENCE_LABELS,
  COURSE_EXIT_SCALE,
  KIND_LABELS,
  MAX_COS,
  MAX_QUESTIONS,
  MIN_RESPONSES,
  SAMPLE_QUESTIONS,
  STAKEHOLDER_SCALE,
  STATUS_LABELS,
  coursesForSection,
  csvFileName,
  describeForm,
  editorFromForm,
  editorToBody,
  emptyEditor,
  nextCoId,
  resultsCsv,
  shareLink
} from '../../feedback/feedbackUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const SMALL_BUTTON_CLASS =
  'inline-flex items-center gap-1 px-2 py-1 rounded-[2px] border-2 border-[#111111] shadow-print-sm bg-[#F6F2EB] font-tech text-[11px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

const STATUS_STYLES = {
  open: 'bg-[#102D69] text-[#F6F2EB]',
  upcoming: 'bg-[#F5B700] text-[#111111]',
  closed: 'bg-[#DCD2C6] text-[#111111]'
};
// Rating fills, low to high, in the print palette, with the ink that reads on each.
const SCALE_FILLS = {
  3: [
    ['#DCD2C6', '#111111'],
    ['#F5B700', '#111111'],
    ['#102D69', '#F6F2EB']
  ],
  5: [
    ['#DCD2C6', '#111111'],
    ['#C9BBA8', '#111111'],
    ['#F5B700', '#111111'],
    ['#163A96', '#F6F2EB'],
    ['#102D69', '#F6F2EB']
  ]
};

function Badge({ className, children }) {
  return (
    <span className={`px-1.5 py-0.5 border border-[#111111] rounded-[2px] font-tech text-[10px] font-bold uppercase tracking-wider ${className}`}>
      {children}
    </span>
  );
}

function DistributionBar({ distribution, scale }) {
  const fills = SCALE_FILLS[scale.length];
  const total = scale.reduce((sum, s) => sum + (distribution?.[s.value] || 0), 0);
  const label = scale.map((s) => `${s.label}: ${distribution?.[s.value] || 0}`).join(', ');
  return (
    <div role="img" aria-label={label} className="flex h-5 w-full border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] overflow-hidden">
      {total > 0 &&
        scale.map((s, i) => {
          const count = distribution?.[s.value] || 0;
          if (!count) return null;
          return (
            <div
              key={s.value}
              title={`${s.value} · ${s.label}: ${count}`}
              className="h-full border-r border-[#111111] last:border-r-0 flex items-center justify-center font-tech text-[10px] font-bold"
              style={{ width: `${(count / total) * 100}%`, backgroundColor: fills[i][0], color: fills[i][1] }}
            >
              {count}
            </div>
          );
        })}
    </div>
  );
}

function ScaleLegend({ scale }) {
  const fills = SCALE_FILLS[scale.length];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 font-tech text-[10px] font-bold uppercase tracking-wider">
      {scale.map((s, i) => (
        <span key={s.value} className="inline-flex items-center gap-1">
          <span className="inline-block w-3 h-3 border border-[#111111]" style={{ backgroundColor: fills[i][0] }} />
          {s.value} {s.label}
        </span>
      ))}
    </div>
  );
}

function ResultsView({ form, results, onBack }) {
  const isExit = form.kind === 'course-exit';
  const scale = isExit ? COURSE_EXIT_SCALE : STAKEHOLDER_SCALE;
  const items = (isExit ? results.cos : results.questions) || [];

  function exportCsv() {
    // The byte order mark makes Excel read the file as UTF-8.
    const blob = new Blob([`\uFEFF${resultsCsv(form, results)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = csvFileName(form);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className={`${SMALL_BUTTON_CLASS} mb-2`}>
            <ArrowLeft className="w-3 h-3" /> All forms
          </button>
          <h3 className="font-heading text-2xl font-bold uppercase tracking-tight leading-none break-words">{form.title}</h3>
          <p className="text-xs text-[#111111]/75 mt-1 break-words">{describeForm(form)}</p>
        </div>
        <button type="button" onClick={exportCsv} disabled={!results.visible} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-px border-2 border-[#111111] bg-[#111111] max-w-sm">
        <div className="bg-[#F6F2EB] px-3 py-2">
          <div className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/60">Answers</div>
          <div className="font-heading text-4xl font-bold leading-none">{results.responseCount}</div>
        </div>
        <div className="bg-[#F6F2EB] px-3 py-2">
          <div className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/60">Status</div>
          <div className="font-heading text-4xl font-bold leading-none uppercase">{STATUS_LABELS[results.status] || results.status}</div>
        </div>
      </div>

      {!results.visible ? (
        <div className="p-3 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] text-sm flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Results show once {results.minResponses || MIN_RESPONSES} people have answered or the form is closed. In a small class a
            handful of answers could point to who gave them, so they stay hidden until then.
          </span>
        </div>
      ) : (
        <>
          <ScaleLegend scale={scale} />
          <ol className="space-y-3">
            {items.map((item, index) => (
              <li
                key={item.id || index}
                className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 grid gap-3 sm:grid-cols-[1fr_auto] items-center min-w-0"
              >
                <div className="min-w-0 space-y-2">
                  <p className="text-sm break-words">
                    <span className="font-tech font-bold uppercase tracking-wider mr-1.5">{item.id || `${index + 1}.`}</span>
                    {item.text}
                  </p>
                  <DistributionBar distribution={item.distribution} scale={scale} />
                </div>
                <div className="text-right sm:min-w-[5.5rem]">
                  <span className="font-heading text-4xl font-bold leading-none">{item.average ?? '—'}</span>
                  <span className="font-tech text-xs font-bold"> / {scale.length}</span>
                  <div className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#111111]/60">{item.count} ratings</div>
                </div>
              </li>
            ))}
          </ol>
          <section aria-labelledby="feedback-comments-title" className="space-y-2">
            <h4 id="feedback-comments-title" className="font-tech text-xs font-bold uppercase tracking-wider">
              Comments ({results.comments?.length || 0})
            </h4>
            {results.comments?.length ? (
              <ul className="divide-y divide-[#111111]/20 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-sm">
                {results.comments.map((comment, index) => (
                  <li key={index} className="px-3 py-2 whitespace-pre-line break-words">{comment}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#111111]/70">No comments.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Editor({ editor, myCourses, busy, onChange, onSave, onCancel }) {
  const { data } = editor;
  const isExit = data.kind === 'course-exit';
  const courses = useMemo(() => (isExit ? coursesForSection(data.section.trim().toUpperCase()) : []), [isExit, data.section]);
  const set = (key, value) => onChange({ ...data, [key]: value });

  function pickCourse(course) {
    const title = data.title.trim() ? data.title : `${course.title || course.courseCode} course exit survey`;
    onChange({ ...data, section: course.section, courseCode: course.courseCode, title });
  }
  function setCo(index, key, value) {
    set('cos', data.cos.map((co, i) => (i === index ? { ...co, [key]: value } : co)));
  }
  function setQuestion(index, value) {
    set('questions', data.questions.map((q, i) => (i === index ? value : q)));
  }
  function setAudience(audience) {
    // Swap the sample statements only while they are still the untouched samples.
    const untouched = data.questions.join('\n') === (SAMPLE_QUESTIONS[data.audience] || []).join('\n');
    onChange({ ...data, audience, questions: untouched ? [...SAMPLE_QUESTIONS[audience]] : data.questions });
  }

  return (
    <form
      onSubmit={onSave}
      aria-label={editor.mode === 'add' ? `New ${KIND_LABELS[data.kind]} form` : 'Edit form'}
      className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
          {editor.mode === 'add' ? `New ${isExit ? 'course exit survey' : 'stakeholder form'}` : 'Edit form'}
        </h3>
        <button type="button" onClick={onCancel} aria-label="Close form" className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      </div>

      {isExit && myCourses.length > 0 && (
        <div className="space-y-1">
          <span className={LABEL_CLASS}>Your courses this term</span>
          <div className="flex flex-wrap gap-2">
            {myCourses.map((course) => (
              <button key={`${course.section}-${course.courseCode}`} type="button" onClick={() => pickCourse(course)} className={SMALL_BUTTON_CLASS}>
                {course.courseCode} · {course.section}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {isExit ? (
          <>
            <div className="space-y-1 min-w-0">
              <label htmlFor="fb-section" className={LABEL_CLASS}>Section</label>
              <input id="fb-section" value={data.section} onChange={(e) => set('section', e.target.value)} placeholder="CSE-5A" autoComplete="off" className={FIELD_CLASS} maxLength={8} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="fb-course" className={LABEL_CLASS}>Course code</label>
              <input id="fb-course" list="fb-course-list" value={data.courseCode} onChange={(e) => set('courseCode', e.target.value)} placeholder={courses[0]?.code || 'BCS502'} autoComplete="off" className={FIELD_CLASS} maxLength={12} />
              <datalist id="fb-course-list">
                {courses.map((c) => (
                  <option key={c.code} value={c.code}>{`${c.title} (${c.scheme} scheme)`}</option>
                ))}
              </datalist>
              <p className="text-[11px] text-[#111111]/70">
                {courses.length ? 'Pick one of the semester’s VTU courses or type an elective code.' : 'Enter the section first to see its courses.'}
              </p>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="fb-term" className={LABEL_CLASS}>Term</label>
              <input id="fb-term" value={data.term} onChange={(e) => set('term', e.target.value)} placeholder="2025-26 odd" className={FIELD_CLASS} maxLength={20} />
            </div>
          </>
        ) : (
          <div className="space-y-1 min-w-0">
            <label htmlFor="fb-audience" className={LABEL_CLASS}>Who answers</label>
            <select id="fb-audience" value={data.audience} onChange={(e) => setAudience(e.target.value)} className={FIELD_CLASS}>
              {Object.entries(AUDIENCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1 min-w-0">
          <label htmlFor="fb-title" className={LABEL_CLASS}>Title</label>
          <input id="fb-title" value={data.title} onChange={(e) => set('title', e.target.value)} className={FIELD_CLASS} maxLength={150} required />
        </div>
        <div className="space-y-1 md:col-span-2 min-w-0">
          <label htmlFor="fb-intro" className={LABEL_CLASS}>Note to respondents (optional)</label>
          <textarea id="fb-intro" rows={2} value={data.intro} onChange={(e) => set('intro', e.target.value)} className={FIELD_CLASS} maxLength={1000} />
        </div>
        <div className="space-y-1 min-w-0">
          <label htmlFor="fb-opens" className={LABEL_CLASS}>Opens</label>
          <input id="fb-opens" type="date" value={data.opensAt} onChange={(e) => set('opensAt', e.target.value)} className={FIELD_CLASS} required />
        </div>
        <div className="space-y-1 min-w-0">
          <label htmlFor="fb-closes" className={LABEL_CLASS}>Closes (last day)</label>
          <input id="fb-closes" type="date" value={data.closesAt} onChange={(e) => set('closesAt', e.target.value)} className={FIELD_CLASS} required />
        </div>
      </div>

      {isExit ? (
        <fieldset className="space-y-2 min-w-0">
          <legend className={LABEL_CLASS}>Course outcomes</legend>
          <p className="text-[11px] text-[#111111]/70">
            Students rate each CO 1 (low) to 3 (high): “How well did this course help you achieve …”. Empty rows are left out.
          </p>
          {data.cos.map((co, index) => (
            <div key={index} className="flex gap-2 items-start min-w-0">
              <input aria-label={`CO ${index + 1} number`} value={co.id} onChange={(e) => setCo(index, 'id', e.target.value)} className={`${FIELD_CLASS} w-20 shrink-0 font-tech font-bold uppercase`} maxLength={4} />
              <input aria-label={`${co.id} text`} value={co.text} onChange={(e) => setCo(index, 'text', e.target.value)} placeholder="Explain the layers of the TCP/IP model" className={`${FIELD_CLASS} min-w-0`} maxLength={300} />
              <button type="button" onClick={() => set('cos', data.cos.filter((_, i) => i !== index))} aria-label={`Remove ${co.id}`} className={`${SMALL_BUTTON_CLASS} mt-1.5`} disabled={data.cos.length <= 1}>
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => set('cos', [...data.cos, { id: nextCoId(data.cos), text: '' }])} disabled={data.cos.length >= MAX_COS} className={SMALL_BUTTON_CLASS}>
            <Plus className="w-3 h-3" /> Add CO
          </button>
        </fieldset>
      ) : (
        <fieldset className="space-y-2 min-w-0">
          <legend className={LABEL_CLASS}>Statements (up to {MAX_QUESTIONS})</legend>
          <p className="text-[11px] text-[#111111]/70">
            Each is rated 1 (strongly disagree) to 5 (strongly agree). A comment box is always added at the end.
          </p>
          {data.questions.map((question, index) => (
            <div key={index} className="flex gap-2 items-start min-w-0">
              <span className="font-tech text-xs font-bold w-6 shrink-0 pt-2.5 text-right">{index + 1}.</span>
              <input aria-label={`Statement ${index + 1}`} value={question} onChange={(e) => setQuestion(index, e.target.value)} className={`${FIELD_CLASS} min-w-0`} maxLength={300} />
              <button type="button" onClick={() => set('questions', data.questions.filter((_, i) => i !== index))} aria-label={`Remove statement ${index + 1}`} className={`${SMALL_BUTTON_CLASS} mt-1.5`} disabled={data.questions.length <= 1}>
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => set('questions', [...data.questions, ''])} disabled={data.questions.length >= MAX_QUESTIONS} className={SMALL_BUTTON_CLASS}>
            <Plus className="w-3 h-3" /> Add statement
          </button>
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
          <Save className="w-3.5 h-3.5" />
          <span>{busy ? 'Saving...' : editor.mode === 'add' ? 'Create form' : 'Save changes'}</span>
        </button>
        <button type="button" onClick={onCancel} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function FeedbackPanel({ token, me, onSessionExpired, onPasswordChangeRequired }) {
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, data }
  const [results, setResults] = useState(null); // { form, data }
  const [copiedId, setCopiedId] = useState('');
  const [myCourses, setMyCourses] = useState([]);
  const isHod = me?.role === 'hod';
  const username = me?.username;

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  useEffect(() => {
    let cancelled = false;
    fetchFeedbackForms(token)
      .then((data) => {
        if (!cancelled) setForms(Array.isArray(data?.forms) ? data.forms : []);
      })
      .catch((err) => {
        if (!cancelled) handleError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    // Only offers shortcuts in the editor; a failure here changes nothing.
    fetchAssignments(token)
      .then((data) => {
        if (cancelled) return;
        const mine = (data?.assignments || []).filter((a) => a.faculty === username);
        setMyCourses(mine.map((a) => ({ section: a.section, courseCode: a.courseCode, title: a.title })));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, username, handleError]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    fetchFeedbackForms(token)
      .then((data) => setForms(Array.isArray(data?.forms) ? data.forms : []))
      .catch(handleError)
      .finally(() => setLoading(false));
  }

  function startAdd(kind) {
    setErrorMessage('');
    setNotice('');
    setEditor({ mode: 'add', id: '', data: emptyEditor(kind) });
  }

  async function startEdit(form) {
    setErrorMessage('');
    setNotice('');
    setBusy(true);
    try {
      const data = await fetchFeedbackForm(token, form.id);
      setEditor({ mode: 'edit', id: form.id, data: editorFromForm(data.form) });
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!editor) return;
    const body = editorToBody(editor.data);
    if (body.kind === 'course-exit' && body.cos.length === 0) {
      setErrorMessage('Add at least one course outcome.');
      return;
    }
    if (body.kind === 'stakeholder' && body.questions.length === 0) {
      setErrorMessage('Add at least one statement.');
      return;
    }
    setBusy(true);
    setErrorMessage('');
    try {
      if (editor.mode === 'add') {
        await createFeedbackForm(token, body);
        setNotice(
          body.kind === 'course-exit'
            ? `Created. Students of ${body.section} see it in their college profile from ${body.opensAt}.`
            : 'Created. Copy its link below and send it to the people you want to hear from.'
        );
      } else {
        await updateFeedbackForm(token, editor.id, body);
        setNotice('Saved.');
      }
      setEditor(null);
      refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action, message) {
    setBusy(true);
    setErrorMessage('');
    try {
      await action();
      setNotice(message);
      refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function handleClose(form) {
    if (!window.confirm(`Close "${form.title}" now? No one can answer after this, and it cannot be reopened.`)) return;
    runAction(() => closeFeedbackForm(token, form.id), `Closed "${form.title}".`);
  }

  function handleDelete(form) {
    if (!window.confirm(`Delete "${form.title}"? It has no answers yet.`)) return;
    runAction(() => deleteFeedbackForm(token, form.id), `Deleted "${form.title}".`);
  }

  async function openResults(form) {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const data = await fetchFeedbackResults(token, form.id);
      setEditor(null);
      setResults({ form, data });
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(form) {
    const ok = await copyToClipboard(shareLink(window.location.origin, form.id));
    setCopiedId(ok ? form.id : '');
    if (!ok) setErrorMessage('Could not copy. Select the link and copy it by hand.');
  }

  const courseExit = forms.filter((f) => f.kind === 'course-exit');
  const stakeholder = forms.filter((f) => f.kind === 'stakeholder');

  function renderForm(form) {
    const link = form.kind === 'stakeholder' ? shareLink(window.location.origin, form.id) : '';
    return (
      <li key={form.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 space-y-2 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap gap-1.5">
              <Badge className={STATUS_STYLES[form.status] || 'bg-[#E6DED4]'}>{STATUS_LABELS[form.status] || form.status}</Badge>
              <Badge className="bg-[#E6DED4]">
                {form.responseCount} {form.responseCount === 1 ? 'answer' : 'answers'}
              </Badge>
            </div>
            <h4 className="font-semibold text-sm break-words">{form.title}</h4>
            <p className="text-xs text-[#111111]/75 break-words">
              {describeForm(form)} · {form.opensAt} to {form.closesAt}
              {isHod && form.ownerName ? ` · by ${form.ownerName}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" onClick={() => openResults(form)} disabled={busy} className={SMALL_BUTTON_CLASS} aria-label={`Results of ${form.title}`}>
              <BarChart3 className="w-3 h-3" /> Results
            </button>
            {form.editable && (
              <button type="button" onClick={() => startEdit(form)} disabled={busy || Boolean(editor)} className={SMALL_BUTTON_CLASS} aria-label={`Edit ${form.title}`}>
                <Pencil className="w-3 h-3" /> Edit
              </button>
            )}
            {form.status !== 'closed' && (
              <button type="button" onClick={() => handleClose(form)} disabled={busy} className={SMALL_BUTTON_CLASS} aria-label={`Close ${form.title}`}>
                <Lock className="w-3 h-3" /> Close
              </button>
            )}
            {form.responseCount === 0 && (
              <button type="button" onClick={() => handleDelete(form)} disabled={busy} className={`${SMALL_BUTTON_CLASS} text-[#991B1B]`} aria-label={`Delete ${form.title}`}>
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            )}
          </div>
        </div>
        {link && form.status !== 'closed' && (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <code className="flex-1 min-w-0 px-2 py-1 border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] font-mono text-xs break-all select-all">{link}</code>
            <button type="button" onClick={() => copyLink(form)} className={SMALL_BUTTON_CLASS} aria-label={`Copy link to ${form.title}`}>
              <Copy className="w-3 h-3" /> {copiedId === form.id ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </li>
    );
  }

  return (
    <section
      aria-labelledby="feedback-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>NBA · INDIRECT ASSESSMENT</span>
          </div>
          <h2 id="feedback-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Feedback
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1">
            Course exit survey results feed the CO-PO attainment tool as indirect attainment. Every answer is anonymous.
            {isHod ? ' You see every faculty member’s forms.' : ''}
          </p>
        </div>
        {!results && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button type="button" onClick={() => startAdd('course-exit')} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Plus className="w-3.5 h-3.5" /> Course exit survey
            </button>
            <button type="button" onClick={() => startAdd('stakeholder')} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <Plus className="w-3.5 h-3.5" /> Stakeholder form
            </button>
          </div>
        )}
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

      {results ? (
        <ResultsView form={results.form} results={results.data} onBack={() => setResults(null)} />
      ) : (
        <>
          {editor && (
            <Editor
              editor={editor}
              myCourses={myCourses}
              busy={busy}
              onChange={(data) => setEditor((current) => (current ? { ...current, data } : current))}
              onSave={handleSave}
              onCancel={() => setEditor(null)}
            />
          )}

          {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading forms...</p>}

          {!loading && (
            <>
              <section aria-labelledby="feedback-exit-title" className="space-y-2">
                <h3 id="feedback-exit-title" className="font-tech text-sm font-bold uppercase tracking-wider">Course exit surveys</h3>
                {courseExit.length ? (
                  <ul className="space-y-3 min-w-0">{courseExit.map(renderForm)}</ul>
                ) : (
                  <p className="text-xs text-[#111111]/70">
                    None yet. While it is open, a course exit survey appears in the college profile of every student in its section.
                  </p>
                )}
              </section>
              <section aria-labelledby="feedback-stakeholder-title" className="space-y-2">
                <h3 id="feedback-stakeholder-title" className="font-tech text-sm font-bold uppercase tracking-wider">Stakeholder feedback</h3>
                {stakeholder.length ? (
                  <ul className="space-y-3 min-w-0">{stakeholder.map(renderForm)}</ul>
                ) : (
                  <p className="text-xs text-[#111111]/70">
                    None yet. Stakeholder forms collect feedback from alumni, employers and parents through a public link, with no sign-in.
                  </p>
                )}
              </section>
            </>
          )}
        </>
      )}
    </section>
  );
}
