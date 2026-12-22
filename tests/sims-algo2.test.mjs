import { test } from 'node:test';
import assert from 'node:assert/strict';
import { knapsack, lcs, floydWarshall, nQueens, subsetSum, huffman, topoKahn, topoDfs } from '../src/lab/sims/algo2.js';

const last = (a) => a[a.length - 1];

test('knapsack: weights [1,3,4,5] values [1,4,5,7] cap 7 -> 9 (items 2,3)', () => {
  // Classic textbook example; best 4+5 = 9 with weights 3+4.
  const w = [1, 3, 4, 5], v = [1, 4, 5, 7];
  const s = knapsack(w, v, 7);
  assert.deepEqual(w, [1, 3, 4, 5]);
  assert.equal(last(s).best, 9);
  assert.deepEqual(last(s).chosen, [2, 3]);
  assert.equal(last(s).done, true);
  assert.deepEqual(last(s).table[4], [0, 1, 1, 4, 5, 7, 8, 9]);
});

test('knapsack: bad input', () => {
  assert.ok(knapsack([1], [1, 2], 5).error);
  assert.ok(knapsack([0], [1], 5).error);
  assert.ok(knapsack([1], [1], 0).error);
});

test('lcs: ABCBDAB / BDCABA -> length 4 (CLRS)', () => {
  const s = lcs('ABCBDAB', 'BDCABA');
  assert.equal(last(s).table[7][6], 4);
  assert.equal(last(s).lcs.length, 4);
  assert.ok(['BCBA', 'BDAB', 'BCAB'].includes(last(s).lcs));
});

test('lcs: AGGTAB / GXTXAYB -> GTAB', () => {
  assert.equal(last(lcs('AGGTAB', 'GXTXAYB')).lcs, 'GTAB');
  assert.ok(lcs('', 'a').error);
});

test('floydWarshall: 4-vertex textbook graph', () => {
  // 0->1:3, 0->3:7, 1->0:8, 1->2:2, 2->0:5, 2->3:1, 3->0:2
  const m = [[0, 3, null, 7], [8, 0, 2, null], [5, null, 0, 1], [2, null, null, 0]];
  const s = floydWarshall(m);
  assert.equal(m[0][2], null);
  assert.deepEqual(last(s).matrix, [[0, 3, 5, 6], [5, 0, 2, 3], [3, 6, 0, 1], [2, 5, 7, 0]]);
  assert.equal(s.length, 5);
  assert.ok(floydWarshall([[0, 1]]).error);
});

test('nQueens: n=4 first solution columns 2,4,1,3', () => {
  const s = nQueens(4);
  assert.deepEqual(last(s).queens, [1, 3, 0, 2]);
  assert.equal(last(s).event, 'solution');
  assert.ok(s.some((x) => x.event === 'backtrack'));
});

test('nQueens: n=3 none, n=1 trivial, n=9 error', () => {
  assert.equal(last(nQueens(3)).solutions, 0);
  assert.deepEqual(last(nQueens(1)).queens, [0]);
  assert.ok(nQueens(9).error);
});

test('subsetSum: {3,34,4,12,5,2} target 9 -> {2,3,4}', () => {
  // sorted 2,3,4,5,12,34; first DFS hit is 2+3+4 = 9
  const s = subsetSum([3, 34, 4, 12, 5, 2], 9);
  assert.deepEqual(last(s).chosen, [2, 3, 4]);
  assert.equal(last(s).found, true);
});

test('subsetSum: none and bad input', () => {
  assert.equal(last(subsetSum([5, 7], 3)).found, false);
  assert.ok(subsetSum([], 3).error);
});

test('huffman: CLRS a:45 b:13 c:12 d:16 e:9 f:5', () => {
  const f = [['a', 45], ['b', 13], ['c', 12], ['d', 16], ['e', 9], ['f', 5]].map(([symbol, freq]) => ({ symbol, freq }));
  const s = huffman(f);
  const { codes, totalBits } = last(s);
  assert.deepEqual([codes.a.length, codes.b.length, codes.c.length, codes.d.length, codes.e.length, codes.f.length], [1, 3, 3, 3, 4, 4]);
  assert.equal(totalBits, 224); // 45*1 + (13+12+16)*3 + (9+5)*4
  assert.equal(last(s).forest[0].freq, 100);
  assert.equal(s.length, 7);
});

test('huffman: bad input', () => {
  assert.ok(huffman([{ symbol: 'a', freq: 1 }]).error);
  assert.ok(huffman([{ symbol: 'a', freq: 1 }, { symbol: 'a', freq: 2 }]).error);
});

test('topoKahn: 5 -> 2,0; 4 -> 0,1; 2 -> 3; 3 -> 1 (queue [4,5]; removing 5 enqueues 2 before 0 by edge order)', () => {
  const e = [[5, 2], [5, 0], [4, 0], [4, 1], [2, 3], [3, 1]];
  const s = topoKahn(6, e);
  assert.deepEqual(last(s).order, [4, 5, 2, 0, 3, 1]);
  assert.equal(last(s).cycle, false);
});

test('topoKahn: cycle detected, bad edge rejected', () => {
  assert.equal(last(topoKahn(3, [[0, 1], [1, 2], [2, 0]])).cycle, true);
  assert.ok(topoKahn(2, [[0, 5]]).error);
});

test('topoDfs: same graph gives a valid order; cycle detected', () => {
  const e = [[5, 2], [5, 0], [4, 0], [4, 1], [2, 3], [3, 1]];
  const f = last(topoDfs(6, e));
  assert.equal(f.cycle, false);
  assert.equal(f.order.length, 6);
  const pos = (v) => f.order.indexOf(v);
  for (const [a, b] of e) assert.ok(pos(a) < pos(b));
  assert.equal(last(topoDfs(2, [[0, 1], [1, 0]])).cycle, true);
});
