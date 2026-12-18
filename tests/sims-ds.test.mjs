import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  avlInsert,
  avlRun,
  bstDelete,
  bstInsert,
  bstRun,
  bstTraverse,
  cqueueDequeue,
  cqueueEnqueue,
  cqueueRun,
  createCQueue,
  createHashTable,
  dllDeleteAt,
  dllDeleteEnd,
  dllDeleteFront,
  dllInsertAt,
  dllInsertEnd,
  dllInsertFront,
  dllRun,
  hashDelete,
  hashInsert,
  hashRun,
  hashSearch,
  heapBuild,
  heapExtract,
  heapInsert,
  heapRun,
  infixToPostfix,
  postfixEval,
  sllDeleteAt,
  sllDeleteEnd,
  sllDeleteFront,
  sllInsertAt,
  sllInsertEnd,
  sllInsertFront,
  sllRun,
  stackPop,
  stackPush,
  stackRun
} from '../src/lab/sims/ds.js';

const last = (arr) => arr[arr.length - 1];

function assertAllHaveNotes(steps) {
  assert.ok(Array.isArray(steps) && steps.length > 0, 'expected non-empty step array');
  for (let i = 0; i < steps.length; i += 1) {
    assert.equal(typeof steps[i].note, 'string', `step ${i} missing note string`);
    assert.ok(steps[i].note.trim().length > 0, `step ${i} note must be non-empty`);
  }
  assert.equal(last(steps).done, true, 'final step must mark done: true');
}

function collectInorder(node, out = []) {
  if (!node) return out;
  collectInorder(node.left, out);
  out.push(node.value);
  collectInorder(node.right, out);
  return out;
}

function assertAvlValid(node) {
  if (!node) return 0;
  const lh = assertAvlValid(node.left);
  const rh = assertAvlValid(node.right);
  assert.ok(Math.abs(lh - rh) <= 1, `AVL balance violated at ${node.value}: |${lh} - ${rh}| > 1`);
  if (node.left) assert.ok(node.left.value < node.value);
  if (node.right) assert.ok(node.right.value > node.value);
  return 1 + Math.max(lh, rh);
}

// ============================================================================
// 1. STACK TESTS (Horowitz, Sahni & Anderson-Freed, Ch. 3)
// ============================================================================

test('stack: LIFO push/pop sequence, overflow, underflow, and purity', () => {
  const initArr = [10, 20];
  const pushSteps = stackPush({ items: initArr, capacity: 3 }, 30);
  assertAllHaveNotes(pushSteps);
  assert.deepEqual(initArr, [10, 20], 'input stack array must not be mutated');
  assert.deepEqual(last(pushSteps).items, [10, 20, 30]);
  assert.equal(last(pushSteps).top, 2);

  // Full stack overflow
  const overflowSteps = stackPush(last(pushSteps), 40);
  assertAllHaveNotes(overflowSteps);
  assert.equal(last(overflowSteps).overflow, true);
  assert.deepEqual(last(overflowSteps).items, [10, 20, 30]);

  // Pop and underflow
  const popSteps = stackPop(last(pushSteps));
  assertAllHaveNotes(popSteps);
  assert.equal(last(popSteps).popped, 30);
  assert.deepEqual(last(popSteps).items, [10, 20]);
  assert.equal(last(popSteps).top, 1);

  const emptyPop = stackPop([]);
  assertAllHaveNotes(emptyPop);
  assert.equal(last(emptyPop).underflow, true);

  // Textbook batch sequence (cap 5): push 10, 20, 30, pop -> 30, push 40, 50, 60, push 70 -> overflow
  const seq = stackRun(
    [
      { op: 'push', value: 10 },
      { op: 'push', value: 20 },
      { op: 'push', value: 30 },
      { op: 'pop' },
      { op: 'push', value: 40 },
      { op: 'push', value: 50 },
      { op: 'push', value: 60 },
      { op: 'push', value: 70 }
    ],
    [],
    5
  );
  assertAllHaveNotes(seq);
  assert.deepEqual(last(seq).items, [10, 20, 40, 50, 60]);
  assert.equal(last(seq).overflow, true);
});

// ============================================================================
// 2. CIRCULAR QUEUE TESTS (VTU BCS304 Lab / Horowitz-Sahni Ch. 3)
// ============================================================================

test('circular queue: wrap-around arithmetic, full overflow, and empty reset', () => {
  const cq = createCQueue(5);
  const snapshot = JSON.stringify(cq);

  // Hand-worked trace (cap=5):
  // Enqueue 10,20,30,40 -> front=0, rear=3, slots=[10,20,30,40,null]
  // Dequeue x2 -> dequeued 10,20; front=2, rear=3, slots=[null,null,30,40,null]
  // Enqueue 50 -> rear=4; Enqueue 60 -> wraps to rear=0; Enqueue 70 -> rear=1
  // Now full: (rear+1)%5 = 2 === front
  const runSteps = cqueueRun(
    [
      { op: 'enqueue', value: 10 },
      { op: 'enqueue', value: 20 },
      { op: 'enqueue', value: 30 },
      { op: 'enqueue', value: 40 },
      { op: 'dequeue' },
      { op: 'dequeue' },
      { op: 'enqueue', value: 50 },
      { op: 'enqueue', value: 60 },
      { op: 'enqueue', value: 70 }
    ],
    5
  );
  assertAllHaveNotes(runSteps);
  const end = last(runSteps);
  assert.equal(end.front, 2);
  assert.equal(end.rear, 1);
  assert.equal(end.count, 5);
  assert.deepEqual(end.slots, [60, 70, 30, 40, 50]);

  // Verify wrap-around step was flagged when 60 landed at index 0
  assert.ok(runSteps.some((s) => s.wrapped && s.activeIndex === 0 && s.slots[0] === 60));

  // Enqueue 80 into full queue triggers overflow without mutating state
  const fullState = { slots: end.slots, capacity: 5, front: end.front, rear: end.rear, count: end.count };
  const over = cqueueEnqueue(fullState, 80);
  assert.equal(last(over).overflow, true);
  assert.deepEqual(last(over).slots, [60, 70, 30, 40, 50]);

  // Drain all 5 elements -> front=-1, rear=-1; next dequeue -> underflow
  const drain = cqueueRun(
    [
      { op: 'enqueue', value: 1 },
      { op: 'enqueue', value: 2 },
      { op: 'dequeue' },
      { op: 'dequeue' }
    ],
    3
  );
  assert.equal(last(drain).front, -1);
  assert.equal(last(drain).rear, -1);
  assert.equal(last(drain).count, 0);

  const emptyDeq = cqueueDequeue(cq);
  assert.equal(last(emptyDeq).underflow, true);
  assert.equal(JSON.stringify(cq), snapshot, 'createCQueue output must remain unmutated');
});

// ============================================================================
// 3. SINGLY & DOUBLY LINKED LISTS (Horowitz-Sahni Ch. 4)
// ============================================================================

test('linked lists: SLL and DLL insert/delete at front, end, and 1-based position', () => {
  const initial = [10, 20, 30];
  const ops = [
    { op: 'insertFront', value: 5 },    // [5, 10, 20, 30]
    { op: 'insertEnd', value: 40 },     // [5, 10, 20, 30, 40]
    { op: 'insertAt', value: 25, pos: 4 }, // [5, 10, 20, 25, 30, 40]
    { op: 'deleteFront' },              // [10, 20, 25, 30, 40]
    { op: 'deleteAt', pos: 3 },         // [10, 20, 30, 40]
    { op: 'deleteEnd' }                 // [10, 20, 30]
  ];

  const sllSteps = sllRun(ops, initial);
  assertAllHaveNotes(sllSteps);
  assert.deepEqual(initial, [10, 20, 30], 'input array must not be mutated');
  assert.deepEqual(last(sllSteps).nodes.map((n) => n.value), [10, 20, 30]);

  // Verify intermediate [5, 10, 20, 25, 30, 40] occurred during SLL run
  assert.ok(
    sllSteps.some(
      (s) => JSON.stringify(s.nodes.map((n) => n.value)) === JSON.stringify([5, 10, 20, 25, 30, 40])
    )
  );

  const dllSteps = dllRun(ops, initial);
  assertAllHaveNotes(dllSteps);
  assert.deepEqual(last(dllSteps).nodes.map((n) => n.value), [10, 20, 30]);
  assert.equal(last(dllSteps).kind, 'dll');

  // Single-op checks on SLL & DLL
  assert.deepEqual(last(sllInsertFront([20, 30], 10)).nodes.map((n) => n.value), [10, 20, 30]);
  assert.deepEqual(last(sllInsertEnd([10, 20], 30)).nodes.map((n) => n.value), [10, 20, 30]);
  assert.deepEqual(last(sllInsertAt([10, 30], 20, 2)).nodes.map((n) => n.value), [10, 20, 30]);
  assert.deepEqual(last(sllDeleteFront([10, 20, 30])).nodes.map((n) => n.value), [20, 30]);
  assert.deepEqual(last(sllDeleteEnd([10, 20, 30])).nodes.map((n) => n.value), [10, 20]);
  assert.deepEqual(last(sllDeleteAt([10, 20, 30], 2)).nodes.map((n) => n.value), [10, 30]);

  assert.deepEqual(last(dllInsertFront([20], 10)).nodes.map((n) => n.value), [10, 20]);
  assert.deepEqual(last(dllInsertEnd([10], 20)).nodes.map((n) => n.value), [10, 20]);
  assert.deepEqual(last(dllInsertAt([10, 30], 20, 2)).nodes.map((n) => n.value), [10, 20, 30]);
  assert.deepEqual(last(dllDeleteFront([10, 20])).nodes.map((n) => n.value), [20]);
  assert.deepEqual(last(dllDeleteEnd([10, 20])).nodes.map((n) => n.value), [10]);
  assert.deepEqual(last(dllDeleteAt([10, 20, 30], 2)).nodes.map((n) => n.value), [10, 30]);

  // Empty underflow
  assert.equal(last(sllDeleteFront([])).underflow, true);
  assert.equal(last(dllDeleteEnd([])).underflow, true);
  assert.equal(last(sllDeleteAt([], 1)).underflow, true);
});

// ============================================================================
// 4. BINARY SEARCH TREE TESTS (CLRS Ch. 12)
// ============================================================================

test('BST: CLRS insert, inorder/preorder/postorder, and 0/1/2-child deletion', () => {
  // Hand-computed CLRS BST: [50, 30, 70, 20, 40, 60, 80]
  const buildSteps = bstRun(
    [50, 30, 70, 20, 40, 60, 80].map((v) => ({ op: 'insert', value: v })),
    []
  );
  assertAllHaveNotes(buildSteps);
  const root = last(buildSteps).tree;
  const rootSnapshot = JSON.stringify(root);

  const inSteps = bstTraverse(root, 'inorder');
  const preSteps = bstTraverse(root, 'preorder');
  const postSteps = bstTraverse(root, 'postorder');
  assertAllHaveNotes(inSteps);
  assertAllHaveNotes(preSteps);
  assertAllHaveNotes(postSteps);

  assert.deepEqual(last(inSteps).traversal, [20, 30, 40, 50, 60, 70, 80]);
  assert.deepEqual(last(preSteps).traversal, [50, 30, 20, 40, 70, 60, 80]);
  assert.deepEqual(last(postSteps).traversal, [20, 40, 30, 60, 80, 70, 50]);

  // Insert 65 under 60 -> 60 now has 1 child (65)
  const with65 = last(bstInsert(root, 65)).tree;
  assert.equal(JSON.stringify(root), rootSnapshot, 'input BST root must not be mutated');

  // Case 1: Delete leaf 20
  const afterLeaf = last(bstDelete(with65, 20)).tree;
  assert.deepEqual(collectInorder(afterLeaf), [30, 40, 50, 60, 65, 70, 80]);

  // Case 2: Delete 1-child node 60 (promotes 65)
  const afterOneChild = last(bstDelete(afterLeaf, 60)).tree;
  assert.deepEqual(collectInorder(afterOneChild), [30, 40, 50, 65, 70, 80]);
  assert.equal(afterOneChild.right.left.value, 65);

  // Case 3: Delete 2-child root 50 -> replaced by inorder successor 65
  const afterTwoChild = last(bstDelete(afterOneChild, 50)).tree;
  assert.equal(afterTwoChild.value, 65);
  assert.equal(afterTwoChild.left.value, 30);
  assert.equal(afterTwoChild.right.value, 70);
  assert.equal(afterTwoChild.right.left, null);
  assert.deepEqual(collectInorder(afterTwoChild), [30, 40, 65, 70, 80]);

  // Missing key deletion
  const missing = bstDelete(afterTwoChild, 999);
  assert.equal(last(missing).found, false);
});

// ============================================================================
// 5. AVL TREE TESTS (Weiss Ch. 4: LL, RR, LR, RL rotations)
// ============================================================================

test('AVL: all 4 single/double rotations (LL, RR, LR, RL) and multi-rotation sequence', () => {
  // LL: 30, 20, 10 -> Right rotate at 30 -> root 20(10, 30)
  const ll = avlRun([30, 20, 10]);
  assertAllHaveNotes(ll);
  assert.deepEqual(last(ll).rotationsApplied, ['LL']);
  assert.equal(last(ll).tree.value, 20);
  assert.equal(last(ll).tree.left.value, 10);
  assert.equal(last(ll).tree.right.value, 30);
  assertAvlValid(last(ll).tree);

  // RR: 10, 20, 30 -> Left rotate at 10 -> root 20(10, 30)
  const rr = avlRun([10, 20, 30]);
  assertAllHaveNotes(rr);
  assert.deepEqual(last(rr).rotationsApplied, ['RR']);
  assert.equal(last(rr).tree.value, 20);
  assert.equal(last(rr).tree.left.value, 10);
  assert.equal(last(rr).tree.right.value, 30);
  assertAvlValid(last(rr).tree);

  // LR: 30, 10, 20 -> Left rotate 10, then Right rotate 30 -> root 20(10, 30)
  const lr = avlRun([30, 10, 20]);
  assertAllHaveNotes(lr);
  assert.deepEqual(last(lr).rotationsApplied, ['LR']);
  assert.ok(lr.some((s) => s.phase === 'rotate-1' && s.rotation === 'LR'));
  assert.ok(lr.some((s) => s.phase === 'rotate-2' && s.rotation === 'LR'));
  assert.equal(last(lr).tree.value, 20);
  assert.equal(last(lr).tree.left.value, 10);
  assert.equal(last(lr).tree.right.value, 30);
  assertAvlValid(last(lr).tree);

  // RL: 10, 30, 20 -> Right rotate 30, then Left rotate 10 -> root 20(10, 30)
  const rl = avlRun([10, 30, 20]);
  assertAllHaveNotes(rl);
  assert.deepEqual(last(rl).rotationsApplied, ['RL']);
  assert.ok(rl.some((s) => s.phase === 'rotate-1' && s.rotation === 'RL'));
  assert.ok(rl.some((s) => s.phase === 'rotate-2' && s.rotation === 'RL'));
  assert.equal(last(rl).tree.value, 20);
  assert.equal(last(rl).tree.left.value, 10);
  assert.equal(last(rl).tree.right.value, 30);
  assertAvlValid(last(rl).tree);

  // Textbook multi-rotation [10, 20, 30, 40, 50, 25]: RR at 10, RR at 30, RL at 20 -> root 30
  const multi = avlRun([10, 20, 30, 40, 50, 25]);
  assertAllHaveNotes(multi);
  assert.deepEqual(last(multi).rotationsApplied, ['RR', 'RR', 'RL']);
  const mRoot = last(multi).tree;
  assert.equal(mRoot.value, 30);
  assert.equal(mRoot.left.value, 20);
  assert.equal(mRoot.left.left.value, 10);
  assert.equal(mRoot.left.right.value, 25);
  assert.equal(mRoot.right.value, 40);
  assert.equal(mRoot.right.right.value, 50);
  assertAvlValid(mRoot);

  // Mirror multi-rotation [50, 40, 30, 20, 10, 35]: LL at 50, LL at 30, LR at 40 -> root 30
  const mirror = avlRun([50, 40, 30, 20, 10, 35]);
  assert.deepEqual(last(mirror).rotationsApplied, ['LL', 'LL', 'LR']);
  assert.equal(last(mirror).tree.value, 30);
  assertAvlValid(last(mirror).tree);

  // Purity check on single avlInsert
  const before = JSON.stringify(mRoot);
  const afterSingle = avlInsert(mRoot, 28);
  assert.equal(JSON.stringify(mRoot), before, 'input AVL root must not be mutated');
  assertAvlValid(last(afterSingle).tree);
});

// ============================================================================
// 6. BINARY HEAP TESTS (CLRS Ch. 6 / Weiss Ch. 6)
// ============================================================================

test('binary heap: Min-Heap insert/extract and CLRS Max-Heap bottom-up build', () => {
  // Min-heap [10, 15, 20, 17, 25] -> insert 8 -> [8, 15, 10, 17, 25, 20] -> extract -> 8, [10, 15, 20, 17, 25]
  const minArr = [10, 15, 20, 17, 25];
  const minSteps = heapRun([{ op: 'insert', value: 8 }], 'min', minArr);
  assertAllHaveNotes(minSteps);
  assert.deepEqual(minArr, [10, 15, 20, 17, 25], 'input heap array must not be mutated');
  assert.deepEqual(last(minSteps).items, [8, 15, 10, 17, 25, 20]);

  const extMin = heapExtract({ mode: 'min', items: last(minSteps).items });
  assertAllHaveNotes(extMin);
  assert.equal(last(extMin).extracted, 8);
  assert.deepEqual(last(extMin).items, [10, 15, 20, 17, 25]);

  // CLRS Fig 6.3 Max-Heap bottom-up build on [4, 1, 3, 2, 16, 9, 10, 14, 8, 7]
  const clrsArr = [4, 1, 3, 2, 16, 9, 10, 14, 8, 7];
  const maxBuild = heapBuild(clrsArr, 'max');
  assertAllHaveNotes(maxBuild);
  assert.deepEqual(clrsArr, [4, 1, 3, 2, 16, 9, 10, 14, 8, 7], 'input array must not be mutated');
  assert.deepEqual(last(maxBuild).items, [16, 14, 10, 8, 7, 9, 3, 2, 4, 1]);

  // Extract max -> 16, remaining [14, 8, 10, 4, 7, 9, 3, 2, 1]
  const extMax = heapExtract({ mode: 'max', items: last(maxBuild).items });
  assert.equal(last(extMax).extracted, 16);
  assert.deepEqual(last(extMax).items, [14, 8, 10, 4, 7, 9, 3, 2, 1]);

  // Insert 15 into max-heap
  const insMax = heapInsert([14, 8, 10, 4], 15, 'max');
  assert.deepEqual(last(insMax).items, [15, 14, 10, 4, 8]);

  // Empty extract underflow
  assert.equal(last(heapExtract([], 'min')).underflow, true);
});

// ============================================================================
// 7. HASHING TESTS (CLRS Ch. 11: Linear Probing & Separate Chaining)
// ============================================================================

test('hashing: CLRS linear probing, tombstone delete/reuse, and separate chaining', () => {
  // CLRS Ch. 11.4 Linear Probing: m=11, keys=[10, 22, 31, 4, 15, 28, 17, 88, 59]
  const linSteps = hashRun([10, 22, 31, 4, 15, 28, 17, 88, 59], 11, 'linear');
  assertAllHaveNotes(linSteps);
  const linEnd = last(linSteps);
  assert.deepEqual(linEnd.slots, [22, 88, null, null, 4, 15, 28, 17, 59, 31, 10]);
  assert.deepEqual(linEnd.probeSequence, [4, 5, 6, 7, 8]); // 59 % 11 = 4 -> collides 4,5,6,7 -> lands at 8

  // Delete 15 (slot 5 becomes DELETED), search 59 still succeeds, insert 37 (37%11=4) reuses slot 5
  const state1 = { mode: 'linear', size: 11, slots: linEnd.slots };
  const snap1 = JSON.stringify(state1);
  const delSteps = hashDelete(state1, 15);
  assert.equal(JSON.stringify(state1), snap1, 'hashDelete must not mutate input');
  assert.equal(last(delSteps).slots[5], 'DELETED');

  const state2 = { mode: 'linear', size: 11, slots: last(delSteps).slots };
  const found59 = hashSearch(state2, 59);
  assert.equal(last(found59).found, true);
  assert.equal(last(found59).activeSlot, 8);

  const ins37 = hashInsert(state2, 37);
  assert.equal(last(ins37).slots[5], 37);

  // Overflow on full table
  const fullTbl = createHashTable(3, 'linear');
  const fullRun = hashRun([1, 4, 7, 10], 3, 'linear');
  assert.equal(last(fullRun).overflow, true);
  assert.deepEqual(fullTbl.slots, [null, null, null]);

  // Separate Chaining: m=7, keys=[50, 700, 76, 85, 92, 73, 101]
  // 50%7=1, 700%7=0, 76%7=6, 85%7=1, 92%7=1, 73%7=3, 101%7=3
  const chainSteps = hashRun([50, 700, 76, 85, 92, 73, 101], 7, 'chaining');
  assertAllHaveNotes(chainSteps);
  assert.deepEqual(last(chainSteps).slots, [
    [700],
    [50, 85, 92],
    [],
    [73, 101],
    [],
    [],
    [76]
  ]);
  const chState = { mode: 'chaining', size: 7, slots: last(chainSteps).slots };
  assert.equal(last(hashSearch(chState, 92)).found, true);
  assert.equal(last(hashSearch(chState, 999)).found, false);
  assert.deepEqual(last(hashDelete(chState, 85)).slots[1], [50, 92]);
});

// ============================================================================
// 8. INFIX TO POSTFIX & POSTFIX EVALUATION (Horowitz-Sahni / CLRS)
// ============================================================================

test('expressions: infixToPostfix precedence/associativity and postfixEval stack trace', () => {
  // Horowitz & Sahni precedence mix: A + B * C - D / E ^ F -> A B C * + D E F ^ / -
  const conv1 = infixToPostfix('A + B * C - D / E ^ F');
  assertAllHaveNotes(conv1);
  assert.equal(last(conv1).postfix, 'A B C * + D E F ^ / -');
  assert.deepEqual(last(conv1).stack, []);

  // Verify stack state at intermediate step when '*' is scanned (index 3)
  assert.deepEqual(conv1[4].stack, ['+', '*']);
  assert.equal(conv1[4].postfix, 'A B');

  // Parentheses: ((A + B) - C * (D / E)) + F -> A B + C D E / * - F +
  const conv2 = infixToPostfix('((A + B) - C * (D / E)) + F');
  assert.equal(last(conv2).postfix, 'A B + C D E / * - F +');

  // Right-associative exponentiation: A ^ B ^ C * D -> A B C ^ ^ D *
  const conv3 = infixToPostfix('A ^ B ^ C * D');
  assert.equal(last(conv3).postfix, 'A B C ^ ^ D *');

  // Postfix evaluation (Horowitz-Sahni): 6 2 3 + - 3 8 2 / + * 2 ^ 3 + = 52
  const eval1 = postfixEval('6 2 3 + - 3 8 2 / + * 2 ^ 3 +');
  assertAllHaveNotes(eval1);
  assert.equal(last(eval1).result, 52);
  assert.deepEqual(last(eval1).stack, [52]);

  // Verify intermediate operand stack after '+' on 2,3 (step 4) and '-' on 6,5 (step 5)
  assert.deepEqual(eval1[4].stack, [6, 5]);
  assert.deepEqual(eval1[5].stack, [1]);

  // Compact single-digit VTU lab example: 231*+9- => 2 + 3*1 - 9 = -4
  const eval2 = postfixEval('231*+9-');
  assert.equal(last(eval2).result, -4);

  // Round-trip numeric infix -> postfix -> eval: (10 + 20) * (30 - 5) / 5 = 150
  const numPostfix = last(infixToPostfix('(10 + 20) * (30 - 5) / 5')).postfix;
  assert.equal(numPostfix, '10 20 + 30 5 - * 5 /');
  assert.equal(last(postfixEval(numPostfix)).result, 150);

  // Negative single number & multi-digit negative operand
  assert.equal(last(postfixEval('-5')).result, -5);
  assert.equal(last(postfixEval('-5 3 +')).result, -2);
});

// ============================================================================
// 9. INPUT VALIDATION TESTS
// ============================================================================

test('all DS simulation functions throw clear errors on invalid inputs', () => {
  assert.throws(() => stackPush({ items: [1], capacity: 0 }, 2));
  assert.throws(() => stackPush([1, 2], NaN));
  assert.throws(() => stackRun([{ op: 'unknown' }]));

  assert.throws(() => createCQueue(0));
  assert.throws(() => cqueueEnqueue(createCQueue(3), ''));

  assert.throws(() => sllInsertAt([10, 20], 5, 0));
  assert.throws(() => sllInsertAt([10, 20], 5, 4));
  assert.throws(() => dllDeleteAt([10, 20], 3));

  assert.throws(() => bstInsert(null, Infinity));
  assert.throws(() => bstDelete(null, NaN));
  assert.throws(() => bstTraverse(null, 'levelorder'));

  assert.throws(() => avlInsert(null, 'bad'));
  assert.throws(() => avlRun('not-array'));

  assert.throws(() => heapInsert([1, 2], 3, 'median'));
  assert.throws(() => heapBuild([1, NaN], 'min'));

  assert.throws(() => createHashTable(1, 'linear'));
  assert.throws(() => hashInsert(createHashTable(5, 'linear'), 3.5));

  assert.throws(() => infixToPostfix(''));
  assert.throws(() => infixToPostfix('(A + B'));
  assert.throws(() => infixToPostfix('A + * B'));
  assert.throws(() => infixToPostfix('A + B )'));
  assert.throws(() => infixToPostfix('A +'));

  assert.throws(() => postfixEval(''));
  assert.throws(() => postfixEval('5 +'));
  assert.throws(() => postfixEval('5 0 /'));
  assert.throws(() => postfixEval('5 3'));
});
