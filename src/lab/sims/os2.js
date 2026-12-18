// Pure simulation engines for Operating Systems Part 2 (VTU BCS303):
// 1. Banker's Algorithm (Safety Check + Resource Request)
// 2. Contiguous Memory Allocation (First Fit, Best Fit, Worst Fit + Fragmentation)
// 3. Disk Scheduling (FCFS, SSTF, SCAN, C-SCAN, LOOK)
// 4. Producer-Consumer Synchronization with Semaphores (mutex / empty / full trace)

function isNonNegInt(v) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function formatVec(vec) {
  return `[${vec.join(', ')}]`;
}

// ---------------------------------------------------------------------------
// 1. Banker's Algorithm
// ---------------------------------------------------------------------------

function normalizeBankerInput(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Banker input must be an object.');
  }
  const { allocation, max, available, processNames, resourceNames } = raw;
  if (!Array.isArray(allocation) || allocation.length === 0) {
    throw new Error('Allocation matrix must contain at least one process.');
  }
  if (!Array.isArray(max) || max.length !== allocation.length) {
    throw new Error('Max matrix must have the same number of processes as Allocation.');
  }
  if (!Array.isArray(available) || available.length === 0) {
    throw new Error('Available vector must contain at least one resource type.');
  }

  const n = allocation.length;
  const m = available.length;

  const availCopy = available.map((val, j) => {
    if (!isNonNegInt(val)) {
      throw new Error(`Available resource at index ${j} must be a non-negative integer.`);
    }
    return val;
  });

  const pNames = Array.from({ length: n }, (_, i) => {
    const label = processNames && processNames[i] !== undefined ? String(processNames[i]).trim() : `P${i}`;
    return label || `P${i}`;
  });
  const rNames = Array.from({ length: m }, (_, j) => {
    const fallback = String.fromCharCode(65 + (j % 26)) + (j >= 26 ? String(Math.floor(j / 26)) : '');
    const label = resourceNames && resourceNames[j] !== undefined ? String(resourceNames[j]).trim() : fallback;
    return label || fallback;
  });

  const allocCopy = allocation.map((row, i) => {
    if (!Array.isArray(row) || row.length !== m) {
      throw new Error(`Allocation row for ${pNames[i]} must have length ${m}.`);
    }
    return row.map((val, j) => {
      if (!isNonNegInt(val)) {
        throw new Error(`Allocation[${pNames[i]}][${rNames[j]}] must be a non-negative integer.`);
      }
      return val;
    });
  });

  const maxCopy = max.map((row, i) => {
    if (!Array.isArray(row) || row.length !== m) {
      throw new Error(`Max row for ${pNames[i]} must have length ${m}.`);
    }
    return row.map((val, j) => {
      if (!isNonNegInt(val)) {
        throw new Error(`Max[${pNames[i]}][${rNames[j]}] must be a non-negative integer.`);
      }
      if (val < allocCopy[i][j]) {
        throw new Error(
          `Allocation (${allocCopy[i][j]}) exceeds Max (${val}) for ${pNames[i]} resource ${rNames[j]}.`
        );
      }
      return val;
    });
  });

  const need = maxCopy.map((row, i) => row.map((val, j) => val - allocCopy[i][j]));
  const total = availCopy.map((val, j) => val + allocCopy.reduce((sum, row) => sum + row[j], 0));

  return {
    n,
    m,
    allocation: allocCopy,
    max: maxCopy,
    need,
    available: availCopy,
    total,
    processNames: pNames,
    resourceNames: rNames
  };
}

function cloneMatrix(mat) {
  return mat.map((row) => [...row]);
}

function makeBankerStep(state, overrides) {
  return {
    processNames: [...state.processNames],
    resourceNames: [...state.resourceNames],
    allocation: cloneMatrix(state.allocation),
    max: cloneMatrix(state.max),
    need: cloneMatrix(state.need),
    available: [...state.available],
    total: [...state.total],
    work: [...state.available],
    finish: Array(state.n).fill(false),
    safeSequence: [],
    checkingProcess: null,
    canAllocate: null,
    safe: null,
    granted: null,
    reason: null,
    request: null,
    requestProcess: null,
    phase: 'safety',
    done: false,
    note: '',
    ...overrides
  };
}

function runSafetySteps(state, { initialNote, requestMeta = {} } = {}) {
  const { n, m, allocation, need, available, processNames } = state;
  const work = [...available];
  const finish = Array(n).fill(false);
  const safeSequence = [];
  const steps = [];

  steps.push(
    makeBankerStep(state, {
      ...requestMeta,
      work: [...work],
      finish: [...finish],
      safeSequence: [],
      phase: 'init',
      note:
        initialNote ||
        `Compute Need = Max - Allocation; set Work = Available = ${formatVec(work)} and all Finish = false.`
    })
  );

  let progress = true;
  let pass = 1;
  while (progress && safeSequence.length < n) {
    progress = false;
    for (let i = 0; i < n; i += 1) {
      if (finish[i]) continue;
      let fits = true;
      for (let j = 0; j < m; j += 1) {
        if (need[i][j] > work[j]) {
          fits = false;
          break;
        }
      }

      if (fits) {
        const workBefore = [...work];
        for (let j = 0; j < m; j += 1) {
          work[j] += allocation[i][j];
        }
        finish[i] = true;
        safeSequence.push(processNames[i]);
        progress = true;
        steps.push(
          makeBankerStep(state, {
            ...requestMeta,
            work: [...work],
            finish: [...finish],
            safeSequence: [...safeSequence],
            checkingProcess: i,
            canAllocate: true,
            phase: 'safety-check',
            note: `Pass ${pass} · ${processNames[i]}: Need ${formatVec(need[i])} <= Work ${formatVec(
              workBefore
            )}. Execute & release Allocation ${formatVec(allocation[i])} -> Work = ${formatVec(work)}.`
          })
        );
      } else {
        steps.push(
          makeBankerStep(state, {
            ...requestMeta,
            work: [...work],
            finish: [...finish],
            safeSequence: [...safeSequence],
            checkingProcess: i,
            canAllocate: false,
            phase: 'safety-check',
            note: `Pass ${pass} · ${processNames[i]}: Need ${formatVec(need[i])} > Work ${formatVec(
              work
            )}, must wait.`
          })
        );
      }
    }
    pass += 1;
  }

  const isSafe = safeSequence.length === n;
  steps.push(
    makeBankerStep(state, {
      ...requestMeta,
      work: [...work],
      finish: [...finish],
      safeSequence: [...safeSequence],
      safe: isSafe,
      phase: 'complete',
      done: true,
      note: isSafe
        ? `System is in a SAFE state. Safe sequence: <${safeSequence.join(', ')}>.`
        : `System is UNSAFE (deadlock risk): unfinished processes cannot satisfy Need <= Work ${formatVec(work)}.`
    })
  );

  return steps;
}

export function bankerSafety(input) {
  const state = normalizeBankerInput(input);
  return runSafetySteps(state);
}

export function bankerRequest(input, processRef, requestVec) {
  const state = normalizeBankerInput(input);
  const { n, m, allocation, max, need, available, processNames, resourceNames } = state;

  let procIndex = -1;
  if (typeof processRef === 'number' && Number.isInteger(processRef)) {
    procIndex = processRef;
  } else if (typeof processRef === 'string') {
    procIndex = processNames.indexOf(processRef.trim());
  }
  if (procIndex < 0 || procIndex >= n) {
    throw new Error(`Invalid process selector "${processRef}". Must be index 0..${n - 1} or a valid process name.`);
  }

  if (!Array.isArray(requestVec) || requestVec.length !== m) {
    throw new Error(`Request vector must have length ${m}.`);
  }
  const request = requestVec.map((val, j) => {
    if (!isNonNegInt(val)) {
      throw new Error(`Request for ${resourceNames[j]} must be a non-negative integer.`);
    }
    return val;
  });

  const pName = processNames[procIndex];
  const baseMeta = { request: [...request], requestProcess: procIndex };
  const steps = [
    makeBankerStep(state, {
      ...baseMeta,
      checkingProcess: procIndex,
      phase: 'request-init',
      note: `${pName} requests ${formatVec(request)}. Step 1: verify Request <= Need ${formatVec(need[procIndex])}.`
    })
  ];

  // Check 1: Request <= Need
  for (let j = 0; j < m; j += 1) {
    if (request[j] > need[procIndex][j]) {
      steps.push(
        makeBankerStep(state, {
          ...baseMeta,
          checkingProcess: procIndex,
          canAllocate: false,
          granted: false,
          safe: null,
          reason: 'exceeds-need',
          phase: 'complete',
          done: true,
          note: `Denied: ${pName} request ${formatVec(request)} exceeds its declared Need ${formatVec(
            need[procIndex]
          )}.`
        })
      );
      return steps;
    }
  }

  steps.push(
    makeBankerStep(state, {
      ...baseMeta,
      checkingProcess: procIndex,
      canAllocate: true,
      phase: 'check-need',
      note: `Check 1 passed (Request <= Need). Step 2: verify Request <= Available ${formatVec(available)}.`
    })
  );

  // Check 2: Request <= Available
  for (let j = 0; j < m; j += 1) {
    if (request[j] > available[j]) {
      steps.push(
        makeBankerStep(state, {
          ...baseMeta,
          checkingProcess: procIndex,
          canAllocate: false,
          granted: false,
          safe: null,
          reason: 'exceeds-available',
          phase: 'complete',
          done: true,
          note: `Denied (must wait): ${pName} request ${formatVec(request)} exceeds Available ${formatVec(
            available
          )}.`
        })
      );
      return steps;
    }
  }

  // Pretend to allocate
  const newAlloc = cloneMatrix(allocation);
  const newNeed = cloneMatrix(need);
  const newAvail = [...available];
  for (let j = 0; j < m; j += 1) {
    newAvail[j] -= request[j];
    newAlloc[procIndex][j] += request[j];
    newNeed[procIndex][j] -= request[j];
  }

  const tentativeState = {
    ...state,
    allocation: newAlloc,
    max: cloneMatrix(max),
    need: newNeed,
    available: newAvail
  };

  const safetyTrace = runSafetySteps(tentativeState, {
    initialNote: `Check 2 passed. Pretend-allocate ${formatVec(request)} to ${pName}: new Available = ${formatVec(
      newAvail
    )}, ${pName} Allocation = ${formatVec(newAlloc[procIndex])}, Need = ${formatVec(
      newNeed[procIndex]
    )}. Run safety check.`,
    requestMeta: baseMeta
  });

  // Append tentative-init + intermediate safety checks (excluding raw complete step so we write grant/deny final step)
  for (let k = 0; k < safetyTrace.length - 1; k += 1) {
    steps.push(safetyTrace[k]);
  }

  const safetyEnd = safetyTrace[safetyTrace.length - 1];
  if (safetyEnd.safe) {
    steps.push({
      ...safetyEnd,
      granted: true,
      safe: true,
      reason: 'safe',
      done: true,
      note: `Request GRANTED for ${pName} (${formatVec(request)}): safe sequence <${safetyEnd.safeSequence.join(
        ', '
      )}> exists.`
    });
  } else {
    // Roll back to original matrices while reporting unsafe tentative outcome
    steps.push(
      makeBankerStep(state, {
        ...baseMeta,
        work: [...safetyEnd.work],
        finish: [...safetyEnd.finish],
        safeSequence: [...safetyEnd.safeSequence],
        granted: false,
        safe: false,
        reason: 'unsafe',
        phase: 'complete',
        done: true,
        note: `Request DENIED (Rollback): granting ${formatVec(request)} to ${pName} leaves the system UNSAFE. Previous state restored.`
      })
    );
  }

  return steps;
}

// ---------------------------------------------------------------------------
// 2. Memory Allocation (First Fit, Best Fit, Worst Fit)
// ---------------------------------------------------------------------------

function normalizeMemoryInputs(blocksInput, processesInput, options = {}) {
  if (!Array.isArray(blocksInput) || blocksInput.length === 0) {
    throw new Error('At least one memory partition/block is required.');
  }
  if (!Array.isArray(processesInput) || processesInput.length === 0) {
    throw new Error('At least one process memory request is required.');
  }

  const mode = options.mode ?? 'fixed';
  if (mode !== 'fixed' && mode !== 'dynamic') {
    throw new Error(`Unsupported memory allocation mode "${mode}". Use "fixed" or "dynamic".`);
  }

  const blocks = blocksInput.map((b, idx) => {
    const size = typeof b === 'number' ? b : b?.size;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1) {
      throw new Error(`Memory block at index ${idx} must be an integer >= 1.`);
    }
    const id = typeof b === 'object' && b !== null && b.id ? String(b.id).trim() : `B${idx + 1}`;
    return {
      id: id || `B${idx + 1}`,
      originalIndex: idx,
      originalSize: size,
      size,
      free: true,
      processId: null,
      requestedSize: 0,
      internalFrag: 0
    };
  });

  const seenProcs = new Set();
  const processes = processesInput.map((p, idx) => {
    const size = typeof p === 'number' ? p : p?.size;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1) {
      throw new Error(`Process request at index ${idx} must be an integer >= 1.`);
    }
    const id = typeof p === 'object' && p !== null && p.id ? String(p.id).trim() : `P${idx + 1}`;
    const cleanId = id || `P${idx + 1}`;
    if (seenProcs.has(cleanId)) {
      throw new Error(`Duplicate process id "${cleanId}".`);
    }
    seenProcs.add(cleanId);
    return { id: cleanId, size };
  });

  return { blocks, processes, mode };
}

function summarizeMemory(blocks, allocations, totalMemory) {
  let usedMemory = 0;
  let internalFragmentation = 0;
  let freeMemory = 0;
  let largestFreeHole = 0;

  for (const b of blocks) {
    if (b.free) {
      freeMemory += b.size;
      if (b.size > largestFreeHole) largestFreeHole = b.size;
    } else {
      usedMemory += b.requestedSize;
      internalFragmentation += b.internalFrag;
    }
  }

  const unallocated = allocations.filter((a) => !a.allocated).map((a) => ({ id: a.id, size: a.size }));
  const externalFragmentation = unallocated.some((p) => p.size <= freeMemory) ? freeMemory : 0;

  return {
    totalMemory,
    usedMemory,
    internalFragmentation,
    freeMemory,
    largestFreeHole,
    externalFragmentation,
    unallocated
  };
}

function pickCandidateBlock(blocks, size, policy) {
  let chosenIdx = -1;
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (!b.free || b.size < size) continue;
    if (policy === 'first') return i;
    if (chosenIdx === -1) {
      chosenIdx = i;
    } else if (policy === 'best' && b.size < blocks[chosenIdx].size) {
      chosenIdx = i;
    } else if (policy === 'worst' && b.size > blocks[chosenIdx].size) {
      chosenIdx = i;
    }
  }
  return chosenIdx;
}

export function allocateMemory(blocksInput, processesInput, policy, options = {}) {
  if (policy !== 'first' && policy !== 'best' && policy !== 'worst') {
    throw new Error(`Unsupported memory allocation policy "${policy}".`);
  }
  const { blocks, processes, mode } = normalizeMemoryInputs(blocksInput, processesInput, options);
  const totalMemory = blocks.reduce((sum, b) => sum + b.size, 0);
  const allocations = [];
  const steps = [];

  const policyLabel = policy === 'first' ? 'First Fit' : policy === 'best' ? 'Best Fit' : 'Worst Fit';

  steps.push({
    policy,
    mode,
    currentProcess: null,
    chosenBlockIndex: -1,
    blocks: blocks.map((b) => ({ ...b })),
    allocations: [],
    ...summarizeMemory(blocks, allocations, totalMemory),
    done: false,
    note: `Initialize ${blocks.length} free partitions (total ${totalMemory} KB) using ${policyLabel} (${mode} mode).`
  });

  for (let i = 0; i < processes.length; i += 1) {
    const proc = processes[i];
    const targetIdx = pickCandidateBlock(blocks, proc.size, policy);

    if (targetIdx === -1) {
      allocations.push({
        id: proc.id,
        size: proc.size,
        allocated: false,
        blockId: null,
        blockIndex: -1,
        blockSize: 0,
        internalFrag: 0
      });
      const stats = summarizeMemory(blocks, allocations, totalMemory);
      const fragHint =
        stats.freeMemory >= proc.size
          ? `total free ${stats.freeMemory} KB >= ${proc.size} KB, largest contiguous hole is ${stats.largestFreeHole} KB (external fragmentation)`
          : `largest free hole is ${stats.largestFreeHole} KB`;
      steps.push({
        policy,
        mode,
        currentProcess: { ...proc },
        chosenBlockIndex: -1,
        blocks: blocks.map((b) => ({ ...b })),
        allocations: allocations.map((a) => ({ ...a })),
        ...stats,
        done: false,
        note: `${proc.id} (${proc.size} KB) could not be allocated — ${fragHint}.`
      });
      continue;
    }

    const block = blocks[targetIdx];
    const leftover = block.size - proc.size;
    let allocatedBlockIdx = targetIdx;

    if (mode === 'dynamic') {
      const allocBlock = {
        id: block.id,
        originalIndex: block.originalIndex,
        originalSize: proc.size,
        size: proc.size,
        free: false,
        processId: proc.id,
        requestedSize: proc.size,
        internalFrag: 0
      };
      if (leftover > 0) {
        const splitHole = {
          id: `${block.id}'`,
          originalIndex: block.originalIndex,
          originalSize: leftover,
          size: leftover,
          free: true,
          processId: null,
          requestedSize: 0,
          internalFrag: 0
        };
        blocks.splice(targetIdx, 1, allocBlock, splitHole);
      } else {
        blocks.splice(targetIdx, 1, allocBlock);
      }
    } else {
      block.free = false;
      block.processId = proc.id;
      block.requestedSize = proc.size;
      block.internalFrag = leftover;
    }

    allocations.push({
      id: proc.id,
      size: proc.size,
      allocated: true,
      blockId: block.id,
      blockIndex: allocatedBlockIdx,
      blockSize: mode === 'dynamic' ? proc.size : block.size,
      internalFrag: mode === 'dynamic' ? 0 : leftover
    });

    const stats = summarizeMemory(blocks, allocations, totalMemory);
    const detail =
      mode === 'dynamic'
        ? leftover > 0
          ? `split into ${proc.size} KB used + ${leftover} KB free hole`
          : `exact fit (0 KB leftover)`
        : `internal fragmentation = ${leftover} KB`;

    steps.push({
      policy,
      mode,
      currentProcess: { ...proc },
      chosenBlockIndex: allocatedBlockIdx,
      blocks: blocks.map((b) => ({ ...b })),
      allocations: allocations.map((a) => ({ ...a })),
      ...stats,
      done: false,
      note: `${policyLabel}: placed ${proc.id} (${proc.size} KB) in ${block.id} (${
        leftover + proc.size
      } KB) — ${detail}.`
    });
  }

  const finalStats = summarizeMemory(blocks, allocations, totalMemory);
  const allocatedCount = allocations.filter((a) => a.allocated).length;
  steps.push({
    policy,
    mode,
    currentProcess: null,
    chosenBlockIndex: -1,
    blocks: blocks.map((b) => ({ ...b })),
    allocations: allocations.map((a) => ({ ...a })),
    ...finalStats,
    done: true,
    note: `Completed ${policyLabel}: ${allocatedCount}/${processes.length} processes allocated, internal frag = ${finalStats.internalFragmentation} KB, external frag = ${finalStats.externalFragmentation} KB.`
  });

  return steps;
}

export function firstFit(blocks, processes, options = {}) {
  return allocateMemory(blocks, processes, 'first', options);
}

export function bestFit(blocks, processes, options = {}) {
  return allocateMemory(blocks, processes, 'best', options);
}

export function worstFit(blocks, processes, options = {}) {
  return allocateMemory(blocks, processes, 'worst', options);
}

// ---------------------------------------------------------------------------
// 3. Disk Scheduling (FCFS, SSTF, SCAN, C-SCAN, LOOK)
// ---------------------------------------------------------------------------

function normalizeDiskInputs(requestsInput, head, options = {}) {
  if (!Array.isArray(requestsInput) || requestsInput.length === 0) {
    throw new Error('At least one disk cylinder request is required.');
  }
  const minCylinder = options.minCylinder ?? 0;
  const maxCylinder = options.maxCylinder ?? 199;
  const direction = options.direction ?? 'up';

  if (!isNonNegInt(minCylinder)) {
    throw new Error('Minimum cylinder must be a non-negative integer.');
  }
  if (!isNonNegInt(maxCylinder) || maxCylinder <= minCylinder) {
    throw new Error('Maximum cylinder must be an integer greater than minimum cylinder.');
  }
  if (direction !== 'up' && direction !== 'down') {
    throw new Error('Disk head direction must be "up" or "down".');
  }
  if (!isNonNegInt(head) || head < minCylinder || head > maxCylinder) {
    throw new Error(`Initial head position must be an integer between ${minCylinder} and ${maxCylinder}.`);
  }

  const requests = requestsInput.map((cyl, idx) => {
    if (!isNonNegInt(cyl) || cyl < minCylinder || cyl > maxCylinder) {
      throw new Error(`Request at position ${idx} (${cyl}) must be an integer between ${minCylinder} and ${maxCylinder}.`);
    }
    return cyl;
  });

  return { requests, head, minCylinder, maxCylinder, direction };
}

function buildDiskSteps(algorithm, meta, sequenceItems) {
  const { requests, head, minCylinder, maxCylinder, direction } = meta;
  const steps = [];
  const path = [head];
  const servedOrder = [];
  let currentHead = head;
  let totalSeek = 0;
  let wrapSeek = 0;

  steps.push({
    algorithm,
    head,
    currentHead,
    targetCylinder: head,
    seekStep: 0,
    totalSeek: 0,
    seekWithoutWrap: 0,
    avgSeek: 0,
    minCylinder,
    maxCylinder,
    direction,
    requests: [...requests],
    path: [...path],
    servedOrder: [],
    isBoundary: false,
    isWrapJump: false,
    done: false,
    note: `Start ${algorithm.toUpperCase()} disk scheduling with head at cylinder ${head} (range ${minCylinder}..${maxCylinder}, direction ${direction}).`
  });

  for (let i = 0; i < sequenceItems.length; i += 1) {
    const item = sequenceItems[i];
    const dist = Math.abs(item.cylinder - currentHead);
    totalSeek += dist;
    if (item.isWrapJump) {
      wrapSeek += dist;
    }
    currentHead = item.cylinder;
    path.push(currentHead);
    if (!item.isBoundary) {
      servedOrder.push(currentHead);
    }

    const isLast = i === sequenceItems.length - 1;
    let note;
    if (item.isWrapJump) {
      note = `Circular reset jump ${path[path.length - 2]} -> ${currentHead} (distance ${dist}), total head movement = ${totalSeek}.`;
    } else if (item.isBoundary) {
      note = `Sweep to disk end cylinder ${currentHead} (+${dist}) before reversing, total = ${totalSeek}.`;
    } else {
      note = `Move ${path[path.length - 2]} -> ${currentHead} (seek +${dist}), total = ${totalSeek}.`;
    }

    steps.push({
      algorithm,
      head,
      currentHead,
      targetCylinder: currentHead,
      seekStep: dist,
      totalSeek,
      seekWithoutWrap: totalSeek - wrapSeek,
      avgSeek: totalSeek / requests.length,
      minCylinder,
      maxCylinder,
      direction,
      requests: [...requests],
      path: [...path],
      servedOrder: [...servedOrder],
      isBoundary: Boolean(item.isBoundary),
      isWrapJump: Boolean(item.isWrapJump),
      done: isLast,
      note
    });
  }

  return steps;
}

export function diskFcfs(requestsInput, head, options = {}) {
  const meta = normalizeDiskInputs(requestsInput, head, options);
  const seq = meta.requests.map((cylinder) => ({ cylinder, isBoundary: false, isWrapJump: false }));
  return buildDiskSteps('fcfs', meta, seq);
}

export function diskSstf(requestsInput, head, options = {}) {
  const meta = normalizeDiskInputs(requestsInput, head, options);
  const pending = meta.requests.map((cylinder, idx) => ({ cylinder, idx }));
  const seq = [];
  let cur = meta.head;

  while (pending.length > 0) {
    let bestPos = 0;
    let bestDist = Math.abs(pending[0].cylinder - cur);
    for (let i = 1; i < pending.length; i += 1) {
      const dist = Math.abs(pending[i].cylinder - cur);
      if (dist < bestDist || (dist === bestDist && pending[i].cylinder < pending[bestPos].cylinder)) {
        bestDist = dist;
        bestPos = i;
      }
    }
    const [picked] = pending.splice(bestPos, 1);
    seq.push({ cylinder: picked.cylinder, isBoundary: false, isWrapJump: false });
    cur = picked.cylinder;
  }

  return buildDiskSteps('sstf', meta, seq);
}

export function diskScan(requestsInput, head, options = {}) {
  const meta = normalizeDiskInputs(requestsInput, head, options);
  const { requests, minCylinder, maxCylinder, direction } = meta;
  const seq = [];

  if (direction === 'up') {
    const upSide = requests.filter((c) => c >= meta.head).sort((a, b) => a - b);
    const downSide = requests.filter((c) => c < meta.head).sort((a, b) => b - a);
    for (const c of upSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    if (downSide.length > 0) {
      const lastPos = seq.length > 0 ? seq[seq.length - 1].cylinder : meta.head;
      if (lastPos !== maxCylinder) {
        seq.push({ cylinder: maxCylinder, isBoundary: true, isWrapJump: false });
      }
      for (const c of downSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    }
  } else {
    const downSide = requests.filter((c) => c <= meta.head).sort((a, b) => b - a);
    const upSide = requests.filter((c) => c > meta.head).sort((a, b) => a - b);
    for (const c of downSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    if (upSide.length > 0) {
      const lastPos = seq.length > 0 ? seq[seq.length - 1].cylinder : meta.head;
      if (lastPos !== minCylinder) {
        seq.push({ cylinder: minCylinder, isBoundary: true, isWrapJump: false });
      }
      for (const c of upSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    }
  }

  return buildDiskSteps('scan', meta, seq);
}

export function diskCscan(requestsInput, head, options = {}) {
  const meta = normalizeDiskInputs(requestsInput, head, options);
  const { requests, minCylinder, maxCylinder, direction } = meta;
  const seq = [];

  if (direction === 'up') {
    const upSide = requests.filter((c) => c >= meta.head).sort((a, b) => a - b);
    const downSide = requests.filter((c) => c < meta.head).sort((a, b) => a - b);
    for (const c of upSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    if (downSide.length > 0) {
      const lastPos = seq.length > 0 ? seq[seq.length - 1].cylinder : meta.head;
      if (lastPos !== maxCylinder) {
        seq.push({ cylinder: maxCylinder, isBoundary: true, isWrapJump: false });
      }
      if (downSide[0] === minCylinder) {
        seq.push({ cylinder: minCylinder, isBoundary: false, isWrapJump: true });
        for (let i = 1; i < downSide.length; i += 1) {
          seq.push({ cylinder: downSide[i], isBoundary: false, isWrapJump: false });
        }
      } else {
        seq.push({ cylinder: minCylinder, isBoundary: true, isWrapJump: true });
        for (const c of downSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
      }
    }
  } else {
    const downSide = requests.filter((c) => c <= meta.head).sort((a, b) => b - a);
    const upSide = requests.filter((c) => c > meta.head).sort((a, b) => b - a);
    for (const c of downSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    if (upSide.length > 0) {
      const lastPos = seq.length > 0 ? seq[seq.length - 1].cylinder : meta.head;
      if (lastPos !== minCylinder) {
        seq.push({ cylinder: minCylinder, isBoundary: true, isWrapJump: false });
      }
      if (upSide[0] === maxCylinder) {
        seq.push({ cylinder: maxCylinder, isBoundary: false, isWrapJump: true });
        for (let i = 1; i < upSide.length; i += 1) {
          seq.push({ cylinder: upSide[i], isBoundary: false, isWrapJump: false });
        }
      } else {
        seq.push({ cylinder: maxCylinder, isBoundary: true, isWrapJump: true });
        for (const c of upSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
      }
    }
  }

  return buildDiskSteps('cscan', meta, seq);
}

export function diskLook(requestsInput, head, options = {}) {
  const meta = normalizeDiskInputs(requestsInput, head, options);
  const { requests, direction } = meta;
  const seq = [];

  if (direction === 'up') {
    const upSide = requests.filter((c) => c >= meta.head).sort((a, b) => a - b);
    const downSide = requests.filter((c) => c < meta.head).sort((a, b) => b - a);
    for (const c of upSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    for (const c of downSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
  } else {
    const downSide = requests.filter((c) => c <= meta.head).sort((a, b) => b - a);
    const upSide = requests.filter((c) => c > meta.head).sort((a, b) => a - b);
    for (const c of downSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
    for (const c of upSide) seq.push({ cylinder: c, isBoundary: false, isWrapJump: false });
  }

  return buildDiskSteps('look', meta, seq);
}

// ---------------------------------------------------------------------------
// 4. Producer-Consumer with Semaphores (mutex / empty / full trace)
// ---------------------------------------------------------------------------

function normalizeProducerConsumerOps(capacity, operations) {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error('Buffer capacity must be an integer >= 1.');
  }
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new Error('At least one producer or consumer operation is required.');
  }

  let prodNum = 1;
  let consNum = 1;
  return operations.map((op, idx) => {
    if (typeof op === 'string') {
      const token = op.trim().toUpperCase();
      if (token === 'P' || token === 'PRODUCE') {
        const actor = `P${prodNum}`;
        const item = `Item-${prodNum}`;
        prodNum += 1;
        return { type: 'produce', actor, item };
      }
      if (token === 'C' || token === 'CONSUME') {
        const actor = `C${consNum}`;
        consNum += 1;
        return { type: 'consume', actor };
      }
      throw new Error(`Invalid operation "${op}" at index ${idx}. Use "P" or "C".`);
    }

    if (op && typeof op === 'object') {
      const type = String(op.type ?? '').trim().toLowerCase();
      if (type === 'produce' || type === 'p') {
        const actor = String(op.actor ?? `P${prodNum}`).trim() || `P${prodNum}`;
        const item = String(op.item ?? `Item-${prodNum}`).trim() || `Item-${prodNum}`;
        prodNum += 1;
        return { type: 'produce', actor, item };
      }
      if (type === 'consume' || type === 'c') {
        const actor = String(op.actor ?? `C${consNum}`).trim() || `C${consNum}`;
        consNum += 1;
        return { type: 'consume', actor };
      }
    }
    throw new Error(`Invalid operation at index ${idx}.`);
  });
}

export function producerConsumer(capacity, operations) {
  const ops = normalizeProducerConsumerOps(capacity, operations);
  const buffer = Array(capacity).fill(null);
  const blockedOnEmpty = [];
  const blockedOnFull = [];
  const producedItems = [];
  const consumedItems = [];
  const steps = [];

  let mutex = 1;
  let empty = capacity;
  let full = 0;
  let inPtr = 0;
  let outPtr = 0;
  let count = 0;

  function snapshot(overrides) {
    return {
      capacity,
      mutex,
      empty,
      full,
      buffer: buffer.map((slot) => (slot ? { ...slot } : null)),
      inPtr,
      outPtr,
      count,
      blockedOnEmpty: blockedOnEmpty.map((w) => w.actor),
      blockedOnFull: blockedOnFull.map((w) => w.actor),
      producedCount: producedItems.length,
      consumedCount: consumedItems.length,
      producedItems: [...producedItems],
      consumedItems: [...consumedItems],
      activeActor: null,
      activeOp: null,
      semaphoreOp: null,
      blocked: false,
      done: false,
      note: '',
      ...overrides
    };
  }

  steps.push(
    snapshot({
      semaphoreOp: 'init',
      note: `Initialize bounded buffer (capacity=${capacity}): mutex=1, empty=${empty}, full=0.`
    })
  );

  const readyQueue = [...ops];

  function executeProducer(op) {
    if (empty === 0) {
      blockedOnEmpty.push(op);
      steps.push(
        snapshot({
          activeActor: op.actor,
          activeOp: 'produce',
          semaphoreOp: 'wait(empty) -> BLOCKED',
          blocked: true,
          note: `${op.actor} calls wait(empty), but empty=0 (buffer full). ${op.actor} blocks waiting for a consumer.`
        })
      );
      return;
    }

    empty -= 1;
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'produce',
        semaphoreOp: 'wait(empty)',
        note: `${op.actor}: wait(empty) succeeds -> empty=${empty}, mutex=${mutex}, full=${full}.`
      })
    );

    mutex -= 1;
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'produce',
        semaphoreOp: 'wait(mutex)',
        note: `${op.actor}: wait(mutex) acquires critical section -> mutex=${mutex}.`
      })
    );

    const writeSlot = inPtr;
    buffer[writeSlot] = { item: op.item, producer: op.actor };
    inPtr = (inPtr + 1) % capacity;
    count += 1;
    producedItems.push(op.item);
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'produce',
        semaphoreOp: `insert("${op.item}") @ slot ${writeSlot}`,
        note: `${op.actor}: inserts "${op.item}" into buffer[${writeSlot}] (in=${inPtr}, count=${count}).`
      })
    );

    mutex += 1;
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'produce',
        semaphoreOp: 'signal(mutex)',
        note: `${op.actor}: signal(mutex) releases critical section -> mutex=${mutex}.`
      })
    );

    full += 1;
    let wakeMsg = '';
    if (blockedOnFull.length > 0) {
      const woken = blockedOnFull.shift();
      readyQueue.unshift(woken);
      wakeMsg = ` Wakes blocked ${woken.actor}!`;
    }
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'produce',
        semaphoreOp: 'signal(full)',
        note: `${op.actor}: signal(full) -> full=${full}, empty=${empty}.${wakeMsg}`
      })
    );
  }

  function executeConsumer(op) {
    if (full === 0) {
      blockedOnFull.push(op);
      steps.push(
        snapshot({
          activeActor: op.actor,
          activeOp: 'consume',
          semaphoreOp: 'wait(full) -> BLOCKED',
          blocked: true,
          note: `${op.actor} calls wait(full), but full=0 (buffer empty). ${op.actor} blocks waiting for a producer.`
        })
      );
      return;
    }

    full -= 1;
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'consume',
        semaphoreOp: 'wait(full)',
        note: `${op.actor}: wait(full) succeeds -> full=${full}, mutex=${mutex}, empty=${empty}.`
      })
    );

    mutex -= 1;
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'consume',
        semaphoreOp: 'wait(mutex)',
        note: `${op.actor}: wait(mutex) acquires critical section -> mutex=${mutex}.`
      })
    );

    const readSlot = outPtr;
    const removed = buffer[readSlot];
    buffer[readSlot] = null;
    outPtr = (outPtr + 1) % capacity;
    count -= 1;
    consumedItems.push(removed.item);
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'consume',
        semaphoreOp: `remove("${removed.item}") @ slot ${readSlot}`,
        note: `${op.actor}: consumes "${removed.item}" from buffer[${readSlot}] (out=${outPtr}, count=${count}).`
      })
    );

    mutex += 1;
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'consume',
        semaphoreOp: 'signal(mutex)',
        note: `${op.actor}: signal(mutex) releases critical section -> mutex=${mutex}.`
      })
    );

    empty += 1;
    let wakeMsg = '';
    if (blockedOnEmpty.length > 0) {
      const woken = blockedOnEmpty.shift();
      readyQueue.unshift(woken);
      wakeMsg = ` Wakes blocked ${woken.actor}!`;
    }
    steps.push(
      snapshot({
        activeActor: op.actor,
        activeOp: 'consume',
        semaphoreOp: 'signal(empty)',
        note: `${op.actor}: signal(empty) -> empty=${empty}, full=${full}.${wakeMsg}`
      })
    );
  }

  while (readyQueue.length > 0) {
    const nextOp = readyQueue.shift();
    if (nextOp.type === 'produce') {
      executeProducer(nextOp);
    } else {
      executeConsumer(nextOp);
    }
  }

  const blockedSummary =
    blockedOnEmpty.length > 0 || blockedOnFull.length > 0
      ? ` Blocked waiting: ${[...blockedOnEmpty, ...blockedOnFull].map((w) => w.actor).join(', ')}.`
      : '';
  steps.push(
    snapshot({
      semaphoreOp: 'complete',
      done: true,
      note: `Trace complete: produced ${producedItems.length}, consumed ${consumedItems.length}; semaphores mutex=${mutex}, empty=${empty}, full=${full}.${blockedSummary}`
    })
  );

  return steps;
}
