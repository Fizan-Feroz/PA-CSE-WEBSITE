import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fcfs,
  sjf,
  srtf,
  priority,
  roundRobin,
  fifo,
  lru,
  optimal
} from '../src/lab/sims/os.js';
import {
  crc,
  verifyCrc,
  leakyBucket,
  distanceVector
} from '../src/lab/sims/net.js';

function closeTo(actual, expected, eps = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

test('fcfs computes exact Gantt chart, stats, and idle gaps', () => {
  const input = [
    { id: 'P1', arrival: 0, burst: 4, priority: 2 },
    { id: 'P2', arrival: 1, burst: 3, priority: 1 },
    { id: 'P3', arrival: 2, burst: 1, priority: 3 }
  ];
  const snapshot = JSON.stringify(input);
  const res = fcfs(input);
  assert.equal(JSON.stringify(input), snapshot);

  assert.deepEqual(
    res.gantt.map(({ id, start, end, idle }) => ({ id, start, end, idle })),
    [
      { id: 'P1', start: 0, end: 4, idle: false },
      { id: 'P2', start: 4, end: 7, idle: false },
      { id: 'P3', start: 7, end: 8, idle: false }
    ]
  );
  assert.equal(res.steps.length, 3);
  assert.deepEqual(
    res.stats.perProcess.map((p) => [p.id, p.completion, p.turnaround, p.waiting, p.response]),
    [
      ['P1', 4, 4, 0, 0],
      ['P2', 7, 6, 3, 3],
      ['P3', 8, 6, 5, 5]
    ]
  );
  closeTo(res.stats.avgWaiting, 8 / 3);
  closeTo(res.stats.avgTurnaround, 16 / 3);
  closeTo(res.stats.cpuUtilization, 100);

  const withIdle = fcfs([
    { id: 'P1', arrival: 0, burst: 2 },
    { id: 'P2', arrival: 5, burst: 3 }
  ]);
  assert.deepEqual(
    withIdle.gantt.map((g) => [g.id, g.start, g.end, g.idle]),
    [
      ['P1', 0, 2, false],
      ['IDLE', 2, 5, true],
      ['P2', 5, 8, false]
    ]
  );
  assert.equal(withIdle.stats.idleTime, 3);
  closeTo(withIdle.stats.cpuUtilization, 62.5);
});

test('sjf matches hand-worked non-preemptive Silberschatz example', () => {
  const res = sjf([
    { id: 'P1', arrival: 0, burst: 7 },
    { id: 'P2', arrival: 2, burst: 4 },
    { id: 'P3', arrival: 4, burst: 1 },
    { id: 'P4', arrival: 5, burst: 4 }
  ]);

  assert.deepEqual(
    res.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P1', 0, 7],
      ['P3', 7, 8],
      ['P2', 8, 12],
      ['P4', 12, 16]
    ]
  );
  assert.deepEqual(
    res.stats.perProcess.map((p) => [p.id, p.completion, p.turnaround, p.waiting]),
    [
      ['P1', 7, 7, 0],
      ['P2', 12, 10, 6],
      ['P3', 8, 4, 3],
      ['P4', 16, 11, 7]
    ]
  );
  closeTo(res.stats.avgWaiting, 4);
  closeTo(res.stats.avgTurnaround, 8);
});

test('srtf matches Silberschatz preemptive SJF example and avoids tie thrashing', () => {
  const res = srtf([
    { id: 'P1', arrival: 0, burst: 8 },
    { id: 'P2', arrival: 1, burst: 4 },
    { id: 'P3', arrival: 2, burst: 9 },
    { id: 'P4', arrival: 3, burst: 5 }
  ]);

  assert.deepEqual(
    res.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P1', 0, 1],
      ['P2', 1, 5],
      ['P4', 5, 10],
      ['P1', 10, 17],
      ['P3', 17, 26]
    ]
  );
  assert.deepEqual(
    res.stats.perProcess.map((p) => [p.id, p.completion, p.turnaround, p.waiting, p.response]),
    [
      ['P1', 17, 17, 9, 0],
      ['P2', 5, 4, 0, 0],
      ['P3', 26, 24, 15, 15],
      ['P4', 10, 7, 2, 2]
    ]
  );
  closeTo(res.stats.avgWaiting, 6.5);
  closeTo(res.stats.avgTurnaround, 13);

  // Tie when remaining equals incoming burst should keep current process running.
  const tie = srtf([
    { id: 'P1', arrival: 0, burst: 5 },
    { id: 'P2', arrival: 2, burst: 3 }
  ]);
  assert.deepEqual(
    tie.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P1', 0, 5],
      ['P2', 5, 8]
    ]
  );
});

test('priority matches Silberschatz non-preemptive priority scheduling', () => {
  const res = priority([
    { id: 'P1', arrival: 0, burst: 10, priority: 3 },
    { id: 'P2', arrival: 0, burst: 1, priority: 1 },
    { id: 'P3', arrival: 0, burst: 2, priority: 4 },
    { id: 'P4', arrival: 0, burst: 1, priority: 5 },
    { id: 'P5', arrival: 0, burst: 5, priority: 2 }
  ]);

  assert.deepEqual(
    res.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P2', 0, 1],
      ['P5', 1, 6],
      ['P1', 6, 16],
      ['P3', 16, 18],
      ['P4', 18, 19]
    ]
  );
  closeTo(res.stats.avgWaiting, 8.2);
  closeTo(res.stats.avgTurnaround, 12);

  const staggered = priority([
    { id: 'P1', arrival: 0, burst: 4, priority: 3 },
    { id: 'P2', arrival: 1, burst: 3, priority: 1 },
    { id: 'P3', arrival: 2, burst: 2, priority: 2 }
  ]);
  assert.deepEqual(
    staggered.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P1', 0, 4],
      ['P2', 4, 7],
      ['P3', 7, 9]
    ]
  );
});

test('roundRobin handles simultaneous and staggered arrivals accurately', () => {
  const classic = roundRobin(
    [
      { id: 'P1', arrival: 0, burst: 24 },
      { id: 'P2', arrival: 0, burst: 3 },
      { id: 'P3', arrival: 0, burst: 3 }
    ],
    4
  );
  assert.equal(classic.steps.length, 8);
  assert.deepEqual(
    classic.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P1', 0, 4],
      ['P2', 4, 7],
      ['P3', 7, 10],
      ['P1', 10, 30]
    ]
  );
  closeTo(classic.stats.avgWaiting, 17 / 3);

  const staggered = roundRobin(
    [
      { id: 'P1', arrival: 0, burst: 5 },
      { id: 'P2', arrival: 1, burst: 3 },
      { id: 'P3', arrival: 2, burst: 1 }
    ],
    2
  );
  assert.deepEqual(
    staggered.gantt.map((g) => [g.id, g.start, g.end]),
    [
      ['P1', 0, 2],
      ['P2', 2, 4],
      ['P3', 4, 5],
      ['P1', 5, 7],
      ['P2', 7, 8],
      ['P1', 8, 9]
    ]
  );
  assert.deepEqual(
    staggered.stats.perProcess.map((p) => [p.id, p.completion, p.turnaround, p.waiting]),
    [
      ['P1', 9, 9, 4],
      ['P2', 8, 7, 4],
      ['P3', 5, 3, 2]
    ]
  );
  closeTo(staggered.stats.avgWaiting, 10 / 3);
  closeTo(staggered.stats.avgTurnaround, 19 / 3);
});

test('fifo, lru, and optimal match Silberschatz 20-ref example and Belady anomaly', () => {
  const refs = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];
  const f = fifo(refs, 3);
  const l = lru(refs, 3);
  const o = optimal(refs, 3);

  assert.equal(f.steps.length, 20);
  assert.equal(f.faults, 15);
  assert.deepEqual(f.steps[19].frames, [7, 0, 1]);

  assert.equal(l.faults, 12);
  assert.deepEqual(l.steps[3].frames, [2, 0, 1]);
  assert.deepEqual(l.steps[5].frames, [2, 0, 3]);
  assert.deepEqual(l.steps[19].frames, [1, 0, 7]);

  assert.equal(o.faults, 9);
  assert.deepEqual(o.steps[7].frames, [2, 4, 3]);
  assert.deepEqual(o.steps[19].frames, [7, 0, 1]);

  // Belady's anomaly under FIFO: 3 frames yields fewer faults than 4 frames.
  const belady = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];
  assert.equal(fifo(belady, 3).faults, 9);
  assert.equal(fifo(belady, 4).faults, 10);
});

test('crc and verifyCrc match Tanenbaum and Forouzan textbook divisions', () => {
  const tanenbaum = crc('1101011011', '10011');
  assert.equal(tanenbaum.degree, 4);
  assert.equal(tanenbaum.augmented, '11010110110000');
  assert.equal(tanenbaum.quotient, '1100001010');
  assert.equal(tanenbaum.remainder, '1110');
  assert.equal(tanenbaum.codeword, '11010110111110');
  assert.equal(tanenbaum.steps.length, 10);
  assert.equal(tanenbaum.steps[0].window, '11010');
  assert.equal(tanenbaum.steps[0].xorResult, '01001');

  const okCheck = verifyCrc(tanenbaum.codeword, '10011');
  assert.equal(okCheck.valid, true);
  assert.equal(okCheck.syndrome, '0000');

  // Flip one bit in the transmitted frame and verify syndrome detects it.
  const corrupted = '11010110111111';
  const badCheck = verifyCrc(corrupted, '10011');
  assert.equal(badCheck.valid, false);
  assert.notEqual(badCheck.syndrome, '0000');

  const forouzan = crc('100100', '1101');
  assert.equal(forouzan.quotient, '111101');
  assert.equal(forouzan.remainder, '001');
  assert.equal(forouzan.codeword, '100100001');
});

test('leakyBucket enforces capacity overflow and drains residual queue', () => {
  const res1 = leakyBucket([4, 6, 2, 0], 5, 3);
  assert.equal(res1.steps.length, 4);
  assert.equal(res1.totalArrived, 12);
  assert.equal(res1.totalAccepted, 10);
  assert.equal(res1.totalDropped, 2);
  assert.equal(res1.totalSent, 10);
  assert.equal(res1.remaining, 0);
  assert.deepEqual(
    res1.steps.map((s) => [s.incoming, s.accepted, s.dropped, s.sent, s.afterDrain]),
    [
      [4, 4, 0, 3, 1],
      [6, 4, 2, 3, 2],
      [2, 2, 0, 3, 1],
      [0, 0, 0, 1, 0]
    ]
  );

  // Continues draining after arrival stream ends until bucket empties.
  const res2 = leakyBucket([5, 5], 5, 2);
  assert.equal(res2.steps.length, 4);
  assert.equal(res2.steps[2].draining, true);
  assert.equal(res2.steps[3].draining, true);
  assert.equal(res2.totalArrived, 10);
  assert.equal(res2.totalDropped, 3);
  assert.equal(res2.totalSent, 7);
  assert.equal(res2.remaining, 0);
});

test('distanceVector converges via Bellman-Ford rounds and handles unreachable nodes', () => {
  const res = distanceVector(
    ['A', 'B', 'C', 'D'],
    [
      { from: 'A', to: 'B', cost: 1 },
      { from: 'B', to: 'C', cost: 2 },
      { from: 'C', to: 'D', cost: 3 },
      { from: 'A', to: 'D', cost: 10 },
      { from: 'A', to: 'C', cost: 6 }
    ]
  );

  assert.equal(res.rounds, 3);
  assert.equal(res.steps.length, 4);
  assert.deepEqual(res.steps[0].tables.A.D, { cost: 10, nextHop: 'D' });
  assert.deepEqual(res.steps[1].tables.A.C, { cost: 3, nextHop: 'B' });
  assert.deepEqual(res.steps[1].tables.A.D, { cost: 9, nextHop: 'C' });
  assert.deepEqual(res.steps[2].tables.A.D, { cost: 6, nextHop: 'B' });
  assert.deepEqual(res.steps[2].tables.D.A, { cost: 6, nextHop: 'C' });
  assert.equal(res.steps[3].converged, true);
  assert.equal(res.steps[3].updates.length, 0);

  const disconnected = distanceVector(['A', 'B', 'C'], [{ from: 'A', to: 'B', cost: 4 }]);
  assert.deepEqual(disconnected.tables.A.B, { cost: 4, nextHop: 'B' });
  assert.deepEqual(disconnected.tables.A.C, { cost: Infinity, nextHop: null });
  assert.equal(disconnected.steps[disconnected.steps.length - 1].converged, true);
});

test('all simulation functions validate invalid inputs cleanly', () => {
  assert.throws(() => fcfs([]));
  assert.throws(() => fcfs([{ id: 'P1', arrival: -1, burst: 2 }]));
  assert.throws(() => sjf([{ id: 'P1', arrival: 0, burst: 0 }]));
  assert.throws(() => priority([{ id: 'P1', arrival: 0, burst: 2 }]));
  assert.throws(() => roundRobin([{ id: 'P1', arrival: 0, burst: 2 }], 0));
  assert.throws(() => fcfs([{ id: 'P1', arrival: 0, burst: 2 }, { id: 'P1', arrival: 1, burst: 3 }]));

  assert.throws(() => fifo([], 3));
  assert.throws(() => lru([1, 2, 3], 0));
  assert.throws(() => optimal([1, -2], 2));

  assert.throws(() => crc('', '101'));
  assert.throws(() => crc('1021', '101'));
  assert.throws(() => crc('1010', '011'));
  assert.throws(() => verifyCrc('10', '1011'));

  assert.throws(() => leakyBucket([], 5, 2));
  assert.throws(() => leakyBucket([1, -1], 5, 2));
  assert.throws(() => leakyBucket([1, 2], 0, 2));
  assert.throws(() => leakyBucket([1, 2], 5, 0));

  assert.throws(() => distanceVector([], []));
  assert.throws(() => distanceVector(['A', 'A'], []));
  assert.throws(() => distanceVector(['A', 'B'], [{ from: 'A', to: 'Z', cost: 1 }]));
  assert.throws(() => distanceVector(['A', 'B'], [{ from: 'A', to: 'A', cost: 1 }]));
  assert.throws(() => distanceVector(['A', 'B'], [{ from: 'A', to: 'B', cost: -2 }]));
});
