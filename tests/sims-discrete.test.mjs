import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseFormula, truthTable, checkEquivalence, relationClosure, eulerTrail, hamiltonSearch
} from '../src/lab/sims/discrete.js';

const last = (a) => a[a.length - 1];
const edges = (adj) => adj.flatMap((ns, u) => ns.filter((v) => u < v).map((v) => `${u}-${v}`));
const complete = (n) => Array.from({ length: n }, (_, u) => [...Array(n).keys()].filter((v) => v !== u));
const cycleGraph = (n) => Array.from({ length: n }, (_, u) => [(u + 1) % n, (u + n - 1) % n]);

test('parser: precedence, implication right-assoc, errors', () => {
  assert.equal(parseFormula('p & q | r').text, '(p ∧ q) ∨ r');
  assert.equal(parseFormula('p -> q -> r').text, 'p → (q → r)');
  assert.equal(parseFormula('!p & q').text, '¬p ∧ q');
  assert.deepEqual(parseFormula('q & p | q').vars, ['p', 'q']);
  assert.ok(parseFormula('p &').error);
  assert.ok(parseFormula('(p & q').error);
  assert.ok(parseFormula('p # q').error);
  assert.ok(parseFormula('').error);
});

test('truth table: p -> q is false only for T,F (Rosen 1.1)', () => {
  const t = truthTable('p -> q');
  assert.deepEqual(t.rows.map((r) => r.result), [true, false, true, true]);
  assert.equal(t.classification, 'contingent');
  assert.deepEqual(t.rows[0].env, { p: true, q: true });
});

test('truth table: excluded middle is a tautology, p & !p a contradiction', () => {
  assert.equal(truthTable('p | !p').classification, 'tautology');
  assert.equal(truthTable('p & !p').classification, 'contradiction');
  // (p -> q) & (q -> r) -> (p -> r): hypothetical syllogism, Rosen 1.6
  assert.equal(truthTable('((p -> q) & (q -> r)) -> (p -> r)').classification, 'tautology');
  assert.equal(truthTable('((p -> q) & (q -> r)) -> (p -> r)').rows.length, 8);
});

test('truth table: columns are sub-formulas in order, errors for bad input', () => {
  const t = truthTable('!p | q');
  assert.deepEqual(t.columns, ['¬p', '¬p ∨ q']);
  assert.ok(truthTable('a&b&c&d&e&f&g').error);
  assert.ok(truthTable('p &').error);
});

test('equivalence: De Morgan and contrapositive hold, converse does not', () => {
  assert.equal(checkEquivalence('!(p & q)', '!p | !q').equivalent, true);
  assert.equal(checkEquivalence('p -> q', '!q -> !p').equivalent, true);
  const bad = checkEquivalence('p -> q', 'q -> p');
  assert.equal(bad.equivalent, false);
  assert.deepEqual(bad.counterexample, { p: true, q: false });
  assert.ok(checkEquivalence('p', 'q &').error);
});

test('closure: Rosen 9.4 R={(1,2),(2,1),(2,3),(3,4)}: symmetric adds (1,4)-type reverses', () => {
  const els = ['1', '2', '3', '4'];
  const R = [['1', '2'], ['2', '1'], ['2', '3'], ['3', '4']];
  const sym = last(relationClosure(els, R, 'symmetric'));
  assert.equal(sym.done, true);
  assert.deepEqual(sym.matrix, [[0, 1, 0, 0], [1, 0, 1, 0], [0, 1, 0, 1], [0, 0, 1, 0]]);
  const refl = last(relationClosure(els, R, 'reflexive'));
  assert.deepEqual(refl.matrix.map((r, i) => r[i]), [1, 1, 1, 1]);
});

test('closure: Warshall on chain 1->2->3->4 gives all i<j pairs; input unchanged', () => {
  const els = ['1', '2', '3', '4'];
  const R = [['1', '2'], ['2', '3'], ['3', '4']];
  const copy = JSON.stringify(R);
  const steps = relationClosure(els, R, 'transitive');
  assert.equal(JSON.stringify(R), copy);
  assert.deepEqual(last(steps).matrix, [[0, 1, 1, 1], [0, 0, 1, 1], [0, 0, 0, 1], [0, 0, 0, 0]]);
  // pivot 2 adds (1,3); pivot 3 adds (1,4) and (2,4)
  const k1 = steps.find((s) => s.k === 1);
  assert.deepEqual(k1.added, [[0, 2]]);
  assert.equal(steps.filter((s) => s.done).length, 1);
});

test('closure: bad input returns error', () => {
  assert.ok(relationClosure([], [], 'reflexive').error);
  assert.ok(relationClosure(['a', 'a'], [], 'reflexive').error);
  assert.ok(relationClosure(['a'], [['a', 'z']], 'symmetric').error);
  assert.ok(relationClosure(['a'], [], 'bogus').error);
});

test('euler: K5 has a circuit using every edge once', () => {
  const adj = complete(5); // all degrees 4
  const r = last(eulerTrail(adj));
  assert.equal(r.kind, 'circuit');
  assert.equal(r.trail.length, 11);
  assert.equal(r.trail[0], r.trail[10]);
  const used = r.trail.slice(1).map((v, i) => [r.trail[i], v].sort().join('-'));
  assert.deepEqual([...new Set(used)].sort(), edges(adj).sort());
});

test('euler: K4 (four odd vertices) and Konigsberg multigraph shape have none', () => {
  assert.equal(last(eulerTrail(complete(4))).kind, 'none');
  // K2,3 has two degree-3 vertices -> path; K4 minus nothing -> none
  const k23 = [[2, 3, 4], [2, 3, 4], [0, 1], [0, 1], [0, 1]];
  const r = last(eulerTrail(k23));
  assert.equal(r.kind, 'path');
  assert.equal(r.trail.length, 7);
  assert.ok([0, 1].includes(r.trail[0]));
});

test('euler: disconnected edges and empty graph give none', () => {
  assert.equal(last(eulerTrail([[1], [0], [3], [2]])).kind, 'none');
  assert.equal(last(eulerTrail([[], []])).kind, 'none');
  assert.ok(eulerTrail([[1], []]).error);
  assert.ok(eulerTrail([[0]]).error);
});

test('hamilton: C5 has a cycle, path graph has path but no cycle', () => {
  const c = last(hamiltonSearch(cycleGraph(5), 'cycle'));
  assert.equal(c.found, true);
  assert.equal(c.path.length, 6);
  assert.equal(c.path[0], c.path[5]);
  assert.equal(new Set(c.path).size, 5);
  const line = [[1], [0, 2], [1, 3], [2]];
  assert.equal(last(hamiltonSearch(line, 'cycle')).found, false);
  assert.deepEqual(last(hamiltonSearch(line, 'path')).path.length, 4);
});

test('hamilton: Petersen graph has a Hamilton path but no Hamilton cycle (textbook)', () => {
  const pairs = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [0, 5], [1, 6], [2, 7], [3, 8], [4, 9], [5, 7], [7, 9], [9, 6], [6, 8], [8, 5]];
  const adj = Array.from({ length: 10 }, () => []);
  for (const [a, b] of pairs) { adj[a].push(b); adj[b].push(a); }
  assert.equal(last(hamiltonSearch(adj, 'cycle')).found, false);
  const p = last(hamiltonSearch(adj, 'path'));
  assert.equal(p.found, true);
  assert.equal(new Set(p.path).size, 10);
  p.path.slice(1).forEach((v, i) => assert.ok(adj[p.path[i]].includes(v)));
});

test('hamilton: K4 cycle, trace has extend steps, bad input errors', () => {
  const steps = hamiltonSearch(complete(4), 'cycle');
  assert.ok(steps.some((s) => s.action === 'extend'));
  assert.equal(last(steps).found, true);
  assert.ok(hamiltonSearch([[1], []], 'cycle').error);
  assert.ok(hamiltonSearch(complete(3), 'x').error);
});
