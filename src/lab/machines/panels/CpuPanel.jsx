import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import { PROGRAMS, cleanInputs, runProgram } from '../models/cpu.js';
import { Choice, INPUT, LABEL, MachineSteps } from './bits.jsx';

const REGS = [['pc', 'PC'], ['mar', 'MAR'], ['mdr', 'MDR'], ['ir', 'IR'], ['acc', 'ACC']];

function Machine({ step }) {
  return (
    <div className="space-y-2 font-mono text-xs">
      <dl className="grid grid-cols-5 gap-1">
        {REGS.map(([id, label]) => (
          <div key={id} className={clsx('rounded-[2px] border-2 border-ink p-1 text-center', step.active.includes(id) ? 'bg-saffron' : 'bg-paper-50')}>
            <dt className="font-bold">{label}</dt>
            <dd className="break-words">{step.regs[id] === null || step.regs[id] === '' ? '-' : step.regs[id]}</dd>
          </div>
        ))}
      </dl>
      <ol className="grid grid-cols-4 gap-1" aria-label="Memory cells">
        {step.mem.map((value, i) => (
          <li key={i} className={clsx('rounded-[2px] border border-ink px-1 py-0.5', step.cell === i ? 'bg-saffron' : 'bg-paper-50')}>
            <span className="text-ink/70">{i}:</span> <span className="font-bold">{value}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function CpuPanel({ onFrame, still }) {
  const [programId, setProgramId] = useState('add');
  const [a, setA] = useState('7');
  const [b, setB] = useState('5');
  const clean = cleanInputs(programId, a, b);
  const steps = useMemo(() => runProgram(programId, a, b), [programId, a, b]);

  function choose(id) {
    setProgramId(id);
    setB(String(cleanInputs(id, a, b).b));
  }

  return (
    <div className="space-y-4">
      <div>
        <p className={LABEL}>Program</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PROGRAMS.map((p) => <Choice key={p.id} active={p.id === programId} onClick={() => choose(p.id)}>{p.label}</Choice>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          A (0 to 99)
          <input className={INPUT} type="number" inputMode="numeric" min={0} max={99} value={a} onChange={(e) => setA(e.target.value)} onBlur={() => setA(String(clean.a))} />
        </label>
        <label className={LABEL}>
          B ({clean.program.minB} to {clean.program.maxB})
          <input className={INPUT} type="number" inputMode="numeric" min={clean.program.minB} max={clean.program.maxB} value={b} onChange={(e) => setB(e.target.value)} onBlur={() => setB(String(clean.b))} />
        </label>
      </div>
      <MachineSteps steps={steps} runId={`${programId}-${clean.a}-${clean.b}`} machine="cpu" onFrame={onFrame} still={still}>
        {(step) => <Machine step={step} />}
      </MachineSteps>
    </div>
  );
}
