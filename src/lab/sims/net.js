// Pure simulation engines for Computer Networks (BCS502 / 1BCS403):
// Cyclic Redundancy Check (CRC), Leaky Bucket congestion control, and
// Distance Vector Routing (Bellman-Ford).

function validateBitString(value, label, minLen = 1) {
  if (typeof value !== 'string' || value.length < minLen) {
    throw new Error(`${label} must be a binary string of at least ${minLen} bit${minLen === 1 ? '' : 's'}.`);
  }
  if (!/^[01]+$/.test(value)) {
    throw new Error(`${label} may contain only "0" and "1" bits.`);
  }
}

function divideMod2(dividendBits, polyBits) {
  const work = dividendBits.split('');
  const m = polyBits.length;
  const stepCount = dividendBits.length - m + 1;
  const zeroPoly = '0'.repeat(m);
  const steps = [];
  let quotient = '';

  for (let pos = 0; pos < stepCount; pos++) {
    const window = work.slice(pos, pos + m).join('');
    const xorApplied = work[pos] === '1';
    const divisor = xorApplied ? polyBits : zeroPoly;
    const quotientBit = xorApplied ? '1' : '0';
    quotient += quotientBit;

    if (xorApplied) {
      for (let j = 0; j < m; j++) {
        work[pos + j] = work[pos + j] === polyBits[j] ? '0' : '1';
      }
    }

    const xorResult = work.slice(pos, pos + m).join('');
    const hasNext = pos + m < work.length;
    const nextWindow = hasNext ? work.slice(pos + 1, pos + 1 + m).join('') : work.slice(pos + 1).join('');

    steps.push({
      index: pos,
      position: pos,
      window,
      divisor,
      xorApplied,
      quotientBit,
      xorResult,
      nextWindow,
      quotientSoFar: quotient
    });
  }

  const remainder = work.slice(work.length - (m - 1)).join('');
  return { quotient, remainder, steps };
}

export function crc(dataBits, polyBits) {
  validateBitString(dataBits, 'Data bits', 1);
  validateBitString(polyBits, 'Generator polynomial', 2);
  if (polyBits[0] !== '1') {
    throw new Error('Generator polynomial must start with "1".');
  }

  const degree = polyBits.length - 1;
  const augmented = dataBits + '0'.repeat(degree);
  const { quotient, remainder, steps } = divideMod2(augmented, polyBits);
  const codeword = dataBits + remainder;

  return {
    dataBits,
    polyBits,
    degree,
    augmented,
    quotient,
    remainder,
    codeword,
    transmitted: codeword,
    steps
  };
}

export function verifyCrc(receivedBits, polyBits) {
  validateBitString(polyBits, 'Generator polynomial', 2);
  if (polyBits[0] !== '1') {
    throw new Error('Generator polynomial must start with "1".');
  }
  validateBitString(receivedBits, 'Received frame', polyBits.length);

  const { quotient, remainder, steps } = divideMod2(receivedBits, polyBits);
  const valid = /^0+$/.test(remainder);

  return {
    receivedBits,
    polyBits,
    quotient,
    syndrome: remainder,
    valid,
    steps
  };
}

export function leakyBucket(arrivals, capacity, rate) {
  if (!Array.isArray(arrivals) || arrivals.length === 0) {
    throw new Error('Arrivals must be a non-empty array of numbers.');
  }
  if (typeof capacity !== 'number' || !Number.isFinite(capacity) || capacity <= 0) {
    throw new Error('Bucket capacity must be a positive number.');
  }
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error('Output leak rate must be a positive number.');
  }

  const cleanArrivals = arrivals.map((val, idx) => {
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
      throw new Error(`Arrival at tick ${idx} must be a non-negative number.`);
    }
    return val;
  });

  const steps = [];
  let bucket = 0;
  let totalArrived = 0;
  let totalAccepted = 0;
  let totalDropped = 0;
  let totalSent = 0;

  const maxDrainTicks = 1000;
  let tick = 0;

  while (tick < cleanArrivals.length || (bucket > 1e-9 && tick < cleanArrivals.length + maxDrainTicks)) {
    const draining = tick >= cleanArrivals.length;
    const incoming = draining ? 0 : cleanArrivals[tick];
    const space = capacity - bucket;
    const accepted = Math.min(incoming, space);
    const dropped = incoming - accepted;
    const beforeDrain = bucket + accepted;
    const sent = Math.min(beforeDrain, rate);
    const afterDrain = beforeDrain - sent;

    bucket = afterDrain < 1e-9 ? 0 : afterDrain;
    totalArrived += incoming;
    totalAccepted += accepted;
    totalDropped += dropped;
    totalSent += sent;

    steps.push({
      tick,
      incoming,
      accepted,
      dropped,
      overflow: dropped > 0,
      beforeDrain,
      sent,
      afterDrain: bucket,
      capacity,
      rate,
      draining,
      totalArrived,
      totalAccepted,
      totalDropped,
      totalSent
    });

    tick += 1;
  }

  return {
    steps,
    capacity,
    rate,
    totalArrived,
    totalAccepted,
    totalDropped,
    totalSent,
    remaining: bucket
  };
}

function cloneRoutingTables(tables) {
  const copy = {};
  for (const [node, row] of Object.entries(tables)) {
    copy[node] = {};
    for (const [dest, entry] of Object.entries(row)) {
      copy[node][dest] = { ...entry };
    }
  }
  return copy;
}

export function distanceVector(nodes, links) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new Error('At least one node is required.');
  }
  if (!Array.isArray(links)) {
    throw new Error('Links must be an array.');
  }

  const nodeIds = [];
  const seenNodes = new Set();
  for (let i = 0; i < nodes.length; i++) {
    const id = String(nodes[i] ?? '').trim();
    if (!id) {
      throw new Error(`Node at index ${i} must be a non-empty string.`);
    }
    if (seenNodes.has(id)) {
      throw new Error(`Duplicate node "${id}".`);
    }
    seenNodes.add(id);
    nodeIds.push(id);
  }

  const direct = {};
  for (const u of nodeIds) {
    direct[u] = {};
    for (const v of nodeIds) {
      direct[u][v] = u === v ? 0 : Infinity;
    }
  }

  const normalizedLinks = [];
  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    if (!link || typeof link !== 'object') {
      throw new Error(`Link at index ${i} must be an object.`);
    }
    const from = String(link.from ?? link.u ?? link.source ?? '').trim();
    const to = String(link.to ?? link.v ?? link.target ?? '').trim();
    const cost = link.cost !== undefined ? link.cost : link.weight;

    if (!seenNodes.has(from) || !seenNodes.has(to)) {
      throw new Error(`Link at index ${i} references an unknown node.`);
    }
    if (from === to) {
      throw new Error(`Self-loop on node "${from}" is not allowed.`);
    }
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) {
      throw new Error(`Link (${from}-${to}) cost must be a finite non-negative number.`);
    }

    direct[from][to] = Math.min(direct[from][to], cost);
    if (!link.directed) {
      direct[to][from] = Math.min(direct[to][from], cost);
    }
    normalizedLinks.push({ from, to, cost, directed: Boolean(link.directed) });
  }

  const neighbors = {};
  for (const u of nodeIds) {
    neighbors[u] = nodeIds.filter((v) => v !== u && direct[u][v] < Infinity);
  }

  let tables = {};
  for (const u of nodeIds) {
    tables[u] = {};
    for (const v of nodeIds) {
      if (u === v) {
        tables[u][v] = { cost: 0, nextHop: u };
      } else if (direct[u][v] < Infinity) {
        tables[u][v] = { cost: direct[u][v], nextHop: v };
      } else {
        tables[u][v] = { cost: Infinity, nextHop: null };
      }
    }
  }

  const steps = [
    {
      round: 0,
      tables: cloneRoutingTables(tables),
      updates: [],
      converged: false,
      summary: 'Round 0: each router knows only its direct link costs.'
    }
  ];

  for (let round = 1; round <= nodeIds.length; round++) {
    const nextTables = cloneRoutingTables(tables);
    const updates = [];

    for (const u of nodeIds) {
      for (const v of nodeIds) {
        if (u === v) continue;
        let bestCost = tables[u][v].cost;
        let bestNextHop = tables[u][v].nextHop;

        for (const nbr of neighbors[u]) {
          const candidate = direct[u][nbr] + tables[nbr][v].cost;
          if (candidate < bestCost) {
            bestCost = candidate;
            bestNextHop = nbr;
          }
        }

        if (bestCost !== tables[u][v].cost || bestNextHop !== tables[u][v].nextHop) {
          updates.push({
            node: u,
            dest: v,
            oldCost: tables[u][v].cost,
            oldNextHop: tables[u][v].nextHop,
            newCost: bestCost,
            via: bestNextHop
          });
          nextTables[u][v] = { cost: bestCost, nextHop: bestNextHop };
        }
      }
    }

    tables = nextTables;
    const converged = updates.length === 0;
    steps.push({
      round,
      tables: cloneRoutingTables(tables),
      updates,
      converged,
      summary: converged
        ? `Round ${round}: converged with no distance vector changes.`
        : `Round ${round}: ${updates.length} table entr${updates.length === 1 ? 'y' : 'ies'} improved via neighbor vectors.`
    });

    if (converged) break;
  }

  return {
    nodes: nodeIds,
    links: normalizedLinks,
    tables,
    rounds: steps[steps.length - 1].round,
    steps
  };
}
