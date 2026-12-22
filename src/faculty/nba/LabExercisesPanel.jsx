import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, FlaskConical, Pencil, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import bundledExercises from '../../data/content/labExercises.json' with { type: 'json' };
import { LAB_SIMS, checkExerciseParams, exerciseHref, parseExerciseLink, simLabel } from '../../../shared/labSims.js';
import { formatEventRange } from '../../../shared/events.js';
import { decideProposal, fetchContentCollections, submitContentOps } from '../api';
import { routeApiError } from '../portalUtils';
import ContentReviewCard from '../ContentReviewCard';
import { addOp, newRecordId, removeOp, summarizeFields, updateOp } from '../contentUtils';

const FIELD_CLASS =
  'w-full px-3 py-2 bg-[#E6DED4] border-2 border-[#111111] rounded-[2px] text-sm font-sans focus:outline-none focus:bg-[#F6F2EB]';
const LABEL_CLASS = 'block font-tech text-[11px] font-bold uppercase tracking-wider';
const BUTTON_CLASS =
  'btn-print inline-flex items-center gap-1.5 px-3 py-2 rounded-[2px] border-2 border-[#111111] font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

const LABELS = {
  title: 'Title',
  sim: 'Simulator',
  params: 'Preset inputs',
  instructions: 'Instructions',
  course: 'Course code',
  dueDate: 'Due date'
};

const GROUPS = [...new Set(LAB_SIMS.map((s) => s.group))];
const COURSE_PATTERN = /^[A-Z0-9]{3,12}$/;

const emptyForm = () => ({ title: '', sim: '', link: '', params: '', instructions: '', course: '', dueDate: '' });

function toForm(record) {
  return {
    ...emptyForm(),
    title: record.title || '',
    sim: record.sim || '',
    params: record.params || '',
    instructions: record.instructions || '',
    course: record.course || '',
    dueDate: record.dueDate || ''
  };
}

function checkForm(form) {
  if (!form.title.trim()) return 'Fill in a title.';
  if (form.title.trim().length > 200) return 'Keep the title under 200 characters.';
  if (!LAB_SIMS.some((s) => s.id === form.sim)) return 'Choose a simulator.';
  const problem = checkExerciseParams(form.params.trim());
  if (problem) return `Preset inputs ${problem}. Paste a link copied from the Simulators tab.`;
  if (form.course.trim() && !COURSE_PATTERN.test(form.course.trim().toUpperCase())) {
    return 'Course code should look like BCS303, or be left empty.';
  }
  if (form.instructions.length > 4000) return 'Keep the instructions under 4000 characters.';
  return '';
}

function toFields(form) {
  return {
    title: form.title.trim(),
    sim: form.sim,
    params: form.params.trim(),
    instructions: form.instructions.trim(),
    course: form.course.trim().toUpperCase(),
    dueDate: form.dueDate || ''
  };
}

export default function LabExercisesPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [items, setItems] = useState(bundledExercises);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null); // { mode: 'add'|'edit', id, form }
  const [review, setReview] = useState(null);

  const handleError = useCallback(
    (err) => {
      if (routeApiError(err, { onSessionExpired, onPasswordChangeRequired })) return;
      setErrorMessage(err?.message || 'Something went wrong. Try again.');
    },
    [onSessionExpired, onPasswordChangeRequired]
  );

  const load = useCallback(async () => {
    const collections = await fetchContentCollections();
    return Array.isArray(collections?.labExercises) ? collections.labExercises : bundledExercises;
  }, []);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  function refresh() {
    setLoading(true);
    setErrorMessage('');
    load()
      .then(setItems)
      .finally(() => setLoading(false));
  }

  function startAdd() {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'add', id: newRecordId('lx'), form: emptyForm() });
  }

  function startEdit(record) {
    setErrorMessage('');
    setNotice('');
    setReview(null);
    setEditor({ mode: 'edit', id: record.id, form: toForm(record) });
  }

  function updateForm(patch) {
    setEditor((current) => (current ? { ...current, form: { ...current.form, ...patch } } : current));
  }

  // A pasted /lab link fills in the simulator and its inputs.
  function applyLink(text) {
    const parsed = parseExerciseLink(text);
    if (parsed.error) {
      updateForm({ link: text });
      setErrorMessage(parsed.error);
      return;
    }
    setErrorMessage('');
    updateForm({ link: text, params: parsed.params, ...(parsed.sim ? { sim: parsed.sim } : {}) });
  }

  async function sendOps(ops, heading, rows) {
    setBusy(true);
    setErrorMessage('');
    setNotice('');
    try {
      const result = await submitContentOps(token, { ops });
      setReview({ heading, rows, proposal: result.proposal, canApprove: Boolean(result.canApprove) });
      setEditor(null);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  function handleSave(event) {
    event.preventDefault();
    if (!editor) return;
    const problem = checkForm(editor.form);
    if (problem) {
      setErrorMessage(problem);
      return;
    }
    const fields = toFields(editor.form);
    const rows = summarizeFields({ ...fields, sim: simLabel(fields.sim) }, LABELS);
    if (editor.mode === 'add') {
      sendOps([addOp('labExercises', editor.id, fields)], 'New lab exercise submitted', rows);
    } else {
      sendOps([updateOp('labExercises', editor.id, fields)], 'Edit to lab exercise submitted', rows);
    }
  }

  function handleRemove(record) {
    if (!window.confirm(`Remove "${record.title}"? The removal waits for approval.`)) return;
    sendOps([removeOp('labExercises', record.id)], 'Removal of lab exercise submitted', [['Title', record.title]]);
  }

  async function handlePublish(current) {
    if (!current.proposal?.id) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await decideProposal(token, { action: 'approve', id: current.proposal.id });
      if (!result.ok) {
        setErrorMessage(result.error || 'Could not publish this change.');
        return;
      }
      setNotice('Published. Students see it in the Exercises tab of /lab after the next page load.');
      setReview(null);
      refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  const list = Array.isArray(items) ? items : [];
  const preview = editor ? exerciseHref({ sim: editor.form.sim, params: editor.form.params.trim() }) : '';

  return (
    <section
      aria-labelledby="lab-exercises-title"
      className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-5 min-w-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <FlaskConical className="w-3.5 h-3.5" />
            <span>LAB EXERCISES</span>
          </div>
          <h2 id="lab-exercises-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Simulator exercises
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1 max-w-2xl">
            Set up a simulator on /lab, press Copy exercise link, and paste the link here. Students open the
            exercise from the Exercises tab with your inputs already filled in. Every change waits for approval.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/lab?tab=sims" target="_blank" rel="noopener noreferrer" className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open simulators</span>
          </a>
          <button type="button" onClick={refresh} disabled={loading || busy} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button type="button" onClick={startAdd} disabled={busy || Boolean(editor)} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
            <Plus className="w-3.5 h-3.5" />
            <span>New exercise</span>
          </button>
        </div>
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

      <ContentReviewCard review={review} busy={busy} onPublish={handlePublish} onDismiss={() => setReview(null)} />

      {editor && (
        <form
          onSubmit={handleSave}
          aria-label={editor.mode === 'add' ? 'New lab exercise' : 'Edit lab exercise'}
          className="border-2 border-[#111111] rounded-[2px] bg-[#E6DED4] p-3 sm:p-4 space-y-3 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
              {editor.mode === 'add' ? 'New exercise' : 'Edit exercise'}
            </h3>
            <button type="button" onClick={() => setEditor(null)} aria-label="Close form" className="p-0.5 hover:bg-[#111111]/10 rounded-[2px] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="lx-title" className={LABEL_CLASS}>Title</label>
              <input id="lx-title" value={editor.form.title} onChange={(e) => updateForm({ title: e.target.value })} maxLength={200} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="lx-link" className={LABEL_CLASS}>Exercise link (paste from Copy exercise link)</label>
              <input
                id="lx-link"
                value={editor.form.link}
                onChange={(e) => applyLink(e.target.value)}
                placeholder="/lab?tab=sims&sim=..."
                className={`${FIELD_CLASS} font-mono text-xs`}
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="lx-sim" className={LABEL_CLASS}>Simulator</label>
              <select id="lx-sim" value={editor.form.sim} onChange={(e) => updateForm({ sim: e.target.value })} className={FIELD_CLASS}>
                <option value="">Choose…</option>
                {GROUPS.map((group) => (
                  <optgroup key={group} label={group}>
                    {LAB_SIMS.filter((s) => s.group === group).map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="lx-params" className={LABEL_CLASS}>Preset inputs (from the link)</label>
              <input
                id="lx-params"
                value={editor.form.params}
                onChange={(e) => updateForm({ params: e.target.value })}
                placeholder="Empty opens the simulator's own example"
                className={`${FIELD_CLASS} font-mono text-xs`}
              />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="lx-course" className={LABEL_CLASS}>Course code (optional)</label>
              <input id="lx-course" value={editor.form.course} onChange={(e) => updateForm({ course: e.target.value })} placeholder="BCS303" maxLength={12} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 min-w-0">
              <label htmlFor="lx-due" className={LABEL_CLASS}>Due date (optional)</label>
              <input id="lx-due" type="date" value={editor.form.dueDate} onChange={(e) => updateForm({ dueDate: e.target.value })} className={FIELD_CLASS} />
            </div>
            <div className="space-y-1 md:col-span-2 min-w-0">
              <label htmlFor="lx-instructions" className={LABEL_CLASS}>Instructions</label>
              <textarea id="lx-instructions" rows={4} value={editor.form.instructions} onChange={(e) => updateForm({ instructions: e.target.value })} maxLength={4000} className={FIELD_CLASS} />
            </div>
          </div>

          {preview && (
            <p className="text-xs break-all">
              <span className={LABEL_CLASS}>Students will open</span>
              <a href={preview} target="_blank" rel="noopener noreferrer" className="font-mono underline decoration-2">{preview}</a>
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={`${BUTTON_CLASS} bg-[#102D69] text-[#F6F2EB]`}>
              <Save className="w-3.5 h-3.5" />
              <span>{busy ? 'Submitting...' : 'Submit for approval'}</span>
            </button>
            <button type="button" onClick={() => setEditor(null)} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
              <span>Cancel</span>
            </button>
          </div>
        </form>
      )}

      {loading && <p className="font-tech text-xs font-bold uppercase tracking-widest text-[#102D69]">Loading exercises...</p>}

      {!loading && (
        <div className="space-y-3 min-w-0">
          <h3 className="font-tech text-sm font-bold uppercase tracking-wider">
            Published exercises <span className="text-[#111111]/60">({list.length})</span>
          </h3>
          {list.length === 0 ? (
            <p className="text-xs text-[#111111]/70">None yet. Add one with New exercise.</p>
          ) : (
            <ul className="space-y-3 min-w-0">
              {list.map((item) => {
                const href = exerciseHref(item);
                return (
                  <li key={item.id} className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] p-3 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.course && (
                            <span className="px-1.5 py-0.5 border border-[#111111] rounded-[2px] bg-[#102D69] text-[#F6F2EB] font-mono text-[10px] font-bold">
                              {item.course}
                            </span>
                          )}
                          <span className="font-tech text-[10px] font-bold uppercase tracking-wider text-[#102D69]">{simLabel(item.sim)}</span>
                        </div>
                        <h4 className="font-semibold text-sm break-words">{item.title}</h4>
                        {item.dueDate && <p className="text-xs text-[#111111]/75">Due {formatEventRange(item.dueDate) || item.dueDate}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {href && (
                          <a href={href} target="_blank" rel="noopener noreferrer" className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Try</span>
                          </a>
                        )}
                        <button type="button" onClick={() => startEdit(item)} disabled={busy} aria-label={`Edit ${item.title}`} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#111111]`}>
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button type="button" onClick={() => handleRemove(item)} disabled={busy} aria-label={`Remove ${item.title}`} className={`${BUTTON_CLASS} bg-[#F6F2EB] text-[#991B1B]`}>
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
