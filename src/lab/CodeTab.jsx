import React, { useEffect, useRef, useState } from 'react';
import { Footprints, Play, Square } from 'lucide-react';
import StepPlayer from './StepPlayer.jsx';
import { LANGUAGES } from './runners/index.js';
import { clearDraft, readDraft } from './draft.js';

const BUTTON = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] border-2 border-[#111111] shadow-print-sm font-tech text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-default';
const LABEL = 'block font-tech text-[11px] font-bold uppercase tracking-wider text-[#102D69] mb-1';
const BOX = 'w-full rounded-[2px] border-2 border-[#111111] font-mono text-xs leading-5 p-3';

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
          <pre className={`${BOX} bg-[#F6F2EB] max-h-96 overflow-auto`}>
            {lines.map((line, i) => (
              <div key={i} className={i + 1 === step.line ? 'bg-[#F5B700] font-bold' : undefined}>
                <span className="inline-block w-8 select-none text-[#111111]/50">{i + 1}</span>
                {line || ' '}
              </div>
            ))}
          </pre>
          <div className="space-y-3">
            <div>
              <span className={LABEL}>Call stack and variables</span>
              <div className="space-y-2">
                {[...step.stack].reverse().map((frame, depth) => (
                  <div key={depth} className={`rounded-[2px] border-2 border-[#111111] ${depth === 0 ? 'bg-[#F6F2EB]' : 'bg-[#E6DED4]'} p-2`}>
                    <p className="font-tech text-xs font-bold uppercase">{frame.fn}</p>
                    {Object.entries(frame.locals).map(([name, value]) => (
                      <p key={name} className="font-mono text-xs break-all">
                        <span className="text-[#102D69] font-bold">{name}</span> = {value}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <span className={LABEL}>Output so far</span>
              <pre className={`${BOX} bg-[#111111] text-[#F6F2EB] max-h-40 overflow-auto whitespace-pre-wrap`}>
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {LANGUAGES.map((l) => (
          <button
            key={l.id}
            type="button"
            disabled={running}
            onClick={() => { setLanguageId(l.id); setResult(null); }}
            className={`${BUTTON} ${l.id === language.id ? 'bg-[#102D69] text-[#F6F2EB]' : 'bg-[#F6F2EB]'}`}
          >
            {l.label}
          </button>
        ))}
        <span className="flex-1" />
        <button type="button" className={`${BUTTON} bg-[#F5B700]`} onClick={() => execute(false)} disabled={running}>
          <Play className="w-3.5 h-3.5" /> Run
        </button>
        <button type="button" className={`${BUTTON} bg-[#F6F2EB]`} onClick={() => execute(true)} disabled={running || language.runOnly} title={language.runOnly ? `Step-through is not available for ${language.label}` : undefined}>
          <Footprints className="w-3.5 h-3.5" /> Visualize
        </button>
        <button type="button" className={`${BUTTON} bg-[#F6F2EB]`} onClick={stop} disabled={!running}>
          <Square className="w-3.5 h-3.5" /> Stop
        </button>
      </div>

      <div className="flex rounded-[2px] border-2 border-[#111111] shadow-print bg-[#F6F2EB]">
        <pre ref={gutterRef} aria-hidden="true" className="h-96 overflow-hidden select-none text-right py-3 px-2 border-r-2 border-[#111111] bg-[#E6DED4] font-mono text-xs leading-5 text-[#111111]/50">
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
          className="flex-1 min-w-0 h-96 resize-none py-3 px-3 bg-transparent font-mono text-xs leading-5 whitespace-pre outline-none"
        />
      </div>

      <label className="block">
        <span className={LABEL}>Input (type it before running, one value per line)</span>
        <textarea value={stdin} onChange={(e) => setStdin(e.target.value)} rows={2} spellCheck={false} className={`${BOX} bg-[#F6F2EB]`} />
      </label>

      <p role="status" className="font-tech text-xs font-bold uppercase">{status}</p>

      {result && !result.tracing && (
        <div>
          <span className={LABEL}>Output (exit code {result.exitCode})</span>
          <pre className={`${BOX} bg-[#111111] text-[#F6F2EB] max-h-80 overflow-auto whitespace-pre-wrap`}>
            {result.stdout || (result.error ? '' : '(no output)')}
          </pre>
        </div>
      )}
      {result?.tracing && result.trace?.length > 0 && (
        <TraceView key={result.id} source={result.source} stdout={result.stdout} trace={result.trace} />
      )}
      {result?.tracing && result.trace?.length === 0 && !result.error && (
        <div>
          <span className={LABEL}>Output (exit code {result.exitCode})</span>
          <pre className={`${BOX} bg-[#111111] text-[#F6F2EB] max-h-80 overflow-auto whitespace-pre-wrap`}>
            {result.stdout || '(no execution steps recorded)'}
          </pre>
        </div>
      )}
      {result?.truncated && (
        <p className="font-tech text-xs font-bold uppercase">The run was cut off at the step or output limit.</p>
      )}
      {result?.error && (
        <pre className={`${BOX} bg-[#F6F2EB] text-[#991B1B] whitespace-pre-wrap`}>{result.error}</pre>
      )}
    </div>
  );
}
