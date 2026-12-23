import * as THREE from 'three';
import { COBALT, INK, PAPER, SAFFRON } from './kit.js';

const GOLD = '#D9AE52';
const STEEL = '#C2C5C8';
const BITS = 12;
const LAMP_REGS = ['pc', 'mar', 'mdr', 'acc'];

// Wires inside the chip, as [from x, from z, to x, to z, colour]. Drawn as bundles of fine lines.
const WIRES = [
  [-2.85, -2.1, -2.2, -2.1, '#7FA2E8'], // PC to MAR
  [-2.85, -0.75, -2.2, -0.75, GOLD], // IR to control unit
  [-1.5, -0.15, -1.5, 0.25, GOLD], // MDR up to IR
  [-2.85, 0.7, -2.2, 0.7, GOLD], // MDR to ALU
  [-3.3, 1.15, -3.3, 1.55, '#6FBF8B'], // ALU to accumulator
  [-1.9, 1.15, -1.9, 1.55, GOLD], // accumulator to MDR
  [-3.9, -1.5, -3.9, -1.08, '#D86A5E'], // control lines
  [-3.9, -0.15, -3.9, 0.25, '#D86A5E']
];

function buildChip(kit) {
  const { box, panel, batch, at } = kit;
  const chip = new THREE.Group();
  chip.add(at(box(5.4, 0.18, 5.6, kit.plastic('#2F6B4A'), { radius: 0.04 }), -2.5, -0.17, 0));
  const die = panel(5.15, 5.35, { px: 160, lit: true, material: { metalness: 0.35, roughness: 0.4 } });
  die.paint((ctx, w, h) => {
    ctx.fillStyle = '#4C5674';
    ctx.fillRect(0, 0, w, h);
    // Rows of tiny cells, like a chip seen under a microscope.
    for (let y = 0; y < h; y += 14) {
      for (let x = 0; x < w; x += 0) {
        const wide = 6 + ((x * 7 + y * 13) % 23);
        ctx.fillStyle = ['#566188', '#454E6B', '#5F6A92', '#50587A'][(x + y * 3) % 4];
        ctx.fillRect(x, y, wide, 11);
        x += wide + 2;
      }
    }
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  });
  die.mesh.rotation.x = -Math.PI / 2;
  chip.add(at(die.mesh, -2.5, -0.075, 0));
  const b = batch();
  // Contacts around the edge of the package.
  for (let i = 0; i < 34; i += 1) {
    const t = -2.6 + i * 0.1575;
    for (const side of [-1, 1]) {
      b.box([0.09, 0.05, 0.16], [-2.5 + t, -0.24, side * 2.86], GOLD, { metal: true });
      if (i < 34) b.box([0.16, 0.05, 0.09], [-2.5 + side * 2.76, -0.24, t], GOLD, { metal: true });
    }
  }
  for (const [x1, z1, x2, z2, color] of WIRES) {
    const across = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    const length = Math.abs(across ? x2 - x1 : z2 - z1);
    for (let i = 0; i < 6; i += 1) {
      const shift = (i - 2.5) * 0.065;
      b.box(across ? [length, 0.03, 0.03] : [0.03, 0.03, length], [(x1 + x2) / 2 + (across ? 0 : shift), -0.05, (z1 + z2) / 2 + (across ? shift : 0)], color, { metal: true });
    }
  }
  chip.add(b.mesh());
  return kit.ignoreTaps(chip);
}

function buildMainBoard(kit) {
  const { box, panel, batch, floorSign, at } = kit;
  const board = new THREE.Group();
  board.add(at(box(11.1, 0.12, 6.5, kit.mats.cobalt, { radius: 0.05 }), 0.1, -0.34, 0));
  const art = panel(11, 6.4, { px: 110, lit: true });
  art.paint((ctx, w, h) => kit.paintBoard(ctx, w, h, { base: '#0F2A5E', copper: '#2B529B', tracks: 110, seed: 21 }));
  art.mesh.rotation.x = -Math.PI / 2;
  board.add(at(art.mesh, 0.1, -0.278, 0));
  const b = batch();
  const y = -0.275;
  for (const x of [-5.25, 5.45]) for (const z of [-3.05, 3.05]) b.screw([x, y + 0.02, z], 0.09);
  // Clock crystal, memory power parts and small components between chip and memory.
  b.round([0.62, 0.2, 0.3], [0.85, y + 0.1, 2.15], STEEL, { metal: true, radius: 0.09 });
  b.chip([0.5, 0.42], [0.85, y, -0.62], { legs: 7, sides: 4, height: 0.09 });
  for (const [x, z] of [[0.6, -2.75], [0.85, -2.75], [1.1, -2.75], [0.6, 1.55], [1.1, 1.55]]) b.capacitor([x, y, z], 0.09, 0.24);
  for (let i = 0; i < 14; i += 1) b.box([0.1, 0.05, 0.06], [0.48 + (i % 7) * 0.125, y + 0.025, i < 7 ? 0.1 : -1.2], i % 2 ? '#B9A182' : '#1E1F22');
  board.add(b.mesh());
  const clock = floorSign(0.6, 0.15, { bg: null, fg: PAPER });
  clock.set('CLOCK');
  board.add(at(clock.mesh, 0.85, y + 0.008, 2.42));
  return kit.ignoreTaps(board);
}

// CPU chip on the left, a memory module of 16 cells on the right, two buses between them.
// A working diagram on real-looking parts: names and values stay large enough to read.
export default function buildCpu(kit) {
  const { box, part, floorSign, batch, mats, at } = kit;
  const root = new THREE.Group();
  const parts = {};
  const values = {};
  root.add(buildMainBoard(kit), buildChip(kit));

  const spots = [
    ['pc', 'PC', -3.9, -1.95], ['mar', 'MAR', -1.15, -1.95],
    ['cu', 'CONTROL', -3.9, -0.62], ['ir', 'IR', -1.15, -0.62],
    ['alu', 'ALU', -3.9, 0.7], ['mdr', 'MDR', -1.15, 0.7],
    ['acc', 'ACC', -2.52, 2]
  ];
  for (const [id, label, x, z] of spots) {
    const engine = id === 'alu' || id === 'cu';
    const group = part(id, at(box(2.16, 0.42, 0.98, engine ? mats.cobalt : mats.paper), 0, 0.21, 0));
    group.position.set(x, -0.04, z);
    const b = batch();
    // Metal contacts where the wires enter the block.
    for (let i = 0; i < 16; i += 1) for (const side of [-1, 1]) b.box([0.05, 0.06, 0.05], [-0.94 + i * 0.125, 0.03, side * 0.5], GOLD, { metal: true });
    if (id === 'alu') {
      // The usual ALU symbol: two inputs on one side, one result on the other.
      b.plate([[-0.98, 0.4], [-0.25, 0.4], [0, 0.18], [0.25, 0.4], [0.98, 0.4], [0.6, -0.4], [-0.6, -0.4]], 0.04, [0, 0.42, 0], '#3A62B8', { rotate: [-Math.PI / 2, 0, 0] });
    }
    if (id === 'cu') {
      for (let i = 0; i < 15; i += 1) for (const row of [-0.4, 0.4]) b.box([0.08, 0.035, 0.1], [-0.94 + i * 0.134, 0.43, row], i % 4 === 0 ? '#D86A5E' : '#7FA2E8');
    }
    if (!engine && id !== 'ir') b.box([1.96, 0.02, 0.17], [0, 0.42, 0.34], '#26282C');
    group.add(b.mesh());
    const name = floorSign(id === 'alu' ? 1 : 2, engine ? 0.46 : 0.28, { bg: null, fg: engine ? PAPER : COBALT });
    name.set(label);
    group.add(at(name.mesh, 0, engine ? 0.465 : 0.425, engine ? (id === 'alu' ? 0.1 : 0) : -0.33));
    if (!engine) {
      values[id] = floorSign(2, id === 'ir' ? 0.56 : 0.46, { bg: null, font: 'ui-monospace, Consolas, monospace' });
      group.add(at(values[id].mesh, 0, 0.426, id === 'ir' ? 0.14 : 0.02));
    }
    root.add(group);
    parts[id] = group;
  }

  // Lamps under four registers show the same number in binary.
  const lamps = kit.track(new THREE.InstancedMesh(kit.track(new THREE.BoxGeometry(0.11, 0.03, 0.11)), kit.flat('#ffffff'), LAMP_REGS.length * BITS));
  const spot = new THREE.Matrix4();
  LAMP_REGS.forEach((id, r) => {
    const p = parts[id].position;
    for (let i = 0; i < BITS; i += 1) lamps.setMatrixAt(r * BITS + i, spot.makeTranslation(p.x - 0.88 + i * 0.16, p.y + 0.44, p.z + 0.34));
  });
  root.add(kit.ignoreTaps(lamps));
  const lit = new THREE.Color(SAFFRON);
  const unlit = new THREE.Color('#5A5D61');
  let shown = '';
  function showBits(regs) {
    const stamp = LAMP_REGS.map((id) => regs[id] ?? 0).join();
    if (stamp === shown) return;
    shown = stamp;
    LAMP_REGS.forEach((id, r) => {
      const bits = Number(regs[id]) || 0;
      for (let i = 0; i < BITS; i += 1) lamps.setColorAt(r * BITS + i, (bits >> (BITS - 1 - i)) & 1 ? lit : unlit);
    });
    lamps.instanceColor.needsUpdate = true;
  }

  // Memory module: a board with sixteen labelled chips and gold contacts facing the CPU.
  const ram = part('ram', at(box(3.6, 0.2, 5.5, kit.plastic('#1F5C43'), { radius: 0.03 }), 0, -0.14, 0));
  ram.position.x = 3.45;
  const rb = batch();
  for (let i = 0; i < 40; i += 1) if (i !== 18) rb.box([0.16, 0.03, 0.08], [-1.71, -0.03, -2.58 + i * 0.132], GOLD, { metal: true });
  for (const z of [-2.86, 2.86]) rb.box([1.1, 0.3, 0.16], [-0.6, -0.13, z], '#EDE7DA');
  const cells = Array.from({ length: 16 }, (_, i) => {
    const x = i < 8 ? -0.78 : 0.88;
    const z = -2.3 + (i % 8) * 0.657;
    rb.box([1.56, 0.09, 0.54], [x, 0.0, z], '#1E1F22');
    for (let leg = 0; leg < 9; leg += 1) for (const side of [-1, 1]) rb.box([0.06, 0.03, 0.05], [x - 0.68 + leg * 0.17, -0.03, z + side * 0.29], STEEL, { metal: true });
    const cell = floorSign(1.5, 0.48, { font: 'ui-monospace, Consolas, monospace' });
    ram.add(at(cell.mesh, x, 0.05, z));
    return cell;
  });
  ram.add(rb.mesh());
  root.add(ram);
  parts.ram = ram;

  const lanes = { abus: -1.95, dbus: 0.7 };
  for (const [id, z] of Object.entries(lanes)) {
    const address = id === 'abus';
    const bar = part(id, box(1.76, 0.08, 0.66, mats.dark, { radius: 0.02 }));
    bar.position.set(0.85, -0.12, z);
    const b = batch();
    for (let i = 0; i < 8; i += 1) b.box([1.76, 0.04, 0.045], [0, 0.05, -0.28 + i * 0.08], address ? '#7FA2E8' : GOLD, { metal: true });
    bar.add(b.mesh());
    const name = floorSign(1.1, 0.3, { bg: address ? COBALT : SAFFRON, fg: address ? PAPER : INK });
    name.set(address ? 'ADDRESS' : 'DATA');
    bar.add(at(name.mesh, 0, 0.08, 0));
    root.add(bar);
    parts[id] = bar;
  }

  const packet = new THREE.Group();
  packet.add(box(1.1, 0.24, 0.46, mats.saffron));
  const packetSign = floorSign(1, 0.4, { bg: null, font: 'ui-monospace, Consolas, monospace' });
  packet.add(at(packetSign.mesh, 0, 0.125, 0));
  packet.visible = false;
  root.add(packet);

  let lastFrame = null;
  let progress = 1;
  return {
    root,
    parts,
    labelled: true,
    fit: { w: 11, h: 6.2 },
    floor: -0.41,
    view: { yaw: 0, pitch: 1.05 },
    update(frame, dt, still) {
      const regs = frame.regs || {};
      for (const id of Object.keys(values)) values[id].set(regs[id] ?? '-');
      showBits(regs);
      cells.forEach((cell, i) => {
        const hot = frame.cell === i;
        cell.set(`${i}: ${frame.mem?.[i] ?? 0}`, { bg: hot ? SAFFRON : PAPER });
      });
      if (frame !== lastFrame) {
        lastFrame = frame;
        progress = 0;
      }
      packet.visible = Boolean(frame.flow);
      if (!frame.flow) return false;
      progress = still ? 0.5 : Math.min(1, progress + dt * 1.1);
      const t = frame.flow.dir > 0 ? progress : 1 - progress;
      packetSign.set(frame.flow.value);
      packet.position.set(0.45 + t * 0.9, 0.5, lanes[frame.flow.bus]);
      return progress < 1 && !still;
    }
  };
}
