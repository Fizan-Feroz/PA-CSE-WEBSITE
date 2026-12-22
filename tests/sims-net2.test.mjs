import { test } from 'node:test';
import assert from 'node:assert/strict';

import { arqSimulate, tcpCongestion, subnetInfo, splitSubnets, routingTables, linkState } from '../src/lab/sims/net2.js';

const last = (a) => a[a.length - 1];

test('arq: no loss go-back-n, 8 frames window 4 = 2 rounds, 8 transmissions', () => {
  const s = arqSimulate('go-back-n', { frames: 8, window: 4 });
  assert.equal(s.length, 2);
  assert.equal(last(s).transmissions, 8);
  assert.equal(last(s).done, true);
});

test('arq: Go-Back-N loses F2 (window 4, 8 frames): F3 discarded, 10 transmissions, 3 rounds', () => {
  const s = arqSimulate('go-back-n', { frames: 8, window: 4, lostFrames: [2] });
  assert.deepEqual(s[0].sent.map((f) => f.status), ['delivered', 'delivered', 'lost', 'discarded']);
  assert.equal(s[0].base, 2);
  assert.equal(s[0].timeout, true);
  // Round 2 resends F2..F5 (F2, F3 are retransmissions)
  assert.deepEqual(s[1].sent.map((f) => [f.seq, f.retx]), [[2, true], [3, true], [4, false], [5, false]]);
  assert.equal(s.length, 3);
  assert.equal(last(s).transmissions, 10);
});

test('arq: Selective Repeat loses F2: F3 buffered, only F2 resent, 9 transmissions', () => {
  const s = arqSimulate('selective-repeat', { frames: 8, window: 4, lostFrames: [2] });
  assert.deepEqual(s[0].sent.map((f) => f.status), ['delivered', 'delivered', 'lost', 'buffered']);
  assert.deepEqual(s[1].sent.map((f) => f.seq), [2, 4, 5]);
  assert.equal(s[1].delivered, 6);
  assert.equal(last(s).transmissions, 9);
  assert.equal(s.length, 3);
});

test('arq: Stop-and-Wait lost ACK of F1 causes duplicate; 4 frames -> 5 transmissions', () => {
  const s = arqSimulate('stop-and-wait', { frames: 4, window: 9, lostAcks: [1] });
  assert.equal(last(s).transmissions, 5);
  const dup = s.find((r) => r.sent[0].status === 'duplicate');
  assert.equal(dup.sent[0].seq, 1);
  assert.equal(dup.sent[0].retx, true);
});

test('arq: lost last ACK in GBN window forces a timeout; cumulative ACK covers earlier lost ACK', () => {
  const a = arqSimulate('go-back-n', { frames: 4, window: 4, lostAcks: [1] });
  assert.equal(a.length, 1, 'ACK 2 covers ACK 1');
  const b = arqSimulate('go-back-n', { frames: 4, window: 4, lostAcks: [3] });
  assert.equal(b.length, 2);
  assert.equal(b[1].sent[0].seq, 3);
});

test('arq: purity and validation', () => {
  const lf = [2];
  arqSimulate('go-back-n', { frames: 8, window: 4, lostFrames: lf });
  assert.deepEqual(lf, [2]);
  assert.ok(arqSimulate('x', {}).error);
  assert.ok(arqSimulate('go-back-n', { frames: 0, window: 4 }).error);
  assert.ok(arqSimulate('go-back-n', { frames: 4, window: 4, lostFrames: [9] }).error);
});

test('tcp: Kurose & Ross Tahoe example, ssthresh 8, loss at RTT 8 (cwnd 12)', () => {
  const s = tcpCongestion('tahoe', { rounds: 13, ssthresh: 8, losses: [{ round: 8, type: 'dupack' }] });
  assert.deepEqual(s.map((x) => x.cwnd), [1, 2, 4, 8, 9, 10, 11, 12, 1, 2, 4, 6, 7]);
  assert.equal(s[8].ssthresh, 6);
  assert.equal(s[8].phase, 'slow start');
  assert.equal(s[11].phase, 'congestion avoidance');
});

test('tcp: Reno on triple dupack halves to ssthresh (6), no slow start', () => {
  const s = tcpCongestion('reno', { rounds: 10, ssthresh: 8, losses: [{ round: 8, type: 'dupack' }] });
  assert.deepEqual(s.map((x) => x.cwnd), [1, 2, 4, 8, 9, 10, 11, 12, 6, 7]);
  assert.equal(s[7].nextSsthresh, 6);
});

test('tcp: Reno timeout behaves like Tahoe; validation', () => {
  const s = tcpCongestion('reno', { rounds: 6, ssthresh: 8, losses: [{ round: 4, type: 'timeout' }] });
  // cwnd 8 at loss -> ssthresh 4, cwnd 1, then 2, 4
  assert.deepEqual(s.map((x) => x.cwnd), [1, 2, 4, 8, 1, 2]);
  assert.equal(s[4].ssthresh, 4);
  assert.ok(tcpCongestion('cubic', { rounds: 3 }).error);
  assert.ok(tcpCongestion('reno', { rounds: 3, losses: [{ round: 9, type: 'timeout' }] }).error);
});

test('subnet: 192.168.10.37/26 (classic textbook)', () => {
  const r = subnetInfo('192.168.10.37/26');
  assert.equal(r.mask, '255.255.255.192');
  assert.equal(r.network, '192.168.10.0');
  assert.equal(r.broadcast, '192.168.10.63');
  assert.equal(r.firstHost, '192.168.10.1');
  assert.equal(r.lastHost, '192.168.10.62');
  assert.equal(r.hosts, 62);
  assert.equal(r.wildcard, '0.0.0.63');
});

test('subnet: edge prefixes and errors', () => {
  assert.equal(subnetInfo('10.1.2.3/8').broadcast, '10.255.255.255');
  assert.equal(subnetInfo('10.1.2.3/8').hosts, 16777214);
  assert.equal(subnetInfo('10.0.0.0/0').mask, '0.0.0.0');
  assert.equal(subnetInfo('1.2.3.4/31').hosts, 2);
  assert.equal(subnetInfo('1.2.3.4/32').hosts, 1);
  assert.equal(subnetInfo('172.16.5.9', 20).network, '172.16.0.0');
  assert.ok(subnetInfo('300.1.1.1/8').error);
  assert.ok(subnetInfo('1.1.1.1/40').error);
});

test('subnet: split 200.10.10.0/24 into 4 -> /26 blocks; non power of two rounds up', () => {
  const r = splitSubnets('200.10.10.0/24', 4);
  assert.equal(r.newPrefix, 26);
  assert.deepEqual(r.subnets.map((s) => s.network), ['200.10.10.0', '200.10.10.64', '200.10.10.128', '200.10.10.192']);
  assert.equal(r.subnets[1].broadcast, '200.10.10.127');
  assert.equal(r.subnets[0].hosts, 62);
  const five = splitSubnets('192.168.1.0/24', 5);
  assert.equal(five.count, 8);
  assert.equal(five.newPrefix, 27);
  assert.ok(splitSubnets('1.1.1.0/30', 16).error);
});

const NODES = ['u', 'v', 'w', 'x', 'y', 'z'];
// Kurose & Ross link-state example (Fig. 5.3 / Table 5.1)
const LINKS = [
  { from: 'u', to: 'v', cost: 2 }, { from: 'u', to: 'x', cost: 1 }, { from: 'u', to: 'w', cost: 5 },
  { from: 'v', to: 'x', cost: 2 }, { from: 'v', to: 'w', cost: 3 }, { from: 'x', to: 'w', cost: 3 },
  { from: 'x', to: 'y', cost: 1 }, { from: 'w', to: 'y', cost: 1 }, { from: 'w', to: 'z', cost: 5 },
  { from: 'y', to: 'z', cost: 2 }
];

test('link-state: Kurose example from u: v2 x1 y2 w3 z4, settle order u x v y w z', () => {
  const s = linkState(NODES, LINKS, 'u');
  const dij = s.filter((x) => x.phase === 'dijkstra');
  assert.deepEqual(dij.map((x) => x.node), ['u', 'x', 'v', 'y', 'w', 'z']);
  const final = last(s);
  assert.equal(final.done, true);
  const by = Object.fromEntries(final.table.map((r) => [r.dest, r]));
  assert.equal(by.v.cost, 2);
  assert.equal(by.x.cost, 1);
  assert.equal(by.y.cost, 2);
  assert.equal(by.w.cost, 3);
  assert.equal(by.z.cost, 4);
  assert.deepEqual(by.z.path, ['u', 'x', 'y', 'z']);
  assert.equal(by.z.nextHop, 'x');
  assert.equal(by.w.nextHop, 'x');
});

test('link-state: flooding reaches a complete LSDB; line A-B-C needs 2 rounds', () => {
  const s = linkState(['A', 'B', 'C'], [{ from: 'A', to: 'B', cost: 1 }, { from: 'B', to: 'C', cost: 1 }], 'A');
  const flood = s.filter((x) => x.phase === 'flood');
  assert.equal(flood[0].round, 0);
  assert.deepEqual(flood[0].lsdb.A, ['A']);
  assert.equal(last(flood).round, 2);
  assert.equal(last(flood).complete, true);
  assert.deepEqual(last(flood).lsdb.A, ['A', 'B', 'C']);
});

test('link-state: routingTables, disconnected router, validation, purity', () => {
  const links = JSON.parse(JSON.stringify(LINKS));
  const t = routingTables(NODES, links).tables;
  assert.deepEqual(links, LINKS);
  assert.equal(t.z.find((r) => r.dest === 'u').cost, 4);
  const d = routingTables(['A', 'B'], []).tables;
  assert.equal(d.A[0].cost, null);
  assert.ok(linkState(NODES, LINKS, 'q').error);
  assert.ok(routingTables(['A', 'A'], []).error);
  assert.ok(routingTables(['A', 'B'], [{ from: 'A', to: 'B', cost: -1 }]).error);
});
