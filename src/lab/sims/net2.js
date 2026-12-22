// Pure Networks part 2 engines (VTU BCS502): ARQ protocols, TCP congestion
// control, subnet/CIDR calculator and link-state routing.
// Every export is pure (never mutates inputs) and returns either a result
// object / array of step states, or { error: 'text' } for bad input.

const fail = (error) => ({ error });
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

// ============================================================================
// 1. ARQ: Stop-and-Wait, Go-Back-N, Selective Repeat (round based, no randomness)
// ============================================================================

/**
 * arqSimulate(protocol, { frames, window, lostFrames, lostAcks }) -> steps | {error}
 * protocol: 'stop-and-wait' | 'go-back-n' | 'selective-repeat'; frames: total frames (1-30);
 * window: sender window (ignored = 1 for stop-and-wait); lostFrames / lostAcks: arrays of frame
 * numbers whose FIRST transmission / FIRST ACK is lost. One step per round:
 * { round, base, sent:[{seq,retx,status}], acks:[{ack,lost}], transmissions, delivered, timeout, note, done }.
 * status: delivered | lost | discarded | buffered | duplicate.
 */
export function arqSimulate(protocol, opts = {}) {
  const kinds = ['stop-and-wait', 'go-back-n', 'selective-repeat'];
  if (!kinds.includes(protocol)) return fail(`Protocol must be one of: ${kinds.join(', ')}.`);
  const { frames, lostFrames = [], lostAcks = [] } = opts || {};
  if (!isInt(frames) || frames < 1 || frames > 30) return fail('Frames must be an integer from 1 to 30.');
  const w = protocol === 'stop-and-wait' ? 1 : opts.window;
  if (!isInt(w) || w < 1 || w > 16) return fail('Window must be an integer from 1 to 16.');
  for (const [label, list] of [['Lost frames', lostFrames], ['Lost ACKs', lostAcks]]) {
    if (!Array.isArray(list) || list.some((x) => !isInt(x) || x < 0 || x >= frames)) {
      return fail(`${label} must be a list of frame numbers from 0 to ${frames - 1}.`);
    }
  }

  const pendingLostFrames = new Set(lostFrames);
  const pendingLostAcks = new Set(lostAcks);
  const sr = protocol === 'selective-repeat';
  const sentBefore = new Set();
  const acked = new Set(); // sender side (SR)
  const buffered = new Set(); // receiver side (SR)
  let base = 0; // sender: first unacknowledged frame
  let expected = 0; // receiver: next in-order frame (GBN/SW) or receive-window base (SR)
  let transmissions = 0;
  const steps = [];

  for (let round = 1; base < frames; round++) {
    if (round > 200) return fail('Simulation did not finish; check the loss settings.');
    const top = Math.min(base + w, frames);
    const seqs = [];
    for (let s = base; s < top; s++) if (!(sr && acked.has(s))) seqs.push(s);

    const sent = [];
    const acks = [];
    for (const seq of seqs) {
      const retx = sentBefore.has(seq);
      sentBefore.add(seq);
      transmissions++;
      let status;
      let ackNum = null;
      if (pendingLostFrames.has(seq)) {
        pendingLostFrames.delete(seq);
        status = 'lost';
      } else if (sr) {
        if (seq < expected || buffered.has(seq)) status = 'duplicate';
        else if (seq === expected) status = 'delivered';
        else status = 'buffered';
        if (status !== 'duplicate') buffered.add(seq);
        while (buffered.has(expected)) expected++;
        ackNum = seq;
      } else if (seq === expected) {
        status = 'delivered';
        expected++;
        ackNum = seq;
      } else if (seq < expected) {
        status = 'duplicate';
        ackNum = expected - 1;
      } else {
        status = 'discarded';
        ackNum = expected > 0 ? expected - 1 : null;
      }
      sent.push({ seq, retx, status });
      if (ackNum !== null) {
        const lost = pendingLostAcks.has(ackNum);
        if (lost) pendingLostAcks.delete(ackNum);
        acks.push({ ack: ackNum, lost });
        if (!lost) {
          if (sr) acked.add(ackNum);
          else base = Math.max(base, ackNum + 1);
        }
      }
    }
    if (sr) while (acked.has(base)) base++;

    const timeout = base < top;
    const parts = sent.map((f) => `F${f.seq}${f.retx ? ' (resent)' : ''} ${f.status}`);
    let note = `Round ${round}: sender sends ${parts.join(', ')}. `;
    const lostAckList = acks.filter((a) => a.lost).map((a) => `ACK ${a.ack}`);
    if (lostAckList.length) note += `${lostAckList.join(', ')} lost on the way back. `;
    if (timeout) {
      note += protocol === 'go-back-n'
        ? `Timeout for F${base}: Go-Back-N resends F${base} and everything after it.`
        : `Timeout for F${base}: only the unacknowledged frame(s) are resent.`;
    } else {
      note += `Window slides to base ${base}.`;
    }
    steps.push({
      round, base, sent, acks, transmissions,
      delivered: expected, timeout, note, done: base >= frames
    });
  }
  return steps;
}

// ============================================================================
// 2. TCP congestion window: Tahoe and Reno (per RTT)
// ============================================================================

/**
 * tcpCongestion(variant, { rounds, ssthresh, initialCwnd, losses }) -> steps | {error}
 * variant: 'tahoe' | 'reno'; rounds: RTTs to simulate (1-60); ssthresh: initial threshold (>=2, default 8);
 * initialCwnd (default 1); losses: [{ round, type:'timeout'|'dupack' }] (loss seen at the END of that round).
 * One step per round: { round, cwnd, ssthresh, phase, event, nextCwnd, nextSsthresh, note, done }.
 * cwnd is the window used during that round (in MSS).
 */
export function tcpCongestion(variant, opts = {}) {
  if (variant !== 'tahoe' && variant !== 'reno') return fail("Variant must be 'tahoe' or 'reno'.");
  const { rounds, ssthresh: ss0 = 8, initialCwnd = 1, losses = [] } = opts || {};
  if (!isInt(rounds) || rounds < 1 || rounds > 60) return fail('Rounds must be an integer from 1 to 60.');
  if (!isInt(ss0) || ss0 < 2) return fail('Initial ssthresh must be an integer >= 2.');
  if (!isInt(initialCwnd) || initialCwnd < 1) return fail('Initial cwnd must be an integer >= 1.');
  if (!Array.isArray(losses) || losses.some((l) => !l || !isInt(l.round) || l.round < 1 || l.round > rounds ||
    (l.type !== 'timeout' && l.type !== 'dupack'))) {
    return fail("Losses must be [{ round: 1.." + rounds + ", type: 'timeout' | 'dupack' }].");
  }
  const lossAt = new Map(losses.map((l) => [l.round, l.type]));

  let cwnd = initialCwnd;
  let ssthresh = ss0;
  const steps = [];
  for (let round = 1; round <= rounds; round++) {
    const phase = cwnd < ssthresh ? 'slow start' : 'congestion avoidance';
    const loss = lossAt.get(round) || null;
    const used = cwnd;
    const startSs = ssthresh;
    let note = `RTT ${round}: cwnd = ${used}, ssthresh = ${ssthresh} (${phase}). `;
    let event = 'ack';
    if (loss) {
      ssthresh = Math.max(Math.floor(used / 2), 2);
      if (loss === 'timeout' || variant === 'tahoe') {
        cwnd = 1;
        event = loss;
        note += `${loss === 'timeout' ? 'Timeout' : 'Triple duplicate ACK'}: ssthresh = ${ssthresh}, cwnd drops to 1 and slow start restarts.`;
      } else {
        cwnd = ssthresh;
        event = loss;
        note += `Triple duplicate ACK: Reno does fast recovery, ssthresh = cwnd = ${ssthresh}, continue in congestion avoidance.`;
      }
    } else if (used < ssthresh) {
      cwnd = Math.min(used * 2, ssthresh);
      note += `All ACKed: slow start doubles cwnd to ${cwnd}${cwnd === ssthresh && used * 2 > ssthresh ? ' (capped at ssthresh)' : ''}.`;
    } else {
      cwnd = used + 1;
      note += `All ACKed: congestion avoidance adds 1 MSS, cwnd = ${cwnd}.`;
    }
    steps.push({ round, cwnd: used, ssthresh: startSs, nextSsthresh: ssthresh, phase, event, nextCwnd: cwnd, note, done: round === rounds });
  }
  return steps;
}

// ============================================================================
// 3. Subnet / CIDR calculator
// ============================================================================

function parseIp(text) {
  const parts = String(text).trim().split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return null;
  return parts.reduce((acc, p) => acc * 256 + Number(p), 0);
}
const ipText = (n) => [n / 16777216, n / 65536, n / 256, n].map((x) => Math.floor(x) % 256).join('.');
const maskOf = (prefix) => (prefix === 0 ? 0 : (0xffffffff - (2 ** (32 - prefix) - 1)));

function parseCidr(cidr, prefixArg) {
  let ipPart = String(cidr ?? '');
  let prefix = prefixArg;
  if (ipPart.includes('/')) {
    const [a, b] = ipPart.split('/');
    ipPart = a;
    prefix = /^\d{1,2}$/.test(b.trim()) ? Number(b) : NaN;
  }
  const ip = parseIp(ipPart);
  if (ip === null) return fail('IP address must look like 192.168.1.10 (four numbers 0-255).');
  if (!isInt(prefix) || prefix < 0 || prefix > 32) return fail('Prefix length must be an integer from 0 to 32.');
  return { ip, prefix };
}

function describe(network, prefix) {
  const size = 2 ** (32 - prefix);
  const broadcast = network + size - 1;
  let first = network + 1;
  let last = broadcast - 1;
  let hosts = size - 2;
  if (prefix === 32) { first = network; last = network; hosts = 1; }
  else if (prefix === 31) { first = network; last = broadcast; hosts = 2; }
  return {
    cidr: `${ipText(network)}/${prefix}`,
    network: ipText(network),
    broadcast: ipText(broadcast),
    mask: ipText(maskOf(prefix)),
    wildcard: ipText(0xffffffff - maskOf(prefix)),
    firstHost: ipText(first),
    lastHost: ipText(last),
    hosts,
    size,
    prefix
  };
}

/**
 * subnetInfo(cidr, prefix?) -> { cidr, network, broadcast, mask, wildcard, firstHost, lastHost, hosts, size, prefix, ip } | {error}
 * cidr: '192.168.10.37/26' (or an IP plus a separate prefix number 0-32).
 */
export function subnetInfo(cidr, prefix) {
  const p = parseCidr(cidr, prefix);
  if (p.error) return p;
  const network = p.ip - (p.ip % 2 ** (32 - p.prefix));
  return { ...describe(network, p.prefix), ip: ipText(p.ip) };
}

/**
 * splitSubnets(cidr, count) -> { parent, count, newPrefix, subnets:[{cidr,network,broadcast,mask,firstHost,lastHost,hosts}] , note } | {error}
 * Splits a block into `count` equal subnets (count rounded up to the next power of two, max 1024).
 */
export function splitSubnets(cidr, count) {
  const p = parseCidr(cidr);
  if (p.error) return p;
  if (!isInt(count) || count < 1 || count > 1024) return fail('Number of subnets must be an integer from 1 to 1024.');
  const bits = Math.ceil(Math.log2(count));
  const newPrefix = p.prefix + bits;
  if (newPrefix > 32) return fail(`Cannot split /${p.prefix} into ${count} subnets: needs /${newPrefix}, longer than /32.`);
  const parent = subnetInfo(cidr);
  const total = 2 ** bits;
  const step = 2 ** (32 - newPrefix);
  const base = parseIp(parent.network);
  const subnets = [];
  for (let i = 0; i < total; i++) subnets.push(describe(base + i * step, newPrefix));
  const note = `${parent.cidr} borrows ${bits} bit(s): ${total} subnets of /${newPrefix}, each with ${subnets[0].hosts} usable host(s).` +
    (total !== count ? ` ${count} was rounded up to ${total} (a power of two).` : '');
  return { parent, count: total, requested: count, newPrefix, subnets, note };
}

// ============================================================================
// 4. Link-state routing: LSA flooding then Dijkstra
// ============================================================================

function normalizeGraph(nodes, links) {
  if (!Array.isArray(nodes) || nodes.length === 0) return fail('At least one router is required.');
  const ids = nodes.map((n) => String(n ?? '').trim());
  if (ids.some((n) => !n)) return fail('Router names cannot be empty.');
  if (new Set(ids).size !== ids.length) return fail('Router names must be unique.');
  if (!Array.isArray(links)) return fail('Links must be an array of { from, to, cost }.');
  const adj = Object.fromEntries(ids.map((n) => [n, {}]));
  for (let i = 0; i < links.length; i++) {
    const l = links[i];
    const from = String(l?.from ?? '').trim();
    const to = String(l?.to ?? '').trim();
    if (!(from in adj) || !(to in adj)) return fail(`Link ${i + 1} refers to an unknown router.`);
    if (from === to) return fail(`Link ${i + 1} connects a router to itself.`);
    if (typeof l.cost !== 'number' || !Number.isFinite(l.cost) || l.cost <= 0) return fail(`Link ${from}-${to} needs a positive cost.`);
    const best = Math.min(l.cost, adj[from][to] ?? Infinity);
    adj[from][to] = best;
    adj[to][from] = best;
  }
  return { ids, adj };
}

function runDijkstra(ids, adj, source) {
  const dist = Object.fromEntries(ids.map((n) => [n, Infinity]));
  const prev = {};
  dist[source] = 0;
  const settled = [];
  const trace = [];
  while (settled.length < ids.length) {
    let u = null;
    for (const n of ids) {
      if (!settled.includes(n) && dist[n] < Infinity && (u === null || dist[n] < dist[u])) u = n;
    }
    if (u === null) break;
    settled.push(u);
    const updated = [];
    for (const v of ids) {
      const w = adj[u][v];
      if (w !== undefined && !settled.includes(v) && dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
        updated.push(v);
      }
    }
    trace.push({ node: u, dist: { ...dist }, prev: { ...prev }, settled: [...settled], updated });
  }
  return { dist, prev, trace };
}

function buildTable(ids, source, dist, prev) {
  const table = [];
  for (const dest of ids) {
    if (dest === source) continue;
    if (dist[dest] === Infinity) { table.push({ dest, cost: null, nextHop: null, path: [] }); continue; }
    const path = [dest];
    while (path[0] !== source) path.unshift(prev[path[0]]);
    table.push({ dest, cost: dist[dest], nextHop: path[1], path });
  }
  return table;
}

/**
 * routingTables(nodes, links) -> { tables: { R: [{dest,cost,nextHop,path}] } } | {error}
 * nodes: ['A','B']; links: [{from,to,cost}] undirected, positive cost. cost/nextHop are null if unreachable.
 */
export function routingTables(nodes, links) {
  const g = normalizeGraph(nodes, links);
  if (g.error) return g;
  const tables = {};
  for (const s of g.ids) {
    const { dist, prev } = runDijkstra(g.ids, g.adj, s);
    tables[s] = buildTable(g.ids, s, dist, prev);
  }
  return { tables };
}

/**
 * linkState(nodes, links, source) -> steps | {error}
 * Flood steps { phase:'flood', round, lsdb:{R:[origins known]}, complete, note } then Dijkstra steps
 * { phase:'dijkstra', node, dist, prev, settled, updated, note }; the last step also has table:[{dest,cost,nextHop,path}] and done:true.
 */
export function linkState(nodes, links, source) {
  const g = normalizeGraph(nodes, links);
  if (g.error) return g;
  const src = String(source ?? '').trim();
  if (!g.ids.includes(src)) return fail('Source router must be one of the routers.');

  const steps = [];
  let lsdb = Object.fromEntries(g.ids.map((n) => [n, [n]]));
  steps.push({
    phase: 'flood', round: 0, lsdb: structuredClone(lsdb), complete: g.ids.length === 1,
    note: 'Every router builds its own LSA (its links and costs) and floods it to its neighbours.'
  });
  for (let round = 1; round <= g.ids.length; round++) {
    const next = {};
    let changed = false;
    for (const n of g.ids) {
      const known = new Set(lsdb[n]);
      for (const m of Object.keys(g.adj[n])) for (const o of lsdb[m]) known.add(o);
      next[n] = g.ids.filter((x) => known.has(x));
      if (next[n].length !== lsdb[n].length) changed = true;
    }
    if (!changed) break;
    lsdb = next;
    const complete = g.ids.every((n) => lsdb[n].length === g.ids.length);
    steps.push({
      phase: 'flood', round, lsdb: structuredClone(lsdb), complete,
      note: `Flood round ${round}: each router forwards new LSAs to its neighbours.` + (complete ? ' Every router now holds the full link-state database.' : '')
    });
  }

  const { dist, prev, trace } = runDijkstra(g.ids, g.adj, src);
  for (const t of trace) {
    steps.push({
      phase: 'dijkstra', ...t,
      note: `Dijkstra at ${src}: settle ${t.node} (cost ${t.dist[t.node]})` +
        (t.updated.length ? `, improve ${t.updated.map((v) => `${v}=${t.dist[v]}`).join(', ')}.` : ', no improvements.')
    });
  }
  const table = buildTable(g.ids, src, dist, prev);
  const lastStep = steps[steps.length - 1];
  steps[steps.length - 1] = { ...lastStep, table, done: true, note: `${lastStep.note} Routing table for ${src} is complete.` };
  return steps;
}
