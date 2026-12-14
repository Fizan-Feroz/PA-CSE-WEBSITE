import { test } from 'node:test';
import assert from 'node:assert/strict';

import { bubble, insertion, merge, quick, heap, binarySearch } from '../src/lab/sims/sorting.js';
import { bfs, dfs, dijkstra, prim, kruskal } from '../src/lab/sims/graph.js';
import { simulate } from '../src/lab/sims/automata.js';

const last = (arr) => arr[arr.length - 1];

test('sorting: bubble sort hand-worked [5, 1, 4, 2, 8] and purity', () => {
  const original = [5, 1, 4, 2, 8];
  const states = bubble(original);

  assert.deepEqual(original, [5, 1, 4, 2, 8], 'input array must not be mutated');
  const final = last(states);
  assert.equal(final.done, true);
  assert.deepEqual(final.array, [1, 2, 4, 5, 8]);
  assert.deepEqual(final.sorted, [0, 1, 2, 3, 4]);
  // Pass 1: 4 cmp/3 swap, Pass 2: 3 cmp/1 swap, Pass 3: 2 cmp/0 swap (early exit)
  assert.equal(final.comparisons, 9);
  assert.equal(final.swaps, 4);
});

test('sorting: insertion sort CLRS [5, 2, 4, 6, 1, 3] intermediate prefixes', () => {
  const states = insertion([5, 2, 4, 6, 1, 3]);
  const snapshots = states.map((s) => JSON.stringify(s.array));

  for (const expectedPrefixState of [
    [2, 5, 4, 6, 1, 3],
    [2, 4, 5, 6, 1, 3],
    [1, 2, 4, 5, 6, 3],
    [1, 2, 3, 4, 5, 6]
  ]) {
    assert.ok(
      snapshots.includes(JSON.stringify(expectedPrefixState)),
      `expected intermediate state ${JSON.stringify(expectedPrefixState)}`
    );
  }

  const final = last(states);
  assert.equal(final.done, true);
  assert.deepEqual(final.array, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(final.sorted, [0, 1, 2, 3, 4, 5]);
});

test('sorting: merge sort [38, 27, 43, 3, 9, 82, 10] divide and merge', () => {
  const states = merge([38, 27, 43, 3, 9, 82, 10]);

  assert.ok(
    states.some((s) => s.range && s.range[0] === 0 && s.range[1] === 6 && s.pivot === 3),
    'expected top-level divide step [0..6] at mid 3'
  );
  assert.ok(
    states.some((s) => JSON.stringify(s.array.slice(0, 4)) === JSON.stringify([3, 27, 38, 43])),
    'expected left half sorted to [3, 27, 38, 43] before final merge'
  );

  const final = last(states);
  assert.equal(final.done, true);
  assert.deepEqual(final.array, [3, 9, 10, 27, 38, 43, 82]);
});

test('sorting: quick sort Lomuto partition on [10, 7, 8, 9, 1, 5]', () => {
  const states = quick([10, 7, 8, 9, 1, 5]);

  assert.ok(
    states.some(
      (s) =>
        s.pivot === 1 &&
        s.sorted.includes(1) &&
        JSON.stringify(s.array) === JSON.stringify([1, 5, 8, 9, 10, 7])
    ),
    'expected pivot 5 settled at index 1 with [1, 5, 8, 9, 10, 7]'
  );

  const final = last(states);
  assert.equal(final.done, true);
  assert.deepEqual(final.array, [1, 5, 7, 8, 9, 10]);
  assert.deepEqual(final.sorted, [0, 1, 2, 3, 4, 5]);
});

test('sorting: heap sort max-heap build and extraction on [4, 10, 3, 5, 1]', () => {
  const states = heap([4, 10, 3, 5, 1]);

  assert.ok(
    states.some((s) => JSON.stringify(s.array) === JSON.stringify([10, 5, 3, 4, 1])),
    'expected valid max-heap [10, 5, 3, 4, 1] after build phase'
  );

  const final = last(states);
  assert.equal(final.done, true);
  assert.deepEqual(final.array, [1, 3, 4, 5, 10]);
  assert.deepEqual(final.sorted, [0, 1, 2, 3, 4]);
});

test('sorting: edge cases (empty, single, duplicates, negatives)', () => {
  for (const fn of [bubble, insertion, merge, quick, heap]) {
    assert.deepEqual(last(fn([])).array, []);
    assert.equal(last(fn([])).done, true);

    assert.deepEqual(last(fn([7])).array, [7]);
    assert.deepEqual(last(fn([7])).sorted, [0]);

    assert.deepEqual(last(fn([4, -2, 4, 0, -5, 2])).array, [-5, -2, 0, 2, 4, 4]);
  }
});

test('binarySearch: found and not-found hand-worked trace', () => {
  const arr = [2, 5, 8, 12, 16, 23, 38, 56, 72, 91];

  const hit = binarySearch(arr, 23);
  const hitMids = hit.filter((s) => s.comparing.length === 1).map((s) => s.mid);
  assert.deepEqual(hitMids, [4, 7, 5]);
  assert.equal(last(hit).foundIndex, 5);
  assert.equal(last(hit).comparisons, 3);
  assert.equal(last(hit).done, true);

  const miss = binarySearch(arr, 25);
  const missMids = miss.filter((s) => s.comparing.length === 1).map((s) => s.mid);
  assert.deepEqual(missMids, [4, 7, 5, 6]);
  assert.equal(last(miss).foundIndex, -1);
  assert.equal(last(miss).comparisons, 4);
  assert.equal(last(miss).done, true);

  const empty = binarySearch([], 10);
  assert.equal(last(empty).foundIndex, -1);
  assert.equal(last(empty).done, true);
});

test('graph: bfs and dfs hand-worked traversal orders', () => {
  const edges = [
    ['A', 'B'],
    ['A', 'C'],
    ['B', 'D'],
    ['B', 'E'],
    ['C', 'F'],
    ['E', 'F']
  ];

  const bfsEnd = last(bfs(edges, 'A'));
  assert.equal(bfsEnd.done, true);
  assert.deepEqual(bfsEnd.order, ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(bfsEnd.distances, { A: 0, B: 1, C: 1, D: 2, E: 2, F: 2 });

  const dfsEnd = last(dfs(edges, 'A'));
  assert.equal(dfsEnd.done, true);
  assert.deepEqual(dfsEnd.order, ['A', 'B', 'D', 'E', 'F', 'C']);

  const directedBfs = last(bfs({ directed: true, edges: [['A', 'B'], ['B', 'C'], ['D', 'A']] }, 'A'));
  assert.deepEqual(directedBfs.order, ['A', 'B', 'C']);
  assert.equal(directedBfs.distances.D, Infinity);
});

test('graph: dijkstra shortest paths and negative-weight guard', () => {
  const weightedEdges = [
    { u: 'A', v: 'B', w: 4 },
    { u: 'A', v: 'C', w: 2 },
    { u: 'B', v: 'C', w: 1 },
    { u: 'B', v: 'D', w: 5 },
    { u: 'C', v: 'D', w: 8 },
    { u: 'C', v: 'E', w: 10 },
    { u: 'D', v: 'E', w: 2 },
    { u: 'D', v: 'F', w: 6 },
    { u: 'E', v: 'F', w: 3 }
  ];

  const end = last(dijkstra(weightedEdges, 'A'));
  assert.equal(end.done, true);
  assert.deepEqual(end.order, ['A', 'C', 'B', 'D', 'E', 'F']);
  assert.deepEqual(end.distances, { A: 0, B: 3, C: 2, D: 8, E: 10, F: 13 });
  assert.equal(end.parent.B, 'C');
  assert.equal(end.parent.F, 'E');

  assert.throws(() => dijkstra([['A', 'B', -1]], 'A'), /non-negative/);
});

test('graph: prim and kruskal produce matching MST weight 13', () => {
  const weightedEdges = [
    { u: 'A', v: 'B', w: 4 },
    { u: 'A', v: 'C', w: 2 },
    { u: 'B', v: 'C', w: 1 },
    { u: 'B', v: 'D', w: 5 },
    { u: 'C', v: 'D', w: 8 },
    { u: 'C', v: 'E', w: 10 },
    { u: 'D', v: 'E', w: 2 },
    { u: 'D', v: 'F', w: 6 },
    { u: 'E', v: 'F', w: 3 }
  ];

  const primEnd = last(prim(weightedEdges, 'A'));
  assert.equal(primEnd.done, true);
  assert.equal(primEnd.treeEdges.length, 5);
  assert.equal(primEnd.totalWeight, 13);

  const kruskalEnd = last(kruskal(weightedEdges));
  assert.equal(kruskalEnd.done, true);
  assert.equal(kruskalEnd.treeEdges.length, 5);
  assert.equal(kruskalEnd.totalWeight, 13);
  assert.ok(
    kruskalEnd.rejectedEdges.some((e) => e.u === 'A' && e.v === 'B' && e.w === 4),
    'Kruskal should reject cycle-forming edge (A, B)'
  );
});

test('automata: DFA accepting strings ending in "ab"', () => {
  const dfa = {
    start: 'q0',
    accept: ['q2'],
    transitions: {
      q0: { a: 'q1', b: 'q0' },
      q1: { a: 'q1', b: 'q2' },
      q2: { a: 'q1', b: 'q0' }
    }
  };

  const pass = simulate(dfa, 'aab');
  assert.equal(pass.accepted, true);
  assert.deepEqual(
    pass.steps.map((s) => s.activeStates),
    [['q0'], ['q1'], ['q1'], ['q2']]
  );

  assert.equal(simulate(dfa, 'aba').accepted, false);
  assert.equal(simulate(dfa, '').accepted, false);
});

test('automata: NFA containing "01" branches across multiple active states', () => {
  const nfa = {
    start: 'q0',
    accept: ['q2'],
    transitions: {
      q0: { '0': ['q0', 'q1'], '1': ['q0'] },
      q1: { '1': ['q2'] },
      q2: { '0': ['q2'], '1': ['q2'] }
    }
  };

  const res = simulate(nfa, '10010');
  assert.equal(res.accepted, true);
  assert.deepEqual(res.steps[2].activeStates, ['q0', 'q1']);
  assert.deepEqual(res.steps[4].activeStates, ['q0', 'q2']);

  assert.equal(simulate(nfa, '1100').accepted, false);
});

test('automata: NFA with epsilon moves, empty input, and epsilon cycles', () => {
  const nfaEps = {
    start: 'q0',
    accept: ['q2'],
    transitions: {
      q0: { a: 'q0', 'ε': 'q1' },
      q1: { b: 'q1', eps: 'q2' },
      q2: {}
    }
  };

  const emptyRun = simulate(nfaEps, '');
  assert.equal(emptyRun.accepted, true);
  assert.deepEqual(emptyRun.steps[0].activeStates, ['q0', 'q1', 'q2']);

  assert.equal(simulate(nfaEps, 'aab').accepted, true);

  const rejected = simulate(nfaEps, 'aba');
  assert.equal(rejected.accepted, false);
  assert.deepEqual(last(rejected.steps).activeStates, []);

  // Epsilon cycle must terminate cleanly without infinite recursion/loop
  const cycleNfa = {
    start: 'q0',
    accept: ['q2'],
    transitions: [
      { from: 'q0', symbol: 'ε', to: 'q1' },
      { from: 'q1', symbol: 'ε', to: 'q0' },
      { from: 'q1', symbol: '1', to: 'q2' }
    ]
  };
  assert.equal(simulate(cycleNfa, '1').accepted, true);
  assert.equal(simulate(cycleNfa, '0').accepted, false);
});
