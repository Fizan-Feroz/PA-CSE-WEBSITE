import React, { useCallback, useMemo, useState } from 'react';
import { Power } from 'lucide-react';
import { Button } from '../../../ui';
import { PC_PARTS, REMOVABLE, bootSteps, togglePart } from '../models/pc.js';
import { Choice, LABEL, MachineSteps } from './bits.jsx';
import { useStageFrame } from './useStageFrame.js';

const nameOf = (id) => PC_PARTS.find((p) => p.id === id).name;

function PartsOff({ fitted, onFrame }) {
  const frame = useMemo(() => ({ fitted, active: [], power: false, screen: [] }), [fitted]);
  useStageFrame(onFrame, 'pc', frame);
  return null;
}

export default function PcPanel({ onFrame, still }) {
  const [fitted, setFitted] = useState(REMOVABLE);
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const steps = useMemo(() => bootSteps(fitted), [fitted]);
  const sendFrame = useCallback((frame) => onFrame({ ...frame, fitted }), [onFrame, fitted]);

  function toggle(id) {
    const next = togglePart(fitted, id);
    setFitted(next.fitted);
    setError(next.error);
  }

  return (
    <div className="space-y-4">
      <div>
        <p className={LABEL}>{on ? 'Turn the PC off to change parts' : 'Tap a part to remove it or put it back'}</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {REMOVABLE.map((id) => {
            const inPlace = fitted.includes(id);
            return (
              <Choice key={id} active={inPlace} disabled={on} onClick={() => toggle(id)} className="text-left disabled:cursor-not-allowed disabled:opacity-60">
                {nameOf(id)} <span className="block text-xs font-semibold">{inPlace ? 'Fitted' : 'Removed'}</span>
              </Choice>
            );
          })}
        </div>
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
      </div>
      <Button variant={on ? 'neutral' : 'accent'} className="w-full" onClick={() => { setOn(!on); setError(''); }}>
        <Power className="h-4 w-4" /> {on ? 'Turn off' : 'Press power'}
      </Button>
      {on ? (
        <MachineSteps steps={steps} runId="boot" machine="pc" onFrame={sendFrame} still={still} autoPlay />
      ) : (
        <PartsOff fitted={fitted} onFrame={onFrame} />
      )}
    </div>
  );
}
