import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  attributeClosure,
  candidateKeys,
  minimalCover,
  checkNormalForm,
  decomposeBCNF,
  decompose3NF,
  projectedFds,
  bplusRun,
  conflictSerializability
} from '../src/lab/sims/dbms.js';

const last = (arr) => arr[arr.length - 1];
const strs = (rels) => rels.map((r) => r.join('')).sort();

// Silberschatz, Database System Concepts: R=(A,B,C,G,H,I), F={A->B, A->C, CG->H, CG->I, B->H}
const SIL_ATTRS = 'ABCGHI';
const SIL_FDS = ['A->B', 'A->C', 'CG->H', 'CG->I', 'B->H'];

test('closure: (AG)+ = ABCGHI and purity', () => {
  const fds = [...SIL_FDS];
  const steps = attributeClosure(SIL_ATTRS, fds, 'AG');
  assert.deepEqual(fds, SIL_FDS, 'input must not be mutated');
  assert.deepEqual(last(steps).closure, ['A', 'B', 'C', 'G', 'H', 'I']);
  assert.equal(last(steps).done, true);
  assert.equal(steps[0].done, false);
  assert.match(last(steps).note, /superkey/);
});

test('closure: A+ = ABCH (textbook, A does not reach G or I)', () => {
  assert.deepEqual(last(attributeClosure(SIL_ATTRS, SIL_FDS, 'A')).closure, ['A', 'B', 'C', 'H']);
});

test('candidate keys: Silberschatz example has the single key AG', () => {
  const r = candidateKeys(SIL_ATTRS, SIL_FDS);
  assert.deepEqual(r.candidateKeys, [['A', 'G']]);
  assert.deepEqual(r.prime, ['A', 'G']);
  assert.deepEqual(r.nonPrime, ['B', 'C', 'H', 'I']);
});

test('candidate keys: R(A,B,C), AB->C, C->B has keys AB and AC (classic 3NF-not-BCNF)', () => {
  const r = candidateKeys('ABC', ['AB->C', 'C->B']);
  assert.deepEqual(strs(r.candidateKeys), ['AB', 'AC']);
});

test('minimal cover: {A->BC, B->C, A->B, AB->C} reduces to {A->B, B->C}', () => {
  const steps = minimalCover('ABC', ['A->BC', 'B->C', 'A->B', 'AB->C']);
  assert.deepEqual(last(steps).fds.sort(), ['A → B', 'B → C']);
  assert.equal(last(steps).done, true);
});

test('minimal cover: extraneous left attribute, {AB->C, A->B} gives {A->B, A->C}', () => {
  // In AB->C, B is extraneous because A+ = {A,B,C}.
  const steps = minimalCover('ABC', ['AB->C', 'A->B']);
  assert.deepEqual(last(steps).fds.sort(), ['A → B', 'A → C']);
  assert.ok(steps.some((s) => s.phase === 'lhs'));
});

test('normal form: A->B, B->C on R(A,B,C) is 2NF (transitive dependency)', () => {
  const r = checkNormalForm('ABC', ['A->B', 'B->C']);
  assert.deepEqual(r.candidateKeys, [['A']]);
  assert.equal(r.form, '2NF');
  assert.equal(r.violations['3NF'].length, 1);
});

test('normal form: AB->C, C->B is 3NF but not BCNF', () => {
  const r = checkNormalForm('ABC', ['AB->C', 'C->B']);
  assert.equal(r.form, '3NF');
  assert.equal(r.violations.BCNF.length, 1);
  assert.equal(r.violations['3NF'].length, 0);
});

test('normal form: partial dependency (AB->C, A->D) is only 1NF', () => {
  // Key AB; D depends on A alone.
  const r = checkNormalForm('ABCD', ['AB->C', 'A->D']);
  assert.deepEqual(r.candidateKeys, [['A', 'B']]);
  assert.equal(r.form, '1NF');
  assert.equal(r.violations['2NF'].length, 1);
});

test('normal form: A->BC is BCNF', () => {
  assert.equal(checkNormalForm('ABC', ['A->BC']).form, 'BCNF');
});

test('BCNF decomposition: R(A,B,C), C->B gives CB and AC with FD AB->C', () => {
  const steps = decomposeBCNF('ABC', ['AB->C', 'C->B']);
  assert.deepEqual(strs(last(steps).relations), ['AC', 'BC']);
  assert.equal(last(steps).done, true);
});

test('BCNF decomposition: R(A,B,C), A->B gives AB and AC', () => {
  assert.deepEqual(strs(last(decomposeBCNF('ABC', ['A->B'])).relations), ['AB', 'AC']);
});

test('BCNF decomposition: already BCNF stays whole', () => {
  assert.deepEqual(strs(last(decomposeBCNF('ABC', ['A->BC'])).relations), ['ABC']);
});

test('3NF synthesis: {A->B, B->C} on ABC gives AB and BC', () => {
  assert.deepEqual(strs(last(decompose3NF('ABC', ['A->B', 'B->C'])).relations), ['AB', 'BC']);
});

test('3NF synthesis: adds a key relation when none is present', () => {
  // R(A,B,C,D), A->B, C->D: key AC is in no group, so AC is added.
  const final = last(decompose3NF('ABCD', ['A->B', 'C->D']));
  assert.deepEqual(strs(final.relations), ['AB', 'AC', 'CD']);
});

test('projected FDs: AB->C, C->B projected on BC contains C -> B', () => {
  assert.ok(projectedFds('ABC', ['AB->C', 'C->B'], 'BC').includes('C → B'));
});

test('bad input returns { error } instead of throwing', () => {
  assert.ok(attributeClosure('ABC', ['A->Z'], 'A').error);
  assert.ok(attributeClosure('ABC', ['AB'], 'A').error);
  assert.ok(attributeClosure('', [], 'A').error);
  assert.ok(candidateKeys('AAB', []).error);
  assert.ok(minimalCover('ABC', 'A->B').error);
  assert.ok(bplusRun(2, []).error);
  assert.ok(bplusRun(3, [{ type: 'delete', key: 1 }]).error);
  assert.ok(bplusRun(3, [{ type: 'insert', key: 1 }, { type: 'insert', key: 1 }]).error);
  assert.ok(bplusRun(3, [{ type: 'insert', key: 1.5 }]).error);
  assert.ok(conflictSerializability([]).error);
  assert.ok(conflictSerializability(['X1(A)']).error);
});

const ins = (...keys) => keys.map((key) => ({ type: 'insert', key }));

test('B+ tree order 3: insert 1,2,3 splits leaf and copies 3 up', () => {
  const t = last(bplusRun(3, ins(1, 2, 3))).tree;
  assert.deepEqual(t.keys, [3]);
  assert.deepEqual(t.children.map((c) => c.keys), [[1, 2], [3]]);
});

test('B+ tree order 3: insert 1..5 gives root [3,5] over leaves [1,2] [3,4] [5]', () => {
  const t = last(bplusRun(3, ins(1, 2, 3, 4, 5))).tree;
  assert.deepEqual(t.keys, [3, 5]);
  assert.deepEqual(t.children.map((c) => c.keys), [[1, 2], [3, 4], [5]]);
});

test('B+ tree order 3: insert 1..7 splits the root, height 3, root [5]', () => {
  const steps = bplusRun(3, ins(1, 2, 3, 4, 5, 6, 7));
  const t = last(steps).tree;
  assert.equal(last(steps).height, 3);
  assert.deepEqual(t.keys, [5]);
  assert.deepEqual(t.children.map((c) => c.keys), [[3], [7]]);
  assert.deepEqual(t.children[0].children.map((c) => c.keys), [[1, 2], [3, 4]]);
  assert.deepEqual(t.children[1].children.map((c) => c.keys), [[5, 6], [7]]);
});

test('B+ tree order 4: insert 1..4 splits leaf [1,2,3,4] into [1,2] [3,4], copy 3 up', () => {
  const t = last(bplusRun(4, ins(1, 2, 3, 4))).tree;
  assert.deepEqual(t.keys, [3]);
  assert.deepEqual(t.children.map((c) => c.keys), [[1, 2], [3, 4]]);
});

test('B+ tree order 3: delete 7 borrows 6 from left sibling leaf', () => {
  const steps = bplusRun(3, [...ins(1, 2, 3, 4, 5, 6, 7), { type: 'delete', key: 7 }]);
  const t = last(steps).tree;
  assert.deepEqual(t.keys, [5]);
  assert.deepEqual(t.children[1].keys, [6]);
  assert.deepEqual(t.children[1].children.map((c) => c.keys), [[5], [6]]);
  assert.match(last(steps).note, /borrow/);
});

test('B+ tree order 3: delete 7 then 5 merges and collapses root to [3,5]', () => {
  const steps = bplusRun(3, [...ins(1, 2, 3, 4, 5, 6, 7), { type: 'delete', key: 7 }, { type: 'delete', key: 5 }]);
  const final = last(steps);
  assert.equal(final.height, 2);
  assert.deepEqual(final.tree.keys, [3, 5]);
  assert.deepEqual(final.tree.children.map((c) => c.keys), [[1, 2], [3, 4], [6]]);
});

test('B+ tree: deleting everything returns to an empty leaf; steps never share state', () => {
  const keys = [10, 20, 5, 15, 25, 30, 1, 8];
  const ops = [...ins(...keys), ...keys.map((key) => ({ type: 'delete', key }))];
  const steps = bplusRun(4, ops);
  assert.deepEqual(last(steps).tree, { leaf: true, keys: [] });
  assert.notEqual(steps[3].tree, steps[4].tree);
  assert.deepEqual(steps[ keys.length ].tree.leaf, false);
});

test('B+ tree invariants hold through random-ish insert/delete sequence', () => {
  const keys = Array.from({ length: 30 }, (_, i) => (i * 7) % 31);
  for (const m of [3, 4, 5]) {
    const ops = [...ins(...keys), ...keys.filter((_, i) => i % 2).map((key) => ({ type: 'delete', key }))];
    const steps = bplusRun(m, ops);
    assert.equal(steps.error, undefined);
    const collect = (n) => (n.leaf ? n.keys : n.children.flatMap(collect));
    const expected = keys.filter((_, i) => i % 2 === 0).sort((a, b) => a - b);
    assert.deepEqual(collect(last(steps).tree), expected);
    const depths = new Set();
    const walk = (n, d, isRoot) => {
      assert.ok(n.keys.length <= m - 1);
      if (!isRoot) assert.ok(n.keys.length >= (n.leaf ? Math.ceil((m - 1) / 2) : Math.ceil(m / 2) - 1));
      if (n.leaf) depths.add(d);
      else {
        assert.equal(n.children.length, n.keys.length + 1);
        n.children.forEach((c) => walk(c, d + 1, false));
      }
    };
    walk(last(steps).tree, 0, true);
    assert.equal(depths.size, 1, 'all leaves at the same depth');
  }
});

// Silberschatz/Korth style: S1 = R1(A) W1(A) R2(A) W2(A) R1(B) W1(B) R2(B) W2(B) is serializable (T1 -> T2).
test('serializability: T1 fully before T2 style interleave is serializable as T1 -> T2', () => {
  const s = ['R1(A)', 'W1(A)', 'R2(A)', 'W2(A)', 'R1(B)', 'W1(B)', 'R2(B)', 'W2(B)'];
  const final = last(conflictSerializability(s));
  assert.equal(final.serializable, true);
  assert.deepEqual(final.serialOrder, [1, 2]);
  assert.deepEqual(final.edges.map((e) => [e.from, e.to]), [[1, 2]]);
  assert.equal(final.cycle, null);
});

// Classic lost-update style: R1(A) R2(A) W1(A) W2(A) gives T1->T2 (R1,W2) and T2->T1 (R2,W1): cycle.
test('serializability: R1(A) R2(A) W1(A) W2(A) has cycle T1 -> T2 -> T1', () => {
  const final = last(conflictSerializability(['R1(A)', 'R2(A)', 'W1(A)', 'W2(A)']));
  assert.equal(final.serializable, false);
  assert.equal(final.serialOrder, null);
  assert.equal(final.cycle[0], final.cycle[final.cycle.length - 1]);
  assert.deepEqual([...new Set(final.cycle)].sort(), [1, 2]);
});

test('serializability: read-read is not a conflict; 3 txns give order T3 -> T1 -> T2', () => {
  // W3(A) R1(A) R2(A) W1(B) R2(B): T3->T1, T3->T2, T1->T2 (W1(B) before R2(B)); R1,R2 no edge.
  const final = last(conflictSerializability(['W3(A)', 'R1(A)', 'R2(A)', 'W1(B)', 'R2(B)']));
  assert.equal(final.serializable, true);
  assert.deepEqual(final.serialOrder, [3, 1, 2]);
  assert.equal(final.edges.length, 3);
});

test('serializability: object input and purity', () => {
  const sched = [
    { op: 'W', txn: 1, item: 'X' },
    { op: 'R', txn: 2, item: 'X' }
  ];
  const copy = JSON.parse(JSON.stringify(sched));
  const steps = conflictSerializability(sched);
  assert.deepEqual(sched, copy);
  assert.equal(last(steps).serializable, true);
  assert.equal(last(steps).done, true);
});
