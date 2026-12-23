import React, { useEffect, useRef, useState } from 'react';
import { Footprints, Play, Square } from 'lucide-react';
import FolderTabs from './FolderTabs.jsx';
import StepPlayer from './StepPlayer.jsx';
import { LANGUAGES } from './runners/index.js';
import { clearDraft, readDraft } from './draft.js';

const BUTTON = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-ink font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const LABEL = 'block font-tech text-xs font-bold uppercase tracking-wider text-cobalt mb-1';
const BOX = 'w-full rounded-[2px] border-2 border-ink font-mono text-xs leading-5 p-3';

function initialState() {
  const draft = readDraft();
  const language = LANGUAGES.find((l) => l.fence.includes(draft?.language)) || LANGUAGES[0];
  const sources = Object.fromEntries(LANGUAGES.map((l) => [l.id, l.sample]));
  if (draft?.code && language.fence.includes(draft.language)) sources[language.id] = String(draft.code);
  return { languageId: language.id, sources };
}

function TraceView({ source, stdout, trace }) {
  const lines = source.split('\n');
  return (
    <StepPlayer
      steps={trace}
      render={(step) => (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <pre className={`${BOX} bg-paper-50 max-h-96 overflow-auto`}>
            {lines.map((line, i) => (
              <div key={i} className={i + 1 === step.line ? 'bg-saffron font-bold' : undefined}>
                <span className="inline-block w-8 select-none text-ink/65">{i + 1}</span>
                {line || ' '}
              </div>
            ))}
          </pre>
          <div className="space-y-3">
            <div>
              <span className={LABEL}>Call stack and variables</span>
              <div className="space-y-2">
                {[...step.stack].reverse().map((frame, depth) => (
                  <div key={depth} className={`rounded-[2px] border-2 border-ink ${depth === 0 ? 'bg-paper-50' : 'bg-paper'} p-2`}>
                    <p className="font-tech text-xs font-bold uppercase">{frame.fn}</p>
                    {Object.entries(frame.locals).map(([name, value]) => (
                      <p key={name} className="font-mono text-xs break-all">
                        <span className="text-cobalt font-bold">{name}</span> = {value}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <span className={LABEL}>Output so far</span>
              <pre className={`${BOX} bg-ink text-paper-50 max-h-40 overflow-auto whitespace-pre-wrap`}>
                {stdout.slice(0, step.out) || ' '}
              </pre>
            </div>
          </div>
        </div>
      )}
    />
  );
}

export default function CodeTab() {
  const [start] = useState(initialState);
  const [languageId, setLanguageId] = useState(start.languageId);
  const [sources, setSources] = useState(start.sources);
  const [stdin, setStdin] = useState('');
  const [status, setStatus] = useState('');
  const [result, setResult] = useState(null);
  const runnersRef = useRef({});
  const gutterRef = useRef(null);
  const runIdRef = useRef(0);

  const language = LANGUAGES.find((l) => l.id === languageId) || LANGUAGES[0];
  const source = sources[language.id];
  const running = Boolean(status);

  useEffect(() => {
    clearDraft();
    const runners = runnersRef.current;
    return () => Object.values(runners).forEach((r) => r.stop());
  }, []);

  async function execute(tracing) {
    const runners = runnersRef.current;
    runners[language.id] ||= language.createRunner();
    const id = ++runIdRef.current;
    setResult(null);
    setStatus('Starting...');
    const output = await runners[language.id].run({ source, stdin, tracing }, setStatus);
    if (id !== runIdRef.current) return;
    setStatus('');
    setResult({ ...output, id, source, tracing });
  }

  function stop() {
    Object.values(runnersRef.current).forEach((r) => r.stop());
  }

  function handleKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !running) {
      e.preventDefault();
      execute(false);
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      // execCommand keeps the browser's undo history; Escape then Tab is not needed.
      document.execCommand('insertText', false, '    ');
    } else if (e.key === 'Escape') {
      e.currentTarget.blur();
    }
  }

  return (
    <div>
      <FolderTabs
        label="Language"
        items={LANGUAGES}
        active={language.id}
        disabled={running}
        onPick={(id) => { setLanguageId(id); setResult(null); }}
      />
      <section className="lab-desk space-y-6" aria-label={`${language.label} code`}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-10">
          <div className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <button type="button" className={`${BUTTON} bg-saffron hover:bg-saffron-dark`} onClick={() => execute(false)} disabled={running}>
                <Play className="w-3.5 h-3.5" /> Run
              </button>
              <button type="button" className={`${BUTTON} bg-paper-50 hover:bg-saffron`} onClick={() => execute(true)} disabled={running || language.runOnly} title={language.runOnly ? `Step-through is not available for ${language.label}` : undefined}>
                <Footprints className="w-3.5 h-3.5" /> Visualize
              </button>
              <button type="button" className={`${BUTTON} bg-paper-50 hover:bg-saffron`} onClick={stop} disabled={!running}>
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
              <p role="status" className="text-sm font-medium text-ink/75">{status}</p>
            </div>
            <div className="flex rounded-[2px] border-2 border-ink bg-paper-50">
              <pre ref={gutterRef} aria-hidden="true" className="h-[28rem] overflow-hidden select-none text-right py-3 px-3 bg-paper font-mono text-sm leading-6 text-ink/65">
                {source.split('\n').map((_, i) => i + 1).join('\n')}
              </pre>
              <textarea
                value={source}
                onChange={(e) => setSources({ ...sources, [language.id]: e.target.value })}
                onKeyDown={handleKeyDown}
                onScroll={(e) => { gutterRef.current.scrollTop = e.currentTarget.scrollTop; }}
                aria-label={`${language.label} source code`}
                spellCheck={false}
                wrap="off"
                className="flex-1 min-w-0 h-[28rem] resize-none py-3 px-3 bg-transparent font-mono text-sm leading-6 whitespace-pre"
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <label className="block">
              <span className={LABEL}>Input</span>
              <span className="mb-2 block text-sm text-ink/75">Type it before running, one value per line.</span>
              <textarea value={stdin} onChange={(e) => setStdin(e.target.value)} rows={4} spellCheck={false} className={`${BOX} bg-paper-50`} />
            </label>
            <div className="flex min-h-40 flex-1 flex-col">
              <span className={LABEL}>{result ? `Output (exit code ${result.exitCode})` : 'Output'}</span>
              <pre className={`${BOX} flex-1 max-h-96 overflow-auto whitespace-pre-wrap ${result ? 'bg-ink text-paper-50' : 'bg-paper text-ink/75'}`}>
                {result ? result.stdout || (result.error ? '' : '(no output)') : running ? '' : 'Press Run to see the output here.'}
              </pre>
              {result?.truncated && (
                <p className="mt-2 text-sm font-medium">The run was cut off at the step or output limit.</p>
              )}
              {result?.error && (
                <pre className={`${BOX} mt-2 bg-paper-50 text-danger whitespace-pre-wrap`}>{result.error}</pre>
              )}
            </div>
          </div>
        </div>

        {result?.tracing && result.trace?.length > 0 && (
          <div className="lab-rule pt-6">
            <TraceView key={result.id} source={result.source} stdout={result.stdout} trace={result.trace} />
          </div>
        )}
      </section>
    </div>
  );
}
