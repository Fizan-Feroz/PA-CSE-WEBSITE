import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fitSize } from '../src/gallery/fitSize.js';

test('fitSize: never upscales when the source already fits', () => {
  assert.deepEqual(fitSize(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fitSize(100, 100, 500), { width: 100, height: 100 });
});

test('fitSize: scales down to the max box, preserving aspect', () => {
  assert.deepEqual(fitSize(1600, 900, 800), { width: 800, height: 450 });
  assert.deepEqual(fitSize(1920, 1080, 640), { width: 640, height: 360 });
});

test('fitSize: square source becomes square within max', () => {
  assert.deepEqual(fitSize(1000, 1000, 500), { width: 500, height: 500 });
});

test('fitSize: max clamps the larger side only', () => {
  assert.deepEqual(fitSize(1000, 100, 200), { width: 200, height: 20 });
});

test('fitSize: extreme aspect ratio still yields at least 1', () => {
  assert.deepEqual(fitSize(1, 1000, 10), { width: 1, height: 10 });
  assert.deepEqual(fitSize(1000, 1, 10), { width: 10, height: 1 });
});

test('fitSize: output is always integers >= 1', () => {
  const cases = [
    [800, 600, 1600],
    [1600, 900, 800],
    [1000, 1000, 500],
    [1920, 1080, 640],
    [1, 1000, 10],
    [1000, 1, 10],
    [3, 7, 5],
    [1000.5, 500.5, 1000]
  ];
  for (const [width, height, max] of cases) {
    const result = fitSize(width, height, max);
    assert.equal(Number.isInteger(result.width), true, `width must be an integer for ${width}x${height}, max=${max}`);
    assert.equal(Number.isInteger(result.height), true, `height must be an integer for ${width}x${height}, max=${max}`);
    assert.ok(result.width >= 1, `width must be >= 1 for ${width}x${height}, max=${max}`);
    assert.ok(result.height >= 1, `height must be >= 1 for ${width}x${height}, max=${max}`);
    assert.ok(result.width <= max, `width must not exceed max (${result.width} > ${max})`);
    assert.ok(result.height <= max, `height must not exceed max (${result.height} > ${max})`);
  }
});

test('fitSize: rejects invalid arguments', () => {
  assert.throws(() => fitSize(0, 100, 100), TypeError);
  assert.throws(() => fitSize(-5, 100, 100), TypeError);
  assert.throws(() => fitSize(100, 0, 100), TypeError);
  assert.throws(() => fitSize(NaN, 100, 100), TypeError);
  assert.throws(() => fitSize(100, Infinity, 100), TypeError);
  assert.throws(() => fitSize(100, 100, 0), TypeError);
  assert.throws(() => fitSize(100, 100, -1), TypeError);
  assert.throws(() => fitSize(100, 100, NaN), TypeError);
});
