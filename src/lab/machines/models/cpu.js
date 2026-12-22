// A tiny one-register computer, stepped through fetch, decode and execute.
// Memory has 16 cells holding instructions or numbers, as in a von Neumann machine.

export const CPU_PARTS = [
  { id: 'pc', name: 'Program counter (PC)', text: 'Holds the address of the next instruction.' },
  { id: 'mar', name: 'Address register (MAR)', text: 'Holds the memory address being read or written. It drives the address bus.' },
  { id: 'mdr', name: 'Data register (MDR)', text: 'Holds the value that has just come from memory, or is about to go there.' },
  { id: 'ir', name: 'Instruction register (IR)', text: 'Holds the instruction being carried out.' },
  { id: 'cu', name: 'Control unit', text: 'Works out what the instruction means and tells the other parts what to do.' },
  { id: 'alu', name: 'ALU', text: 'Arithmetic and logic unit. It adds, subtracts and compares.' },
  { id: 'acc', name: 'Accumulator (ACC)', text: 'Holds the number being worked on and the result.' },
  { id: 'abus', name: 'Address bus', text: 'Carries an address from the CPU to memory.' },
  { id: 'dbus', name: 'Data bus', text: 'Carries instructions and numbers both ways between memory and the CPU.' },
  { id: 'ram', name: 'Memory (RAM)', text: 'Numbered cells holding both the program and its data.' }
];

const fill = (code, data) => {
  const mem = Array(16).fill(0);
  code.forEach((c, i) => { mem[i] = c; });
  Object.entries(data).forEach(([k, v]) => { mem[k] = v; });
  return mem;
};

export const PROGRAMS = [
  { id: 'add', label: 'A + B', maxB: 99, minB: 0, memory: (a, b) => fill(['LOAD 13', 'ADD 14', 'STORE 15', 'HALT'], { 13: a, 14: b }) },
  { id: 'sub', label: 'A − B', maxB: 99, minB: 0, memory: (a, b) => fill(['LOAD 13', 'SUB 14', 'STORE 15', 'HALT'], { 13: a, 14: b }) },
  {
    id: 'mul',
    label: 'A × B (a loop)',
    minB: 1,
    maxB: 4,
    memory: (a, b) => fill(
      ['LOAD 15', 'ADD 13', 'STORE 15', 'LOAD 14', 'SUB 12', 'STORE 14', 'JNZ 0', 'HALT'],
      { 12: 1, 13: a, 14: b }
    )
  }
];

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.trunc(Number(v)) || 0));

export function cleanInputs(programId, a, b) {
  const program = PROGRAMS.find((p) => p.id === programId) || PROGRAMS[0];
  return { program, a: clampInt(a, 0, 99), b: clampInt(b, program.minB, program.maxB) };
}

export function runProgram(programId, rawA, rawB) {
  const { program, a, b } = cleanInputs(programId, rawA, rawB);
  const mem = program.memory(a, b);
  const r = { pc: 0, mar: null, mdr: null, ir: '', acc: 0 };
  const steps = [];
  const snap = (phase, title, text, active, extra = {}) =>
    steps.push({ phase, title, text, active, regs: { ...r }, mem: [...mem], cell: null, flow: null, outcome: '', ...extra });

  snap('Ready', 'Program loaded', 'The program and its numbers are already in memory. The PC points at cell 0.', ['pc', 'ram'], { cell: 0 });

  for (let count = 0; count < 200; count += 1) {
    const at = r.pc;
    r.mar = at;
    snap('Fetch', 'Send the address', `The PC says the next instruction is in cell ${at}. That address goes out on the address bus.`, ['pc', 'mar', 'abus'], { cell: at, flow: { bus: 'abus', dir: 1, value: at } });
    r.mdr = mem[at];
    r.ir = String(mem[at]);
    r.pc = at + 1;
    snap('Fetch', 'Bring the instruction back', `Cell ${at} holds "${r.ir}". It comes back on the data bus into the IR, and the PC moves on to ${r.pc}.`, ['ram', 'dbus', 'mdr', 'ir', 'pc'], { cell: at, flow: { bus: 'dbus', dir: -1, value: r.ir } });

    const [op, argText] = r.ir.split(' ');
    const arg = Number(argText);
    const meaning = {
      LOAD: `copy cell ${arg} into the accumulator`,
      ADD: `add cell ${arg} to the accumulator`,
      SUB: `subtract cell ${arg} from the accumulator`,
      STORE: `copy the accumulator into cell ${arg}`,
      JNZ: `go back to cell ${arg} if the accumulator is not zero`,
      HALT: 'stop'
    }[op];
    snap('Decode', `Work out "${r.ir}"`, `The control unit reads it as: ${meaning}.`, ['ir', 'cu']);

    if (op === 'HALT') {
      snap('Done', 'Program finished', `The answer, ${mem[15]}, is in cell 15.`, ['cu', 'ram'], { cell: 15, outcome: 'ok' });
      break;
    }
    if (op === 'JNZ') {
      const jump = r.acc !== 0;
      if (jump) r.pc = arg;
      snap('Execute', jump ? `Jump back to ${arg}` : 'Carry on', jump ? `The accumulator is ${r.acc}, not zero, so the PC is set to ${arg}. This makes the loop.` : 'The accumulator is 0, so the PC is left alone and the loop ends.', ['acc', 'cu', 'pc']);
      continue;
    }
    r.mar = arg;
    if (op === 'STORE') {
      r.mdr = r.acc;
      mem[arg] = r.acc;
      snap('Execute', `Write ${r.acc} to cell ${arg}`, `Address ${arg} goes out on the address bus and ${r.acc} goes out on the data bus. Memory saves it.`, ['acc', 'mar', 'mdr', 'dbus', 'ram'], { cell: arg, flow: { bus: 'dbus', dir: 1, value: r.acc } });
      continue;
    }
    r.mdr = mem[arg];
    snap('Execute', `Read cell ${arg}`, `The number ${r.mdr} comes from cell ${arg} on the data bus.`, ['mar', 'ram', 'dbus', 'mdr'], { cell: arg, flow: { bus: 'dbus', dir: -1, value: r.mdr } });
    const before = r.acc;
    if (op === 'LOAD') {
      r.acc = r.mdr;
      snap('Execute', `Accumulator = ${r.acc}`, 'The number is copied into the accumulator.', ['mdr', 'acc']);
    } else {
      r.acc = op === 'ADD' ? before + r.mdr : before - r.mdr;
      snap('Execute', `ALU: ${before} ${op === 'ADD' ? '+' : '−'} ${r.mdr} = ${r.acc}`, 'The ALU does the sum and puts the result back in the accumulator.', ['mdr', 'alu', 'acc']);
    }
  }
  return steps;
}
