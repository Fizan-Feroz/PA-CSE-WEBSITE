import { useState } from 'react';
import { ArrowDown, ArrowUp, Save } from 'lucide-react';
import { ACCENT_PRESETS, BANNER_TONES, HOME_SECTIONS } from '../../shared/contentSchema.js';
import { Button, Field } from '../ui';
import { appearanceDiffRows, withAppearanceDefaults } from './appearance';

const LABELS = Object.fromEntries(HOME_SECTIONS.map((s) => [s.id, s.label]));
const LOCKED = new Set(HOME_SECTIONS.filter((s) => s.locked).map((s) => s.id));

// Every section in the saved order, hidden ones included, so the HOD can bring them back.
function fullOrder(appearance) {
  const saved = Array.isArray(appearance.sectionOrder) ? appearance.sectionOrder : [];
  const all = [...saved, ...HOME_SECTIONS.map((s) => s.id)].filter((id, i, a) => LABELS[id] && a.indexOf(id) === i);
  return ['hero', ...all.filter((id) => id !== 'hero' && id !== 'footer'), 'footer'];
}

/** HOD form for the appearance collection. onSubmit(fields, rows) sends it through the approval flow. */
export default function AppearanceForm({ record, busy, onSubmit }) {
  const current = withAppearanceDefaults(record);
  current.banner = { ...withAppearanceDefaults(null).banner, ...current.banner };
  const [form, setForm] = useState(() => ({
    accent: current.accent,
    headline: current.headline,
    banner: { ...current.banner },
    sectionOrder: fullOrder(current),
    hiddenSections: [...current.hiddenSections]
  }));
  const [problem, setProblem] = useState('');

  const move = (index, step) => setForm((f) => {
    const next = [...f.sectionOrder];
    const to = index + step;
    if (to < 1 || to > next.length - 2) return f;
    [next[index], next[to]] = [next[to], next[index]];
    return { ...f, sectionOrder: next };
  });
  const toggle = (id) => setForm((f) => ({
    ...f,
    hiddenSections: f.hiddenSections.includes(id) ? f.hiddenSections.filter((x) => x !== id) : [...f.hiddenSections, id]
  }));
  const setBanner = (patch) => setForm((f) => ({ ...f, banner: { ...f.banner, ...patch } }));

  function submit(event) {
    event.preventDefault();
    const rows = appearanceDiffRows(current, form);
    if (rows.length === 0) {
      setProblem('Nothing has changed, so there is nothing to submit.');
      return;
    }
    setProblem('');
    onSubmit({ ...form, headline: form.headline.trim(), banner: { ...form.banner, text: form.banner.text.trim() } }, rows);
  }

  return (
    <form onSubmit={submit} aria-label="Edit appearance" className="min-w-0 space-y-5">
      <fieldset className="space-y-2">
        <legend className="font-tech text-sm font-bold uppercase tracking-wider">Accent colour</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(ACCENT_PRESETS).map(([id, preset]) => (
            <label
              key={id}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[2px] border-2 border-ink px-3 font-tech text-sm font-bold uppercase tracking-wider focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-cobalt ${form.accent === id ? 'bg-paper-200' : 'bg-paper-50'}`}
            >
              <input type="radio" name="accent" value={id} checked={form.accent === id} onChange={() => setForm((f) => ({ ...f, accent: id }))} className="sr-only" />
              <span aria-hidden="true" className="h-5 w-5 border-2 border-ink" style={{ background: preset.cobalt }} />
              {preset.label}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label="Headline intro (home page, up to 120 characters)" value={form.headline} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, headline: e.target.value }))} />

      <fieldset className="space-y-3">
        <legend className="font-tech text-sm font-bold uppercase tracking-wider">Banner</legend>
        <Field label="Banner text (empty for none, up to 200 characters)" value={form.banner.text} maxLength={200} onChange={(e) => setBanner({ text: e.target.value })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 font-tech text-sm font-bold uppercase tracking-wider">
            Tone
            <select value={form.banner.tone} onChange={(e) => setBanner({ tone: e.target.value })} className="min-h-11 w-full rounded-[2px] border-2 border-ink bg-paper px-3 text-base normal-case">
              {BANNER_TONES.map((tone) => <option key={tone} value={tone}>{tone}</option>)}
            </select>
          </label>
          <Field label="Show until (last day, optional)" type="date" value={form.banner.until} onChange={(e) => setBanner({ until: e.target.value })} />
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="font-tech text-sm font-bold uppercase tracking-wider">Home page sections</legend>
        <p className="text-sm">The hero stays first and the footer last. The notices hub can move but not be hidden.</p>
        <ol className="space-y-2">
          {form.sectionOrder.map((id, index) => id === 'hero' || id === 'footer' ? null : (
            <li key={id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-[2px] border-2 border-ink bg-paper px-3 py-1">
              <span className="min-w-0 flex-1 break-words text-sm font-semibold">{LABELS[id]}</span>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" disabled={LOCKED.has(id)} checked={LOCKED.has(id) || !form.hiddenSections.includes(id)} onChange={() => toggle(id)} className="h-5 w-5" />
                Show
              </label>
              <button type="button" onClick={() => move(index, -1)} disabled={index === 1} aria-label={`Move ${LABELS[id]} up`} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-[2px] border-2 border-ink bg-paper-50 disabled:opacity-40">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => move(index, 1)} disabled={index === form.sectionOrder.length - 2} aria-label={`Move ${LABELS[id]} down`} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-[2px] border-2 border-ink bg-paper-50 disabled:opacity-40">
                <ArrowDown className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ol>
      </fieldset>

      {problem && <p role="alert" className="text-sm font-medium text-danger">{problem}</p>}
      <Button type="submit" variant="primary" disabled={busy}>
        <Save className="h-4 w-4" />
        {busy ? 'Submitting...' : 'Submit for approval'}
      </Button>
    </form>
  );
}
