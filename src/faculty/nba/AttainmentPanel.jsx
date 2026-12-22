import React, { useCallback, useMemo, useState } from 'react';
import { Calculator, AlertTriangle, Save, FolderOpen, FileDown, FileUp, Trash2, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import {
  normalizeSetup,
  defaultAssessments,
  parseCsv,
  detectHeaderRow,
  tableFromRows,
  guessUsnColumn,
  validateSetup,
  validateMarks,
  validateIndirect,
  computeAttainment,
  computePoAttainment,
  coFinals,
  resultsCsvRows,
  setupStorageKey
} from '../../../shared/attainment.js';
import { toCsv } from '../../../shared/nba.js';
import { routeApiError } from '../portalUtils';
import CourseStep from './attainment/CourseStep';
import MarksStep from './attainment/MarksStep';
import SettingsStep from './attainment/SettingsStep';
import ResultsStep from './attainment/ResultsStep';
import PrintSheet from './attainment/PrintSheet';
import { saveSetupLocal, loadSetupLocal, removeSetupLocal, listSavedSetups, downloadText, fileStem, readFileText } from './attainment/files.js';
import { BUTTON_PLAIN, BUTTON_PRIMARY, FIELD_SM } from './attainment/ui.js';

// Student marks live only in this component's state (rawRows). They are never sent to the
// server and never written to storage; only the course setup is saved or exported.

const STEPS = [
  { id: 'course', label: 'Course' },
  { id: 'marks', label: 'Marks' },
  { id: 'settings', label: 'Settings' },
  { id: 'results', label: 'Results' }
];

function freshSetup(kind = 'theory') {
  return normalizeSetup({
    scheme: '2022',
    kind,
    cos: [1, 2, 3, 4, 5].map((n) => ({ id: `CO${n}`, text: '' })),
    assessments: defaultAssessments(kind)
  });
}

// Which step a validation message belongs to, for the "Go to" links on the results step.
function stepFor(message) {
  if (/survey|level|weight|target/i.test(message) && !/column/i.test(message)) return 'settings';
  if (/course code|course outcome/i.test(message)) return 'course';
  if (/column|marks|USN|map at least/i.test(message)) return 'marks';
  return 'settings';
}

export default function AttainmentPanel({ token, onSessionExpired, onPasswordChangeRequired }) {
  const [setup, setSetup] = useState(() => freshSetup());
  const [rawRows, setRawRows] = useState(null);
  const [headerIndex, setHeaderIndex] = useState(0);
  const [fileName, setFileName] = useState('');
  const [indirect, setIndirect] = useState({});
  const [step, setStep] = useState('course');
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [showPrint, setShowPrint] = useState(false);
  const [saved, setSaved] = useState(() => listSavedSetups());
  const [savedPick, setSavedPick] = useState('');
  const [dismissedKey, setDismissedKey] = useState('');

  const patch = useCallback((changes) => setSetup((prev) => ({ ...prev, ...changes })), []);
  const onApiError = useCallback(
    (err) => routeApiError(err, { onSessionExpired, onPasswordChangeRequired }),
    [onSessionExpired, onPasswordChangeRequired]
  );

  const table = useMemo(() => (rawRows ? tableFromRows(rawRows, headerIndex) : null), [rawRows, headerIndex]);
  const normalized = useMemo(() => normalizeSetup(setup), [setup]);
  const storageKey = setupStorageKey(normalized);
  const hasSaved = saved.some((s) => s.key === storageKey);

  const indirectValues = useMemo(() => {
    const out = {};
    for (const [co, v] of Object.entries(indirect)) if (v !== '' && v !== undefined) out[co] = Number(v);
    return out;
  }, [indirect]);

  const problems = useMemo(() => {
    const list = [...validateSetup(normalized)];
    if (table) list.push(...validateMarks(normalized, table));
    else list.push({ level: 'error', message: 'Upload or paste the ERP marks CSV.' });
    list.push(...validateIndirect(indirectValues, normalized.cos.map((c) => c.id)));
    return list.map((p) => ({ ...p, step: stepFor(p.message) }));
  }, [normalized, table, indirectValues]);

  const hasErrors = problems.some((p) => p.level === 'error');
  const result = useMemo(
    () => (hasErrors || !table ? null : computeAttainment(normalized, table.records, { usnColumn: normalized.usnColumn, indirect: indirectValues })),
    [hasErrors, table, normalized, indirectValues]
  );
  const poResult = useMemo(
    () => (result ? computePoAttainment(coFinals(result), normalized.poMap, normalized.outcomes) : []),
    [result, normalized]
  );

  function flash(text) {
    setErrorMessage('');
    setNotice(text);
  }

  function fail(text) {
    setNotice('');
    setErrorMessage(text);
  }

  function handleLoadText(text, name) {
    const rows = parseCsv(text).filter((r) => r.some((c) => String(c).trim() !== ''));
    if (rows.length < 2) {
      fail('Could not find a header row and student rows in that file. Save the ERP export as CSV and try again.');
      return;
    }
    const index = detectHeaderRow(rows);
    const t = tableFromRows(rows, index);
    setRawRows(rows);
    setHeaderIndex(index);
    setFileName(name);
    if (!t.headers.includes(setup.usnColumn)) patch({ usnColumn: guessUsnColumn(t.headers) });
    flash(`Read ${t.records.length} rows and ${t.headers.length} columns${name ? ` from ${name}` : ''}. Nothing was uploaded.`);
  }

  function handleHeaderIndex(index) {
    setHeaderIndex(index);
    const t = tableFromRows(rawRows, index);
    if (!t.headers.includes(setup.usnColumn)) patch({ usnColumn: guessUsnColumn(t.headers) });
  }

  function handleClearMarks() {
    setRawRows(null);
    setFileName('');
    setHeaderIndex(0);
    flash('Marks cleared from this page.');
  }

  function handleKindChange(kind) {
    setSetup((prev) => {
      const unused = prev.assessments.every((a) => !a.items.length);
      return { ...prev, kind, assessments: unused ? defaultAssessments(kind) : prev.assessments };
    });
  }

  function handleSave() {
    if (!normalized.courseCode || !normalized.section) {
      fail('Enter the course code and section before saving the setup.');
      return;
    }
    try {
      saveSetupLocal(normalized);
      setSaved(listSavedSetups());
      setDismissedKey(storageKey);
      flash(`Setup saved in this browser for ${normalized.courseCode} · ${normalized.section} · ${normalized.kind}. Marks are not saved.`);
    } catch {
      fail('This browser would not save the setup. Use "Export" to keep a copy as a file.');
    }
  }

  function handleLoad(key) {
    const loaded = loadSetupLocal(key);
    if (!loaded) {
      fail('That saved setup could not be read.');
      return;
    }
    setSetup(loaded);
    setIndirect({});
    setDismissedKey(key);
    flash(`Loaded the saved setup for ${loaded.courseCode} · ${loaded.section} · ${loaded.kind}.`);
  }

  function handleRemove(key) {
    removeSetupLocal(key);
    setSaved(listSavedSetups());
    setSavedPick('');
    flash('Saved setup removed from this browser.');
  }

  function handleExport() {
    downloadText(`${JSON.stringify(normalized, null, 2)}\n`, `${fileStem(normalized)}-setup.json`, 'application/json');
  }

  async function handleImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await readFileText(file));
      const loaded = normalizeSetup(parsed);
      if (!loaded.cos.length && !loaded.courseCode) throw new Error('not a setup');
      setSetup(loaded);
      setIndirect({});
      setDismissedKey(setupStorageKey(loaded));
      flash(`Imported setup for ${loaded.courseCode || 'the course'}${loaded.section ? ` · ${loaded.section}` : ''}. Save it to keep it in this browser.`);
    } catch {
      fail('That file is not an attainment setup exported from this page.');
    }
  }

  function handleDownloadCsv() {
    if (!result) return;
    // The BOM makes Excel read the file as UTF-8.
    downloadText(`\uFEFF${toCsv(resultsCsvRows(normalized, result, poResult))}`, `${fileStem(normalized)}-results.csv`, 'text/csv;charset=utf-8');
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <section aria-labelledby="attainment-title" className="border-2 border-[#111111] rounded-[2px] bg-[#F6F2EB] shadow-print p-4 sm:p-5 space-y-4 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 font-tech text-[11px] font-bold uppercase tracking-widest px-2 py-0.5 bg-[#F5B700] border border-[#111111] rounded-[2px]">
            <Calculator className="w-3.5 h-3.5" />
            <span>NBA · CO-PO ATTAINMENT</span>
          </div>
          <h2 id="attainment-title" className="font-heading text-3xl font-bold uppercase tracking-tight leading-none mt-2">
            Course attainment
          </h2>
          <p className="text-xs text-[#111111]/75 mt-1 flex items-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px text-[#102D69]" />
            <span>CO and PO/PSO attainment from the ERP marks export, worked out in your browser. Student marks never leave this page.</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saved.length > 0 && (
            <>
              <label>
                <span className="sr-only">Saved setups</span>
                <select value={savedPick} onChange={(e) => setSavedPick(e.target.value)} className={FIELD_SM}>
                  <option value="">Saved setups ({saved.length})</option>
                  {saved.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => handleLoad(savedPick)} disabled={!savedPick} className={BUTTON_PLAIN}>
                <FolderOpen className="w-3.5 h-3.5" /> <span>Load</span>
              </button>
              <button type="button" onClick={() => handleRemove(savedPick)} disabled={!savedPick} aria-label="Remove saved setup" title="Remove saved setup" className={`${BUTTON_PLAIN} text-[#991B1B]`}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button type="button" onClick={handleSave} className={BUTTON_PLAIN}>
            <Save className="w-3.5 h-3.5" /> <span>Save setup</span>
          </button>
          <button type="button" onClick={handleExport} title="Download the setup as a JSON file" className={BUTTON_PLAIN}>
            <FileDown className="w-3.5 h-3.5" /> <span>Export</span>
          </button>
          <label className={BUTTON_PLAIN} title="Load a setup JSON file">
            <FileUp className="w-3.5 h-3.5" /> <span>Import</span>
            <input type="file" accept=".json,application/json" onChange={handleImport} className="sr-only" />
          </label>
        </div>
      </div>

      {hasSaved && dismissedKey !== storageKey && (
        <div className="p-2.5 border-2 border-[#111111] rounded-[2px] bg-[#F5B700]/25 text-xs flex flex-wrap items-center gap-2">
          <span>A saved setup exists for {normalized.courseCode} · {normalized.section} · {normalized.kind}.</span>
          <button type="button" onClick={() => handleLoad(storageKey)} className={BUTTON_PLAIN}>Load it</button>
          <button type="button" onClick={() => setDismissedKey(storageKey)} className={BUTTON_PLAIN}>Keep this one</button>
        </div>
      )}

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

      <nav aria-label="Attainment steps">
        <ol className="grid grid-cols-4 border-2 border-[#111111] rounded-[2px] overflow-hidden">
          {STEPS.map((s, i) => {
            const active = s.id === step;
            const flagged = s.id !== 'results' && table && problems.some((p) => p.level === 'error' && p.step === s.id);
            return (
              <li key={s.id} className={i ? 'border-l-2 border-[#111111]' : ''}>
                <button
                  type="button"
                  onClick={() => setStep(s.id)}
                  aria-current={active ? 'step' : undefined}
                  className={`w-full px-2 py-2 font-tech text-xs font-bold uppercase tracking-wider cursor-pointer text-left ${active ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] text-[#111111] hover:bg-[#F6F2EB]'}`}
                >
                  <span className="font-heading text-lg leading-none mr-1.5">{i + 1}</span>
                  {s.label}
                  {flagged && <span className="ml-1 text-[#F5B700]" title="Needs attention">●<span className="sr-only"> needs attention</span></span>}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {step === 'course' && <CourseStep setup={setup} onChange={patch} onKindChange={handleKindChange} />}
      {step === 'marks' && (
        <MarksStep
          setup={setup}
          onChange={patch}
          table={table}
          fileName={fileName}
          rawRows={rawRows || []}
          headerIndex={headerIndex}
          onLoadText={handleLoadText}
          onHeaderIndex={handleHeaderIndex}
          onClearMarks={handleClearMarks}
          onError={fail}
        />
      )}
      {step === 'settings' && (
        <SettingsStep setup={setup} onChange={patch} indirect={indirect} onIndirect={setIndirect} token={token} onApiError={onApiError} />
      )}
      {step === 'results' && (
        <ResultsStep
          setup={normalized}
          result={result}
          poResult={poResult}
          problems={problems}
          onGoTo={setStep}
          onDownloadCsv={handleDownloadCsv}
          onPrint={() => setShowPrint(true)}
        />
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <button type="button" onClick={() => setStep(STEPS[stepIndex - 1].id)} disabled={stepIndex === 0} className={BUTTON_PLAIN}>
          <ChevronLeft className="w-3.5 h-3.5" /> <span>Back</span>
        </button>
        {stepIndex < STEPS.length - 1 && (
          <button type="button" onClick={() => setStep(STEPS[stepIndex + 1].id)} className={BUTTON_PRIMARY}>
            <span>Next: {STEPS[stepIndex + 1].label}</span> <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showPrint && result && (
        <PrintSheet setup={normalized} result={result} poResult={poResult} onClose={() => setShowPrint(false)} />
      )}
    </section>
  );
}
