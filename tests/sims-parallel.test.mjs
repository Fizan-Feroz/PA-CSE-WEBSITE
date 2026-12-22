import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  amdahlSpeedup, gustafsonSpeedup, speedupCurves, ompSchedule,
  mpiBroadcast, mpiScatter, mpiGather, mpiReduce
} from '../src/lab/sims/parallel.js';

const last = (a) => a[a.length - 1];

test('amdahl: p=0.95, n=8 -> 1/(0.05+0.95/8) = 5.9259; limit 20', () => {
  const r = amdahlSpeedup(0.95, 8);
  assert.equal(r.speedup, 5.9259);
  assert.equal(r.efficiency, 0.7407);
  assert.equal(r.limit, 20);
});

test('amdahl: p=0.9 limit is 10, n=1 gives 1, p=1 is linear', () => {
  assert.equal(amdahlSpeedup(0.9, 1).speedup, 1);
  assert.equal(amdahlSpeedup(0.9, 1).limit, 10);
  assert.equal(amdahlSpeedup(1, 16).speedup, 16);
  assert.equal(amdahlSpeedup(1, 16).limit, Infinity);
});

test('gustafson: serial 0.1 (p=0.9), n=10 -> 10 - 0.1*9 = 9.1', () => {
  assert.equal(gustafsonSpeedup(0.9, 10).speedup, 9.1);
});

test('speedupCurves: points n=1..4 and bad input', () => {
  const r = speedupCurves(0.5, 4);
  assert.equal(r.points.length, 4);
  assert.equal(r.points[1].amdahl, 1.3333); // 1/(0.5+0.25)
  assert.equal(r.points[3].gustafson, 2.5); // 4 - 0.5*3
  assert.equal(r.amdahlLimit, 2);
  assert.ok(speedupCurves(1.5, 4).error);
  assert.ok(amdahlSpeedup(0.5, 0).error);
  assert.ok(gustafsonSpeedup('x', 2).error);
});

test('omp static: 8 iterations, 4 threads -> blocks of 2', () => {
  const s = ompSchedule(8, 4, 'static');
  assert.equal(last(s).done, true);
  assert.deepEqual(last(s).owner, [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(last(s).makespan, 2);
});

test('omp static: 10 iterations, 4 threads -> 3,3,2,2 (GCC split)', () => {
  assert.deepEqual(last(ompSchedule(10, 4, 'static')).owner, [0, 0, 0, 1, 1, 1, 2, 2, 3, 3]);
});

test('omp static,2: 16 iterations, 4 threads round-robin -> thread 0 gets 0,1,8,9', () => {
  const o = last(ompSchedule(16, 4, 'static', 2)).owner;
  assert.deepEqual(o.slice(0, 10), [0, 0, 1, 1, 2, 2, 3, 3, 0, 0]);
  assert.equal(o.filter((t) => t === 0).length, 4);
});

test('omp dynamic beats static on uneven costs [4,1,1,1,1,1,1,1], 2 threads', () => {
  const costs = [4, 1, 1, 1, 1, 1, 1, 1];
  const stat = last(ompSchedule(8, 2, 'static', undefined, costs));
  const dyn = last(ompSchedule(8, 2, 'dynamic', 1, costs));
  assert.equal(stat.makespan, 7); // t0: 4+1+1+1, t1: 4
  assert.equal(dyn.makespan, 6); // t0: 4+1+1, t1: 1*6 -> tie at t=4 goes to lowest thread
  assert.deepEqual(dyn.owner, [0, 1, 1, 1, 1, 0, 1, 0]);
});

test('omp guided: 20 iterations, 4 threads -> chunk sizes 5,4,3,2,2,1,1,1,1', () => {
  const s = ompSchedule(20, 4, 'guided');
  const sizes = last(s).chunks.map((c) => c.to - c.from + 1);
  assert.deepEqual(sizes, [5, 4, 3, 2, 2, 1, 1, 1, 1]);
  assert.equal(s.length, 9);
});

test('omp: purity and validation', () => {
  const costs = [1, 2, 3];
  ompSchedule(3, 2, 'dynamic', 1, costs);
  assert.deepEqual(costs, [1, 2, 3]);
  assert.ok(ompSchedule(0, 2, 'static').error);
  assert.ok(ompSchedule(4, 2, 'fancy').error);
  assert.ok(ompSchedule(4, 2, 'static', 0).error);
  assert.ok(ompSchedule(4, 2, 'static', 1, [1, 2]).error);
});

test('mpi broadcast: 6 ranks from root 0 takes 3 rounds', () => {
  const s = mpiBroadcast(6, 0, 42);
  assert.equal(s.length, 4);
  assert.deepEqual(s[1].messages.map((m) => [m.from, m.to]), [[0, 1]]);
  assert.deepEqual(s[2].messages.map((m) => [m.from, m.to]), [[0, 2], [1, 3]]);
  assert.deepEqual(s[3].messages.map((m) => [m.from, m.to]), [[0, 4], [1, 5]]);
  assert.deepEqual(last(s).held, [42, 42, 42, 42, 42, 42]);
  assert.equal(last(s).done, true);
});

test('mpi broadcast: non-zero root relabels ranks (4 ranks, root 2)', () => {
  const s = mpiBroadcast(4, 2, 'x');
  assert.deepEqual(s[1].messages.map((m) => [m.from, m.to]), [[2, 3]]);
  assert.deepEqual(s[2].messages.map((m) => [m.from, m.to]), [[2, 0], [3, 1]]);
  assert.ok(last(s).held.every((h) => h === 'x'));
});

test('mpi scatter: 8 items over 4 ranks -> pairs', () => {
  const data = [1, 2, 3, 4, 5, 6, 7, 8];
  const s = mpiScatter(4, 0, data);
  assert.deepEqual(last(s).held, [[1, 2], [3, 4], [5, 6], [7, 8]]);
  assert.equal(s.filter((x) => x.messages.length).length, 3);
  assert.deepEqual(data, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(mpiScatter(4, 0, [1, 2, 3]).error);
});

test('mpi gather: collects in rank order at root 1', () => {
  const s = mpiGather(3, 1, ['a', 'b', 'c']);
  assert.deepEqual(last(s).collected, ['a', 'b', 'c']);
  assert.equal(s.length, 3);
  assert.ok(mpiGather(3, 5, [1, 2, 3]).error);
  assert.ok(mpiGather(3, 0, [1]).error);
});

test('mpi reduce sum: [3,1,4,1,5] over 5 ranks = 14 in 3 rounds (9 after round 2)', () => {
  const s = mpiReduce(5, 0, [3, 1, 4, 1, 5], 'sum');
  assert.equal(s.length, 4);
  assert.deepEqual(s[1].partial, [4, null, 5, null, 5]);
  assert.equal(s[2].partial[0], 9);
  assert.equal(last(s).result, 14);
  assert.equal(last(s).done, true);
});

test('mpi reduce: max, non-zero root, single rank, errors', () => {
  assert.equal(last(mpiReduce(4, 3, [2, 9, 4, 1], 'max')).result, 9);
  assert.equal(last(mpiReduce(4, 3, [2, 9, 4, 1], 'max')).partial[3], 9);
  assert.equal(last(mpiReduce(1, 0, [7], 'sum')).result, 7);
  assert.ok(mpiReduce(3, 0, [1, 2, 3], 'xor').error);
  assert.ok(mpiReduce(3, 0, [1, 2], 'sum').error);
});
