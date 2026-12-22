import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsv,
  detectHeaderRow,
  tableFromRows,
  guessUsnColumn,
  readMark,
  levelFor,
  normalizeSetup,
  computeAttainment,
  computePoAttainment,
  coFinals,
  indirectFromSurvey,
  validateSetup,
  validateMarks,
  validateIndirect,
  columnMappings,
  applyColumnMappings,
  guessColumnMapping,
  resultsCsvRows,
  setupStorageKey,
  ALL_COS
} from '../shared/attainment.js';
import { toCsv } from '../shared/nba.js';

const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 1e-9, `${msg}: ${actual} != ${expected}`);

test('parseCsv: BOM, quotes, commas and newlines in quotes, CRLF', () => {
  const text = '\uFEFFUSN,Name,"Q1 (10)"\r\n4PA22CS001,"Rao, A",8\r\n4PA22CS002,"Line\r\nbreak ""x""",AB\r\n';
  assert.deepEqual(parseCsv(text), [
    ['USN', 'Name', 'Q1 (10)'],
    ['4PA22CS001', 'Rao, A', '8'],
    ['4PA22CS002', 'Line\r\nbreak "x"', 'AB']
  ]);
  assert.deepEqual(parseCsv('a,b\nc,'), [['a', 'b'], ['c', '']]);
  assert.deepEqual(parseCsv('a\rb'), [['a'], ['b']]);
  assert.deepEqual(parseCsv(''), []);
  assert.deepEqual(parseCsv(',,\n'), [['', '', '']]);
});

test('header detection skips ERP title rows; duplicate and empty headers get names', () => {
  const rows = parseCsv('P.A. College of Engineering,,,\nIA Marks Report,,,\n\nSl No,USN,Q1,Q1,\n1,4PA22CS001,5,6,x\n,,,,\n2,4PA22CS002,7,8,\n');
  assert.equal(detectHeaderRow(rows), 3);
  const table = tableFromRows(rows);
  assert.deepEqual(table.headers, ['Sl No', 'USN', 'Q1', 'Q1 (2)', 'Column 5']);
  assert.equal(table.records.length, 2);
  assert.equal(table.records[1]['Q1 (2)'], '8');
  assert.equal(guessUsnColumn(table.headers), 'USN');
  assert.equal(guessUsnColumn(['Name', 'Register No', 'M']), 'Register No');
  assert.equal(detectHeaderRow([['x'], ['a', 'b', 'c'], ['1']]), 1);
});

test('readMark: absent codes, numbers, invalid text', () => {
  for (const v of ['', ' ', 'AB', 'ab', 'A', '-', 'Absent', undefined]) assert.equal(readMark(v).kind, 'absent', String(v));
  assert.deepEqual(readMark(' 7.5 '), { kind: 'mark', value: 7.5 });
  assert.deepEqual(readMark('0'), { kind: 'mark', value: 0 });
  assert.equal(readMark('MP').kind, 'invalid');
});

test('levels at the threshold edges', () => {
  assert.equal(levelFor(100), 3);
  assert.equal(levelFor(70), 3);
  assert.equal(levelFor(69.99), 2);
  assert.equal(levelFor(60), 2);
  assert.equal(levelFor(59.999), 1);
  assert.equal(levelFor(50), 1);
  assert.equal(levelFor(49.9), 0);
  assert.equal(levelFor(0), 0);
  assert.equal(levelFor(null), null);
  // 7 of 10 is exactly 70 even after float division
  assert.equal(levelFor((7 * 100) / 10), 3);
  // Custom levels in any order
  assert.equal(levelFor(80, [{ level: 1, minPercent: 40 }, { level: 3, minPercent: 80 }, { level: 2, minPercent: 60 }]), 3);
});

// Worked example, computed by hand.
// Items: IA1 Q1 -> CO1 /10, IA1 Q2 -> CO2 /10, IA2 Q3 -> CO1 /10, SEE total -> all COs /100.
// Target 60%, levels 70/60/50, CIE:SEE 50:50, direct:indirect 80:20.
//
//        Q1  Q2  Q3  SEE
//   S1    8   5   7   70
//   S2   AB  AB   6   55
//   S3    5   7  AB   AB
//   S4    6   6   4   60
//   S5   AB   9  AB   40
//   (a totals row with no USN is skipped)
//
// CO1 CIE: S1 (8+7)/20 = 75% yes; S2 IA1 absent, 6/10 = 60% yes (edge); S3 IA2 absent, 5/10 = 50% no;
//          S4 10/20 = 50% no; S5 absent in both -> excluded. 2 of 4 = 50% -> level 1.
// CO2 CIE: S1 5/10 no; S2 absent; S3 7 yes; S4 6 yes (edge); S5 9 yes. 3 of 4 = 75% -> level 3.
// SEE (both COs): S1 70 yes; S2 55 no; S3 absent; S4 60 yes; S5 40 no. 2 of 4 = 50% -> level 1.
// Direct: CO1 = 0.5*1 + 0.5*1 = 1.00; CO2 = 0.5*3 + 0.5*1 = 2.00.
// Indirect: CO1 survey 2.5; CO2 none.
// Final: CO1 = 0.8*1 + 0.2*2.5 = 1.30; CO2 = 2.00 (direct only).
// PO map: CO1 PO1=3 PO2=1; CO2 PO1=2 PSO1=3.
// PO1 = (3*1.3 + 2*2)/(3+2) = 7.9/5 = 1.58; PO2 = 1.3; PSO1 = 2.00; PO3 unmapped -> null.
const setup = {
  courseCode: 'bcs701',
  courseTitle: 'Internet of Things',
  section: 'cs-a',
  batch: '2023',
  kind: 'theory',
  cos: [{ id: 'CO1', text: 'Explain IoT' }, { id: 'CO2', text: '' }],
  assessments: [
    { id: 'ia1', name: 'IA 1', type: 'CIE', items: [{ column: 'Q1', co: 'CO1', maxMarks: 10 }, { column: 'Q2', co: 'CO2', maxMarks: 10 }] },
    { id: 'ia2', name: 'IA 2', type: 'CIE', items: [{ column: 'Q3', co: 'CO1', maxMarks: 10 }] },
    { id: 'see', name: 'SEE', type: 'SEE', items: [{ column: 'SEE', co: ALL_COS, maxMarks: 100 }] }
  ],
  poMap: { CO1: { PO1: 3, PO2: 1 }, CO2: { PO1: 2, PSO1: 3 } }
};
const csv = [
  'USN,Q1,Q2,Q3,SEE',
  '4PA23CS001,8,5,7,70',
  '4PA23CS002,AB,AB,6,55',
  '4PA23CS003,5,7,AB,AB',
  '4PA23CS004,6,6,4,60',
  '4PA23CS005,AB,9,-,40',
  ',24,27,17,225'
].join('\n');
const table = tableFromRows(parseCsv(csv));

test('worked example: CO attainment with absent handling and weighting', () => {
  const r = computeAttainment(setup, table.records, { usnColumn: 'USN', indirect: { CO1: 2.5 } });
  assert.equal(r.students, 5);
  assert.equal(r.skippedRows, 1);
  const [co1, co2] = r.cos;
  assert.deepEqual(co1.cie, { counted: 4, absent: 1, above: 2, percent: 50, level: 1 });
  assert.deepEqual(co2.cie, { counted: 4, absent: 1, above: 3, percent: 75, level: 3 });
  assert.deepEqual(co1.see, { counted: 4, absent: 1, above: 2, percent: 50, level: 1 });
  assert.deepEqual(co2.see, co1.see);
  close(co1.direct, 1, 'CO1 direct');
  close(co2.direct, 2, 'CO2 direct');
  assert.equal(co1.indirect, 2.5);
  close(co1.final, 1.3, 'CO1 final');
  assert.equal(co1.basis, 'direct+indirect');
  close(co2.final, 2, 'CO2 final');
  assert.equal(co2.basis, 'direct');
  assert.ok(co2.notes.some((n) => /direct only/.test(n)));
  assert.deepEqual(r.notes, []);

  const po = computePoAttainment(coFinals(r), setup.poMap, ['PO1', 'PO2', 'PO3', 'PSO1']);
  close(po[0].value, 1.58, 'PO1');
  assert.deepEqual(po[0].cos, ['CO1', 'CO2']);
  close(po[1].value, 1.3, 'PO2');
  assert.equal(po[2].value, null);
  close(po[3].value, 2, 'PSO1');
});

test('no survey at all: final is direct and the result says so', () => {
  const r = computeAttainment(setup, table.records, { usnColumn: 'USN' });
  close(r.cos[0].final, 1, 'CO1');
  assert.equal(r.cos[0].indirect, null);
  assert.match(r.notes[0], /direct attainment only/);
});

test('a CO item absent next to a marked item counts as 0; all absent excludes the student', () => {
  const s = {
    cos: [{ id: 'CO1' }],
    targetPercent: 40,
    assessments: [{ id: 'a', name: 'IA', type: 'CIE', items: [{ column: 'a', co: 'CO1', maxMarks: 10 }, { column: 'b', co: 'CO1', maxMarks: 10 }] }]
  };
  // S1: 8 + AB = 8/20 = 40% (meets 40). S2: 7 + AB... 7/20 = 35% no. S3: AB + AB excluded.
  const rows = [{ u: '1', a: '8', b: 'AB' }, { u: '2', a: 'A', b: '7' }, { u: '3', a: '', b: '-' }];
  const r = computeAttainment(s, rows, { usnColumn: 'u' });
  assert.deepEqual(r.cos[0].cie, { counted: 2, absent: 1, above: 1, percent: 50, level: 1 });
  assert.equal(r.cos[0].see, null);
  close(r.cos[0].direct, 1, 'CIE only');
  assert.ok(r.cos[0].notes.some((n) => /CIE only/.test(n)));
});

test('custom weights and levels', () => {
  const s = { ...setup, cieWeight: 60, seeWeight: 40, directWeight: 90, indirectWeight: 10 };
  const r = computeAttainment(s, table.records, { usnColumn: 'USN', indirect: { CO2: 3 } });
  // CO2: direct = 0.6*3 + 0.4*1 = 2.2; final = 0.9*2.2 + 0.1*3 = 2.28
  close(r.cos[1].direct, 2.2, 'direct');
  close(r.cos[1].final, 2.28, 'final');
  // Target 50: CO1 CIE S1 75, S2 60, S3 50, S4 50 -> 4 of 4 = 100% -> level 3
  const r2 = computeAttainment({ ...setup, targetPercent: 50 }, table.records, { usnColumn: 'USN' });
  assert.equal(r2.cos[0].cie.percent, 100);
  assert.equal(r2.cos[0].cie.level, 3);
});

test('a CO with no mapped columns has no attainment', () => {
  const r = computeAttainment({ ...setup, cos: [...setup.cos, { id: 'CO3' }], assessments: setup.assessments.slice(0, 2) }, table.records, { usnColumn: 'USN' });
  assert.equal(r.cos[2].final, null);
  assert.equal(r.cos[2].basis, 'none');
});

test('PO attainment skips unmapped POs and COs without a final', () => {
  const po = computePoAttainment({ CO1: 2, CO2: null }, { CO1: { PO1: 2 }, CO2: { PO1: 3, PO4: 1 } });
  assert.deepEqual(po.map((p) => p.id), ['PO1', 'PO4']);
  close(po[0].value, 2, 'PO1 ignores CO2 (no final)');
  assert.equal(po[1].value, null);
});

test('survey results to indirect values', () => {
  assert.deepEqual(
    indirectFromSurvey({ cos: [{ id: 'co1', average: 2.4, count: 30 }, { id: 'CO2', average: 2, count: 0 }, { id: 'X', average: 1 }] }),
    { CO1: 2.4 }
  );
  assert.deepEqual(validateIndirect({ CO1: 2.4, CO2: '' }, ['CO1', 'CO2']), []);
  assert.equal(validateIndirect({ CO1: 4 }, ['CO1']).length, 1);
  assert.equal(validateIndirect({ CO9: 2 }, ['CO1']).length, 1);
});

test('validation explains setup problems', () => {
  assert.deepEqual(validateSetup(setup).filter((p) => p.level === 'error'), []);
  const bad = {
    ...setup,
    courseCode: '',
    levels: [{ level: 3, minPercent: 50 }, { level: 2, minPercent: 60 }],
    assessments: [{ id: 'x', name: 'IA', type: 'CIE', items: [{ column: 'Q1', co: 'CO7', maxMarks: 0 }, { column: 'Q1', co: 'CO1', maxMarks: 5 }] }]
  };
  const messages = validateSetup(bad).filter((p) => p.level === 'error').map((p) => p.message).join('\n');
  assert.match(messages, /course code/);
  assert.match(messages, /CO7, which is not in the CO list/);
  assert.match(messages, /max marks above 0/);
  assert.match(messages, /mapped more than once/);
  assert.match(messages, /Level 2 threshold should be below level 3/);
  const warns = validateSetup({ ...setup, poMap: {} }).filter((p) => p.level === 'warning');
  assert.ok(warns.some((w) => /CO1 is not mapped to any PO/.test(w.message)));
});

test('validation explains marks problems', () => {
  const t = tableFromRows(parseCsv('USN,Q1,Q2,Q3\n4PA23CS001,11,x,-3\n4PA23CS001,5,5,5\n,1,1,1\n'));
  const msgs = validateMarks(setup, t, { usnColumn: 'USN' });
  const text = msgs.map((p) => `${p.level}: ${p.message}`).join('\n');
  assert.match(text, /error: Mapped columns missing from this file: "SEE"/);
  assert.match(text, /error: Marks above max marks.*4PA23CS001 "Q1" = 11 \(max 10\)/);
  assert.match(text, /error: Negative marks/);
  assert.match(text, /error: Marks that are not numbers.*"x"/);
  assert.match(text, /warning: USNs listed more than once.*4PA23CS001/);
  assert.match(text, /warning: 1 row with no USN/);
  assert.match(validateMarks(setup, t, { usnColumn: 'Roll' })[0].message, /"Roll" is not in this file/);
  assert.deepEqual(validateMarks(setup, table, { usnColumn: 'USN' }).filter((p) => p.level === 'error'), []);
});

test('normalizeSetup fills defaults and drops junk; storage key', () => {
  const s = normalizeSetup({ kind: 'lab', cos: [{ id: 'co1' }, { id: 'co1' }, { id: 'bad' }], poMap: { CO1: { PO1: 5, PO2: '2', PO3: 0 } }, marks: [1, 2] });
  assert.equal(s.kind, 'lab');
  assert.deepEqual(s.cos, [{ id: 'CO1', text: '' }]);
  assert.equal(s.assessments[2].type, 'SEE');
  assert.equal(s.targetPercent, 60);
  assert.deepEqual([s.cieWeight, s.seeWeight, s.directWeight, s.indirectWeight], [50, 50, 80, 20]);
  assert.deepEqual(s.poMap, { CO1: { PO2: 2 } });
  assert.equal(s.outcomes.length, 15);
  assert.equal('marks' in s, false);
  assert.equal(setupStorageKey(normalizeSetup(setup)), 'pace-cse-attainment-setup:BCS701:CS-A:theory');
});

test('column mapping helpers round-trip and guess from header text', () => {
  const s = normalizeSetup(setup);
  const m = columnMappings(s);
  assert.deepEqual(m.Q3, { assessmentId: 'ia2', co: 'CO1', maxMarks: 10 });
  const moved = applyColumnMappings(s, { ...m, Q3: { assessmentId: 'ia1', co: 'CO2', maxMarks: 5 }, Q9: { assessmentId: '', co: 'CO1', maxMarks: 1 } }, ['USN', 'Q1', 'Q2', 'Q3', 'SEE']);
  assert.deepEqual(moved.assessments[0].items.map((i) => i.column), ['Q1', 'Q2', 'Q3']);
  assert.equal(moved.assessments[1].items.length, 0);
  const d = normalizeSetup({ kind: 'theory' });
  assert.deepEqual(guessColumnMapping('IA2 Q1 CO3 (10)', d), { assessmentId: 'ia2', co: 'CO3', maxMarks: 10 });
  assert.deepEqual(guessColumnMapping('SEE/100', d), { assessmentId: 'see', co: '', maxMarks: 100 });
  assert.equal(guessColumnMapping('Assignment CO-1', d).assessmentId, 'aat');
  assert.deepEqual(guessColumnMapping('Name', d), { assessmentId: '', co: '', maxMarks: '' });
});

test('results CSV holds aggregates only', () => {
  const r = computeAttainment(setup, table.records, { usnColumn: 'USN', indirect: { CO1: 2.5 } });
  const po = computePoAttainment(coFinals(r), setup.poMap, normalizeSetup(setup).outcomes);
  const out = toCsv(resultsCsvRows(setup, r, po));
  assert.match(out, /CO1,4,1,50\.00,1,4,1,50\.00,1,1\.00,2\.50,1\.30,direct\+indirect/);
  assert.match(out, /Attainment,1\.58,1\.30,,/);
  assert.match(out, /CO2,4,1,75\.00,3,4,1,50\.00,1,2\.00,,2\.00,direct/);
  assert.doesNotMatch(out, /4PA23CS/);
});
