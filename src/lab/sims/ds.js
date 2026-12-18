// Pure step-by-step Data Structures simulation engines (VTU BCS304).
// Every exported function is pure (never mutates inputs) and returns an array
// of step states: [{ ...state, note: 'plain-English explanation', done: boolean }].

function assertIntRange(val, label, min = -Infinity, max = Infinity) {
  if (typeof val !== 'number' || !Number.isInteger(val) || val < min || val > max) {
    throw new Error(`${label} must be an integer${min > -Infinity ? ` >= ${min}` : ''}${max < Infinity ? ` <= ${max}` : ''}.`);
  }
}

function assertFiniteNum(val, label = 'Value') {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`${label} must be a finite number.`);
  }
}

function assertValue(val, label = 'Value') {
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) throw new Error(`${label} must be a finite number.`);
    return val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) throw new Error(`${label} cannot be empty.`);
    return trimmed;
  }
  throw new Error(`${label} must be a finite number or non-empty string.`);
}

function markLastDone(steps) {
  return steps.map((step, i) => ({
    ...step,
    done: i === steps.length - 1
  }));
}

// ============================================================================
// 1. STACK (LIFO)
// ============================================================================

function normalizeStack(state) {
  if (Array.isArray(state)) {
    const items = state.map((v, i) => assertValue(v, `Stack item ${i}`));
    const capacity = Math.max(6, items.length);
    return { items, capacity };
  }
  if (!state || typeof state !== 'object' || !Array.isArray(state.items)) {
    throw new Error('Stack state must be an array or { items, capacity }.');
  }
  const capacity = state.capacity ?? Math.max(6, state.items.length);
  assertIntRange(capacity, 'Stack capacity', 1, 20);
  if (state.items.length > capacity) {
    throw new Error(`Stack items (${state.items.length}) exceed capacity (${capacity}).`);
  }
  const items = state.items.map((v, i) => assertValue(v, `Stack item ${i}`));
  return { items, capacity };
}

function makeStackStep(items, capacity, overrides = {}) {
  return {
    items: [...items],
    capacity,
    top: items.length - 1,
    activeIndex: null,
    popped: null,
    overflow: false,
    underflow: false,
    status: 'idle',
    done: false,
    note: '',
    ...overrides
  };
}

export function stackPush(state, rawValue) {
  const { items, capacity } = normalizeStack(state);
  const value = assertValue(rawValue, 'Push value');
  const top = items.length - 1;
  const steps = [
    makeStackStep(items, capacity, {
      activeIndex: top >= 0 ? top : null,
      status: 'check',
      note: `Check stack overflow: top = ${top}, capacity = ${capacity} (max index ${capacity - 1}).`
    })
  ];

  if (items.length >= capacity) {
    steps.push(
      makeStackStep(items, capacity, {
        activeIndex: top,
        overflow: true,
        status: 'overflow',
        done: true,
        note: `Stack Overflow: top (${top}) == capacity - 1 (${capacity - 1}), cannot push ${value}.`
      })
    );
    return steps;
  }

  const nextItems = [...items, value];
  const newTop = nextItems.length - 1;
  steps.push(
    makeStackStep(nextItems, capacity, {
      activeIndex: newTop,
      status: 'push',
      done: true,
      note: `Increment top to ${newTop} and push ${value} into stack[${newTop}].`
    })
  );
  return steps;
}

export function stackPop(state) {
  const { items, capacity } = normalizeStack(state);
  const top = items.length - 1;
  const steps = [
    makeStackStep(items, capacity, {
      activeIndex: top >= 0 ? top : null,
      status: 'check',
      note: `Check stack underflow: top = ${top}.`
    })
  ];

  if (items.length === 0) {
    steps.push(
      makeStackStep(items, capacity, {
        underflow: true,
        status: 'underflow',
        done: true,
        note: 'Stack Underflow: top is -1, stack is empty.'
      })
    );
    return steps;
  }

  const popped = items[top];
  steps.push(
    makeStackStep(items, capacity, {
      activeIndex: top,
      popped,
      status: 'read',
      note: `Read top element stack[${top}] = ${popped} before decrementing top.`
    })
  );

  const nextItems = items.slice(0, -1);
  steps.push(
    makeStackStep(nextItems, capacity, {
      activeIndex: nextItems.length - 1 >= 0 ? nextItems.length - 1 : null,
      popped,
      status: 'pop',
      done: true,
      note: `Popped ${popped}; top is now ${nextItems.length - 1}.`
    })
  );
  return steps;
}

export function stackRun(operations, initialItems = [], capacity = 6) {
  if (!Array.isArray(operations)) {
    throw new Error('Operations must be an array.');
  }
  const init = normalizeStack({ items: initialItems, capacity });
  let current = { items: init.items, capacity: init.capacity };
  const allSteps = [
    makeStackStep(current.items, current.capacity, {
      note: `Initial stack (${current.items.length}/${current.capacity} used, top = ${current.items.length - 1}).`,
      done: operations.length === 0
    })
  ];

  for (let i = 0; i < operations.length; i += 1) {
    const entry = operations[i];
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Operation at index ${i} must be an object.`);
    }
    let opSteps;
    if (entry.op === 'push') {
      opSteps = stackPush(current, entry.value);
    } else if (entry.op === 'pop') {
      opSteps = stackPop(current);
    } else {
      throw new Error(`Unsupported stack operation "${entry.op}".`);
    }
    const last = opSteps[opSteps.length - 1];
    current = { items: last.items, capacity: last.capacity };
    allSteps.push(...opSteps);
  }

  return markLastDone(allSteps);
}

// ============================================================================
// 2. CIRCULAR QUEUE (FIFO with wrap-around, front = -1 / rear = -1 when empty)
// ============================================================================

function normalizeCQueue(state) {
  if (!state || typeof state !== 'object' || !Array.isArray(state.slots)) {
    throw new Error('Circular queue state must be an object with a slots array.');
  }
  const capacity = state.slots.length;
  assertIntRange(capacity, 'Circular queue capacity', 1, 16);
  const front = state.front ?? -1;
  const rear = state.rear ?? -1;
  if (front === -1 && rear !== -1) {
    throw new Error('Invalid circular queue pointers: front is -1 while rear is not.');
  }
  if (front !== -1) {
    assertIntRange(front, 'Front pointer', 0, capacity - 1);
    assertIntRange(rear, 'Rear pointer', 0, capacity - 1);
  }
  const slots = state.slots.map((v, i) => (v === null || v === undefined ? null : assertValue(v, `Slot ${i}`)));
  const count = slots.filter((v) => v !== null).length;
  return { slots, capacity, front, rear, count };
}

function makeCQueueStep(slots, front, rear, overrides = {}) {
  const count = slots.filter((v) => v !== null).length;
  return {
    slots: [...slots],
    capacity: slots.length,
    front,
    rear,
    count,
    activeIndex: null,
    dequeued: null,
    overflow: false,
    underflow: false,
    wrapped: false,
    status: 'idle',
    done: false,
    note: '',
    ...overrides
  };
}

export function createCQueue(capacity = 5) {
  assertIntRange(capacity, 'Circular queue capacity', 1, 16);
  return {
    slots: Array(capacity).fill(null),
    capacity,
    front: -1,
    rear: -1,
    count: 0
  };
}

export function cqueueEnqueue(state, rawValue) {
  const { slots, capacity, front, rear } = normalizeCQueue(state);
  const value = assertValue(rawValue, 'Enqueue value');
  const isFull = front !== -1 && (rear + 1) % capacity === front;

  const steps = [
    makeCQueueStep(slots, front, rear, {
      activeIndex: rear >= 0 ? rear : null,
      status: 'check',
      note:
        front === -1
          ? `Queue is empty (front = -1, rear = -1); ready to enqueue ${value}.`
          : `Check full: (rear + 1) % ${capacity} = (${rear} + 1) % ${capacity} = ${(rear + 1) % capacity}, front = ${front}.`
    })
  ];

  if (isFull) {
    steps.push(
      makeCQueueStep(slots, front, rear, {
        activeIndex: rear,
        overflow: true,
        status: 'overflow',
        done: true,
        note: `Queue Overflow: (${rear} + 1) % ${capacity} === front (${front}), cannot enqueue ${value}.`
      })
    );
    return steps;
  }

  const nextFront = front === -1 ? 0 : front;
  const nextRear = front === -1 ? 0 : (rear + 1) % capacity;
  const wrapped = front !== -1 && nextRear <= rear;
  const nextSlots = [...slots];
  nextSlots[nextRear] = value;

  steps.push(
    makeCQueueStep(nextSlots, nextFront, nextRear, {
      activeIndex: nextRear,
      wrapped,
      status: 'enqueue',
      done: true,
      note: wrapped
        ? `Wrap rear from ${rear} to ${nextRear} via (${rear} + 1) % ${capacity} and enqueue ${value}.`
        : `Advance rear to ${nextRear} and enqueue ${value}${front === -1 ? ' (set front = 0)' : ''}.`
    })
  );
  return steps;
}

export function cqueueDequeue(state) {
  const { slots, capacity, front, rear } = normalizeCQueue(state);
  const steps = [
    makeCQueueStep(slots, front, rear, {
      activeIndex: front >= 0 ? front : null,
      status: 'check',
      note: `Check empty: front = ${front}, rear = ${rear}.`
    })
  ];

  if (front === -1) {
    steps.push(
      makeCQueueStep(slots, front, rear, {
        underflow: true,
        status: 'underflow',
        done: true,
        note: 'Queue Underflow: front === -1, circular queue is empty.'
      })
    );
    return steps;
  }

  const removed = slots[front];
  steps.push(
    makeCQueueStep(slots, front, rear, {
      activeIndex: front,
      dequeued: removed,
      status: 'read',
      note: `Read element ${removed} at front = ${front}.`
    })
  );

  const nextSlots = [...slots];
  nextSlots[front] = null;
  let nextFront;
  let nextRear;
  let wrapped = false;
  let note;

  if (front === rear) {
    nextFront = -1;
    nextRear = -1;
    note = `Dequeued last element ${removed}; reset front = -1, rear = -1.`;
  } else {
    nextFront = (front + 1) % capacity;
    nextRear = rear;
    wrapped = nextFront < front;
    note = wrapped
      ? `Dequeued ${removed}; front wraps around from ${front} to ${nextFront}.`
      : `Dequeued ${removed}; advance front to ${nextFront}.`;
  }

  steps.push(
    makeCQueueStep(nextSlots, nextFront, nextRear, {
      activeIndex: front,
      dequeued: removed,
      wrapped,
      status: 'dequeue',
      done: true,
      note
    })
  );
  return steps;
}

export function cqueueRun(operations, capacity = 5) {
  if (!Array.isArray(operations)) {
    throw new Error('Operations must be an array.');
  }
  let current = createCQueue(capacity);
  const allSteps = [
    makeCQueueStep(current.slots, current.front, current.rear, {
      note: `Initial empty circular queue (capacity ${capacity}, front = -1, rear = -1).`,
      done: operations.length === 0
    })
  ];

  for (let i = 0; i < operations.length; i += 1) {
    const entry = operations[i];
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Operation at index ${i} must be an object.`);
    }
    let opSteps;
    if (entry.op === 'enqueue') {
      opSteps = cqueueEnqueue(current, entry.value);
    } else if (entry.op === 'dequeue') {
      opSteps = cqueueDequeue(current);
    } else {
      throw new Error(`Unsupported circular queue operation "${entry.op}".`);
    }
    const last = opSteps[opSteps.length - 1];
    current = {
      slots: last.slots,
      capacity: last.capacity,
      front: last.front,
      rear: last.rear,
      count: last.count
    };
    allSteps.push(...opSteps);
  }

  return markLastDone(allSteps);
}

// ============================================================================
// 3. SINGLY & DOUBLY LINKED LISTS (insert/delete at front, end, 1-based pos)
// ============================================================================

function normalizeLinkedList(state, expectedKind) {
  const rawList = Array.isArray(state) ? state : state?.nodes;
  if (!Array.isArray(rawList)) {
    throw new Error('Linked list state must be an array or { kind, nodes }.');
  }
  const kind = expectedKind || (state && state.kind) || 'sll';
  if (kind !== 'sll' && kind !== 'dll') {
    throw new Error(`Unsupported linked list kind "${kind}".`);
  }
  const nodes = rawList.map((item, idx) => {
    if (item && typeof item === 'object' && 'value' in item) {
      return {
        id: String(item.id ?? `node-${idx}`),
        value: assertValue(item.value, `Node ${idx + 1} value`)
      };
    }
    return {
      id: `node-${idx}`,
      value: assertValue(item, `Node ${idx + 1} value`)
    };
  });
  return { kind, nodes };
}

function nextNodeId(nodes) {
  const used = new Set(nodes.map((n) => n.id));
  let counter = nodes.length + 1;
  while (used.has(`n${counter}`)) counter += 1;
  return `n${counter}`;
}

function makeListStep(kind, nodes, overrides = {}) {
  return {
    kind,
    nodes: nodes.map((n) => ({ ...n })),
    headIndex: nodes.length > 0 ? 0 : null,
    tailIndex: nodes.length > 0 ? nodes.length - 1 : null,
    activeIndex: null,
    visitedIndices: [],
    insertedId: null,
    removedValue: null,
    underflow: false,
    phase: 'idle',
    done: false,
    note: '',
    ...overrides
  };
}

function llInsert(kind, state, rawValue, mode, rawPos) {
  const { nodes } = normalizeLinkedList(state, kind);
  const value = assertValue(rawValue, 'Node value');
  const len = nodes.length;
  let pos;
  if (mode === 'front') pos = 1;
  else if (mode === 'end') pos = len + 1;
  else {
    assertIntRange(rawPos, 'Insert position', 1, len + 1);
    pos = rawPos;
  }

  const newNode = { id: nextNodeId(nodes), value };
  const steps = [];

  if (len === 0) {
    steps.push(
      makeListStep(kind, nodes, {
        phase: 'allocate',
        note: `Allocate new node [${value}]. List is empty.`
      })
    );
    const nextNodes = [newNode];
    steps.push(
      makeListStep(kind, nextNodes, {
        activeIndex: 0,
        insertedId: newNode.id,
        phase: 'link',
        done: true,
        note:
          kind === 'dll'
            ? `Set head = tail = [${value}] with prev = NULL and next = NULL.`
            : `Set head = [${value}] with next = NULL.`
      })
    );
    return steps;
  }

  if (pos === 1) {
    steps.push(
      makeListStep(kind, nodes, {
        activeIndex: 0,
        phase: 'allocate',
        note: `Allocate [${value}]. Current head is [${nodes[0].value}].`
      })
    );
    const nextNodes = [newNode, ...nodes];
    steps.push(
      makeListStep(kind, nextNodes, {
        activeIndex: 0,
        insertedId: newNode.id,
        phase: 'link',
        done: true,
        note:
          kind === 'dll'
            ? `Link [${value}].next -> [${nodes[0].value}], [${nodes[0].value}].prev -> [${value}], update head.`
            : `Point [${value}].next -> [${nodes[0].value}] and update head to [${value}].`
      })
    );
    return steps;
  }

  if (pos === len + 1 && kind === 'dll') {
    const tailIdx = len - 1;
    steps.push(
      makeListStep(kind, nodes, {
        activeIndex: tailIdx,
        phase: 'allocate',
        note: `Allocate [${value}]. Access tail node [${nodes[tailIdx].value}] directly.`
      })
    );
    const nextNodes = [...nodes, newNode];
    steps.push(
      makeListStep(kind, nextNodes, {
        activeIndex: nextNodes.length - 1,
        insertedId: newNode.id,
        phase: 'link',
        done: true,
        note: `Link [${nodes[tailIdx].value}].next -> [${value}], [${value}].prev -> [${nodes[tailIdx].value}], update tail.`
      })
    );
    return steps;
  }

  const targetPrevIndex = pos - 2;
  const visited = [];
  for (let i = 0; i <= targetPrevIndex; i += 1) {
    visited.push(i);
    steps.push(
      makeListStep(kind, nodes, {
        activeIndex: i,
        visitedIndices: [...visited],
        phase: 'traverse',
        note:
          i < targetPrevIndex
            ? `Traverse temp to pos ${i + 1} ([${nodes[i].value}]) -> move to next.`
            : `Reached predecessor at pos ${i + 1} ([${nodes[i].value}]) before position ${pos}.`
      })
    );
  }

  const nextNodes = [...nodes.slice(0, pos - 1), newNode, ...nodes.slice(pos - 1)];
  const prevVal = nodes[targetPrevIndex].value;
  const afterVal = pos <= len ? nodes[pos - 1].value : null;
  const linkNote =
    kind === 'dll'
      ? afterVal !== null
        ? `Link [${value}] between [${prevVal}] and [${afterVal}] (update both prev and next pointers).`
        : `Link [${prevVal}].next -> [${value}] and [${value}].prev -> [${prevVal}].`
      : afterVal !== null
        ? `Set [${value}].next -> [${afterVal}] and [${prevVal}].next -> [${value}].`
        : `Set [${prevVal}].next -> [${value}] and [${value}].next -> NULL.`;

  steps.push(
    makeListStep(kind, nextNodes, {
      activeIndex: pos - 1,
      visitedIndices: visited,
      insertedId: newNode.id,
      phase: 'link',
      done: true,
      note: linkNote
    })
  );
  return steps;
}

function llDelete(kind, state, mode, rawPos) {
  const { nodes } = normalizeLinkedList(state, kind);
  const len = nodes.length;

  if (mode === 'pos') {
    if (len === 0) {
      assertIntRange(rawPos, 'Delete position', 1);
      return [
        makeListStep(kind, nodes, {
          underflow: true,
          phase: 'underflow',
          done: true,
          note: `List Underflow: list is empty, cannot delete at position ${rawPos}.`
        })
      ];
    }
    assertIntRange(rawPos, 'Delete position', 1, len);
  }

  if (len === 0) {
    return [
      makeListStep(kind, nodes, {
        underflow: true,
        phase: 'underflow',
        done: true,
        note: `List Underflow: list is empty, nothing to delete from ${mode}.`
      })
    ];
  }

  const pos = mode === 'front' ? 1 : mode === 'end' ? len : rawPos;
  const steps = [];

  if (pos === 1) {
    const target = nodes[0];
    steps.push(
      makeListStep(kind, nodes, {
        activeIndex: 0,
        phase: 'select',
        note: `Select head node [${target.value}] at position 1 for deletion.`
      })
    );
    const nextNodes = nodes.slice(1);
    steps.push(
      makeListStep(kind, nextNodes, {
        activeIndex: nextNodes.length > 0 ? 0 : null,
        removedValue: target.value,
        phase: 'unlink',
        done: true,
        note:
          nextNodes.length === 0
            ? `Deleted [${target.value}]; list is now empty (head = NULL).`
            : kind === 'dll'
              ? `Advance head to [${nextNodes[0].value}], set [${nextNodes[0].value}].prev = NULL, free [${target.value}].`
              : `Advance head to [${nextNodes[0].value}] and free [${target.value}].`
      })
    );
    return steps;
  }

  if (pos === len && kind === 'dll') {
    const target = nodes[len - 1];
    steps.push(
      makeListStep(kind, nodes, {
        activeIndex: len - 1,
        phase: 'select',
        note: `Access tail node [${target.value}] at position ${len} via tail pointer.`
      })
    );
    const nextNodes = nodes.slice(0, -1);
    steps.push(
      makeListStep(kind, nextNodes, {
        activeIndex: nextNodes.length - 1,
        removedValue: target.value,
        phase: 'unlink',
        done: true,
        note: `Move tail to [${nextNodes[nextNodes.length - 1].value}], set next = NULL, free [${target.value}].`
      })
    );
    return steps;
  }

  const targetIdx = pos - 1;
  const visited = [];
  for (let i = 0; i <= targetIdx; i += 1) {
    visited.push(i);
    steps.push(
      makeListStep(kind, nodes, {
        activeIndex: i,
        visitedIndices: [...visited],
        phase: 'traverse',
        note:
          i < targetIdx
            ? `Traverse to pos ${i + 1} ([${nodes[i].value}]) -> advance.`
            : `Reached target node [${nodes[i].value}] at pos ${pos} (predecessor [${nodes[i - 1].value}]).`
      })
    );
  }

  const target = nodes[targetIdx];
  const prevNode = nodes[targetIdx - 1];
  const nextNode = nodes[targetIdx + 1] ?? null;
  const nextNodes = [...nodes.slice(0, targetIdx), ...nodes.slice(targetIdx + 1)];

  const unlinkNote =
    kind === 'dll'
      ? nextNode
        ? `Bypass [${target.value}]: link [${prevNode.value}].next -> [${nextNode.value}] and [${nextNode.value}].prev -> [${prevNode.value}].`
        : `Set [${prevNode.value}].next = NULL and update tail.`
      : nextNode
        ? `Bypass [${target.value}]: set [${prevNode.value}].next -> [${nextNode.value}].`
        : `Set [${prevNode.value}].next = NULL and free tail [${target.value}].`;

  steps.push(
    makeListStep(kind, nextNodes, {
      activeIndex: Math.min(targetIdx, nextNodes.length - 1),
      visitedIndices: visited.slice(0, -1),
      removedValue: target.value,
      phase: 'unlink',
      done: true,
      note: unlinkNote
    })
  );
  return steps;
}

function llRun(kind, operations, initialValues = []) {
  if (!Array.isArray(operations)) {
    throw new Error('Operations must be an array.');
  }
  let current = normalizeLinkedList(initialValues, kind);
  const allSteps = [
    makeListStep(kind, current.nodes, {
      note:
        current.nodes.length === 0
          ? `Initial empty ${kind === 'dll' ? 'doubly' : 'singly'} linked list.`
          : `Initial ${kind === 'dll' ? 'doubly' : 'singly'} linked list: [${current.nodes.map((n) => n.value).join(', ')}].`,
      done: operations.length === 0
    })
  ];

  for (let i = 0; i < operations.length; i += 1) {
    const entry = operations[i];
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Operation at index ${i} must be an object.`);
    }
    let opSteps;
    if (entry.op === 'insertFront') opSteps = llInsert(kind, current, entry.value, 'front');
    else if (entry.op === 'insertEnd') opSteps = llInsert(kind, current, entry.value, 'end');
    else if (entry.op === 'insertAt') opSteps = llInsert(kind, current, entry.value, 'pos', entry.pos);
    else if (entry.op === 'deleteFront') opSteps = llDelete(kind, current, 'front');
    else if (entry.op === 'deleteEnd') opSteps = llDelete(kind, current, 'end');
    else if (entry.op === 'deleteAt') opSteps = llDelete(kind, current, 'pos', entry.pos);
    else throw new Error(`Unsupported linked list operation "${entry.op}".`);

    const last = opSteps[opSteps.length - 1];
    current = { kind, nodes: last.nodes };
    allSteps.push(...opSteps);
  }

  return markLastDone(allSteps);
}

export function sllInsertFront(state, value) { return llInsert('sll', state, value, 'front'); }
export function sllInsertEnd(state, value) { return llInsert('sll', state, value, 'end'); }
export function sllInsertAt(state, value, pos) { return llInsert('sll', state, value, 'pos', pos); }
export function sllDeleteFront(state) { return llDelete('sll', state, 'front'); }
export function sllDeleteEnd(state) { return llDelete('sll', state, 'end'); }
export function sllDeleteAt(state, pos) { return llDelete('sll', state, 'pos', pos); }
export function sllRun(ops, initialValues = []) { return llRun('sll', ops, initialValues); }

export function dllInsertFront(state, value) { return llInsert('dll', state, value, 'front'); }
export function dllInsertEnd(state, value) { return llInsert('dll', state, value, 'end'); }
export function dllInsertAt(state, value, pos) { return llInsert('dll', state, value, 'pos', pos); }
export function dllDeleteFront(state) { return llDelete('dll', state, 'front'); }
export function dllDeleteEnd(state) { return llDelete('dll', state, 'end'); }
export function dllDeleteAt(state, pos) { return llDelete('dll', state, 'pos', pos); }
export function dllRun(ops, initialValues = []) { return llRun('dll', ops, initialValues); }

// ============================================================================
// 4. TREE HELPERS (shared by BST & AVL)
// ============================================================================

function cloneTree(node) {
  if (!node) return null;
  return {
    id: node.id,
    value: node.value,
    height: node.height ?? 1,
    bf: node.bf ?? 0,
    left: cloneTree(node.left),
    right: cloneTree(node.right)
  };
}

function treeHeight(node) {
  return node ? node.height : 0;
}

function updateMetrics(node) {
  if (!node) return null;
  const lh = treeHeight(node.left);
  const rh = treeHeight(node.right);
  node.height = 1 + Math.max(lh, rh);
  node.bf = lh - rh;
  return node;
}

function refreshAllMetrics(node) {
  if (!node) return null;
  refreshAllMetrics(node.left);
  refreshAllMetrics(node.right);
  return updateMetrics(node);
}

function collectIds(node, out = new Set()) {
  if (!node) return out;
  out.add(node.id);
  collectIds(node.left, out);
  collectIds(node.right, out);
  return out;
}

function nextTreeNodeId(root) {
  const used = collectIds(root);
  let k = used.size + 1;
  while (used.has(`t${k}`)) k += 1;
  return `t${k}`;
}

function normalizeTree(input) {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'object') {
    throw new Error('Tree root must be null or a tree node object.');
  }
  const seenIds = new Set();
  function walk(node) {
    if (node === null || node === undefined) return null;
    if (typeof node !== 'object') throw new Error('Invalid tree node.');
    assertFiniteNum(node.value, 'Tree node value');
    let id = node.id !== undefined ? String(node.id) : `t${seenIds.size + 1}`;
    while (seenIds.has(id)) id = `${id}_dup`;
    seenIds.add(id);
    const left = walk(node.left);
    const right = walk(node.right);
    const copy = { id, value: node.value, left, right, height: 1, bf: 0 };
    return updateMetrics(copy);
  }
  return walk(input);
}

function makeTreeStep(root, overrides = {}) {
  return {
    tree: cloneTree(root),
    activeId: null,
    path: [],
    visitedIds: [],
    traversal: [],
    insertedId: null,
    deletedValue: null,
    successorId: null,
    imbalancedId: null,
    rotation: null,
    rotationsApplied: [],
    found: null,
    phase: 'idle',
    done: false,
    note: '',
    ...overrides
  };
}

// ============================================================================
// 5. BINARY SEARCH TREE (Insert, Delete with Inorder Successor, Traversals)
// ============================================================================

export function bstInsert(inputRoot, rawValue) {
  assertFiniteNum(rawValue, 'BST insert value');
  const root = normalizeTree(inputRoot);
  const newId = nextTreeNodeId(root);
  const steps = [];

  if (!root) {
    const next = { id: newId, value: rawValue, left: null, right: null, height: 1, bf: 0 };
    steps.push(
      makeTreeStep(next, {
        activeId: newId,
        insertedId: newId,
        path: [newId],
        phase: 'insert',
        done: true,
        note: `Tree was empty — insert ${rawValue} as root.`
      })
    );
    return steps;
  }

  let curr = root;
  const path = [];
  while (curr) {
    path.push(curr.id);
    if (rawValue === curr.value) {
      steps.push(
        makeTreeStep(root, {
          activeId: curr.id,
          path: [...path],
          phase: 'duplicate',
          done: true,
          note: `Key ${rawValue} already exists in BST — duplicate skipped.`
        })
      );
      return steps;
    }

    const goLeft = rawValue < curr.value;
    const nextChild = goLeft ? curr.left : curr.right;
    steps.push(
      makeTreeStep(root, {
        activeId: curr.id,
        path: [...path],
        phase: 'search',
        note: `At ${curr.value}: ${rawValue} ${goLeft ? '<' : '>'} ${curr.value}, move to ${goLeft ? 'left' : 'right'} child${nextChild ? ` (${nextChild.value})` : ' (NULL)'}.`
      })
    );

    if (!nextChild) {
      const leaf = { id: newId, value: rawValue, left: null, right: null, height: 1, bf: 0 };
      if (goLeft) curr.left = leaf;
      else curr.right = leaf;
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: newId,
          insertedId: newId,
          path: [...path, newId],
          phase: 'insert',
          done: true,
          note: `Inserted ${rawValue} as ${goLeft ? 'left' : 'right'} child of ${curr.value}.`
        })
      );
      return steps;
    }
    curr = nextChild;
  }
  return steps;
}

export function bstDelete(inputRoot, rawValue) {
  assertFiniteNum(rawValue, 'BST delete value');
  const root = normalizeTree(inputRoot);

  if (!root) {
    return [
      makeTreeStep(null, {
        deletedValue: rawValue,
        found: false,
        phase: 'not-found',
        done: true,
        note: `Tree is empty — key ${rawValue} not found.`
      })
    ];
  }

  const steps = [];
  const path = [];
  let parent = null;
  let curr = root;
  let isLeftChild = false;

  while (curr && curr.value !== rawValue) {
    path.push(curr.id);
    const goLeft = rawValue < curr.value;
    steps.push(
      makeTreeStep(root, {
        activeId: curr.id,
        path: [...path],
        phase: 'search',
        note: `At ${curr.value}: ${rawValue} ${goLeft ? '<' : '>'} ${curr.value}, search ${goLeft ? 'left' : 'right'}.`
      })
    );
    parent = curr;
    isLeftChild = goLeft;
    curr = goLeft ? curr.left : curr.right;
  }

  if (!curr) {
    steps.push(
      makeTreeStep(root, {
        path: [...path],
        deletedValue: rawValue,
        found: false,
        phase: 'not-found',
        done: true,
        note: `Reached NULL — key ${rawValue} not found in BST.`
      })
    );
    return steps;
  }

  path.push(curr.id);
  let nextRoot = root;

  // Case 1: Leaf node (0 children)
  if (!curr.left && !curr.right) {
    steps.push(
      makeTreeStep(root, {
        activeId: curr.id,
        path: [...path],
        phase: 'match',
        note: `Found leaf node ${curr.value} (0 children). Detach from ${parent ? `parent ${parent.value}` : 'root'}.`
      })
    );
    if (!parent) nextRoot = null;
    else if (isLeftChild) parent.left = null;
    else parent.right = null;
    refreshAllMetrics(nextRoot);
    steps.push(
      makeTreeStep(nextRoot, {
        deletedValue: rawValue,
        found: true,
        phase: 'delete',
        done: true,
        note: `Deleted leaf ${rawValue}.`
      })
    );
    return steps;
  }

  // Case 2: One child
  if (!curr.left || !curr.right) {
    const child = curr.left || curr.right;
    steps.push(
      makeTreeStep(root, {
        activeId: curr.id,
        path: [...path, child.id],
        phase: 'match',
        note: `Found ${curr.value} with 1 child (${child.value}). Splice child directly into its place.`
      })
    );
    if (!parent) nextRoot = child;
    else if (isLeftChild) parent.left = child;
    else parent.right = child;
    refreshAllMetrics(nextRoot);
    steps.push(
      makeTreeStep(nextRoot, {
        activeId: child.id,
        deletedValue: rawValue,
        found: true,
        phase: 'delete',
        done: true,
        note: `Deleted ${rawValue}; promoted child ${child.value}.`
      })
    );
    return steps;
  }

  // Case 3: Two children — replace with Inorder Successor (min of right subtree)
  steps.push(
    makeTreeStep(root, {
      activeId: curr.id,
      path: [...path],
      phase: 'match',
      note: `Found ${curr.value} with 2 children. Locate inorder successor (leftmost node in right subtree).`
    })
  );

  let succParent = curr;
  let succ = curr.right;
  const succPath = [...path, succ.id];
  steps.push(
    makeTreeStep(root, {
      activeId: succ.id,
      successorId: succ.id,
      path: [...succPath],
      phase: 'successor',
      note: `Enter right subtree at ${succ.value}; follow left links to find minimum.`
    })
  );

  while (succ.left) {
    succParent = succ;
    succ = succ.left;
    succPath.push(succ.id);
    steps.push(
      makeTreeStep(root, {
        activeId: succ.id,
        successorId: succ.id,
        path: [...succPath],
        phase: 'successor',
        note: `Move left to ${succ.value}.`
      })
    );
  }

  const succVal = succ.value;
  curr.value = succVal;
  if (succParent === curr) succParent.right = succ.right;
  else succParent.left = succ.right;
  refreshAllMetrics(nextRoot);

  steps.push(
    makeTreeStep(nextRoot, {
      activeId: curr.id,
      deletedValue: rawValue,
      found: true,
      phase: 'delete',
      done: true,
      note: `Replaced ${rawValue} with inorder successor ${succVal} and removed old ${succVal} node.`
    })
  );
  return steps;
}

export function bstTraverse(inputRoot, order = 'inorder') {
  if (order !== 'inorder' && order !== 'preorder' && order !== 'postorder') {
    throw new Error(`Unsupported traversal order "${order}". Use inorder, preorder, or postorder.`);
  }
  const root = normalizeTree(inputRoot);
  if (!root) {
    return [
      makeTreeStep(null, {
        phase: 'traverse',
        done: true,
        note: `Tree is empty — ${order} traversal is [].`
      })
    ];
  }

  const steps = [];
  const visitedIds = [];
  const traversal = [];
  const ruleLabel =
    order === 'preorder'
      ? 'Root -> Left -> Right'
      : order === 'inorder'
        ? 'Left -> Root -> Right'
        : 'Left -> Right -> Root';

  steps.push(
    makeTreeStep(root, {
      phase: 'traverse',
      note: `Start ${order} traversal (${ruleLabel}).`
    })
  );

  function visit(node) {
    if (!node) return;
    if (order === 'preorder') {
      visitedIds.push(node.id);
      traversal.push(node.value);
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          visitedIds: [...visitedIds],
          traversal: [...traversal],
          phase: 'emit',
          note: `Preorder visit & emit ${node.value}; recurse Left then Right.`
        })
      );
      visit(node.left);
      visit(node.right);
      return;
    }

    if (order === 'inorder') {
      if (node.left) {
        steps.push(
          makeTreeStep(root, {
            activeId: node.id,
            visitedIds: [...visitedIds],
            traversal: [...traversal],
            phase: 'descend',
            note: `At ${node.value}: descend to left child (${node.left.value}) first.`
          })
        );
        visit(node.left);
      }
      visitedIds.push(node.id);
      traversal.push(node.value);
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          visitedIds: [...visitedIds],
          traversal: [...traversal],
          phase: 'emit',
          note: `Inorder emit ${node.value}${node.right ? `, then descend right (${node.right.value})` : ''}.`
        })
      );
      visit(node.right);
      return;
    }

    // postorder
    if (node.left || node.right) {
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          visitedIds: [...visitedIds],
          traversal: [...traversal],
          phase: 'descend',
          note: `At ${node.value}: explore children before emitting root.`
        })
      );
    }
    visit(node.left);
    visit(node.right);
    visitedIds.push(node.id);
    traversal.push(node.value);
    steps.push(
      makeTreeStep(root, {
        activeId: node.id,
        visitedIds: [...visitedIds],
        traversal: [...traversal],
        phase: 'emit',
        note: `Postorder emit ${node.value} (both subtrees finished).`
      })
    );
  }

  visit(root);
  steps.push(
    makeTreeStep(root, {
      visitedIds: [...visitedIds],
      traversal: [...traversal],
      phase: 'done',
      done: true,
      note: `${order[0].toUpperCase()}${order.slice(1)} traversal complete: [${traversal.join(', ')}].`
    })
  );
  return steps;
}

export function bstRun(operations, initialValues = []) {
  if (!Array.isArray(operations)) {
    throw new Error('Operations must be an array.');
  }
  let root = null;
  for (const v of initialValues) {
    const s = bstInsert(root, v);
    root = s[s.length - 1].tree;
  }

  const allSteps = [
    makeTreeStep(root, {
      note: root ? `Initial BST (${initialValues.join(', ')}).` : 'Initial empty BST.',
      done: operations.length === 0
    })
  ];

  for (let i = 0; i < operations.length; i += 1) {
    const entry = operations[i];
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Operation at index ${i} must be an object.`);
    }
    let opSteps;
    if (entry.op === 'insert') opSteps = bstInsert(root, entry.value);
    else if (entry.op === 'delete') opSteps = bstDelete(root, entry.value);
    else if (entry.op === 'traverse') opSteps = bstTraverse(root, entry.order);
    else throw new Error(`Unsupported BST operation "${entry.op}".`);

    root = opSteps[opSteps.length - 1].tree;
    allSteps.push(...opSteps);
  }

  return markLastDone(allSteps);
}

// ============================================================================
// 6. AVL TREE (Insert with LL, RR, LR, RL rotations)
// ============================================================================

function rotateRight(y) {
  const x = y.left;
  const t2 = x.right;
  x.right = y;
  y.left = t2;
  updateMetrics(y);
  updateMetrics(x);
  return x;
}

function rotateLeft(x) {
  const y = x.right;
  const t2 = y.left;
  y.left = x;
  x.right = t2;
  updateMetrics(x);
  updateMetrics(y);
  return y;
}

function replaceSubtree(root, targetId, replacement) {
  if (!root) return null;
  if (root.id === targetId) return replacement;
  root.left = replaceSubtree(root.left, targetId, replacement);
  root.right = replaceSubtree(root.right, targetId, replacement);
  return updateMetrics(root);
}

export function avlInsert(inputRoot, rawValue) {
  assertFiniteNum(rawValue, 'AVL insert value');
  let root = normalizeTree(inputRoot);
  const newId = nextTreeNodeId(root);
  const steps = [];

  if (!root) {
    const next = { id: newId, value: rawValue, left: null, right: null, height: 1, bf: 0 };
    steps.push(
      makeTreeStep(next, {
        activeId: newId,
        insertedId: newId,
        path: [newId],
        phase: 'insert',
        done: true,
        note: `Tree was empty — insert ${rawValue} as AVL root (h=1, BF=0).`
      })
    );
    return steps;
  }

  // Descend down the BST path tracking ancestor nodes for backtracking
  const ancestors = [];
  const path = [];
  let curr = root;
  while (curr) {
    ancestors.push(curr);
    path.push(curr.id);
    if (rawValue === curr.value) {
      steps.push(
        makeTreeStep(root, {
          activeId: curr.id,
          path: [...path],
          phase: 'duplicate',
          done: true,
          note: `Key ${rawValue} already exists in AVL tree — duplicate skipped.`
        })
      );
      return steps;
    }
    const goLeft = rawValue < curr.value;
    const child = goLeft ? curr.left : curr.right;
    steps.push(
      makeTreeStep(root, {
        activeId: curr.id,
        path: [...path],
        phase: 'search',
        note: `At ${curr.value}: ${rawValue} ${goLeft ? '<' : '>'} ${curr.value}, descend ${goLeft ? 'left' : 'right'}.`
      })
    );
    if (!child) {
      const leaf = { id: newId, value: rawValue, left: null, right: null, height: 1, bf: 0 };
      if (goLeft) curr.left = leaf;
      else curr.right = leaf;
      break;
    }
    curr = child;
  }

  refreshAllMetrics(root);
  const fullPath = [...path, newId];
  steps.push(
    makeTreeStep(root, {
      activeId: newId,
      insertedId: newId,
      path: fullPath,
      phase: 'insert',
      note: `Inserted leaf ${rawValue}; now check balance factors along ancestor path.`
    })
  );

  const rotationsApplied = [];

  for (let i = ancestors.length - 1; i >= 0; i -= 1) {
    const node = ancestors[i];
    updateMetrics(node);
    const bf = node.bf;

    if (Math.abs(bf) <= 1) {
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          path: fullPath,
          rotationsApplied: [...rotationsApplied],
          phase: 'balance-check',
          note: `Check ${node.value}: height = ${node.height}, BF = ${bf >= 0 ? `+${bf}` : bf} (balanced).`
        })
      );
      continue;
    }

    // Imbalance detected at `node`
    let rotType;
    if (bf > 1 && rawValue < node.left.value) rotType = 'LL';
    else if (bf < -1 && rawValue > node.right.value) rotType = 'RR';
    else if (bf > 1) rotType = 'LR';
    else rotType = 'RL';

    rotationsApplied.push(rotType);

    if (rotType === 'LL') {
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          imbalancedId: node.id,
          rotation: 'LL',
          rotationsApplied: [...rotationsApplied],
          phase: 'imbalance',
          note: `LL Imbalance at ${node.value} (BF = +${bf}): perform single Right Rotation at ${node.value}.`
        })
      );
      const rotated = rotateRight(node);
      root = replaceSubtree(root, node.id, rotated);
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: rotated.id,
          rotation: 'LL',
          rotationsApplied: [...rotationsApplied],
          phase: 'rotate',
          note: `LL Right Rotation complete: ${rotated.value} is now subtree root (BF = ${rotated.bf}).`
        })
      );
    } else if (rotType === 'RR') {
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          imbalancedId: node.id,
          rotation: 'RR',
          rotationsApplied: [...rotationsApplied],
          phase: 'imbalance',
          note: `RR Imbalance at ${node.value} (BF = ${bf}): perform single Left Rotation at ${node.value}.`
        })
      );
      const rotated = rotateLeft(node);
      root = replaceSubtree(root, node.id, rotated);
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: rotated.id,
          rotation: 'RR',
          rotationsApplied: [...rotationsApplied],
          phase: 'rotate',
          note: `RR Left Rotation complete: ${rotated.value} is now subtree root (BF = ${rotated.bf}).`
        })
      );
    } else if (rotType === 'LR') {
      const leftChildVal = node.left.value;
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          imbalancedId: node.id,
          rotation: 'LR',
          rotationsApplied: [...rotationsApplied],
          phase: 'imbalance',
          note: `LR Imbalance at ${node.value} (BF = +${bf}, left child ${leftChildVal} has BF = ${node.left.bf}): Left Rotate ${leftChildVal}, then Right Rotate ${node.value}.`
        })
      );
      node.left = rotateLeft(node.left);
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: node.left.id,
          imbalancedId: node.id,
          rotation: 'LR',
          rotationsApplied: [...rotationsApplied],
          phase: 'rotate-1',
          note: `LR Step 1/2: Left Rotate ${leftChildVal} -> ${node.left.value} moves up, forming LL shape at ${node.value}.`
        })
      );
      const rotated = rotateRight(node);
      root = replaceSubtree(root, node.id, rotated);
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: rotated.id,
          rotation: 'LR',
          rotationsApplied: [...rotationsApplied],
          phase: 'rotate-2',
          note: `LR Step 2/2: Right Rotate ${node.value} -> ${rotated.value} becomes subtree root.`
        })
      );
    } else {
      const rightChildVal = node.right.value;
      steps.push(
        makeTreeStep(root, {
          activeId: node.id,
          imbalancedId: node.id,
          rotation: 'RL',
          rotationsApplied: [...rotationsApplied],
          phase: 'imbalance',
          note: `RL Imbalance at ${node.value} (BF = ${bf}, right child ${rightChildVal} has BF = ${node.right.bf}): Right Rotate ${rightChildVal}, then Left Rotate ${node.value}.`
        })
      );
      node.right = rotateRight(node.right);
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: node.right.id,
          imbalancedId: node.id,
          rotation: 'RL',
          rotationsApplied: [...rotationsApplied],
          phase: 'rotate-1',
          note: `RL Step 1/2: Right Rotate ${rightChildVal} -> ${node.right.value} moves up, forming RR shape at ${node.value}.`
        })
      );
      const rotated = rotateLeft(node);
      root = replaceSubtree(root, node.id, rotated);
      refreshAllMetrics(root);
      steps.push(
        makeTreeStep(root, {
          activeId: rotated.id,
          rotation: 'RL',
          rotationsApplied: [...rotationsApplied],
          phase: 'rotate-2',
          note: `RL Step 2/2: Left Rotate ${node.value} -> ${rotated.value} becomes subtree root.`
        })
      );
    }
    break;
  }

  steps.push(
    makeTreeStep(root, {
      rotationsApplied,
      rotation: rotationsApplied[0] ?? null,
      phase: 'done',
      done: true,
      note:
        rotationsApplied.length > 0
          ? `AVL insert of ${rawValue} complete (rebalanced via ${rotationsApplied.join(', ')} rotation).`
          : `AVL insert of ${rawValue} complete — tree remains balanced.`
    })
  );
  return steps;
}

export function avlRun(values) {
  if (!Array.isArray(values)) {
    throw new Error('AVL values must be an array.');
  }
  let root = null;
  const allSteps = [
    makeTreeStep(null, {
      note: 'Initial empty AVL tree.',
      done: values.length === 0
    })
  ];
  const rotationsLog = [];

  for (let i = 0; i < values.length; i += 1) {
    const opSteps = avlInsert(root, values[i]);
    const last = opSteps[opSteps.length - 1];
    rotationsLog.push(...last.rotationsApplied);
    for (const s of opSteps) {
      allSteps.push({
        ...s,
        rotationsApplied: [...rotationsLog]
      });
    }
    root = last.tree;
  }

  return markLastDone(allSteps);
}

// ============================================================================
// 7. BINARY HEAP (Min-Heap and Max-Heap: insert & extract)
// ============================================================================

function normalizeHeapState(state, modeOverride) {
  const mode = modeOverride ?? (Array.isArray(state) ? 'min' : state?.mode ?? 'min');
  if (mode !== 'min' && mode !== 'max') {
    throw new Error(`Unsupported heap mode "${mode}". Use "min" or "max".`);
  }
  const rawItems = Array.isArray(state) ? state : state?.items;
  if (!Array.isArray(rawItems)) {
    throw new Error('Heap state must be an array or { mode, items }.');
  }
  const items = rawItems.map((v, i) => {
    assertFiniteNum(v, `Heap item ${i}`);
    return v;
  });
  return { mode, items };
}

function makeHeapStep(mode, items, overrides = {}) {
  return {
    mode,
    items: [...items],
    comparing: [],
    swapped: [],
    activeIndex: null,
    extracted: null,
    underflow: false,
    phase: 'idle',
    done: false,
    note: '',
    ...overrides
  };
}

function heapPreferred(mode, candidate, current) {
  return mode === 'min' ? candidate < current : candidate > current;
}

export function heapInsert(state, rawValue, modeOverride) {
  assertFiniteNum(rawValue, 'Heap insert value');
  const { mode, items } = normalizeHeapState(state, modeOverride);
  const a = [...items, rawValue];
  let idx = a.length - 1;

  const steps = [
    makeHeapStep(mode, a, {
      activeIndex: idx,
      phase: 'insert',
      note: `Append ${rawValue} at index ${idx} (bottom-right leaf) of ${mode}-heap.`
    })
  ];

  while (idx > 0) {
    const parent = Math.floor((idx - 1) / 2);
    steps.push(
      makeHeapStep(mode, a, {
        comparing: [parent, idx],
        activeIndex: idx,
        phase: 'heapify-up',
        note: `Compare a[${idx}]=${a[idx]} with parent a[${parent}]=${a[parent]}.`
      })
    );

    if (!heapPreferred(mode, a[idx], a[parent])) {
      steps.push(
        makeHeapStep(mode, a, {
          activeIndex: idx,
          phase: 'done',
          done: true,
          note: `${mode === 'min' ? 'Min' : 'Max'}-heap property satisfied (${a[parent]} vs ${a[idx]}). Insert complete.`
        })
      );
      return steps;
    }

    [a[parent], a[idx]] = [a[idx], a[parent]];
    steps.push(
      makeHeapStep(mode, a, {
        swapped: [parent, idx],
        activeIndex: parent,
        phase: 'heapify-up',
        note: `Swap a[${parent}] and a[${idx}] -> ${a[parent]} moves up.`
      })
    );
    idx = parent;
  }

  steps.push(
    makeHeapStep(mode, a, {
      activeIndex: 0,
      phase: 'done',
      done: true,
      note: `Inserted ${rawValue} into ${mode}-heap${a.length === 1 ? ' as root' : ''}.`
    })
  );
  return steps;
}

function siftDownSteps(a, mode, startIdx, steps, extractedVal = null) {
  let idx = startIdx;
  const n = a.length;

  while (true) {
    const left = 2 * idx + 1;
    const right = 2 * idx + 2;
    if (left >= n) break;

    let best = idx;
    const compareGroup = [idx, left];
    if (right < n) compareGroup.push(right);

    if (heapPreferred(mode, a[left], a[best])) best = left;
    if (right < n && heapPreferred(mode, a[right], a[best])) best = right;

    steps.push(
      makeHeapStep(mode, a, {
        comparing: compareGroup,
        activeIndex: idx,
        extracted: extractedVal,
        phase: 'heapify-down',
        note: `Compare a[${idx}]=${a[idx]} with ${right < n ? `children a[${left}]=${a[left]}, a[${right}]=${a[right]}` : `left child a[${left}]=${a[left]}`}.`
      })
    );

    if (best === idx) break;

    [a[idx], a[best]] = [a[best], a[idx]];
    steps.push(
      makeHeapStep(mode, a, {
        swapped: [idx, best],
        activeIndex: best,
        extracted: extractedVal,
        phase: 'heapify-down',
        note: `Swap a[${idx}] and a[${best}] (${a[idx]} moves up, ${a[best]} sifts down).`
      })
    );
    idx = best;
  }
}

export function heapExtract(state, modeOverride) {
  const { mode, items } = normalizeHeapState(state, modeOverride);
  const label = mode === 'min' ? 'minimum' : 'maximum';

  if (items.length === 0) {
    return [
      makeHeapStep(mode, items, {
        underflow: true,
        phase: 'underflow',
        done: true,
        note: `Heap Underflow: ${mode}-heap is empty, nothing to extract.`
      })
    ];
  }

  const rootVal = items[0];
  if (items.length === 1) {
    return [
      makeHeapStep(mode, items, {
        activeIndex: 0,
        extracted: rootVal,
        phase: 'extract',
        note: `Extract ${label} root ${rootVal}.`
      }),
      makeHeapStep(mode, [], {
        extracted: rootVal,
        phase: 'done',
        done: true,
        note: `Extracted ${rootVal}; ${mode}-heap is now empty.`
      })
    ];
  }

  const a = [...items];
  const lastVal = a.pop();
  const steps = [
    makeHeapStep(mode, items, {
      activeIndex: 0,
      extracted: rootVal,
      phase: 'extract',
      note: `Remove ${label} root ${rootVal}; move last leaf a[${items.length - 1}]=${lastVal} to root.`
    })
  ];

  a[0] = lastVal;
  steps.push(
    makeHeapStep(mode, a, {
      activeIndex: 0,
      extracted: rootVal,
      phase: 'heapify-down',
      note: `Placed ${lastVal} at index 0; heapify-down to restore ${mode}-heap property.`
    })
  );

  siftDownSteps(a, mode, 0, steps, rootVal);

  steps.push(
    makeHeapStep(mode, a, {
      extracted: rootVal,
      phase: 'done',
      done: true,
      note: `Extracted ${rootVal}; ${mode}-heap restored.`
    })
  );
  return steps;
}

export function heapBuild(values, mode = 'min') {
  const { items } = normalizeHeapState({ mode, items: values }, mode);
  const a = [...items];
  if (a.length <= 1) {
    return [
      makeHeapStep(mode, a, {
        phase: 'done',
        done: true,
        note: a.length === 0 ? `Empty ${mode}-heap.` : `Single element ${a[0]} is already a valid ${mode}-heap.`
      })
    ];
  }

  const steps = [
    makeHeapStep(mode, a, {
      phase: 'build',
      note: `Bottom-up Floyd heapify (${mode}-heap) starting from last non-leaf index ${Math.floor(a.length / 2) - 1}.`
    })
  ];

  for (let i = Math.floor(a.length / 2) - 1; i >= 0; i -= 1) {
    siftDownSteps(a, mode, i, steps);
  }

  steps.push(
    makeHeapStep(mode, a, {
      activeIndex: 0,
      phase: 'done',
      done: true,
      note: `${mode === 'min' ? 'Min' : 'Max'}-heap built with root ${a[0]}.`
    })
  );
  return steps;
}

export function heapRun(operations, mode = 'min', initialValues = []) {
  if (!Array.isArray(operations)) {
    throw new Error('Operations must be an array.');
  }
  const init = normalizeHeapState({ mode, items: initialValues }, mode);
  let current = { mode, items: init.items };
  const allSteps = [
    makeHeapStep(mode, current.items, {
      note: current.items.length === 0 ? `Initial empty ${mode}-heap.` : `Initial ${mode}-heap: [${current.items.join(', ')}].`,
      done: operations.length === 0
    })
  ];

  for (let i = 0; i < operations.length; i += 1) {
    const entry = operations[i];
    if (!entry || typeof entry !== 'object') {
      throw new Error(`Operation at index ${i} must be an object.`);
    }
    let opSteps;
    if (entry.op === 'insert') opSteps = heapInsert(current, entry.value, mode);
    else if (entry.op === 'extract') opSteps = heapExtract(current, mode);
    else throw new Error(`Unsupported heap operation "${entry.op}".`);

    const last = opSteps[opSteps.length - 1];
    current = { mode, items: last.items };
    allSteps.push(...opSteps);
  }

  return markLastDone(allSteps);
}

// ============================================================================
// 8. HASHING (Separate Chaining & Linear Probing)
// ============================================================================

export function createHashTable(size = 7, mode = 'linear') {
  assertIntRange(size, 'Hash table size', 2, 23);
  if (mode !== 'chaining' && mode !== 'linear') {
    throw new Error(`Unsupported hashing mode "${mode}". Use "chaining" or "linear".`);
  }
  return {
    mode,
    size,
    slots: mode === 'linear' ? Array(size).fill(null) : Array.from({ length: size }, () => [])
  };
}

function hashKey(key, size) {
  return ((key % size) + size) % size;
}

function cloneSlots(mode, slots) {
  return mode === 'linear' ? [...slots] : slots.map((bucket) => [...bucket]);
}

function normalizeHashState(state) {
  if (!state || typeof state !== 'object' || !Array.isArray(state.slots)) {
    throw new Error('Hash table state must be an object with mode and slots.');
  }
  const mode = state.mode;
  if (mode !== 'chaining' && mode !== 'linear') {
    throw new Error(`Unsupported hashing mode "${mode}".`);
  }
  const size = state.slots.length;
  assertIntRange(size, 'Hash table size', 2, 23);
  const slots = cloneSlots(mode, state.slots);
  return { mode, size, slots };
}

function countOccupied(mode, slots) {
  if (mode === 'chaining') {
    return slots.reduce((sum, bucket) => sum + bucket.length, 0);
  }
  return slots.filter((s) => s !== null && s !== 'DELETED').length;
}

function makeHashStep(mode, slots, overrides = {}) {
  const size = slots.length;
  const count = countOccupied(mode, slots);
  return {
    mode,
    size,
    slots: cloneSlots(mode, slots),
    count,
    loadFactor: count / size,
    activeSlot: null,
    probeSequence: [],
    probes: 0,
    collisions: 0,
    found: null,
    overflow: false,
    phase: 'idle',
    done: false,
    note: '',
    ...overrides
  };
}

export function hashInsert(state, key) {
  assertIntRange(key, 'Hash key');
  const { mode, size, slots } = normalizeHashState(state);
  const h0 = hashKey(key, size);

  if (mode === 'chaining') {
    const steps = [
      makeHashStep(mode, slots, {
        activeSlot: h0,
        probeSequence: [h0],
        probes: 1,
        phase: 'hash',
        note: `Compute h(${key}) = ${key} mod ${size} = ${h0}.`
      })
    ];
    const bucket = slots[h0];
    if (bucket.includes(key)) {
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: h0,
          probeSequence: [h0],
          probes: 1,
          phase: 'duplicate',
          done: true,
          note: `Key ${key} already exists in bucket ${h0}.`
        })
      );
      return steps;
    }

    const hadCollision = bucket.length > 0;
    if (hadCollision) {
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: h0,
          probeSequence: [h0],
          probes: 1,
          collisions: 1,
          phase: 'collision',
          note: `Collision at bucket ${h0} (chain [${bucket.join(', ')}]); append ${key} to chain.`
        })
      );
    }

    const nextSlots = cloneSlots(mode, slots);
    nextSlots[h0].push(key);
    steps.push(
      makeHashStep(mode, nextSlots, {
        activeSlot: h0,
        probeSequence: [h0],
        probes: 1,
        collisions: hadCollision ? 1 : 0,
        phase: 'insert',
        done: true,
        note: `Inserted ${key} into bucket ${h0} (chain length ${nextSlots[h0].length}).`
      })
    );
    return steps;
  }

  // Linear probing
  const steps = [
    makeHashStep(mode, slots, {
      activeSlot: h0,
      probeSequence: [],
      phase: 'hash',
      note: `Compute initial hash h(${key}) = ${key} mod ${size} = ${h0}.`
    })
  ];

  const probes = [];
  let firstTombstone = -1;
  let collisions = 0;

  for (let i = 0; i < size; i += 1) {
    const slot = (h0 + i) % size;
    probes.push(slot);
    const val = slots[slot];

    if (val === key) {
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: slot,
          probeSequence: [...probes],
          probes: probes.length,
          collisions,
          phase: 'duplicate',
          done: true,
          note: `Key ${key} already present at slot ${slot}.`
        })
      );
      return steps;
    }

    if (val === null) {
      const targetSlot = firstTombstone !== -1 ? firstTombstone : slot;
      const nextSlots = cloneSlots(mode, slots);
      nextSlots[targetSlot] = key;
      steps.push(
        makeHashStep(mode, nextSlots, {
          activeSlot: targetSlot,
          probeSequence: [...probes],
          probes: probes.length,
          collisions,
          phase: 'insert',
          done: true,
          note:
            firstTombstone !== -1
              ? `Reached empty slot ${slot}; insert ${key} into earlier tombstone slot ${targetSlot}.`
              : `Slot ${targetSlot} is empty — insert ${key} (${probes.length} probe${probes.length > 1 ? 's' : ''}).`
        })
      );
      return steps;
    }

    if (val === 'DELETED') {
      if (firstTombstone === -1) firstTombstone = slot;
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: slot,
          probeSequence: [...probes],
          probes: probes.length,
          collisions,
          phase: 'probe',
          note: `Slot ${slot} is DELETED (tombstone) — continue probing to confirm ${key} is absent.`
        })
      );
      continue;
    }

    collisions += 1;
    const nextSlot = (h0 + i + 1) % size;
    steps.push(
      makeHashStep(mode, slots, {
        activeSlot: slot,
        probeSequence: [...probes],
        probes: probes.length,
        collisions,
        phase: 'collision',
        note: `Collision at slot ${slot} (occupied by ${val}).${i + 1 < size ? ` Probe (${h0} + ${i + 1}) mod ${size} = ${nextSlot}.` : ''}`
      })
    );
  }

  if (firstTombstone !== -1) {
    const nextSlots = cloneSlots(mode, slots);
    nextSlots[firstTombstone] = key;
    steps.push(
      makeHashStep(mode, nextSlots, {
        activeSlot: firstTombstone,
        probeSequence: [...probes],
        probes: probes.length,
        collisions,
        phase: 'insert',
        done: true,
        note: `Insert ${key} into reusable tombstone slot ${firstTombstone}.`
      })
    );
    return steps;
  }

  steps.push(
    makeHashStep(mode, slots, {
      probeSequence: [...probes],
      probes: probes.length,
      collisions,
      overflow: true,
      phase: 'overflow',
      done: true,
      note: `Hash Table Overflow: all ${size} slots are occupied, cannot insert ${key}.`
    })
  );
  return steps;
}

export function hashSearch(state, key) {
  assertIntRange(key, 'Search key');
  const { mode, size, slots } = normalizeHashState(state);
  const h0 = hashKey(key, size);

  if (mode === 'chaining') {
    const bucket = slots[h0];
    const steps = [
      makeHashStep(mode, slots, {
        activeSlot: h0,
        probeSequence: [h0],
        probes: 1,
        phase: 'hash',
        note: `Search ${key}: h(${key}) = ${key} mod ${size} = ${h0}. Inspect bucket ${h0}.`
      })
    ];
    const idx = bucket.indexOf(key);
    steps.push(
      makeHashStep(mode, slots, {
        activeSlot: h0,
        probeSequence: [h0],
        probes: idx === -1 ? Math.max(1, bucket.length) : idx + 1,
        found: idx !== -1,
        phase: 'search',
        done: true,
        note:
          idx !== -1
            ? `Found ${key} in bucket ${h0} at chain position ${idx + 1}.`
            : `Key ${key} not found in bucket ${h0}.`
      })
    );
    return steps;
  }

  const steps = [
    makeHashStep(mode, slots, {
      activeSlot: h0,
      phase: 'hash',
      note: `Search ${key}: start at h(${key}) = ${key} mod ${size} = ${h0}.`
    })
  ];
  const probes = [];
  for (let i = 0; i < size; i += 1) {
    const slot = (h0 + i) % size;
    probes.push(slot);
    const val = slots[slot];
    if (val === key) {
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: slot,
          probeSequence: [...probes],
          probes: probes.length,
          found: true,
          phase: 'search',
          done: true,
          note: `Found ${key} at slot ${slot} after ${probes.length} probe${probes.length > 1 ? 's' : ''}.`
        })
      );
      return steps;
    }
    if (val === null) {
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: slot,
          probeSequence: [...probes],
          probes: probes.length,
          found: false,
          phase: 'search',
          done: true,
          note: `Hit empty slot ${slot} — key ${key} is not in table.`
        })
      );
      return steps;
    }
    steps.push(
      makeHashStep(mode, slots, {
        activeSlot: slot,
        probeSequence: [...probes],
        probes: probes.length,
        phase: 'probe',
        note: `Slot ${slot} holds ${val === 'DELETED' ? 'DELETED' : val} (!= ${key}) — continue probing.`
      })
    );
  }

  steps.push(
    makeHashStep(mode, slots, {
      probeSequence: [...probes],
      probes: probes.length,
      found: false,
      phase: 'search',
      done: true,
      note: `Probed all ${size} slots — key ${key} not found.`
    })
  );
  return steps;
}

export function hashDelete(state, key) {
  assertIntRange(key, 'Delete key');
  const { mode, size, slots } = normalizeHashState(state);
  const h0 = hashKey(key, size);

  if (mode === 'chaining') {
    const bucket = slots[h0];
    const idx = bucket.indexOf(key);
    const steps = [
      makeHashStep(mode, slots, {
        activeSlot: h0,
        probeSequence: [h0],
        probes: 1,
        phase: 'hash',
        note: `Delete ${key}: check bucket h(${key}) = ${h0}.`
      })
    ];
    if (idx === -1) {
      steps.push(
        makeHashStep(mode, slots, {
          activeSlot: h0,
          probeSequence: [h0],
          probes: 1,
          found: false,
          phase: 'delete',
          done: true,
          note: `Key ${key} not found in bucket ${h0}.`
        })
      );
      return steps;
    }
    const nextSlots = cloneSlots(mode, slots);
    nextSlots[h0] = nextSlots[h0].filter((v) => v !== key);
    steps.push(
      makeHashStep(mode, nextSlots, {
        activeSlot: h0,
        probeSequence: [h0],
        probes: idx + 1,
        found: true,
        phase: 'delete',
        done: true,
        note: `Deleted ${key} from bucket ${h0}.`
      })
    );
    return steps;
  }

  const searchSteps = hashSearch(state, key);
  const last = searchSteps[searchSteps.length - 1];
  if (!last.found) {
    return searchSteps.map((s, i) =>
      i === searchSteps.length - 1 ? { ...s, phase: 'delete', note: `Key ${key} not found — nothing deleted.` } : s
    );
  }
  const nextSlots = cloneSlots(mode, slots);
  nextSlots[last.activeSlot] = 'DELETED';
  const out = searchSteps.slice(0, -1);
  out.push(
    makeHashStep(mode, nextSlots, {
      activeSlot: last.activeSlot,
      probeSequence: last.probeSequence,
      probes: last.probes,
      found: true,
      phase: 'delete',
      done: true,
      note: `Marked slot ${last.activeSlot} (key ${key}) as DELETED tombstone to preserve probe chains.`
    })
  );
  return out;
}

export function hashRun(operations, size = 7, mode = 'linear') {
  if (!Array.isArray(operations)) {
    throw new Error('Operations must be an array.');
  }
  let current = createHashTable(size, mode);
  const allSteps = [
    makeHashStep(mode, current.slots, {
      note: `Initial empty hash table (size m = ${size}, ${mode === 'chaining' ? 'Separate Chaining' : 'Linear Probing'}).`,
      done: operations.length === 0
    })
  ];
  let totalCollisions = 0;

  for (let i = 0; i < operations.length; i += 1) {
    const entry = operations[i];
    const opObj = typeof entry === 'number' ? { op: 'insert', key: entry } : entry;
    if (!opObj || typeof opObj !== 'object') {
      throw new Error(`Hash operation at index ${i} must be a key or { op, key }.`);
    }
    let opSteps;
    if (opObj.op === 'insert') opSteps = hashInsert(current, opObj.key);
    else if (opObj.op === 'search') opSteps = hashSearch(current, opObj.key);
    else if (opObj.op === 'delete') opSteps = hashDelete(current, opObj.key);
    else throw new Error(`Unsupported hash operation "${opObj.op}".`);

    const last = opSteps[opSteps.length - 1];
    totalCollisions += last.collisions;
    for (const s of opSteps) {
      allSteps.push({ ...s, totalCollisions });
    }
    current = { mode, size, slots: last.slots };
  }

  return markLastDone(allSteps);
}

// ============================================================================
// 9. INFIX TO POSTFIX & POSTFIX EVALUATION (stack shown at every step)
// ============================================================================

const OPERATORS = {
  '+': { prec: 1, assoc: 'L' },
  '-': { prec: 1, assoc: 'L' },
  '*': { prec: 2, assoc: 'L' },
  '/': { prec: 2, assoc: 'L' },
  '%': { prec: 2, assoc: 'L' },
  '^': { prec: 3, assoc: 'R' }
};

function tokenizeInfix(expr) {
  if (typeof expr !== 'string' || !expr.trim()) {
    throw new Error('Infix expression cannot be empty.');
  }
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch in OPERATORS || ch === '(' || ch === ')') {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[A-Za-z0-9_.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[A-Za-z0-9_.]/.test(expr[j])) j += 1;
      const tok = expr.slice(i, j);
      // Validate numeric-like tokens (e.g. reject "12.3.4" or ".")
      if (/^[0-9.]+$/.test(tok) && !/^\d+(\.\d+)?$/.test(tok)) {
        throw new Error(`Invalid number token "${tok}".`);
      }
      tokens.push(tok);
      i = j;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in infix expression.`);
  }
  if (tokens.length === 0) {
    throw new Error('Infix expression cannot be empty.');
  }
  return tokens;
}

function isInfixOperand(tok) {
  return !(tok in OPERATORS) && tok !== '(' && tok !== ')';
}

function validateInfixTokens(tokens) {
  let expectOperand = true;
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (expectOperand) {
      if (tok === '(') {
        depth += 1;
      } else if (isInfixOperand(tok)) {
        expectOperand = false;
      } else {
        throw new Error(`Syntax error near "${tok}" at token ${i + 1}: expected operand or "(".`);
      }
    } else if (tok === ')') {
      depth -= 1;
      if (depth < 0) {
        throw new Error('Unbalanced parentheses: unexpected ")".');
      }
    } else if (tok in OPERATORS) {
      expectOperand = true;
    } else {
      throw new Error(`Syntax error near "${tok}" at token ${i + 1}: expected operator or ")".`);
    }
  }
  if (expectOperand) {
    throw new Error('Incomplete infix expression: missing trailing operand.');
  }
  if (depth !== 0) {
    throw new Error('Unbalanced parentheses: missing closing ")".');
  }
}

export function infixToPostfix(expr) {
  const tokens = tokenizeInfix(expr);
  validateInfixTokens(tokens);

  const stack = [];
  const output = [];
  const steps = [
    {
      tokens: [...tokens],
      index: -1,
      token: null,
      stack: [],
      output: [],
      postfix: '',
      action: 'start',
      done: false,
      note: `Start Infix -> Postfix on "${tokens.join(' ')}".`
    }
  ];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];

    if (isInfixOperand(tok)) {
      output.push(tok);
      steps.push({
        tokens: [...tokens],
        index: i,
        token: tok,
        stack: [...stack],
        output: [...output],
        postfix: output.join(' '),
        action: 'operand',
        done: false,
        note: `Operand "${tok}" -> append directly to postfix output.`
      });
      continue;
    }

    if (tok === '(') {
      stack.push(tok);
      steps.push({
        tokens: [...tokens],
        index: i,
        token: tok,
        stack: [...stack],
        output: [...output],
        postfix: output.join(' '),
        action: 'push-paren',
        done: false,
        note: 'Opening "(" -> push onto operator stack.'
      });
      continue;
    }

    if (tok === ')') {
      const popped = [];
      while (stack.length > 0 && stack[stack.length - 1] !== '(') {
        const op = stack.pop();
        popped.push(op);
        output.push(op);
      }
      stack.pop(); // remove '('
      steps.push({
        tokens: [...tokens],
        index: i,
        token: tok,
        stack: [...stack],
        output: [...output],
        postfix: output.join(' '),
        action: 'pop-paren',
        done: false,
        note:
          popped.length > 0
            ? `Closing ")" -> pop [${popped.join(', ')}] to output and discard "(".`
            : 'Closing ")" -> match and discard "(".'
      });
      continue;
    }

    const incoming = OPERATORS[tok];
    const popped = [];
    while (stack.length > 0) {
      const topOp = stack[stack.length - 1];
      if (topOp === '(') break;
      const topInfo = OPERATORS[topOp];
      const shouldPop =
        incoming.assoc === 'L' ? incoming.prec <= topInfo.prec : incoming.prec < topInfo.prec;
      if (!shouldPop) break;
      stack.pop();
      popped.push(topOp);
      output.push(topOp);
    }
    stack.push(tok);

    steps.push({
      tokens: [...tokens],
      index: i,
      token: tok,
      stack: [...stack],
      output: [...output],
      postfix: output.join(' '),
      action: 'operator',
      done: false,
      note:
        popped.length > 0
          ? `Operator "${tok}" (prec ${incoming.prec}, ${incoming.assoc}-assoc): pop [${popped.join(', ')}] to output, then push "${tok}".`
          : `Operator "${tok}" (prec ${incoming.prec}, ${incoming.assoc}-assoc): push onto stack.`
    });
  }

  const flushed = [];
  while (stack.length > 0) {
    const op = stack.pop();
    flushed.push(op);
    output.push(op);
  }

  steps.push({
    tokens: [...tokens],
    index: tokens.length,
    token: 'END',
    stack: [],
    output: [...output],
    postfix: output.join(' '),
    action: 'done',
    done: true,
    note:
      flushed.length > 0
        ? `End of expression -> pop remaining [${flushed.join(', ')}]. Postfix: "${output.join(' ')}".`
        : `Conversion complete. Postfix: "${output.join(' ')}".`
  });

  return steps;
}

function tokenizePostfix(expr) {
  if (typeof expr !== 'string' || !expr.trim()) {
    throw new Error('Postfix expression cannot be empty.');
  }
  const trimmed = expr.trim();
  if (/\s/.test(trimmed)) {
    return trimmed.split(/\s+/);
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return [trimmed];
  }
  // Compact single-digit textbook format (e.g. "231*+9-") when operators are present without spaces
  if (/[+\-*/%^]/.test(trimmed)) {
    return trimmed.split('');
  }
  return [trimmed];
}

function applyBinaryOp(op, a, b) {
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*') return a * b;
  if (op === '/') {
    if (b === 0) throw new Error('Division by zero in postfix evaluation.');
    return a / b;
  }
  if (op === '%') {
    if (b === 0) throw new Error('Modulo by zero in postfix evaluation.');
    return a % b;
  }
  if (op === '^') return a ** b;
  throw new Error(`Unsupported postfix operator "${op}".`);
}

export function postfixEval(expr) {
  const tokens = tokenizePostfix(expr);
  const stack = [];
  const steps = [
    {
      tokens: [...tokens],
      index: -1,
      token: null,
      stack: [],
      result: null,
      evaluation: null,
      action: 'start',
      done: false,
      note: `Start Postfix Evaluation on "${tokens.join(' ')}".`
    }
  ];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok in OPERATORS) {
      if (stack.length < 2) {
        throw new Error(`Postfix stack underflow at operator "${tok}" (token ${i + 1}): need 2 operands.`);
      }
      const op2 = stack.pop();
      const op1 = stack.pop();
      const value = applyBinaryOp(tok, op1, op2);
      if (!Number.isFinite(value)) {
        throw new Error(`Operation "${op1} ${tok} ${op2}" produced non-finite result.`);
      }
      stack.push(value);
      steps.push({
        tokens: [...tokens],
        index: i,
        token: tok,
        stack: [...stack],
        result: null,
        evaluation: `${op1} ${tok} ${op2} = ${value}`,
        action: 'compute',
        done: false,
        note: `Operator "${tok}": pop op2=${op2}, op1=${op1} -> compute ${op1} ${tok} ${op2} = ${value}, push ${value}.`
      });
      continue;
    }

    if (!/^-?\d+(\.\d+)?$/.test(tok)) {
      throw new Error(`Invalid postfix token "${tok}" at position ${i + 1}.`);
    }
    const num = Number(tok);
    stack.push(num);
    steps.push({
      tokens: [...tokens],
      index: i,
      token: tok,
      stack: [...stack],
      result: null,
      evaluation: null,
      action: 'push',
      done: false,
      note: `Operand ${num} -> push onto evaluation stack.`
    });
  }

  if (stack.length !== 1) {
    throw new Error(`Invalid postfix expression: ${stack.length} values remain on stack (expected 1).`);
  }

  const finalResult = stack[0];
  steps.push({
    tokens: [...tokens],
    index: tokens.length,
    token: 'END',
    stack: [...stack],
    result: finalResult,
    evaluation: `Result = ${finalResult}`,
    action: 'done',
    done: true,
    note: `Evaluation complete: final value on stack = ${finalResult}.`
  });
  return steps;
}
