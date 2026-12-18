import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  bankerRequest,
  bankerSafety,
  bestFit,
  diskCscan,
  diskFcfs,
  diskLook,
  diskScan,
  diskSstf,
  firstFit,
  producerConsumer,
  worstFit
} from '../src/lab/sims/os2.js';

const last = (arr) => arr[arr.length - 1];

function assertAllHaveNotes(steps) {
  assert.ok(Array.isArray(steps) && steps.length > 0, 'steps must be a non-empty array');
  for (const [idx, step] of steps.entries()) {
    assert.equal(typeof step.note, 'string', `step ${idx} missing note string`);
    assert.ok(step.note.trim().length > 0, `step ${idx} note must be non-empty`);
  }
}

// ---------------------------------------------------------------------------
// 1. Banker's Algorithm (Silberschatz Operating System Concepts, Ch. 8)
// ---------------------------------------------------------------------------

test("bankerSafety: Silberschatz 5-process example yields <P1, P3, P4, P0, P2> and preserves input", () => {
  // Silberschatz Ch. 8, Section "Banker's Algorithm" / "An Illustrative Example":
  // Total resources: A=10, B=5, C=7; Available=[3, 3, 2].
  // Need = [[7,4,3], [1,2,2], [6,0,0], [0,1,1], [4,3,1]].
  const input = {
    allocation: [
      [0, 1, 0],
      [2, 0, 0],
      [3, 0, 2],
      [2, 1, 1],
      [0, 0, 2]
    ],
    max: [
      [7, 5, 3],
      [3, 2, 2],
      [9, 0, 2],
      [2, 2, 2],
      [4, 3, 3]
    ],
    available: [3, 3, 2]
  };
  const snapshot = JSON.stringify(input);
  const steps = bankerSafety(input);
  assert.equal(JSON.stringify(input), snapshot, 'input must not be mutated');
  assertAllHaveNotes(steps);

  const end = last(steps);
  assert.equal(end.done, true);
  assert.equal(end.safe, true);
  assert.deepEqual(end.need, [
    [7, 4, 3],
    [1, 2, 2],
    [6, 0, 0],
    [0, 1, 1],
    [4, 3, 1]
  ]);
  assert.deepEqual(end.safeSequence, ['P1', 'P3', 'P4', 'P0', 'P2']);
  assert.deepEqual(end.work, [10, 5, 7]);
  assert.deepEqual(end.total, [10, 5, 7]);
});

test('bankerRequest: Silberschatz P1=(1,0,2) granted, P4=(3,3,0) waits, P0=(0,2,0) unsafe rollback', () => {
  // Silberschatz Ch. 8 continuation:
  // 1) P1 requests (1, 0, 2): <= Need (1,2,2) and <= Avail (3,3,2) -> new Avail (2,3,0), safe seq <P1, P3, P4, P0, P2>.
  const baseState = {
    allocation: [
      [0, 1, 0],
      [2, 0, 0],
      [3, 0, 2],
      [2, 1, 1],
      [0, 0, 2]
    ],
    max: [
      [7, 5, 3],
      [3, 2, 2],
      [9, 0, 2],
      [2, 2, 2],
      [4, 3, 3]
    ],
    available: [3, 3, 2]
  };

  const grantSteps = bankerRequest(baseState, 1, [1, 0, 2]);
  assertAllHaveNotes(grantSteps);
  const grantedEnd = last(grantSteps);
  assert.equal(grantedEnd.done, true);
  assert.equal(grantedEnd.granted, true);
  assert.equal(grantedEnd.safe, true);
  assert.deepEqual(grantedEnd.safeSequence, ['P1', 'P3', 'P4', 'P0', 'P2']);
  assert.deepEqual(grantedEnd.available, [2, 3, 0]);
  assert.deepEqual(grantedEnd.allocation[1], [3, 0, 2]);
  assert.deepEqual(grantedEnd.need[1], [0, 2, 0]);

  // 2) Subsequent state after P1=(1,0,2) is granted:
  const postP1 = {
    allocation: grantedEnd.allocation,
    max: grantedEnd.max,
    available: grantedEnd.available
  };

  // P4 requests (3, 3, 0): exceeds Available (2, 3, 0) -> must wait.
  const waitSteps = bankerRequest(postP1, 'P4', [3, 3, 0]);
  assertAllHaveNotes(waitSteps);
  assert.equal(last(waitSteps).granted, false);
  assert.equal(last(waitSteps).reason, 'exceeds-available');

  // P0 requests (0, 2, 0): passes <= Need and <= Avail, yields Avail (2,1,0), which is UNSAFE -> rollback.
  const unsafeSteps = bankerRequest(postP1, 0, [0, 2, 0]);
  assertAllHaveNotes(unsafeSteps);
  const unsafeEnd = last(unsafeSteps);
  assert.equal(unsafeEnd.done, true);
  assert.equal(unsafeEnd.granted, false);
  assert.equal(unsafeEnd.safe, false);
  assert.equal(unsafeEnd.reason, 'unsafe');
  assert.deepEqual(unsafeEnd.available, [2, 3, 0], 'available must roll back on unsafe request');
  assert.deepEqual(unsafeEnd.allocation[0], [0, 1, 0], 'allocation must roll back on unsafe request');

  // P1 requests (2, 0, 0) on baseState: exceeds Need (1, 2, 2) -> denied immediately.
  const exceedNeedSteps = bankerRequest(baseState, 1, [2, 0, 0]);
  assert.equal(last(exceedNeedSteps).granted, false);
  assert.equal(last(exceedNeedSteps).reason, 'exceeds-need');
});

test('bankerSafety: detects unsafe deadlock state cleanly', () => {
  const unsafe = {
    allocation: [
      [1, 0, 1],
      [1, 1, 0],
      [0, 1, 1]
    ],
    max: [
      [3, 2, 2],
      [2, 3, 1],
      [2, 2, 2]
    ],
    available: [0, 0, 1]
  };
  const steps = bankerSafety(unsafe);
  assertAllHaveNotes(steps);
  const end = last(steps);
  assert.equal(end.done, true);
  assert.equal(end.safe, false);
  assert.deepEqual(end.safeSequence, []);
});

// ---------------------------------------------------------------------------
// 2. Memory Allocation (Silberschatz Ch. 9)
// ---------------------------------------------------------------------------

test('memory allocation: Silberschatz fixed partitions [100, 500, 200, 300, 600] & [212, 417, 112, 426]', () => {
  // Silberschatz Ch. 9 Practice Exercise:
  // Partitions: B1=100, B2=500, B3=200, B4=300, B5=600 (total 1700 KB)
  // Processes: P1=212, P2=417, P3=112, P4=426
  const blocks = [100, 500, 200, 300, 600];
  const procs = [212, 417, 112, 426];
  const bSnap = JSON.stringify(blocks);
  const pSnap = JSON.stringify(procs);

  // First Fit: P1->B2(500, waste 288), P2->B5(600, waste 183), P3->B3(200, waste 88), P4->none
  const ff = firstFit(blocks, procs);
  assert.equal(JSON.stringify(blocks), bSnap);
  assert.equal(JSON.stringify(procs), pSnap);
  assertAllHaveNotes(ff);
  const ffEnd = last(ff);
  assert.equal(ffEnd.done, true);
  assert.deepEqual(
    ffEnd.allocations.map((a) => (a.allocated ? a.blockIndex : -1)),
    [1, 4, 2, -1]
  );
  assert.equal(ffEnd.internalFragmentation, 288 + 183 + 88);
  assert.equal(ffEnd.freeMemory, 400);

  // Best Fit: P1->B4(300, waste 88), P2->B2(500, waste 83), P3->B3(200, waste 88), P4->B5(600, waste 174)
  const bf = bestFit(blocks, procs);
  assertAllHaveNotes(bf);
  const bfEnd = last(bf);
  assert.deepEqual(
    bfEnd.allocations.map((a) => (a.allocated ? a.blockIndex : -1)),
    [3, 1, 2, 4]
  );
  assert.equal(bfEnd.internalFragmentation, 88 + 83 + 88 + 174);
  assert.equal(bfEnd.externalFragmentation, 0);
  assert.equal(bfEnd.unallocated.length, 0);

  // Worst Fit: P1->B5(600, waste 388), P2->B2(500, waste 83), P3->B4(300, waste 188), P4->none
  const wf = worstFit(blocks, procs);
  assertAllHaveNotes(wf);
  const wfEnd = last(wf);
  assert.deepEqual(
    wfEnd.allocations.map((a) => (a.allocated ? a.blockIndex : -1)),
    [4, 1, 3, -1]
  );
  assert.equal(wfEnd.internalFragmentation, 388 + 83 + 188);
  assert.equal(wfEnd.freeMemory, 300);
});

test('memory allocation: dynamic hole splitting shows external fragmentation with 0 internal frag', () => {
  // Dynamic splitting on [100, 500, 200, 300, 600] with First Fit:
  // P1(212) splits 500 -> [212 used, 288 free]
  // P2(417) splits 600 -> [417 used, 183 free]
  // P3(112) splits 288 -> [112 used, 176 free]
  // P4(426) fails despite 959 KB free (holes: 100, 176, 200, 300, 183; max hole 300 < 426).
  const ffDyn = firstFit([100, 500, 200, 300, 600], [212, 417, 112, 426], { mode: 'dynamic' });
  assertAllHaveNotes(ffDyn);
  const end = last(ffDyn);
  assert.equal(end.done, true);
  assert.equal(end.internalFragmentation, 0);
  assert.equal(end.usedMemory, 212 + 417 + 112);
  assert.equal(end.freeMemory, 959);
  assert.equal(end.largestFreeHole, 300);
  assert.equal(end.externalFragmentation, 959);
  assert.deepEqual(end.unallocated, [{ id: 'P4', size: 426 }]);
});

// ---------------------------------------------------------------------------
// 3. Disk Scheduling (Silberschatz Ch. 11)
// ---------------------------------------------------------------------------

test('disk scheduling: FCFS, SSTF, SCAN, C-SCAN, LOOK match Silberschatz [98,183,37,122,14,124,65,67] head 53', () => {
  // Silberschatz Ch. 11 Disk Scheduling textbook example:
  // Queue = [98, 183, 37, 122, 14, 124, 65, 67], Head = 53, Cylinders 0..199.
  const queue = [98, 183, 37, 122, 14, 124, 65, 67];
  const qSnap = JSON.stringify(queue);

  // FCFS: 53->98->183->37->122->14->124->65->67 = 640
  const fcfsRes = diskFcfs(queue, 53);
  assert.equal(JSON.stringify(queue), qSnap);
  assertAllHaveNotes(fcfsRes);
  assert.deepEqual(last(fcfsRes).path, [53, 98, 183, 37, 122, 14, 124, 65, 67]);
  assert.equal(last(fcfsRes).totalSeek, 640);

  // SSTF: 53->65->67->37->14->98->122->124->183 = 236
  const sstfRes = diskSstf(queue, 53);
  assertAllHaveNotes(sstfRes);
  assert.deepEqual(last(sstfRes).path, [53, 65, 67, 37, 14, 98, 122, 124, 183]);
  assert.equal(last(sstfRes).totalSeek, 236);

  // SCAN (down toward 0): 53->37->14->0->65->67->98->122->124->183 = 236
  const scanDown = diskScan(queue, 53, { direction: 'down', maxCylinder: 199 });
  assertAllHaveNotes(scanDown);
  assert.deepEqual(last(scanDown).path, [53, 37, 14, 0, 65, 67, 98, 122, 124, 183]);
  assert.equal(last(scanDown).totalSeek, 236);

  // SCAN (up toward 199): 53->65->67->98->122->124->183->199->37->14 = (199-53)+(199-14) = 331
  const scanUp = diskScan(queue, 53, { direction: 'up', maxCylinder: 199 });
  assertAllHaveNotes(scanUp);
  assert.deepEqual(last(scanUp).path, [53, 65, 67, 98, 122, 124, 183, 199, 37, 14]);
  assert.equal(last(scanUp).totalSeek, 331);

  // C-SCAN (up toward 199): 53->65->67->98->122->124->183->199->0->14->37 = 382 (183 excl wrap)
  const cscanUp = diskCscan(queue, 53, { direction: 'up', maxCylinder: 199 });
  assertAllHaveNotes(cscanUp);
  assert.deepEqual(last(cscanUp).path, [53, 65, 67, 98, 122, 124, 183, 199, 0, 14, 37]);
  assert.equal(last(cscanUp).totalSeek, 382);
  assert.equal(last(cscanUp).seekWithoutWrap, 183);

  // LOOK (up): 53->65->67->98->122->124->183->37->14 = (183-53)+(183-14) = 299
  const lookUp = diskLook(queue, 53, { direction: 'up', maxCylinder: 199 });
  assertAllHaveNotes(lookUp);
  assert.deepEqual(last(lookUp).path, [53, 65, 67, 98, 122, 124, 183, 37, 14]);
  assert.equal(last(lookUp).totalSeek, 299);

  // LOOK (down): 53->37->14->65->67->98->122->124->183 = (53-14)+(183-14) = 208
  const lookDown = diskLook(queue, 53, { direction: 'down', maxCylinder: 199 });
  assertAllHaveNotes(lookDown);
  assert.deepEqual(last(lookDown).path, [53, 37, 14, 65, 67, 98, 122, 124, 183]);
  assert.equal(last(lookDown).totalSeek, 208);
});

test('disk scheduling: handles boundary cylinder requests without duplicate stops', () => {
  const cscanWithBounds = diskCscan([0, 199, 40], 100, { direction: 'up', maxCylinder: 199 });
  assert.deepEqual(last(cscanWithBounds).path, [100, 199, 0, 40]);
  assert.deepEqual(last(cscanWithBounds).servedOrder, [199, 0, 40]);
  assert.equal(last(cscanWithBounds).totalSeek, 99 + 199 + 40);
});

// ---------------------------------------------------------------------------
// 4. Producer-Consumer with Semaphores (mutex / empty / full)
// ---------------------------------------------------------------------------

test('producerConsumer: tracks mutex=0 inside critical section and empty+full invariant', () => {
  const ops = ['P', 'P', 'C', 'P', 'C', 'C'];
  const opsSnap = JSON.stringify(ops);
  const steps = producerConsumer(3, ops);
  assert.equal(JSON.stringify(ops), opsSnap);
  assertAllHaveNotes(steps);

  // Verify mutex drops to 0 during critical sections and restores to 1
  assert.ok(steps.some((s) => s.mutex === 0 && s.semaphoreOp === 'wait(mutex)'));
  assert.ok(steps.some((s) => s.mutex === 1 && s.semaphoreOp === 'signal(mutex)'));

  const end = last(steps);
  assert.equal(end.done, true);
  assert.equal(end.mutex, 1);
  assert.equal(end.empty, 3);
  assert.equal(end.full, 0);
  assert.equal(end.count, 0);
  assert.equal(end.producedCount, 3);
  assert.equal(end.consumedCount, 3);
  assert.deepEqual(end.blockedOnEmpty, []);
  assert.deepEqual(end.blockedOnFull, []);
});

test('producerConsumer: blocks on full/empty and wakes FIFO waiters on signal', () => {
  // Buffer full block & wakeup: cap=2, P1, P2 fill buffer; P3 blocks on empty; C1 consumes and wakes P3.
  const fullWake = producerConsumer(2, ['P', 'P', 'P', 'C']);
  assertAllHaveNotes(fullWake);
  assert.ok(fullWake.some((s) => s.blocked && s.blockedOnEmpty.includes('P3')));
  const fwEnd = last(fullWake);
  assert.equal(fwEnd.producedCount, 3);
  assert.equal(fwEnd.consumedCount, 1);
  assert.equal(fwEnd.empty, 0);
  assert.equal(fwEnd.full, 2);
  assert.deepEqual(fwEnd.blockedOnEmpty, []);

  // Empty underflow block & wakeup: cap=2, C1 blocks on full=0; P1 produces and wakes C1.
  const emptyWake = producerConsumer(2, ['C', 'P']);
  assertAllHaveNotes(emptyWake);
  assert.ok(emptyWake.some((s) => s.blocked && s.blockedOnFull.includes('C1')));
  const ewEnd = last(emptyWake);
  assert.equal(ewEnd.producedCount, 1);
  assert.equal(ewEnd.consumedCount, 1);
  assert.equal(ewEnd.empty, 2);
  assert.equal(ewEnd.full, 0);
  assert.deepEqual(ewEnd.blockedOnFull, []);

  // Unresolved overflow stays blocked at trace end
  const overflow = producerConsumer(2, ['P', 'P', 'P']);
  assert.equal(last(overflow).producedCount, 2);
  assert.deepEqual(last(overflow).blockedOnEmpty, ['P3']);
});

// ---------------------------------------------------------------------------
// 5. Validation checks across all engines
// ---------------------------------------------------------------------------

test('os2 engines reject invalid inputs cleanly', () => {
  assert.throws(() => bankerSafety({ allocation: [], max: [], available: [1] }));
  assert.throws(() =>
    bankerSafety({
      allocation: [[3, 0]],
      max: [[2, 1]],
      available: [1, 1]
    })
  );
  assert.throws(() =>
    bankerRequest(
      { allocation: [[0, 1]], max: [[2, 2]], available: [1, 1] },
      5,
      [1, 0]
    )
  );
  assert.throws(() =>
    bankerRequest(
      { allocation: [[0, 1]], max: [[2, 2]], available: [1, 1] },
      0,
      [1]
    )
  );

  assert.throws(() => firstFit([], [100]));
  assert.throws(() => bestFit([100], []));
  assert.throws(() => worstFit([0, 100], [50]));
  assert.throws(() => firstFit([100], [{ id: 'P1', size: 10 }, { id: 'P1', size: 20 }]));

  assert.throws(() => diskFcfs([], 50));
  assert.throws(() => diskSstf([10, 200], 50, { maxCylinder: 199 }));
  assert.throws(() => diskScan([10, 20], 250, { maxCylinder: 199 }));
  assert.throws(() => diskLook([10, 20], 50, { direction: 'sideways' }));

  assert.throws(() => producerConsumer(0, ['P']));
  assert.throws(() => producerConsumer(2, []));
  assert.throws(() => producerConsumer(2, ['X']));
});
