import React, { useMemo, useState } from 'react';
import { useLinkRun, useSimInput } from './simInputs.js';
import { AlertTriangle, Play, RotateCcw } from 'lucide-react';
import StepPlayer from '../StepPlayer.jsx';
import {
  attributeClosure,
  bplusRun,
  candidateKeys,
  checkNormalForm,
  conflictSerializability,
  decompose3NF,
  decomposeBCNF,
  minimalCover,
  projectedFds
} from './dbms.js';

const CARD = 'rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] shadow-print p-4';
const WELL = 'rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-3';
const BTN =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const INPUT =
  'w-full rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] px-2.5 py-1.5 font-mono text-xs outline-none focus:bg-white';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const PRESET_BTN = `${BTN} bg-[#F6F2EB] hover:bg-[#F5B700] py-1 px-2.5`;
const CHIP =
  'inline-block px-2 py-0.5 rounded-[2px] border-2 border-[#111111] font-mono text-xs font-bold';

const FEATURES = [
  { id: 'closure', label: 'Attribute Closure', hint: 'X⁺ step by step' },
  { id: 'keys', label: 'Candidate Keys', hint: 'Keys · prime / non-prime' },
  { id: 'cover', label: 'Minimal Cover', hint: 'Canonical cover of F' },
  { id: 'nf', label: 'Normal Forms', hint: '2NF · 3NF · BCNF check' },
  { id: 'decomp', label: 'Decomposition', hint: 'BCNF split · 3NF synthesis' },
  { id: 'bplus', label: 'B+ Tree', hint: 'Insert / delete · order 3–8' },
  { id: 'serial', label: 'Serializability', hint: 'Precedence graph · cycle' }
];

// ---------------------------------------------------------------- shared helpers

// Multi-letter attribute names ("roll, name") need explicit lists, because the engine
// splits a bare word like "roll" into single letters.
const isMulti = (attrs) => /[,\s]/.test(String(attrs ?? '').trim());
const splitNames = (s) => String(s).split(/[,\s]+/).filter(Boolean);

function parseFdLines(text, attrs) {
  const lines = String(text ?? '')
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!isMulti(attrs)) return lines;
  return lines.map((line) => {
    const parts = line.split(/->|→/);
    if (parts.length !== 2) return line;
    return { lhs: splitNames(parts[0]), rhs: splitNames(parts[1]) };
  });
}

// Runs an engine call; returns { steps } on success or { error } when the engine rejects the input.
function attempt(fn) {
  const out = fn();
  if (out && !Array.isArray(out) && out.error) return { error: out.error };
  return { result: out };
}

function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mt-3 flex items-center gap-2 rounded-[2px] border-2 border-[#111111] bg-[#FEE2E2] px-3 py-2 font-sans text-xs font-semibold text-[#991B1B]"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function NoteBanner({ step, bad = false }) {
  return (
    <div
      role="status"
      className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-mono text-xs font-bold break-words ${
        bad ? 'bg-[#FEE2E2] text-[#991B1B]' : step.done ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#DCD2C6] text-[#111111]'
      }`}
    >
      {step.note}
    </div>
  );
}

function PresetBar({ presets, onPick, onClear }) {
  return (
    <div className="flex flex-wrap items-center gap-2 pb-3 border-b-2 border-[#111111]">
      <span className="font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69]">Presets:</span>
      {presets.map((p) => (
        <button key={p.id} type="button" onClick={() => onPick(p)} className={PRESET_BTN}>
          {p.label}
        </button>
      ))}
      {onClear && (
        <button type="button" onClick={onClear} className={`${BTN} bg-[#E6DED4] hover:bg-[#F5B700] py-1 px-2.5`}>
          <RotateCcw className="w-3 h-3" /> Reset
        </button>
      )}
    </div>
  );
}

function AttrChips({ items, tone = 'ink' }) {
  const cls = tone === 'gold' ? 'bg-[#F5B700] text-[#111111]' : 'bg-[#102D69] text-[#F6F2EB]';
  if (!items || items.length === 0) return <span className="font-mono text-xs text-[#111111]/60">∅</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {items.map((a) => (
        <span key={a} className={`${CHIP} ${cls}`}>
          {a}
        </span>
      ))}
    </span>
  );
}

function RelationCard({ rel, extra }) {
  return (
    <div className="rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB] p-2 shadow-print-sm">
      <div className="font-mono text-xs font-bold">R({rel.join(', ')})</div>
      {extra && extra.length > 0 && (
        <div className="mt-1 font-mono text-[11px] text-[#102D69] break-words">{extra.join(' · ')}</div>
      )}
    </div>
  );
}

// Attributes + FDs form shared by the five FD features.
function FdForm({ attrs, setAttrs, fds, setFds, children, onRun }) {
  return (
    <form
      className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onRun();
      }}
    >
      <label className="md:col-span-4">
        <span className={LABEL}>Attributes (ABCD or A, B, C or roll, name)</span>
        <input
          type="text"
          value={attrs}
          onChange={(e) => setAttrs(e.target.value)}
          aria-label="Relation attributes"
          className={INPUT}
          spellCheck={false}
        />
      </label>
      <label className="md:col-span-5">
        <span className={LABEL}>FDs (one per line, e.g. AB-&gt;C)</span>
        <textarea
          value={fds}
          onChange={(e) => setFds(e.target.value)}
          aria-label="Functional dependencies"
          rows={4}
          className={`${INPUT} resize-y`}
          spellCheck={false}
        />
      </label>
      <div className="md:col-span-3 space-y-2">
        {children}
        <button type="submit" className={`${BTN} bg-[#F5B700] hover:bg-[#102D69] hover:text-[#F6F2EB] w-full justify-center`}>
          <Play className="w-3.5 h-3.5" /> Run
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- 1. closure

const CLOSURE_PRESETS = [
  { id: 'c1', label: 'Partial closure', attrs: 'ABCDEF', fds: 'A->BC\nCD->E\nB->D\nE->A', seed: 'A' },
  { id: 'c2', label: 'Superkey AF', attrs: 'ABCDEF', fds: 'A->BC\nCD->E\nB->D\nE->A', seed: 'AF' },
  { id: 'c3', label: 'Named attrs', attrs: 'roll, name, dept, hod', fds: 'roll->name,dept\ndept->hod', seed: 'roll' }
];

function ClosurePanel() {
  const first = CLOSURE_PRESETS[0];
  const [attrs, setAttrs] = useSimInput('fdclosure_attrs', first.attrs);
  const [fds, setFds] = useSimInput('fdclosure_fds', first.fds);
  const [seed, setSeed] = useSimInput('fdclosure_seed', first.seed);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ steps: attributeClosure(first.attrs, parseFdLines(first.fds, first.attrs), first.seed), runId: 1 }));

  function run(a = attrs, f = fds, s = seed) {
    const r = attempt(() => attributeClosure(a, parseFdLines(f, a), isMulti(a) ? splitNames(s) : s));
    if (r.error) return setError(r.error);
    setError('');
    setSim((prev) => ({ steps: r.result, runId: prev.runId + 1 }));
  }
  useLinkRun('fdclosure', () => run());
  function pick(p) {
    setAttrs(p.attrs);
    setFds(p.fds);
    setSeed(p.seed);
    run(p.attrs, p.fds, p.seed);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={CLOSURE_PRESETS} onPick={pick} />
        <FdForm attrs={attrs} setAttrs={setAttrs} fds={fds} setFds={setFds} onRun={() => run()}>
          <label className="block">
            <span className={LABEL}>Find closure of X =</span>
            <input
              type="text"
              value={seed}
              onChange={(e) => setSeed(e.target.value)}
              aria-label="Closure seed"
              className={INPUT}
              spellCheck={false}
            />
          </label>
        </FdForm>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className={WELL}>
                <span className={LABEL}>Current closure X⁺</span>
                <AttrChips items={step.closure} tone={step.done ? 'gold' : 'ink'} />
                {step.fired && (
                  <div className="mt-2 font-mono text-xs font-bold">
                    FD applied: <span className={`${CHIP} bg-[#F5B700]`}>{step.fired}</span>
                  </div>
                )}
              </div>
              <NoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 2. candidate keys

const KEY_PRESETS = [
  { id: 'k1', label: 'Single key AB', attrs: 'ABCDE', fds: 'AB->C\nC->D\nD->E' },
  { id: 'k2', label: 'Cyclic (4 keys)', attrs: 'ABCD', fds: 'A->B\nB->C\nC->D\nD->A' },
  { id: 'k3', label: 'Two keys', attrs: 'ABCD', fds: 'AB->CD\nC->A\nD->B' }
];

function KeysPanel() {
  const first = KEY_PRESETS[0];
  const [attrs, setAttrs] = useSimInput('keys_attrs', first.attrs);
  const [fds, setFds] = useSimInput('keys_fds', first.fds);
  const [error, setError] = useState('');
  const [res, setRes] = useState(() => candidateKeys(first.attrs, parseFdLines(first.fds, first.attrs)));

  function run(a = attrs, f = fds) {
    const r = attempt(() => candidateKeys(a, parseFdLines(f, a)));
    if (r.error) return setError(r.error);
    setError('');
    setRes(r.result);
  }
  useLinkRun('keys', () => run());
  function pick(p) {
    setAttrs(p.attrs);
    setFds(p.fds);
    run(p.attrs, p.fds);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={KEY_PRESETS} onPick={pick} />
        <FdForm attrs={attrs} setAttrs={setAttrs} fds={fds} setFds={setFds} onRun={() => run()} />
        <ErrorBanner message={error} />
      </div>
      <div className={`${CARD} space-y-3`}>
        <div className={WELL}>
          <span className={LABEL}>Candidate keys</span>
          <div className="flex flex-wrap gap-2">
            {res.candidateKeys?.map((k) => (
              <span key={k.join(',')} className={`${CHIP} bg-[#F5B700] text-sm`}>
                {'{'}
                {k.join(', ')}
                {'}'}
              </span>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className={WELL}>
            <span className={LABEL}>Prime attributes</span>
            <AttrChips items={res.prime} tone="gold" />
          </div>
          <div className={WELL}>
            <span className={LABEL}>Non-prime attributes</span>
            <AttrChips items={res.nonPrime} />
          </div>
        </div>
        <NoteBanner step={{ note: res.note, done: true }} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 3. minimal cover

const COVER_PRESETS = [
  { id: 'm1', label: 'A→BC, B→C, A→B, AB→C', attrs: 'ABC', fds: 'A->BC\nB->C\nA->B\nAB->C' },
  { id: 'm2', label: 'Extraneous attribute', attrs: 'ABCD', fds: 'AB->C\nA->B\nC->D' },
  { id: 'm3', label: 'Redundant FD', attrs: 'ABCD', fds: 'A->B\nB->C\nA->C\nC->D' }
];

const PHASE_LABEL = { split: 'Split', lhs: 'Reduce left', redundant: 'Drop redundant', final: 'Final cover' };

function CoverPanel() {
  const first = COVER_PRESETS[0];
  const [attrs, setAttrs] = useSimInput('cover_attrs', first.attrs);
  const [fds, setFds] = useSimInput('cover_fds', first.fds);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ steps: minimalCover(first.attrs, parseFdLines(first.fds, first.attrs)), runId: 1 }));

  function run(a = attrs, f = fds) {
    const r = attempt(() => minimalCover(a, parseFdLines(f, a)));
    if (r.error) return setError(r.error);
    setError('');
    setSim((prev) => ({ steps: r.result, runId: prev.runId + 1 }));
  }
  useLinkRun('cover', () => run());
  function pick(p) {
    setAttrs(p.attrs);
    setFds(p.fds);
    run(p.attrs, p.fds);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={COVER_PRESETS} onPick={pick} />
        <FdForm attrs={attrs} setAttrs={setAttrs} fds={fds} setFds={setFds} onRun={() => run()} />
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className={WELL}>
                <span className={LABEL}>FD set after: {PHASE_LABEL[step.phase] ?? step.phase}</span>
                <div className="flex flex-wrap gap-1.5">
                  {step.fds.length === 0 && <span className="font-mono text-xs text-[#111111]/60">(empty)</span>}
                  {step.fds.map((fd) => (
                    <span key={fd} className={`${CHIP} ${step.done ? 'bg-[#F5B700]' : 'bg-[#F6F2EB]'}`}>
                      {fd}
                    </span>
                  ))}
                </div>
              </div>
              <NoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 4. normal forms

const NF_PRESETS = [
  { id: 'n1', label: 'Chain A→B→C (2NF)', attrs: 'ABC', fds: 'A->B\nB->C' },
  { id: 'n2', label: 'Partial dependency', attrs: 'ABCD', fds: 'AB->C\nB->D' },
  { id: 'n3', label: '3NF not BCNF', attrs: 'ABC', fds: 'AB->C\nC->B' },
  { id: 'n4', label: 'Already BCNF', attrs: 'ABC', fds: 'A->BC' }
];

function NormalFormPanel() {
  const first = NF_PRESETS[0];
  const [attrs, setAttrs] = useSimInput('nf_attrs', first.attrs);
  const [fds, setFds] = useSimInput('nf_fds', first.fds);
  const [error, setError] = useState('');
  const [res, setRes] = useState(() => checkNormalForm(first.attrs, parseFdLines(first.fds, first.attrs)));

  function run(a = attrs, f = fds) {
    const r = attempt(() => checkNormalForm(a, parseFdLines(f, a)));
    if (r.error) return setError(r.error);
    setError('');
    setRes(r.result);
  }
  useLinkRun('nf', () => run());
  function pick(p) {
    setAttrs(p.attrs);
    setFds(p.fds);
    run(p.attrs, p.fds);
  }

  const levels = ['2NF', '3NF', 'BCNF'];
  const order = { '1NF': 1, '2NF': 2, '3NF': 3, BCNF: 4 };

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={NF_PRESETS} onPick={pick} />
        <FdForm attrs={attrs} setAttrs={setAttrs} fds={fds} setFds={setFds} onRun={() => run()} />
        <ErrorBanner message={error} />
      </div>
      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={LABEL + ' mb-0'}>Highest normal form</span>
          <span className="px-3 py-1 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-heading text-2xl font-bold leading-none">
            {res.form}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {levels.map((lv) => {
            const pass = res.violations[lv].length === 0 && order[res.form] >= order[lv];
            return (
              <div key={lv} className={`${WELL} ${pass ? '' : 'bg-[#FEE2E2]'}`}>
                <div className="flex items-center justify-between">
                  <span className="font-tech text-sm font-bold uppercase text-[#102D69]">{lv}</span>
                  <span className={`${CHIP} ${pass ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#991B1B] text-[#F6F2EB]'}`}>
                    {pass ? 'PASS' : 'FAIL'}
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5 font-mono text-[11px] break-words">
                  {res.violations[lv].length === 0 && <li className="text-[#111111]/60">No violations.</li>}
                  {res.violations[lv].map((v, i) => (
                    <li key={i}>
                      <b>{v.fd}</b>
                      <br />
                      {v.reason}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={WELL}>
            <span className={LABEL}>Candidate keys</span>
            <div className="flex flex-wrap gap-1.5">
              {res.candidateKeys.map((k) => (
                <span key={k.join(',')} className={`${CHIP} bg-[#F6F2EB]`}>
                  {'{'}
                  {k.join(', ')}
                  {'}'}
                </span>
              ))}
            </div>
          </div>
          <div className={WELL}>
            <span className={LABEL}>Prime</span>
            <AttrChips items={res.prime} tone="gold" />
          </div>
          <div className={WELL}>
            <span className={LABEL}>Non-prime</span>
            <AttrChips items={res.nonPrime} />
          </div>
        </div>
        <ul className="space-y-1 font-mono text-xs font-bold">
          {res.notes.map((n, i) => (
            <li key={i} className="rounded-[2px] border-2 border-[#111111] bg-[#DCD2C6] px-3 py-1.5 break-words">
              {n}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 5. decomposition

const DECOMP_PRESETS = [
  { id: 'd1', label: 'Chain A→B→C', attrs: 'ABC', fds: 'A->B\nB->C' },
  { id: 'd2', label: 'CSZ (FD lost in BCNF)', attrs: 'CSZ', fds: 'CS->Z\nZ->C' },
  { id: 'd3', label: 'Student / course', attrs: 'ABCDE', fds: 'A->B\nB->C\nCD->E' }
];

function DecompPanel() {
  const first = DECOMP_PRESETS[0];
  const [mode, setMode] = useSimInput('decomp_mode', 'bcnf', ['bcnf', '3nf']);
  const [attrs, setAttrs] = useSimInput('decomp_attrs', first.attrs);
  const [fds, setFds] = useSimInput('decomp_fds', first.fds);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    mode: 'bcnf',
    attrs: first.attrs,
    fds: parseFdLines(first.fds, first.attrs),
    steps: decomposeBCNF(first.attrs, parseFdLines(first.fds, first.attrs)),
    runId: 1
  }));

  function run(a = attrs, f = fds, m = mode) {
    const list = parseFdLines(f, a);
    const r = attempt(() => (m === 'bcnf' ? decomposeBCNF(a, list) : decompose3NF(a, list)));
    if (r.error) return setError(r.error);
    setError('');
    setSim((prev) => ({ mode: m, attrs: a, fds: list, steps: r.result, runId: prev.runId + 1 }));
  }
  useLinkRun('decomp', () => run());
  function pick(p) {
    setAttrs(p.attrs);
    setFds(p.fds);
    run(p.attrs, p.fds, mode);
  }
  function switchMode(m) {
    setMode(m);
    run(attrs, fds, m);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={DECOMP_PRESETS} onPick={pick} />
        <FdForm attrs={attrs} setAttrs={setAttrs} fds={fds} setFds={setFds} onRun={() => run()}>
          <div className="flex gap-2">
            {[
              ['bcnf', 'BCNF'],
              ['3nf', '3NF']
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => switchMode(id)}
                className={`${BTN} flex-1 justify-center ${mode === id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </FdForm>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => {
            const rels = step.relations ?? [];
            return (
              <div className="space-y-3">
                {step.violating && (
                  <div className="font-mono text-xs font-bold">
                    Violating FD: <span className={`${CHIP} bg-[#FEE2E2] text-[#991B1B]`}>{step.violating}</span>
                  </div>
                )}
                <div className={WELL}>
                  <span className={LABEL}>
                    {rels.length === 0 ? 'No relations yet' : `Relations (${rels.length})`}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {rels.map((r, i) => (
                      <RelationCard
                        key={`${i}-${r.join('')}`}
                        rel={r}
                        extra={step.done ? projectedFds(sim.attrs, sim.fds, r) : null}
                      />
                    ))}
                  </div>
                </div>
                <NoteBanner step={step} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 6. B+ tree

const BPLUS_PRESETS = [
  { id: 'b1', label: 'Order 3: splits', order: 3, ops: 'I10 I20 I5 I15 I25 I30 I35' },
  { id: 'b2', label: 'Order 4: root split', order: 4, ops: 'I1 I3 I5 I7 I9 I11 I13 I15 I17' },
  { id: 'b3', label: 'Order 3: delete + merge', order: 3, ops: 'I10 I20 I5 I15 I25 D5 D10 D15' }
];

function parseBplusOps(text) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (tokens.length === 0) return { error: 'Enter at least one operation, e.g. I10 I20 D10.' };
  if (tokens.length > 40) return { error: 'At most 40 operations are supported.' };
  const ops = [];
  for (const t of tokens) {
    const m = /^([IiDd])\s*(-?\d+)$/.exec(t);
    if (!m) return { error: `"${t}" is not valid. Use I<number> to insert or D<number> to delete (e.g. I15, D7).` };
    ops.push({ type: m[1].toLowerCase() === 'i' ? 'insert' : 'delete', key: Number(m[2]) });
  }
  return { ops };
}

function layoutBplus(root) {
  const KEY_W = 26;
  const PAD = 10;
  const GAP = 14;
  const LEVEL_H = 70;
  const nodeW = (n) => Math.max(n.keys.length, 1) * KEY_W + PAD;
  const measure = (n) => {
    const own = nodeW(n);
    if (n.leaf) return { n, own, sw: own + GAP, kids: [] };
    const kids = n.children.map(measure);
    const sw = Math.max(own + GAP, kids.reduce((s, k) => s + k.sw, 0));
    return { n, own, sw, kids };
  };
  const m = measure(root);
  const boxes = [];
  const edges = [];
  const leaves = [];
  let depthMax = 0;
  const place = (mm, left, depth) => {
    depthMax = Math.max(depthMax, depth);
    const cx = left + mm.sw / 2;
    const box = { x: cx - mm.own / 2, y: 20 + depth * LEVEL_H, w: mm.own, keys: mm.n.keys, leaf: mm.n.leaf, cx };
    boxes.push(box);
    if (mm.n.leaf) leaves.push(box);
    let l = left;
    // when children are narrower than the parent, centre them under it
    const used = mm.kids.reduce((s, k) => s + k.sw, 0);
    if (mm.kids.length) l = left + (mm.sw - used) / 2;
    for (const k of mm.kids) {
      const child = place(k, l, depth + 1);
      edges.push({ x1: cx, y1: box.y + 26, x2: child.cx, y2: child.y });
      l += k.sw;
    }
    return box;
  };
  place(m, 0, 0);
  return { boxes, edges, leaves, width: m.sw, height: 20 + depthMax * LEVEL_H + 56 };
}

function BplusSvg({ tree }) {
  const lay = useMemo(() => layoutBplus(tree), [tree]);
  const KEY_W = 26;
  return (
    <div className="rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] p-2 overflow-x-auto">
      <svg
        viewBox={`0 0 ${lay.width} ${lay.height}`}
        style={{ minWidth: Math.min(lay.width, 900), width: '100%' }}
        className="h-auto block"
        role="img"
        aria-label="B+ tree diagram"
      >
        {lay.edges.map((e, i) => (
          <line key={i} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke="#111111" strokeWidth="2" />
        ))}
        {lay.leaves.slice(0, -1).map((l, i) => {
          const nx = lay.leaves[i + 1];
          return (
            <g key={`ll-${i}`}>
              <line x1={l.x + l.w} y1={l.y + 13} x2={nx.x - 4} y2={nx.y + 13} stroke="#102D69" strokeWidth="2" strokeDasharray="3 2" />
              <polygon points={`${nx.x},${nx.y + 13} ${nx.x - 7},${nx.y + 9} ${nx.x - 7},${nx.y + 17}`} fill="#102D69" />
            </g>
          );
        })}
        {lay.boxes.map((b, i) => (
          <g key={i}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={26}
              rx={2}
              fill={b.leaf ? '#F6F2EB' : '#102D69'}
              stroke="#111111"
              strokeWidth="2"
            />
            {b.keys.length === 0 && (
              <text x={b.cx} y={b.y + 17} textAnchor="middle" className="font-mono text-[11px] fill-[#111111]/50">
                empty
              </text>
            )}
            {b.keys.map((k, j) => (
              <text
                key={j}
                x={b.x + 5 + j * KEY_W + KEY_W / 2}
                y={b.y + 17}
                textAnchor="middle"
                fill={b.leaf ? '#111111' : '#F6F2EB'}
                className="font-mono text-[12px] font-bold"
              >
                {k}
              </text>
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

function BplusPanel() {
  const first = BPLUS_PRESETS[0];
  const [order, setOrder] = useSimInput('bplus_order', String(first.order));
  const [opsText, setOpsText] = useSimInput('bplus_ops', first.ops);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({ steps: bplusRun(first.order, parseBplusOps(first.ops).ops), runId: 1 }));

  function run(o = order, t = opsText) {
    const m = Number(o);
    if (!Number.isInteger(m) || m < 3 || m > 8) return setError('Order must be a whole number from 3 to 8.');
    const parsed = parseBplusOps(t);
    if (parsed.error) return setError(parsed.error);
    const r = attempt(() => bplusRun(m, parsed.ops));
    if (r.error) return setError(r.error);
    setError('');
    setSim((prev) => ({ steps: r.result, runId: prev.runId + 1 }));
  }
  useLinkRun('bplus', () => run());
  function pick(p) {
    setOrder(String(p.order));
    setOpsText(p.ops);
    run(String(p.order), p.ops);
  }

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={BPLUS_PRESETS} onPick={pick} />
        <form
          className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <label className="sm:col-span-2">
            <span className={LABEL}>Order m (3–8)</span>
            <input
              type="number"
              min={3}
              max={8}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              aria-label="B+ tree order"
              className={INPUT}
            />
          </label>
          <label className="sm:col-span-8">
            <span className={LABEL}>Operations (I = insert, D = delete, e.g. I10 I20 D10)</span>
            <input
              type="text"
              value={opsText}
              onChange={(e) => setOpsText(e.target.value)}
              aria-label="B+ tree operations"
              className={INPUT}
              spellCheck={false}
            />
          </label>
          <button type="submit" className={`${BTN} sm:col-span-2 bg-[#F5B700] justify-center`}>
            <Play className="w-3.5 h-3.5" /> Run
          </button>
        </form>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 font-mono text-xs font-bold">
                <span className={`${CHIP} bg-[#E6DED4]`}>Height: {step.height}</span>
                {step.op && (
                  <span className={`${CHIP} ${step.op.type === 'insert' ? 'bg-[#F5B700]' : 'bg-[#102D69] text-[#F6F2EB]'}`}>
                    {step.op.type === 'insert' ? 'Insert' : 'Delete'} {step.op.key}
                  </span>
                )}
                <span className="text-[#111111]/70 self-center">Navy = internal · cream = leaf · dashed = leaf chain</span>
              </div>
              <BplusSvg tree={step.tree} />
              <NoteBanner step={step} />
            </div>
          )}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 7. serializability

const SERIAL_PRESETS = [
  { id: 's1', label: 'Not serializable (cycle)', text: 'R1(A) W2(A) W1(A)' },
  { id: 's2', label: 'Serializable', text: 'R1(A) W1(A) R2(A) W2(A) R1(B) W1(B)' },
  { id: 's3', label: 'Three transactions', text: 'R1(X) W2(X) R3(Y) W1(Y) W3(Z) R2(Z)' }
];

function PrecedenceSvg({ step }) {
  const n = step.nodes.length;
  const R = 22;
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const ring = n === 1 ? 0 : 88;
  const pos = new Map(
    step.nodes.map((t, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return [t, { x: cx + ring * Math.cos(a), y: cy + ring * Math.sin(a) }];
    })
  );
  const cycleEdges = new Set();
  if (step.cycle) for (let i = 0; i < step.cycle.length - 1; i++) cycleEdges.add(`${step.cycle[i]}>${step.cycle[i + 1]}`);
  const fresh = new Set(step.newEdges.map((e) => `${e.from}>${e.to}`));

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-full max-w-[300px] mx-auto block rounded-[2px] border-2 border-[#111111] bg-[#F6F2EB]"
      role="img"
      aria-label="Precedence graph"
    >
      <defs>
        {[
          ['arr-n', '#111111'],
          ['arr-g', '#F5B700'],
          ['arr-r', '#991B1B']
        ].map(([id, c]) => (
          <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={c} stroke="#111111" strokeWidth="0.8" />
          </marker>
        ))}
      </defs>
      {step.edges.map((e) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const sx = a.x + ux * R;
        const sy = a.y + uy * R;
        const ex = b.x - ux * (R + 3);
        const ey = b.y - uy * (R + 3);
        const mx = (sx + ex) / 2 - uy * 20;
        const my = (sy + ey) / 2 + ux * 20;
        const key = `${e.from}>${e.to}`;
        const bad = cycleEdges.has(key);
        const hot = fresh.has(key);
        const color = bad ? '#991B1B' : hot ? '#F5B700' : '#111111';
        const marker = bad ? 'arr-r' : hot ? 'arr-g' : 'arr-n';
        return (
          <g key={key}>
            <path d={`M${sx},${sy} Q${mx},${my} ${ex},${ey}`} fill="none" stroke={color} strokeWidth={hot || bad ? 3.5 : 2.5} markerEnd={`url(#${marker})`} />
            <text x={mx} y={my - 3} textAnchor="middle" className="font-mono text-[10px] font-bold fill-[#102D69]">
              {e.item}
            </text>
          </g>
        );
      })}
      {step.nodes.map((t) => {
        const p = pos.get(t);
        const inCycle = step.cycle?.includes(t);
        return (
          <g key={t}>
            <circle cx={p.x} cy={p.y} r={R} fill={inCycle ? '#FEE2E2' : '#102D69'} stroke="#111111" strokeWidth="2.5" />
            <text x={p.x} y={p.y + 5} textAnchor="middle" fill={inCycle ? '#991B1B' : '#F6F2EB'} className="font-mono text-sm font-bold">
              T{t}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function SerialPanel() {
  const first = SERIAL_PRESETS[0];
  const [text, setText] = useSimInput('serial_text', first.text);
  const [error, setError] = useState('');
  const [sim, setSim] = useState(() => ({
    steps: conflictSerializability(first.text.split(/[\s,;]+/)),
    runId: 1
  }));

  function run(t = text) {
    const ops = String(t).split(/[\s,;]+/).filter(Boolean);
    if (ops.length > 40) return setError('At most 40 operations are supported.');
    const r = attempt(() => conflictSerializability(ops));
    if (r.error) return setError(r.error);
    setError('');
    setSim((prev) => ({ steps: r.result, runId: prev.runId + 1 }));
  }
  useLinkRun('serial', () => run());
  function pick(p) {
    setText(p.text);
    run(p.text);
  }

  const ops = sim.steps.length > 2 ? sim.steps.slice(1, -1).map((s) => s.opText) : [];

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <PresetBar presets={SERIAL_PRESETS} onPick={pick} />
        <form
          className="mt-4 flex flex-wrap gap-2 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <label className="flex-1 min-w-56">
            <span className={LABEL}>Schedule (R1(A) = T1 reads A, W2(B) = T2 writes B)</span>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Transaction schedule"
              className={INPUT}
              spellCheck={false}
            />
          </label>
          <button type="submit" className={`${BTN} bg-[#F5B700]`}>
            <Play className="w-3.5 h-3.5" /> Check
          </button>
        </form>
        <ErrorBanner message={error} />
      </div>
      <div className={CARD}>
        <StepPlayer
          key={sim.runId}
          steps={sim.steps}
          render={(step) => {
            const verdict = step.serializable === undefined ? null : step.serializable;
            return (
              <div className="space-y-3">
                <div className={WELL}>
                  <span className={LABEL}>Schedule (current operation highlighted)</span>
                  <div className="flex flex-wrap gap-1">
                    {sim.steps
                      .slice(1, -1)
                      .map((s) => s.opText)
                      .map((o, i) => (
                        <span
                          key={i}
                          className={`${CHIP} ${i === step.index ? 'bg-[#F5B700]' : i < step.index ? 'bg-[#DCD2C6] text-[#111111]/60' : 'bg-[#F6F2EB]'}`}
                        >
                          {o}
                        </span>
                      ))}
                    {ops.length === 0 && <span className="font-mono text-xs text-[#111111]/60">—</span>}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-5">
                    <PrecedenceSvg step={step} />
                  </div>
                  <div className="md:col-span-7 space-y-2">
                    <div className={WELL}>
                      <span className={LABEL}>Edges so far (Ti → Tj)</span>
                      {step.edges.length === 0 ? (
                        <span className="font-mono text-xs text-[#111111]/60">none</span>
                      ) : (
                        <ul className="space-y-1 font-mono text-[11px] break-words">
                          {step.edges.map((e) => (
                            <li key={`${e.from}>${e.to}`}>
                              <b>
                                T{e.from} → T{e.to}
                              </b>{' '}
                              on {e.item}: {e.why}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {verdict !== null && (
                      <div
                        className={`rounded-[2px] border-2 border-[#111111] px-3 py-2 font-heading text-xl font-bold uppercase ${
                          verdict ? 'bg-[#F5B700]' : 'bg-[#FEE2E2] text-[#991B1B]'
                        }`}
                      >
                        {verdict
                          ? `Serializable · ${step.serialOrder.map((t) => `T${t}`).join(' → ')}`
                          : `Not serializable · cycle ${step.cycle.map((t) => `T${t}`).join(' → ')}`}
                      </div>
                    )}
                  </div>
                </div>
                <NoteBanner step={step} bad={verdict === false} />
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- entry

export default function DbmsTheorySim() {
  const [section, setSection] = useSimInput('section', 'closure', FEATURES.map((f) => f.id));
  const active = FEATURES.find((f) => f.id === section) || FEATURES[0];

  return (
    <section className="space-y-4">
      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#111111]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-2xl sm:text-3xl font-bold uppercase leading-none tracking-wide">
                DBMS Theory Simulator
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-[2px] border-2 border-[#111111] bg-[#F5B700] font-mono text-xs font-bold">
                BCS403
              </span>
            </div>
            <p className="font-sans text-xs text-[#111111]/80 mt-1">
              Functional dependencies, normalisation, B+ trees and transaction serializability, one step at a time.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[2px] border-2 border-[#111111] bg-[#E6DED4] font-tech text-xs font-bold uppercase tracking-wider text-[#102D69]">
            {active.hint}
          </span>
        </div>
        <nav aria-label="DBMS topic selector" className="flex flex-wrap gap-2 pt-3">
          {FEATURES.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={section === f.id}
              onClick={() => setSection(f.id)}
              className={`${BTN} ${section === f.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#E6DED4] hover:bg-[#F5B700]'}`}
            >
              {f.label}
            </button>
          ))}
        </nav>
      </div>

      {section === 'closure' && <ClosurePanel />}
      {section === 'keys' && <KeysPanel />}
      {section === 'cover' && <CoverPanel />}
      {section === 'nf' && <NormalFormPanel />}
      {section === 'decomp' && <DecompPanel />}
      {section === 'bplus' && <BplusPanel />}
      {section === 'serial' && <SerialPanel />}
    </section>
  );
}
