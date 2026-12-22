import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheSim, boothMultiply, restoringDivide, pipelineSim, parseInstruction } from '../src/lab/sims/comporg.js';

const last = (a) => a[a.length - 1];
const seq = [0, 8, 0, 6, 8]; // Patterson & Hennessy 4-block cache example

test('cache: direct-mapped 4 blocks, 0 8 0 6 8 -> 5 misses (P&H)', () => {
  const s = cacheSim({ addresses: seq, blocks: 4, blockSize: 1, ways: 1 });
  assert.equal(last(s).misses, 5);
  assert.equal(last(s).hits, 0);
  assert.equal(last(s).done, true);
  assert.equal(s[0].tagBits, 14);
  assert.equal(s[1].index, 0); // 8 mod 4 = 0
  assert.equal(s[1].tag, 2);
});

test('cache: 2-way LRU, same sequence -> 4 misses 1 hit (P&H)', () => {
  const s = cacheSim({ addresses: seq, blocks: 4, blockSize: 1, ways: 2 });
  assert.deepEqual(s.map((x) => x.hit), [false, false, true, false, false]);
  assert.deepEqual(s[3].evicted, { tag: 4, block: 8 }); // 6 evicts LRU block 8 (set 0)
});

test('cache: fully associative -> 3 misses 2 hits (P&H)', () => {
  const s = cacheSim({ addresses: seq, blocks: 4, blockSize: 1, ways: 'full' });
  assert.deepEqual(s.map((x) => x.hit), [false, false, true, false, true]);
  assert.equal(last(s).indexBits, 0);
});

test('cache: tag/index/offset split, 16-bit, 8 sets, 16-byte block', () => {
  const s = cacheSim({ addresses: ['0x1234'], blocks: 8, blockSize: 16, ways: 1 });
  // 0x1234 = 0001 0010 0011 0100: offset 0100=4, index 011=3, tag 0001 0010 0 = 36
  assert.equal(s[0].offset, 4);
  assert.equal(s[0].index, 3);
  assert.equal(s[0].tag, 0x24);
  assert.equal(s[0].tagBits, 9);
});

test('cache: bad input returns error and input not mutated', () => {
  const addrs = [1, 2];
  assert.ok(cacheSim({ addresses: addrs, blocks: 3, blockSize: 1, ways: 1 }).error);
  assert.ok(cacheSim({ addresses: [70000], blocks: 4, blockSize: 1, ways: 1 }).error);
  assert.ok(cacheSim({ addresses: [], blocks: 4, blockSize: 1, ways: 1 }).error);
  assert.ok(cacheSim(null).error);
  cacheSim({ addresses: addrs, blocks: 4, blockSize: 1, ways: 2 });
  assert.deepEqual(addrs, [1, 2]);
});

test('booth: 7 x 3 (4-bit) = 21, A:Q = 0001 0101', () => {
  const s = boothMultiply(7, 3, 4);
  assert.equal(s.length, 5);
  assert.equal(last(s).A, '0001');
  assert.equal(last(s).Q, '0101');
  assert.equal(last(s).product, 21);
});

test('booth: -3 x 2 (4-bit) = -6, A:Q = 1111 1010', () => {
  const s = boothMultiply(-3, 2, 4);
  assert.equal(last(s).A + last(s).Q, '11111010');
  assert.equal(last(s).product, -6);
});

test('booth: exhaustive 4-bit products and errors', () => {
  for (let a = -8; a <= 7; a++) for (let b = -8; b <= 7; b++) assert.equal(last(boothMultiply(a, b, 4)).product, a * b + 0, `${a}x${b}`);
  assert.ok(boothMultiply(8, 1, 4).error);
  assert.ok(boothMultiply(1.5, 1, 4).error);
  assert.ok(boothMultiply(1, 1, 40).error);
});

test('restoring division: 7 / 2 = 3 rem 1 (4-bit), A ends 00001, Q 0011', () => {
  const s = restoringDivide(7, 2, 4);
  assert.equal(last(s).quotient, 3);
  assert.equal(last(s).remainder, 1);
  assert.equal(last(s).Q, '0011');
  assert.equal(last(s).A, '00001');
  assert.equal(s.filter((x) => x.restored).length, 2); // steps 1 and 2 restore (A=0,0 then 0,1 minus 2 <0)
});

test('restoring division: exhaustive 4-bit and errors', () => {
  for (let a = 0; a < 16; a++) for (let b = 1; b < 16; b++) {
    const r = last(restoringDivide(a, b, 4));
    assert.equal(r.quotient, Math.floor(a / b));
    assert.equal(r.remainder, a % b);
  }
  assert.ok(restoringDivide(5, 0, 4).error);
  assert.ok(restoringDivide(-1, 2, 4).error);
  assert.ok(restoringDivide(16, 2, 4).error);
});

test('pipeline: parse instructions', () => {
  assert.deepEqual(parseInstruction('lw r1, 0(r2)'), { text: 'lw r1, 0(r2)', op: 'lw', dest: 'r1', srcs: ['r2'] });
  assert.deepEqual(parseInstruction('sw $t1, 4($t2)').srcs, ['t1', 't2']);
  assert.ok(parseInstruction('nonsense here').error);
  assert.ok(parseInstruction('').error);
});

test('pipeline: independent instructions, no stalls, 4 instr = 8 cycles', () => {
  const s = pipelineSim({ instructions: ['add r1, r2, r3', 'add r4, r5, r6', 'add r7, r8, r9', 'add r10, r11, r12'], forwarding: false });
  assert.equal(last(s).totalCycles, 8);
  assert.equal(last(s).totalStalls, 0);
  assert.equal(s.length, 8);
});

test('pipeline: RAW add->sub without forwarding = 2 stalls (H&P), 8 cycles', () => {
  const s = pipelineSim({ instructions: ['add r1, r2, r3', 'sub r4, r1, r5'], forwarding: false });
  assert.equal(last(s).totalStalls, 2);
  assert.equal(last(s).totalCycles, 8);
  assert.deepEqual(last(s).timeline[0].cells, ['IF', 'ID', 'EX', 'MEM', 'WB']);
  assert.deepEqual(last(s).timeline[1].cells, ['', 'IF', 'ID', 'ID', 'ID', 'EX', 'MEM', 'WB'].slice(0, 8));
  assert.equal(last(s).hazards[0].reg, 'r1');
});

test('pipeline: forwarding removes ALU stall, load-use costs 1', () => {
  const alu = pipelineSim({ instructions: ['add r1, r2, r3', 'sub r4, r1, r5'], forwarding: true });
  assert.equal(last(alu).totalStalls, 0);
  assert.equal(last(alu).totalCycles, 6);
  const ld = pipelineSim({ instructions: ['lw r1, 0(r2)', 'add r3, r1, r4'], forwarding: true });
  assert.equal(last(ld).totalStalls, 1);
  assert.equal(last(ld).totalCycles, 7);
});

test('pipeline: purity and errors', () => {
  const ins = ['add r1, r2, r3', 'sub r4, r1, r5'];
  pipelineSim({ instructions: ins, forwarding: false });
  assert.deepEqual(ins, ['add r1, r2, r3', 'sub r4, r1, r5']);
  assert.ok(pipelineSim({ instructions: [], forwarding: true }).error);
  assert.ok(pipelineSim({ instructions: ['bogus'], forwarding: true }).error);
});
