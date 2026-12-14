// Pure simulation engines for Operating Systems (BCS303 / 1BCS304):
// CPU Scheduling (FCFS, SJF, SRTF, Priority, Round Robin) and
// Page Replacement (FIFO, LRU, Optimal).

function normalizeProcesses(processes, { requirePriority = false } = {}) {
  if (!Array.isArray(processes) || processes.length === 0) {
    throw new Error('At least one process is required.');
  }
  const seenIds = new Set();
  return processes.map((proc, index) => {
    if (!proc || typeof proc !== 'object') {
      throw new Error(`Process at index ${index} must be an object.`);
    }
    const id = String(proc.id ?? '').trim();
    if (!id) {
      throw new Error(`Process at index ${index} must have a non-empty id.`);
    }
    if (id.toUpperCase() === 'IDLE') {
      throw new Error('Process id cannot be "IDLE".');
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate process id "${id}".`);
    }
    seenIds.add(id);

    const arrival = proc.arrival;
    if (typeof arrival !== 'number' || !Number.isInteger(arrival) || arrival < 0) {
      throw new Error(`Process "${id}" arrival must be a non-negative integer.`);
    }
    const burst = proc.burst;
    if (typeof burst !== 'number' || !Number.isInteger(burst) || burst < 1) {
      throw new Error(`Process "${id}" burst must be an integer >= 1.`);
    }
    const hasPriority = proc.priority !== undefined && proc.priority !== null;
    if (requirePriority && !hasPriority) {
      throw new Error(`Process "${id}" priority is required.`);
    }
    if (hasPriority && (typeof proc.priority !== 'number' || !Number.isFinite(proc.priority))) {
      throw new Error(`Process "${id}" priority must be a finite number.`);
    }

    return {
      id,
      arrival,
      burst,
      priority: hasPriority ? proc.priority : 0,
      order: index,
      remaining: burst,
      start: null,
      completion: null
    };
  });
}

function pushGantt(gantt, id, start, end, idle = false) {
  if (start >= end) return;
  const prev = gantt[gantt.length - 1];
  if (prev && prev.id === id && prev.idle === idle && prev.end === start) {
    prev.end = end;
    return;
  }
  gantt.push({ id, start, end, idle });
}

function cloneGantt(gantt) {
  return gantt.map((seg) => ({ ...seg }));
}

function snapshotRemaining(items) {
  const map = {};
  for (const p of items) {
    map[p.id] = p.remaining;
  }
  return map;
}

function buildSchedulingStats(items, gantt) {
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const perProcess = ordered.map((p) => {
    const turnaround = p.completion - p.arrival;
    const waiting = turnaround - p.burst;
    const response = p.start - p.arrival;
    return {
      id: p.id,
      arrival: p.arrival,
      burst: p.burst,
      priority: p.priority,
      start: p.start,
      completion: p.completion,
      turnaround,
      waiting,
      response
    };
  });

  const n = perProcess.length;
  const sumWaiting = perProcess.reduce((s, p) => s + p.waiting, 0);
  const sumTurnaround = perProcess.reduce((s, p) => s + p.turnaround, 0);
  const sumResponse = perProcess.reduce((s, p) => s + p.response, 0);
  const totalTime = gantt.length > 0 ? gantt[gantt.length - 1].end : 0;
  const busyTime = gantt.reduce((s, seg) => s + (seg.idle ? 0 : seg.end - seg.start), 0);

  let contextSwitches = 0;
  let lastProcess = null;
  for (const seg of gantt) {
    if (seg.idle) continue;
    if (lastProcess !== null && lastProcess !== seg.id) {
      contextSwitches += 1;
    }
    lastProcess = seg.id;
  }

  return {
    perProcess,
    avgWaiting: sumWaiting / n,
    avgTurnaround: sumTurnaround / n,
    avgResponse: sumResponse / n,
    totalTime,
    busyTime,
    idleTime: totalTime - busyTime,
    cpuUtilization: totalTime > 0 ? (busyTime / totalTime) * 100 : 0,
    throughput: totalTime > 0 ? n / totalTime : 0,
    contextSwitches
  };
}

function makeComparator(mode) {
  if (mode === 'fcfs') {
    return (a, b) => (a.arrival - b.arrival) || (a.order - b.order);
  }
  if (mode === 'sjf') {
    return (a, b) => (a.burst - b.burst) || (a.arrival - b.arrival) || (a.order - b.order);
  }
  if (mode === 'priority') {
    return (a, b) => (a.priority - b.priority) || (a.arrival - b.arrival) || (a.order - b.order);
  }
  throw new Error(`Unsupported scheduling mode: ${mode}`);
}

function runNonPreemptive(processes, mode) {
  const items = normalizeProcesses(processes, { requirePriority: mode === 'priority' });
  const compare = makeComparator(mode);
  const gantt = [];
  const steps = [];
  const completed = [];
  let time = 0;
  let remainingCount = items.length;

  while (remainingCount > 0) {
    const available = items.filter((p) => p.remaining > 0 && p.arrival <= time).sort(compare);
    if (available.length === 0) {
      const nextArrival = Math.min(...items.filter((p) => p.remaining > 0).map((p) => p.arrival));
      const arriving = items
        .filter((p) => p.remaining > 0 && p.arrival === nextArrival)
        .sort(compare)
        .map((p) => p.id);
      pushGantt(gantt, 'IDLE', time, nextArrival, true);
      steps.push({
        from: time,
        to: nextArrival,
        time: nextArrival,
        running: null,
        idle: true,
        readyQueue: arriving,
        completed: [...completed],
        remaining: snapshotRemaining(items),
        gantt: cloneGantt(gantt),
        event: `t=${time}->${nextArrival}: CPU idle until ${arriving.join(', ')} arrives`
      });
      time = nextArrival;
      continue;
    }

    const chosen = available[0];
    if (chosen.start === null) chosen.start = time;
    const end = time + chosen.burst;
    chosen.remaining = 0;
    chosen.completion = end;
    completed.push(chosen.id);
    remainingCount -= 1;
    pushGantt(gantt, chosen.id, time, end, false);

    const nextReady = items
      .filter((p) => p.remaining > 0 && p.arrival <= end)
      .sort(compare)
      .map((p) => p.id);

    steps.push({
      from: time,
      to: end,
      time: end,
      running: chosen.id,
      idle: false,
      readyQueue: nextReady,
      completed: [...completed],
      remaining: snapshotRemaining(items),
      gantt: cloneGantt(gantt),
      event: `t=${time}->${end}: ${chosen.id} runs to completion (burst ${chosen.burst})`
    });
    time = end;
  }

  return {
    steps,
    gantt,
    stats: buildSchedulingStats(items, gantt)
  };
}

export function fcfs(processes) {
  return runNonPreemptive(processes, 'fcfs');
}

export function sjf(processes) {
  return runNonPreemptive(processes, 'sjf');
}

export function priority(processes) {
  return runNonPreemptive(processes, 'priority');
}

export function srtf(processes) {
  const items = normalizeProcesses(processes);
  const gantt = [];
  const steps = [];
  const completed = [];
  let time = 0;
  let remainingCount = items.length;
  let currentId = null;

  while (remainingCount > 0) {
    const available = items.filter((p) => p.remaining > 0 && p.arrival <= time);
    if (available.length === 0) {
      const nextArrival = Math.min(...items.filter((p) => p.remaining > 0).map((p) => p.arrival));
      const arriving = items
        .filter((p) => p.remaining > 0 && p.arrival === nextArrival)
        .sort((a, b) => (a.remaining - b.remaining) || (a.order - b.order))
        .map((p) => p.id);
      pushGantt(gantt, 'IDLE', time, nextArrival, true);
      currentId = null;
      steps.push({
        from: time,
        to: nextArrival,
        time: nextArrival,
        running: null,
        idle: true,
        readyQueue: arriving,
        completed: [...completed],
        remaining: snapshotRemaining(items),
        gantt: cloneGantt(gantt),
        event: `t=${time}->${nextArrival}: CPU idle until ${arriving.join(', ')} arrives`
      });
      time = nextArrival;
      continue;
    }

    available.sort((a, b) => {
      if (a.remaining !== b.remaining) return a.remaining - b.remaining;
      if (a.id === currentId && b.id !== currentId) return -1;
      if (b.id === currentId && a.id !== currentId) return 1;
      return (a.arrival - b.arrival) || (a.order - b.order);
    });

    const chosen = available[0];
    const preempted = currentId !== null && currentId !== chosen.id;
    const prevId = currentId;
    currentId = chosen.id;
    if (chosen.start === null) chosen.start = time;

    const futureArrivals = items.filter((p) => p.remaining > 0 && p.arrival > time).map((p) => p.arrival);
    const nextArrival = futureArrivals.length > 0 ? Math.min(...futureArrivals) : Infinity;
    const nextEventTime = Math.min(time + chosen.remaining, nextArrival);
    const slice = nextEventTime - time;
    chosen.remaining -= slice;

    pushGantt(gantt, chosen.id, time, nextEventTime, false);

    const finished = chosen.remaining === 0;
    if (finished) {
      chosen.completion = nextEventTime;
      completed.push(chosen.id);
      remainingCount -= 1;
      currentId = null;
    }

    const nextReady = items
      .filter((p) => p.remaining > 0 && p.arrival <= nextEventTime && p.id !== currentId)
      .sort((a, b) => (a.remaining - b.remaining) || (a.arrival - b.arrival) || (a.order - b.order))
      .map((p) => p.id);

    const note = preempted ? ` (preempted ${prevId})` : '';
    const outcome = finished ? 'completed' : `${chosen.remaining} remaining`;

    steps.push({
      from: time,
      to: nextEventTime,
      time: nextEventTime,
      running: chosen.id,
      idle: false,
      readyQueue: nextReady,
      completed: [...completed],
      remaining: snapshotRemaining(items),
      gantt: cloneGantt(gantt),
      event: `t=${time}->${nextEventTime}: ${chosen.id} runs${note} (${outcome})`
    });

    time = nextEventTime;
  }

  return {
    steps,
    gantt,
    stats: buildSchedulingStats(items, gantt)
  };
}

export function roundRobin(processes, quantum) {
  if (typeof quantum !== 'number' || !Number.isInteger(quantum) || quantum < 1) {
    throw new Error('Time quantum must be an integer >= 1.');
  }
  const items = normalizeProcesses(processes);
  const byArrival = [...items].sort((a, b) => (a.arrival - b.arrival) || (a.order - b.order));
  const queue = [];
  const gantt = [];
  const steps = [];
  const completed = [];
  let cursor = 0;
  let time = 0;
  let remainingCount = items.length;

  function enqueueUpTo(t) {
    while (cursor < byArrival.length && byArrival[cursor].arrival <= t) {
      queue.push(byArrival[cursor]);
      cursor += 1;
    }
  }

  enqueueUpTo(0);

  while (remainingCount > 0) {
    if (queue.length === 0) {
      const nextArrival = byArrival[cursor].arrival;
      pushGantt(gantt, 'IDLE', time, nextArrival, true);
      time = nextArrival;
      enqueueUpTo(time);
      steps.push({
        from: gantt[gantt.length - 1].start,
        to: time,
        time,
        running: null,
        idle: true,
        readyQueue: queue.map((p) => p.id),
        completed: [...completed],
        remaining: snapshotRemaining(items),
        gantt: cloneGantt(gantt),
        event: `t=${gantt[gantt.length - 1].start}->${time}: CPU idle until ${queue.map((p) => p.id).join(', ')} arrives`
      });
      continue;
    }

    const chosen = queue.shift();
    if (chosen.start === null) chosen.start = time;
    const slice = Math.min(quantum, chosen.remaining);
    const end = time + slice;
    chosen.remaining -= slice;
    pushGantt(gantt, chosen.id, time, end, false);

    // Processes arriving at or before quantum expiry enter the ready queue before
    // the preempted process is appended to the tail.
    enqueueUpTo(end);

    let outcome;
    if (chosen.remaining === 0) {
      chosen.completion = end;
      completed.push(chosen.id);
      remainingCount -= 1;
      outcome = 'completed';
    } else {
      queue.push(chosen);
      outcome = `re-queued (${chosen.remaining} remaining)`;
    }

    steps.push({
      from: time,
      to: end,
      time: end,
      running: chosen.id,
      idle: false,
      readyQueue: queue.map((p) => p.id),
      completed: [...completed],
      remaining: snapshotRemaining(items),
      gantt: cloneGantt(gantt),
      event: `t=${time}->${end}: ${chosen.id} runs ${slice}u, ${outcome}`
    });

    time = end;
  }

  return {
    steps,
    gantt,
    stats: buildSchedulingStats(items, gantt)
  };
}

function normalizePageInputs(refs, frameCount) {
  if (!Array.isArray(refs) || refs.length === 0) {
    throw new Error('Reference string must contain at least one page.');
  }
  if (typeof frameCount !== 'number' || !Number.isInteger(frameCount) || frameCount < 1) {
    throw new Error('Frame count must be an integer >= 1.');
  }

  const normalizedRefs = refs.map((ref, idx) => {
    if (typeof ref === 'number') {
      if (!Number.isInteger(ref) || ref < 0) {
        throw new Error(`Page reference at position ${idx} must be a non-negative integer.`);
      }
      return ref;
    }
    if (typeof ref === 'string') {
      const trimmed = ref.trim();
      if (!trimmed) {
        throw new Error(`Page reference at position ${idx} cannot be empty.`);
      }
      return trimmed;
    }
    throw new Error(`Invalid page reference at position ${idx}.`);
  });

  return { refs: normalizedRefs, frameCount };
}

function runPageReplacement(rawRefs, rawFrameCount, policy) {
  const { refs, frameCount } = normalizePageInputs(rawRefs, rawFrameCount);
  const frames = Array(frameCount).fill(null);
  const lastUsed = Array(frameCount).fill(-1);
  const loadedAt = Array(frameCount).fill(-1);
  const steps = [];
  let fifoPointer = 0;
  let faults = 0;

  for (let i = 0; i < refs.length; i++) {
    const ref = refs[i];
    const hitSlot = frames.indexOf(ref);

    if (hitSlot !== -1) {
      lastUsed[hitSlot] = i;
      steps.push({
        index: i,
        ref,
        frames: [...frames],
        hit: true,
        fault: false,
        evicted: null,
        replacedSlot: hitSlot,
        faultsSoFar: faults,
        hitsSoFar: i + 1 - faults,
        reason: `Hit: page ${ref} already in frame ${hitSlot}`
      });
      continue;
    }

    faults += 1;
    const emptySlot = frames.indexOf(null);
    let targetSlot;
    let evicted = null;
    let reason;

    if (emptySlot !== -1) {
      targetSlot = emptySlot;
      if (policy === 'fifo') {
        fifoPointer = (emptySlot + 1) % frameCount;
      }
      reason = `Fault: page ${ref} loaded into empty frame ${targetSlot}`;
    } else if (policy === 'fifo') {
      targetSlot = fifoPointer;
      evicted = frames[targetSlot];
      fifoPointer = (fifoPointer + 1) % frameCount;
      reason = `Fault: page ${ref} replaces oldest page ${evicted} in frame ${targetSlot}`;
    } else if (policy === 'lru') {
      targetSlot = 0;
      for (let s = 1; s < frameCount; s++) {
        if (lastUsed[s] < lastUsed[targetSlot]) {
          targetSlot = s;
        }
      }
      evicted = frames[targetSlot];
      reason = `Fault: page ${ref} replaces LRU page ${evicted} (last used at step ${lastUsed[targetSlot] + 1})`;
    } else {
      let bestDistance = -1;
      targetSlot = 0;
      for (let s = 0; s < frameCount; s++) {
        const candidate = frames[s];
        let nextIdx = refs.indexOf(candidate, i + 1);
        if (nextIdx === -1) nextIdx = Infinity;
        if (
          nextIdx > bestDistance ||
          (nextIdx === bestDistance && loadedAt[s] < loadedAt[targetSlot])
        ) {
          bestDistance = nextIdx;
          targetSlot = s;
        }
      }
      evicted = frames[targetSlot];
      const nextText = bestDistance === Infinity ? 'never used again' : `next used at step ${bestDistance + 1}`;
      reason = `Fault: page ${ref} replaces optimal victim ${evicted} (${nextText})`;
    }

    frames[targetSlot] = ref;
    lastUsed[targetSlot] = i;
    loadedAt[targetSlot] = i;

    steps.push({
      index: i,
      ref,
      frames: [...frames],
      hit: false,
      fault: true,
      evicted,
      replacedSlot: targetSlot,
      faultsSoFar: faults,
      hitsSoFar: i + 1 - faults,
      reason
    });
  }

  const hits = refs.length - faults;
  return {
    steps,
    faults,
    hits,
    hitRatio: (hits / refs.length) * 100,
    faultRatio: (faults / refs.length) * 100
  };
}

export function fifo(refs, frameCount) {
  return runPageReplacement(refs, frameCount, 'fifo');
}

export function lru(refs, frameCount) {
  return runPageReplacement(refs, frameCount, 'lru');
}

export function optimal(refs, frameCount) {
  return runPageReplacement(refs, frameCount, 'optimal');
}
