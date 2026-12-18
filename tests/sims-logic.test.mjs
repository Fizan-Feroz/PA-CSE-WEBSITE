import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildKmapGrid,
  evaluateCircuit,
  grayCode,
  outputsFromMinterms,
  simulateCounter,
  simulateFlipFlop,
  solveKmap
} from '../src/lab/sims/logic.js';

const last = (arr) => arr[arr.length - 1];

function assertCircuitMatchesTruthTable(circuit, varNames, outputs) {
  const numVars = varNames.length;
  for (let m = 0; m < outputs.length; m += 1) {
    if (outputs[m] === 'X') continue;
    const assignment = {};
    for (let i = 0; i < numVars; i += 1) {
      assignment[varNames[i]] = (m >> (numVars - 1 - i)) & 1;
    }
    const { output } = evaluateCircuit(circuit, assignment);
    assert.equal(
      output,
      outputs[m],
      `Circuit "${circuit.expression}" mismatch at minterm m${m}`
    );
  }
}

test('grayCode and K-map layouts follow textbook 2, 3, and 4 variable Gray ordering', () => {
  assert.deepEqual(grayCode(1), [0, 1]);
  assert.deepEqual(grayCode(2), [0, 1, 3, 2]);

  // 3-variable layout (Morris Mano Digital Design 5e, Fig. 3.3):
  // Row A=0: m0, m1, m3, m2; Row A=1: m4, m5, m7, m6
  const k3 = buildKmapGrid(3, [0, 1, 2, 3, 4, 5, 6, 7].map((x) => (x % 2 === 0 ? 0 : 1)));
  assert.deepEqual(k3.rowLabels, ['0', '1']);
  assert.deepEqual(k3.colLabels, ['00', '01', '11', '10']);
  assert.deepEqual(
    k3.grid.map((row) => row.map((c) => c.minterm)),
    [
      [0, 1, 3, 2],
      [4, 5, 7, 6]
    ]
  );

  // 4-variable layout (Morris Mano Digital Design 5e, Fig. 3.8)
  const k4 = buildKmapGrid(4, Array(16).fill(0));
  assert.deepEqual(k4.rowLabels, ['00', '01', '11', '10']);
  assert.deepEqual(k4.colLabels, ['00', '01', '11', '10']);
  assert.deepEqual(
    k4.grid.map((row) => row.map((c) => c.minterm)),
    [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [12, 13, 15, 14],
      [8, 9, 11, 10]
    ]
  );
});

test('solveKmap matches Morris Mano Example 3.8 for both minimal SOP and minimal POS', () => {
  // Morris Mano, Digital Design (5th ed.), Example 3.8:
  // F(A, B, C, D) = Sigma(0, 1, 2, 5, 8, 9, 10)
  // Minimal SOP = B'C' + B'D' + A'C'D
  // Minimal POS = (A' + B')(C' + D')(B' + D)
  const outputs = outputsFromMinterms(4, [0, 1, 2, 5, 8, 9, 10]);
  const snapshot = JSON.stringify(outputs);

  const sopSteps = solveKmap({ numVars: 4, outputs, form: 'sop' });
  assert.equal(JSON.stringify(outputs), snapshot, 'input outputs must not be mutated');
  assert.ok(sopSteps.every((s) => typeof s.note === 'string' && s.note.length > 0));

  const sopEnd = last(sopSteps);
  assert.equal(sopEnd.done, true);
  assert.deepEqual(
    sopEnd.sop.groups.map((g) => g.term).sort(),
    ["A'C'D", "B'C'", "B'D'"].sort()
  );
  assert.equal(sopEnd.sop.groups.reduce((s, g) => s + g.literalCount, 0), 7);
  assertCircuitMatchesTruthTable(sopEnd.sop.circuit, ['A', 'B', 'C', 'D'], outputs);

  const posSteps = solveKmap({ numVars: 4, outputs, form: 'pos' });
  const posEnd = last(posSteps);
  assert.equal(posEnd.done, true);
  assert.deepEqual(
    posEnd.pos.groups.map((g) => g.term).sort(),
    ["A' + B'", "B' + D", "C' + D'"].sort()
  );
  assert.equal(posEnd.pos.groups.reduce((s, g) => s + g.literalCount, 0), 6);
  assertCircuitMatchesTruthTable(posEnd.pos.circuit, ['A', 'B', 'C', 'D'], outputs);
});

test('solveKmap handles don\'t-cares (Morris Mano Example 3.9) and wrap-around corner grouping', () => {
  // Morris Mano, Digital Design (5th ed.), Example 3.9:
  // F(A, B, C, D) = Sigma(1, 3, 7, 11, 15) + d(0, 2, 5)
  // Minimal SOP: CD + A'B' (or CD + A'D) -> 2 terms, 4 literals
  // Minimal POS: D(A' + C) -> 8-cell even-minterm octet D plus 4-cell quad (A' + C) -> 2 terms, 3 literals
  const outputs = outputsFromMinterms(4, [1, 3, 7, 11, 15], [0, 2, 5]);
  const end = last(solveKmap({ numVars: 4, outputs, form: 'sop' }));

  assert.equal(end.sop.groups.length, 2);
  assert.equal(end.sop.groups.reduce((s, g) => s + g.literalCount, 0), 4);
  assert.ok(end.sop.groups.some((g) => g.term === 'CD'));
  assertCircuitMatchesTruthTable(end.sop.circuit, ['A', 'B', 'C', 'D'], outputs);

  assert.equal(end.pos.groups.length, 2);
  assert.deepEqual(
    end.pos.groups.map((g) => g.term).sort(),
    ["A' + C", 'D'].sort()
  );
  assert.equal(end.pos.expression, "(D)(A' + C)");
  assertCircuitMatchesTruthTable(end.pos.circuit, ['A', 'B', 'C', 'D'], outputs);

  // 4-corner wrap-around: Sigma(0, 2, 8, 10) -> single quad B'D' split into 4 corner segments
  const cornerOut = outputsFromMinterms(4, [0, 2, 8, 10]);
  const cornerEnd = last(solveKmap({ numVars: 4, outputs: cornerOut, form: 'sop' }));
  assert.equal(cornerEnd.sop.expression, "B'D'");
  assert.equal(cornerEnd.sop.groups[0].segments.length, 4);
  assertCircuitMatchesTruthTable(cornerEnd.sop.circuit, ['A', 'B', 'C', 'D'], cornerOut);
  assertCircuitMatchesTruthTable(cornerEnd.pos.circuit, ['A', 'B', 'C', 'D'], cornerOut);
});

test('solveKmap handles 3-var Full Adder Carry, cyclic maps without EPIs, 2-var XOR, and constants', () => {
  // Full Adder Cout(A, B, C) = Sigma(3, 5, 6, 7) -> BC + AC + AB; POS -> (B+C)(A+C)(A+B)
  const carry = outputsFromMinterms(3, [3, 5, 6, 7]);
  const carryEnd = last(solveKmap({ numVars: 3, outputs: carry, form: 'sop' }));
  assert.deepEqual(carryEnd.sop.groups.map((g) => g.term).sort(), ['AB', 'AC', 'BC']);
  assert.deepEqual(carryEnd.pos.groups.map((g) => g.term).sort(), ['A + B', 'A + C', 'B + C']);
  assertCircuitMatchesTruthTable(carryEnd.sop.circuit, ['A', 'B', 'C'], carry);
  assertCircuitMatchesTruthTable(carryEnd.pos.circuit, ['A', 'B', 'C'], carry);

  // Cyclic 3-variable function with ZERO essential prime implicants:
  // F(A, B, C) = Sigma(0, 1, 2, 5, 6, 7) -> Petrick resolves to 3 pairs (6 literals)
  const cyclic = outputsFromMinterms(3, [0, 1, 2, 5, 6, 7]);
  const cyclicSteps = solveKmap({ numVars: 3, outputs: cyclic, form: 'sop' });
  const cyclicEnd = last(cyclicSteps);
  assert.equal(cyclicEnd.sop.essentialIndices.length, 0);
  assert.equal(cyclicEnd.sop.groups.length, 3);
  assert.equal(cyclicEnd.sop.groups.reduce((s, g) => s + g.literalCount, 0), 6);
  assert.ok(cyclicSteps.some((s) => s.note.includes('Petrick')));
  assertCircuitMatchesTruthTable(cyclicEnd.sop.circuit, ['A', 'B', 'C'], cyclic);
  assertCircuitMatchesTruthTable(cyclicEnd.pos.circuit, ['A', 'B', 'C'], cyclic);

  // 2-var XOR: F(A, B) = Sigma(1, 2) -> A'B + AB' and (A + B)(A' + B')
  const xorOut = outputsFromMinterms(2, [1, 2]);
  const xorEnd = last(solveKmap({ numVars: 2, outputs: xorOut, form: 'sop' }));
  assert.deepEqual(xorEnd.sop.groups.map((g) => g.term).sort(), ["A'B", "AB'"].sort());
  assert.deepEqual(xorEnd.pos.groups.map((g) => g.term).sort(), ["A' + B'", 'A + B'].sort());
  assertCircuitMatchesTruthTable(xorEnd.sop.circuit, ['A', 'B'], xorOut);
  assertCircuitMatchesTruthTable(xorEnd.pos.circuit, ['A', 'B'], xorOut);

  // Constant 0 with don't-care and Constant 1 with don't-care
  const zeroDc = [0, 'X', 0, 0];
  const zeroEnd = last(solveKmap({ numVars: 2, outputs: zeroDc, form: 'sop' }));
  assert.equal(zeroEnd.sop.expression, '0');
  assert.equal(zeroEnd.pos.expression, '0');
  assertCircuitMatchesTruthTable(zeroEnd.sop.circuit, ['A', 'B'], zeroDc);
  assertCircuitMatchesTruthTable(zeroEnd.pos.circuit, ['A', 'B'], zeroDc);

  const oneDc = [1, 1, 'X', 1];
  const oneEnd = last(solveKmap({ numVars: 2, outputs: oneDc, form: 'sop' }));
  assert.equal(oneEnd.sop.expression, '1');
  assert.equal(oneEnd.pos.expression, '1');
  assertCircuitMatchesTruthTable(oneEnd.sop.circuit, ['A', 'B'], oneDc);
  assertCircuitMatchesTruthTable(oneEnd.pos.circuit, ['A', 'B'], oneDc);

  // Single-literal function F(A, B) = A' = Sigma(0, 1)
  const notA = outputsFromMinterms(2, [0, 1]);
  const notAEnd = last(solveKmap({ numVars: 2, outputs: notA, form: 'sop' }));
  assert.equal(notAEnd.sop.expression, "A'");
  assert.equal(notAEnd.pos.expression, "A'");
  assert.equal(notAEnd.sop.circuit.inverters.length, 1);
  assertCircuitMatchesTruthTable(notAEnd.sop.circuit, ['A', 'B'], notA);
  assertCircuitMatchesTruthTable(notAEnd.pos.circuit, ['A', 'B'], notA);
});

test('simulateFlipFlop computes exact SR, JK, D, and T clocked traces including SR invalid state', () => {
  // SR Flip-Flop: Set -> Hold -> Reset -> Invalid (1,1) -> Hold(remains X) -> Set(recovers 1)
  const srSeq = [
    { S: 1, R: 0 },
    { S: 0, R: 0 },
    { S: 0, R: 1 },
    { S: 1, R: 1 },
    { S: 0, R: 0 },
    { S: 1, R: 0 }
  ];
  const srSnapshot = JSON.stringify(srSeq);
  const srSteps = simulateFlipFlop('SR', srSeq, { initialQ: 0 });
  assert.equal(JSON.stringify(srSeq), srSnapshot, 'input sequence must not be mutated');
  assert.equal(srSteps.length, 7);
  assert.deepEqual(
    srSteps.map((s) => s.q),
    [0, 1, 1, 0, 'X', 'X', 1]
  );
  assert.equal(srSteps[4].invalid, true);
  assert.equal(srSteps[4].action, 'Invalid');
  assert.equal(srSteps[6].invalid, false);
  assert.equal(last(srSteps).done, true);

  // JK Flip-Flop starting at Q0=1: Hold(0,0) -> Toggle(1,1) -> Set(1,0) -> Toggle(1,1) -> Reset(0,1)
  const jkSteps = simulateFlipFlop(
    'JK',
    [
      { J: 0, K: 0 },
      { J: 1, K: 1 },
      { J: 1, K: 0 },
      { J: 1, K: 1 },
      { J: 0, K: 1 }
    ],
    { initialQ: 1 }
  );
  assert.deepEqual(
    jkSteps.map((s) => s.q),
    [1, 1, 0, 1, 0, 0]
  );
  assert.deepEqual(
    jkSteps.slice(1).map((s) => s.action),
    ['Hold', 'Toggle', 'Set', 'Toggle', 'Reset']
  );

  // D Flip-Flop: Q(t+1) = D
  const dSteps = simulateFlipFlop('D', [{ D: 1 }, { D: 1 }, { D: 0 }, { D: 1 }], { initialQ: 0 });
  assert.deepEqual(
    dSteps.map((s) => s.q),
    [0, 1, 1, 0, 1]
  );

  // T Flip-Flop: Toggle when T=1, Hold when T=0
  const tSteps = simulateFlipFlop('T', [{ T: 1 }, { T: 0 }, { T: 1 }, { T: 1 }], { initialQ: 0 });
  assert.deepEqual(
    tSteps.map((s) => s.q),
    [0, 1, 1, 0, 1]
  );
});

test('simulateCounter matches 3-bit synchronous Up, Down, Mod-6, and Gray textbook sequences', () => {
  // 3-bit Synchronous Up Counter (Morris Mano Fig. 6.12): J0=K0=1, J1=K1=Q0, J2=K2=Q1*Q0
  const upSteps = simulateCounter({ mode: 'up', initial: 0, cycles: 8 });
  assert.deepEqual(
    upSteps.map((s) => s.bits),
    ['000', '001', '010', '011', '100', '101', '110', '111', '000']
  );
  // At state 011 (decimal 3), next excitation must be J2=K2=1, J1=K1=1, J0=K0=1
  assert.deepEqual(upSteps[3].excitation, { j2: 1, k2: 1, j1: 1, k1: 1, j0: 1, k0: 1 });
  assert.equal(last(upSteps).done, true);

  // 3-bit Synchronous Down Counter
  const downSteps = simulateCounter({ mode: 'down', initial: 0, cycles: 8 });
  assert.deepEqual(
    downSteps.map((s) => s.decimal),
    [0, 7, 6, 5, 4, 3, 2, 1, 0]
  );

  // Mod-6 Synchronous Counter (0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 0) and self-correction from unused state 6
  const mod6Steps = simulateCounter({ mode: 'mod6', initial: 0, cycles: 6 });
  assert.deepEqual(
    mod6Steps.map((s) => s.decimal),
    [0, 1, 2, 3, 4, 5, 0]
  );
  const mod6Recover = simulateCounter({ mode: 'mod6', initial: 6, cycles: 2 });
  assert.deepEqual(
    mod6Recover.map((s) => s.decimal),
    [6, 7, 0]
  );

  // 3-bit Synchronous Gray Counter: 000 -> 001 -> 011 -> 010 -> 110 -> 111 -> 101 -> 100 -> 000
  const graySteps = simulateCounter({ mode: 'gray', initial: 0, cycles: 8 });
  assert.deepEqual(
    graySteps.map((s) => s.bits),
    ['000', '001', '011', '010', '110', '111', '101', '100', '000']
  );
});

test('all simulation and helper functions validate invalid inputs cleanly', () => {
  assert.throws(() => grayCode(3));
  assert.throws(() => outputsFromMinterms(1, [0]));
  assert.throws(() => outputsFromMinterms(2, [4]));
  assert.throws(() => outputsFromMinterms(2, [1], [1]));
  assert.throws(() => solveKmap({ numVars: 5, outputs: Array(32).fill(0) }));
  assert.throws(() => solveKmap({ numVars: 2, outputs: [0, 1, 0] }));
  assert.throws(() => solveKmap({ numVars: 2, outputs: [0, 1, 2, 0] }));
  assert.throws(() => solveKmap({ numVars: 2, outputs: [0, 1, 0, 1], varNames: ['A', 'A'] }));
  assert.throws(() => solveKmap({ numVars: 2, outputs: [0, 1, 0, 1], form: 'xor' }));

  assert.throws(() => simulateFlipFlop('RS', [{ S: 0, R: 0 }]));
  assert.throws(() => simulateFlipFlop('JK', []));
  assert.throws(() => simulateFlipFlop('JK', [{ J: 2, K: 0 }]));
  assert.throws(() => simulateFlipFlop('D', [{ D: 1 }], { initialQ: 2 }));

  assert.throws(() => simulateCounter({ mode: 'ring', initial: 0, cycles: 4 }));
  assert.throws(() => simulateCounter({ mode: 'up', initial: 8, cycles: 4 }));
  assert.throws(() => simulateCounter({ mode: 'up', initial: 0, cycles: 0 }));
  assert.throws(() => evaluateCircuit(null, { A: 0 }));
  assert.throws(() => evaluateCircuit({ inputs: ['A', 'B'] }, { A: 0, B: 2 }));
});
