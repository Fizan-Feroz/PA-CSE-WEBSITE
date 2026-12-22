import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Printer } from 'lucide-react';
import { Button } from '../../../ui';
import { FAULTS, MAX_TEXT, cleanText, printSteps } from '../models/printer.js';
import { INPUT, LABEL, MachineSteps } from './bits.jsx';

const PAGE_NOTE = { blank: 'Blank', loose: 'Loose powder', fused: 'Printed', black: 'All black', smudged: 'Smudged' };

export default function PrinterPanel({ onFrame, still }) {
  const [text, setText] = useState('PACE CSE');
  const [fault, setFault] = useState('none');
  const [job, setJob] = useState({ n: 0, text: 'PACE CSE', fault: 'none' });
  const steps = useMemo(() => printSteps(job.text, job.fault), [job]);

  return (
    <div className="space-y-4">
      <label className={LABEL}>
        Word to print (up to {MAX_TEXT} characters)
        <input className={INPUT} value={text} maxLength={MAX_TEXT} onChange={(e) => setText(cleanText(e.target.value))} />
      </label>
      <label className={LABEL}>
        Break something
        <select className={INPUT} value={fault} onChange={(e) => setFault(e.target.value)}>
          {FAULTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </label>
      <Button variant="accent" className="w-full" onClick={() => setJob((j) => ({ n: j.n + 1, text, fault }))}>
        <Printer className="h-4 w-4" /> Print
      </Button>
      <MachineSteps steps={steps} runId={job.n} machine="printer" onFrame={onFrame} still={still} autoPlay={job.n > 0}>
        {(step) => (
          <figure className="flex items-center gap-3">
            <div
              className={clsx(
                'flex h-16 w-40 items-center justify-center border-2 border-ink font-tech text-xl font-bold',
                step.page === 'black' ? 'bg-ink' : 'bg-white',
                step.page === 'loose' && 'text-ink/65',
                step.page === 'smudged' && 'blur-[1.5px]'
              )}
            >
              {['loose', 'fused', 'smudged'].includes(step.page) ? step.print : ''}
            </div>
            <figcaption className="font-tech text-sm font-bold">Page: {PAGE_NOTE[step.page]}</figcaption>
          </figure>
        )}
      </MachineSteps>
    </div>
  );
}
