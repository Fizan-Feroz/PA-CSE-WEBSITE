import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Download, RefreshCw } from 'lucide-react';
import { DEFAULT_LEVELS, DEFAULT_OUTCOMES, indirectFromSurvey } from '../../../../shared/attainment.js';
import { fetchFeedbackForms, fetchFeedbackResults, matchingExitForms, surveyErrorText } from './surveyApi.js';
import { FIELD, FIELD_SM, LABEL, WELL, H3, TH, TD, BUTTON_PLAIN, BUTTON_PRIMARY } from './ui.js';

const numberOr = (value, fallback) => (value === '' ? '' : Number.isFinite(Number(value)) ? Number(value) : fallback);

function NumberField({ id, label, value, onChange, min = 0, max = 100, suffix }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <div className="flex items-center gap-1">
        <input id={id} type="number" min={min} max={max} step="any" value={value} onChange={(e) => onChange(numberOr(e.target.value, value))} className={FIELD} />
        {suffix && <span className="font-mono text-xs">{suffix}</span>}
      </div>
    </div>
  );
}

function SurveyBox({ token, setup, indirect, onIndirect, onApiError }) {
  const [forms, setForms] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [formId, setFormId] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchFeedbackForms(token)
      .then((res) => {
        if (cancelled) return;
        setForms(Array.isArray(res.forms) ? res.forms : []);
        setStatus('');
      })
      .catch((err) => {
        if (cancelled || onApiError(err)) return;
        setForms([]);
        setStatus(surveyErrorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [token, onApiError, attempt]);

  const matches = useMemo(() => matchingExitForms(forms, setup), [forms, setup]);
  const chosen = matches.find((f) => f.id === formId) || matches[0];

  async function useSurvey() {
    if (!chosen) return;
    setBusy(true);
    setStatus('');
    try {
      const res = await fetchFeedbackResults(token, chosen.id);
      const values = indirectFromSurvey(res);
      const known = setup.cos.filter((c) => Object.hasOwn(values, c.id));
      if (!known.length) {
        setStatus('The survey has no CO averages for this course yet.');
        return;
      }
      const next = { ...indirect };
      for (const c of known) next[c.id] = values[c.id].toFixed(2);
      onIndirect(next);
      setStatus(`Filled ${known.map((c) => c.id).join(', ')} from "${chosen.title || 'course exit survey'}".`);
    } catch (err) {
      if (!onApiError(err)) setStatus(surveyErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-xs">
      {forms === null && <p className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">Looking for course exit surveys...</p>}
      {forms !== null && matches.length === 0 && !status && (
        <p className="text-[#111111]/70">No course exit survey found for {setup.courseCode || 'this course'}{setup.section ? ` · ${setup.section}` : ''}.</p>
      )}
      {matches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {matches.length > 1 ? (
            <label>
              <span className="sr-only">Survey</span>
              <select value={chosen?.id || ''} onChange={(e) => setFormId(e.target.value)} className={FIELD_SM}>
                {matches.map((f) => (
                  <option key={f.id} value={f.id}>{f.title || f.id}{f.term ? ` · ${f.term}` : ''} · {f.responseCount ?? 0} responses</option>
                ))}
              </select>
            </label>
          ) : (
            <span>{chosen.title || 'Course exit survey'}{chosen.term ? ` · ${chosen.term}` : ''} · {chosen.responseCount ?? 0} responses</span>
          )}
          <button type="button" onClick={useSurvey} disabled={busy} className={BUTTON_PRIMARY}>
            <Download className="w-3.5 h-3.5" />
            <span>{busy ? 'Loading...' : 'Use survey results'}</span>
          </button>
        </div>
      )}
      {status && (
        <p role="status" className="flex flex-wrap items-center gap-2">
          <span>{status}</span>
          {forms !== null && (
            <button type="button" onClick={() => { setForms(null); setStatus(''); setAttempt((n) => n + 1); }} className="inline-flex items-center gap-1 underline cursor-pointer">
              <RefreshCw className="w-3 h-3" /> Retry
            </button>
          )}
        </p>
      )}
    </div>
  );
}

export default function SettingsStep({ setup, onChange, indirect, onIndirect, token, onApiError }) {
  const [newOutcome, setNewOutcome] = useState('');
  const levels = setup.levels;

  function setLevel(index, patch) {
    onChange({ levels: levels.map((l, i) => (i === index ? { ...l, ...patch } : l)) });
  }

  function addLevel() {
    const top = levels.reduce((m, l) => Math.max(m, Number(l.level) || 0), 0);
    onChange({ levels: [...levels, { level: top + 1, minPercent: 80 }] });
  }

  function setMap(co, po, value) {
    const row = { ...(setup.poMap[co] || {}) };
    if (value > 0) row[po] = value;
    else delete row[po];
    onChange({ poMap: { ...setup.poMap, [co]: row } });
  }

  function addOutcome(event) {
    event.preventDefault();
    const id = newOutcome.trim().toUpperCase().replace(/\s+/g, '');
    if (!id || setup.outcomes.includes(id)) return;
    onChange({ outcomes: [...setup.outcomes, id] });
    setNewOutcome('');
  }

  function removeOutcome(id) {
    const poMap = {};
    for (const [co, row] of Object.entries(setup.poMap)) {
      const { [id]: _drop, ...rest } = row;
      poMap[co] = rest;
    }
    onChange({ outcomes: setup.outcomes.filter((o) => o !== id), poMap });
  }

  return (
    <div className="space-y-4">
      <div className={`${WELL} grid gap-3 sm:grid-cols-5`}>
        <NumberField id="att-target" label="Target (% of max)" value={setup.targetPercent} onChange={(v) => onChange({ targetPercent: v })} suffix="%" />
        <NumberField id="att-cie-w" label="CIE weight" value={setup.cieWeight} onChange={(v) => onChange({ cieWeight: v })} />
        <NumberField id="att-see-w" label="SEE weight" value={setup.seeWeight} onChange={(v) => onChange({ seeWeight: v })} />
        <NumberField id="att-dir-w" label="Direct weight" value={setup.directWeight} onChange={(v) => onChange({ directWeight: v })} />
        <NumberField id="att-ind-w" label="Indirect weight" value={setup.indirectWeight} onChange={(v) => onChange({ indirectWeight: v })} />
        <p className="sm:col-span-5 text-[11px] text-[#111111]/70">
          A student meets the target when their marks for a CO reach the target % of that CO's max marks. Defaults: CIE 50 : SEE 50
          (VTU 2022 scheme) and direct 80 : indirect 20.
        </p>
      </div>

      <div className={WELL}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className={H3}>Attainment levels</h3>
          <div className="flex gap-2">
            <button type="button" onClick={() => onChange({ levels: DEFAULT_LEVELS.map((l) => ({ ...l })) })} className={BUTTON_PLAIN}>Defaults</button>
            <button type="button" onClick={addLevel} disabled={levels.length >= 5} className={BUTTON_PLAIN}>
              <Plus className="w-3.5 h-3.5" /> <span>Level</span>
            </button>
          </div>
        </div>
        <ul className="grid gap-2 sm:grid-cols-3">
          {levels.map((l, i) => (
            <li key={i} className="flex items-center gap-1.5 text-xs">
              <span className="font-tech font-bold uppercase">Level</span>
              <input type="number" min="1" max="5" aria-label={`Level number ${i + 1}`} value={l.level} onChange={(e) => setLevel(i, { level: numberOr(e.target.value, l.level) })} className={`${FIELD_SM} w-14`} />
              <span>if &ge;</span>
              <input type="number" min="0" max="100" step="any" aria-label={`Level ${l.level} minimum percent of students`} value={l.minPercent} onChange={(e) => setLevel(i, { minPercent: numberOr(e.target.value, l.minPercent) })} className={`${FIELD_SM} w-16`} />
              <span>% of students</span>
              <button type="button" onClick={() => onChange({ levels: levels.filter((_, j) => j !== i) })} aria-label={`Remove level ${l.level}`} className="p-1 border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] text-[#991B1B] cursor-pointer">
                <Trash2 className="w-3 h-3" />
              </button>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-[#111111]/70 mt-2">Below the lowest threshold the level is 0.</p>
      </div>

      <div className={WELL}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className={H3}>CO-PO / PSO mapping</h3>
          <form onSubmit={addOutcome} className="flex items-center gap-1.5">
            <label htmlFor="att-new-po" className="sr-only">Add outcome</label>
            <input id="att-new-po" value={newOutcome} onChange={(e) => setNewOutcome(e.target.value)} placeholder="PSO4" className={`${FIELD_SM} w-20 font-mono`} />
            <button type="submit" className={BUTTON_PLAIN}><Plus className="w-3.5 h-3.5" /> <span>Add</span></button>
            <button type="button" onClick={() => onChange({ outcomes: [...DEFAULT_OUTCOMES] })} className={BUTTON_PLAIN}>Reset list</button>
          </form>
        </div>
        <div className="overflow-x-auto border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB]">
          <table className="text-xs">
            <thead className="bg-[#E6DED4]">
              <tr>
                <th scope="col" className={TH}>CO</th>
                {setup.outcomes.map((po) => (
                  <th key={po} scope="col" className={`${TH} text-center`}>
                    <span className="font-mono">{po}</span>
                    <button type="button" onClick={() => removeOutcome(po)} aria-label={`Remove ${po}`} className="ml-0.5 text-[#991B1B] cursor-pointer align-middle">×</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {setup.cos.map((co) => (
                <tr key={co.id} className="border-t border-[#111111]/30">
                  <th scope="row" className={`${TD} font-mono text-left`}>{co.id}</th>
                  {setup.outcomes.map((po) => {
                    const v = setup.poMap[co.id]?.[po] || 0;
                    return (
                      <td key={po} className="px-0.5 py-1 text-center">
                        <select
                          aria-label={`${co.id} to ${po}`}
                          value={v}
                          onChange={(e) => setMap(co.id, po, Number(e.target.value))}
                          className={`px-0.5 py-0.5 border border-[#111111] rounded-[2px] font-mono text-xs cursor-pointer ${v ? 'bg-[#F5B700]/40 font-bold' : 'bg-[#E6DED4]'}`}
                        >
                          <option value={0}>-</option>
                          <option value={1}>1</option>
                          <option value={2}>2</option>
                          <option value={3}>3</option>
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[#111111]/70 mt-2">3 = strong, 2 = moderate, 1 = slight, - = not mapped.</p>
      </div>

      <div className={`${WELL} space-y-3`}>
        <h3 className={H3}>Indirect attainment (course exit survey)</h3>
        <p className="text-xs text-[#111111]/75">
          Optional. Enter each CO's survey average on a 1-3 scale; it is used directly as that CO's indirect level. Leave blank to
          use direct attainment alone.
        </p>
        <SurveyBox token={token} setup={setup} indirect={indirect} onIndirect={onIndirect} onApiError={onApiError} />
        <div className="flex flex-wrap gap-3">
          {setup.cos.map((co) => (
            <label key={co.id} className="flex items-center gap-1.5 text-xs">
              <span className="font-mono font-bold">{co.id}</span>
              <input
                type="number"
                min="1"
                max="3"
                step="0.01"
                value={indirect[co.id] ?? ''}
                onChange={(e) => onIndirect({ ...indirect, [co.id]: e.target.value })}
                placeholder="-"
                className={`${FIELD_SM} w-20`}
              />
            </label>
          ))}
          {Object.values(indirect).some((v) => v !== '') && (
            <button type="button" onClick={() => onIndirect({})} className={BUTTON_PLAIN}>Clear</button>
          )}
        </div>
      </div>
    </div>
  );
}
