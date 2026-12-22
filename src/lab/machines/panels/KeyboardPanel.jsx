import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KEYS, hex, pressSteps, typeKey } from '../models/keyboard.js';
import { Choice, LABEL, MachineSteps } from './bits.jsx';
import { useStageFrame } from './useStageFrame.js';

function Waiting({ shift, onFrame }) {
  const frame = useMemo(() => ({ active: [], down: shift ? ['shift'] : [], column: null, rows: [], screenText: '' }), [shift]);
  useStageFrame(onFrame, 'keyboard', frame);
  return <p className="text-sm">Press a key above, or tap one on the 3D keyboard.</p>;
}

export default function KeyboardPanel({ onFrame, still, pressRef }) {
  const [shift, setShift] = useState(false);
  // The press being shown: which key, whether Shift was held, and the text before it.
  const [press, setPress] = useState(null);

  const onKey = useCallback((id) => {
    if (id === 'shift') {
      setShift((s) => !s);
      return;
    }
    setPress((p) => ({ n: (p?.n || 0) + 1, id, shift, before: p ? typeKey(p.before, p.id, p.shift) : '' }));
  }, [shift]);

  useEffect(() => {
    pressRef.current = onKey;
    return () => { pressRef.current = null; };
  }, [pressRef, onKey]);

  const steps = useMemo(() => (press ? pressSteps(press.id, press.shift, press.before) : []), [press]);

  return (
    <div className="space-y-4">
      <div>
        <p className={LABEL}>Press a key</p>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {KEYS.map((k) => (
            <Choice key={k.id} active={k.modifier ? shift : undefined} onClick={() => onKey(k.id)} className="px-1">{k.label}</Choice>
          ))}
        </div>
        <p className="mt-2 text-xs">Shift stays held until you tap it again.</p>
      </div>
      {press ? (
        <MachineSteps steps={steps} runId={press.n} machine="keyboard" onFrame={onFrame} still={still} autoPlay delay={1900}>
          {(step) => (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-[2px] border-2 border-ink bg-paper-50 p-3 font-mono text-xs">
              <dt className="font-bold">Report</dt>
              <dd>{step.report ? step.report.map(hex).join(' ') : 'not ready yet'}</dd>
              <dt className="font-bold">Text</dt>
              <dd className="whitespace-pre-wrap break-all">{step.screenText || '(empty)'}</dd>
            </dl>
          )}
        </MachineSteps>
      ) : (
        <Waiting shift={shift} onFrame={onFrame} />
      )}
    </div>
  );
}
