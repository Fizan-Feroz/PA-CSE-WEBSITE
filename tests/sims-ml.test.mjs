import { test } from 'node:test';
import assert from 'node:assert/strict';

import { rng, kmeans, knn, perceptron, linearRegression, entropy, id3 } from '../src/lab/sims/ml.js';

const last = (a) => a[a.length - 1];

test('kmeans: classic 1-D example {2,3,4,10,11,12,20,25,30}, k=2, init 2 and 4', () => {
  // Hand-worked: means go (2,4) -> (2.5,16) -> (3,18) -> (4.75,19.6) -> (7,25) -> stable.
  const pts = [2, 4, 10, 12, 3, 20, 30, 11, 25];
  const copy = [...pts];
  const steps = kmeans(pts, 2, { init: [2, 4] });
  assert.deepEqual(pts, copy, 'input not mutated');
  assert.deepEqual(steps[1].centroids, [[2.5], [16]]);
  assert.deepEqual(steps[2].centroids, [[3], [18]]);
  assert.deepEqual(steps[3].centroids, [[4.75], [19.6]]);
  assert.deepEqual(steps[4].centroids, [[7], [25]]);
  const fin = last(steps);
  assert.equal(fin.done, true);
  assert.equal(fin.moved, false);
  assert.deepEqual(fin.centroids, [[7], [25]]);
  assert.equal(fin.iteration, 5);
});

test('kmeans: seeded init is deterministic; bad input returns error', () => {
  const pts = [[1, 1], [1, 2], [8, 8], [9, 8]];
  assert.deepEqual(kmeans(pts, 2, { seed: 7 }), kmeans(pts, 2, { seed: 7 }));
  assert.ok(kmeans(pts, 9).error);
  assert.ok(kmeans([], 1).error);
  assert.ok(kmeans([[1, 2], [3]], 1).error);
  assert.deepEqual(rng(3)(), rng(3)());
});

test('knn: 1-D samples, query 5, k=3 votes by hand', () => {
  // distances to 5: A(1)=4, A(2)=3, B(6)=1, B(8)=3, A(4)=1 -> nearest 3: B(6) d1, A(4) d1, then A(2) d3 (index before B(8)).
  const samples = [
    { x: [1], label: 'A' }, { x: [2], label: 'A' }, { x: [6], label: 'B' },
    { x: [8], label: 'B' }, { x: [4], label: 'A' }
  ];
  const steps = knn(samples, [5], 3);
  const fin = last(steps);
  assert.equal(fin.done, true);
  assert.deepEqual(fin.neighbours.map((n) => n.index), [2, 4, 1]);
  assert.deepEqual(fin.votes, { B: 1, A: 2 });
  assert.equal(fin.predicted, 'A');
  assert.ok(knn(samples, [5], 0).error);
  assert.ok(knn(samples, [5, 5], 1).error);
});

test('perceptron: AND gate, lr 1, zero start, step at net>=0', () => {
  // Hand-worked over epochs 1..5 -> w=(2,1), b=-3; epoch 6 has zero errors.
  const and = [{ x: [0, 0], y: 0 }, { x: [0, 1], y: 0 }, { x: [1, 0], y: 0 }, { x: [1, 1], y: 1 }];
  const steps = perceptron(and, { lr: 1, epochs: 20 });
  const fin = last(steps);
  assert.equal(fin.done, true);
  assert.deepEqual(fin.weights, [2, 1]);
  assert.equal(fin.bias, -3);
  assert.equal(fin.epoch, 6);
  assert.equal(fin.errorsInEpoch, 0);
  // First update: epoch 1 sample (0,0) outputs 1 (net 0), target 0 -> bias -1.
  assert.equal(steps[1].bias, -1);
  assert.deepEqual(steps[4].weights, [1, 1]);
  assert.ok(perceptron([{ x: [1], y: 2 }]).error);
});

test('linearRegression: points (1,3),(2,5),(3,7), lr 0.1 first step by hand', () => {
  // gradW = (2/3)(-3-10-21) = -22.6667, gradB = (2/3)(-15) = -10 -> w=2.2667, b=1; initial MSE = 83/3.
  const pts = [[1, 3], [2, 5], [3, 7]];
  const steps = linearRegression(pts, { lr: 0.1, epochs: 1 });
  assert.equal(steps[0].mse, 27.6667);
  assert.equal(steps[1].gradW, -22.6667);
  assert.equal(steps[1].gradB, -10);
  assert.equal(steps[1].w, 2.2667);
  assert.equal(steps[1].b, 1);

  const fit = last(linearRegression(pts, { lr: 0.05, epochs: 200 }));
  assert.ok(fit.mse < steps[0].mse);
  assert.ok(Math.abs(fit.w - 2) < 0.2);

  assert.ok(linearRegression(pts, { lr: 100, epochs: 200 }).some((s) => s.w === null));
  assert.ok(linearRegression([[1, 1]]).error);
});

test('entropy: textbook values', () => {
  assert.equal(entropy(['a', 'a']), 0);
  assert.equal(entropy(['a', 'b']), 1);
  // Mitchell PlayTennis: 9 Yes / 5 No -> 0.940
  assert.equal(entropy([...Array(9).fill('Yes'), ...Array(5).fill('No')]).toFixed(3), '0.940');
});

test('id3: Mitchell PlayTennis gains and tree', () => {
  // Mitchell, Machine Learning, Table 3.2: Gain(Outlook)=0.247, Humidity=0.152, Wind=0.048, Temperature=0.029.
  const T = 'PlayTennis';
  const raw = [
    'Sunny Hot High Weak No', 'Sunny Hot High Strong No', 'Overcast Hot High Weak Yes', 'Rain Mild High Weak Yes',
    'Rain Cool Normal Weak Yes', 'Rain Cool Normal Strong No', 'Overcast Cool Normal Strong Yes', 'Sunny Mild High Weak No',
    'Sunny Cool Normal Weak Yes', 'Rain Mild Normal Weak Yes', 'Sunny Mild Normal Strong Yes', 'Overcast Mild High Strong Yes',
    'Overcast Hot Normal Weak Yes', 'Rain Mild High Strong No'
  ];
  const rows = raw.map((l) => {
    const [Outlook, Temperature, Humidity, Wind, y] = l.split(' ');
    return { Outlook, Temperature, Humidity, Wind, [T]: y };
  });
  const snapshot = JSON.stringify(rows);
  const steps = id3(rows, ['Outlook', 'Temperature', 'Humidity', 'Wind'], T);
  assert.equal(JSON.stringify(rows), snapshot, 'input not mutated');
  const root = steps[0];
  assert.equal(root.entropy, 0.9403);
  const g = Object.fromEntries(root.gains.map((x) => [x.attribute, x.gain.toFixed(3)]));
  assert.deepEqual(g, { Outlook: '0.247', Temperature: '0.029', Humidity: '0.152', Wind: '0.048' });
  assert.equal(root.chosen, 'Outlook');

  const fin = last(steps);
  assert.equal(fin.done, true);
  assert.deepEqual(fin.tree, {
    attribute: 'Outlook',
    branches: {
      Overcast: { leaf: 'Yes' },
      Rain: { attribute: 'Wind', branches: { Strong: { leaf: 'No' }, Weak: { leaf: 'Yes' } } },
      Sunny: { attribute: 'Humidity', branches: { High: { leaf: 'No' }, Normal: { leaf: 'Yes' } } }
    }
  });
  assert.ok(id3([], ['a'], 't').error);
  assert.ok(id3([{ a: 1 }], ['a'], 't').error);
});
