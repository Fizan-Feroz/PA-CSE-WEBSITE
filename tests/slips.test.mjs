import test from 'node:test';
import assert from 'node:assert/strict';
import { slipsCsv } from '../src/slips/slipsCsv.js';

const HEADER = 'usn,name,temporaryPassword';

test('header only when the slip list is empty', () => {
  assert.equal(slipsCsv([]), HEADER);
});

test('tolerates a missing or non-array argument', () => {
  assert.equal(slipsCsv(), HEADER);
  assert.equal(slipsCsv(null), HEADER);
  assert.equal(slipsCsv({ usn: 'x' }), HEADER);
});

test('one plain slip renders as a single row', () => {
  const csv = slipsCsv([{ usn: '1PA21CS001', name: 'Asha Rao', temporaryPassword: 'Pace@1234' }]);
  assert.equal(csv, `${HEADER}\r\n1PA21CS001,Asha Rao,Pace@1234`);
});

test('rows are joined with CRLF and there is no trailing CRLF', () => {
  const csv = slipsCsv([
    { usn: '1PA21CS001', name: 'Asha Rao', temporaryPassword: 'aaa111' },
    { usn: '1PA21CS002', name: 'Bilal Khan', temporaryPassword: 'bbb222' }
  ]);
  assert.equal(
    csv,
    `${HEADER}\r\n1PA21CS001,Asha Rao,aaa111\r\n1PA21CS002,Bilal Khan,bbb222`
  );
  assert.ok(csv.endsWith('bbb222'));
  assert.equal(csv.split('\r\n').length, 3);
});

test('cells containing a comma are quoted', () => {
  const csv = slipsCsv([{ usn: '1PA21CS003', name: 'Rao, Asha', temporaryPassword: 'p,w' }]);
  assert.equal(csv, `${HEADER}\r\n1PA21CS003,"Rao, Asha","p,w"`);
});

test('cells containing a double quote are quoted and quotes are doubled', () => {
  const csv = slipsCsv([{ usn: '1PA21CS004', name: 'A"B', temporaryPassword: 'q"q' }]);
  assert.equal(csv, `${HEADER}\r\n1PA21CS004,"A""B","q""q"`);
});

test('cells containing a newline are quoted and keep the newline', () => {
  const csv = slipsCsv([{ usn: '1PA21CS005', name: 'Line\nBreak', temporaryPassword: 'z\r1' }]);
  assert.equal(csv, `${HEADER}\r\n1PA21CS005,"Line\nBreak","z\r1"`);
});

test('formula-leading cells get a leading single quote', () => {
  const csv = slipsCsv([
    { usn: '=1+1', name: '+plus', temporaryPassword: '-minus' },
    { usn: '@at', name: '\ttab', temporaryPassword: '\rcr' }
  ]);
  assert.equal(
    csv,
    `${HEADER}\r\n'=1+1,'+plus,'-minus\r\n'@at,'\ttab,"'\rcr"`
  );
});

test('formula guard runs before quoting so quotes stay correct', () => {
  const csv = slipsCsv([{ usn: '=A,1', name: 'plain', temporaryPassword: 'x' }]);
  assert.equal(csv, `${HEADER}\r\n"'=A,1",plain,x`);
});

test('missing or null fields become empty cells', () => {
  const csv = slipsCsv([
    { usn: '1PA21CS006' },
    { name: 'No Usn', temporaryPassword: null },
    null
  ]);
  assert.equal(csv, `${HEADER}\r\n1PA21CS006,,\r\n,No Usn,\r\n,,`);
});

test('numeric values are stringified', () => {
  const csv = slipsCsv([{ usn: 123, name: 'Num', temporaryPassword: 456789 }]);
  assert.equal(csv, `${HEADER}\r\n123,Num,456789`);
});

test('header line is always first and never quoted', () => {
  const csv = slipsCsv([{ usn: '1PA21CS007', name: 'Cara', temporaryPassword: 'k' }]);
  assert.equal(csv.slice(0, HEADER.length), HEADER);
  assert.equal(csv.charAt(HEADER.length), '\r');
});
