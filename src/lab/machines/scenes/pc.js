import * as THREE from 'three';
import { COBALT, ease, INK, PAPER, SAFFRON } from './kit.js';

const GOLD = '#D9AE52';
const STEEL = '#C2C5C8';
const BLACK = '#1E1F22';
const COPPER = '#C98350';
const BOARD = { w: 3, d: 3.1 };

// Built lying flat (x right, z down the board, y up from it), then stood up against the case.
function buildBoard(kit) {
  const { box, panel, part, batch, paintBoard, floorSign, at } = kit;
  const flat = new THREE.Group();
  flat.add(box(BOARD.w, 0.07, BOARD.d, kit.mats.cobalt, { radius: 0.02 }));
  const art = panel(BOARD.w - 0.04, BOARD.d - 0.04, { px: 300, lit: true });
  art.paint((ctx, w, h) => {
    paintBoard(ctx, w, h, { tracks: 90 });
    ctx.strokeStyle = '#E9E4D8';
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.21, h * 0.16, w * 0.28, h * 0.27);
    ctx.fillStyle = '#E9E4D8';
    ctx.font = '700 26px Rajdhani, sans-serif';
    [['CPU SOCKET', 0.22, 0.46], ['DIMM A1  A2  B1  B2', 0.61, 0.53], ['PCIE x16', 0.1, 0.76], ['PCIE x1', 0.1, 0.63], ['SATA', 0.86, 0.68], ['UEFI ROM', 0.6, 0.92], ['ATX 24', 0.86, 0.26]]
      .forEach(([word, x, y]) => ctx.fillText(word, w * x, h * y));
  });
  art.mesh.rotation.x = -Math.PI / 2;
  flat.add(at(art.mesh, 0, 0.0365, 0));

  const b = batch();
  const top = 0.036;
  for (const x of [-1.4, 0.1, 1.4]) for (const z of [-1.45, 1.45]) b.screw([x, top + 0.01, z], 0.05);
  // Rear ports: one block, open towards the back of the case.
  b.round([0.34, 0.42, 1.15], [-1.36, top + 0.2, -0.9], '#8E9296', { metal: true, radius: 0.02 });
  [[-1.32, 0.16, '#2A4FA0'], [-1.12, 0.16, '#2A4FA0'], [-0.9, 0.2, BLACK], [-0.66, 0.14, '#B3261E'], [-0.48, 0.1, '#3F8F5B']].forEach(([z, d, color]) => b.box([0.02, 0.26, d], [-1.535, top + 0.2, z], color));
  // CPU socket: frame, contact field and lever.
  b.box([0.78, 0.05, 0.1], [-0.45, top + 0.03, -1.0], STEEL, { metal: true });
  b.box([0.78, 0.05, 0.1], [-0.45, top + 0.03, -0.3], STEEL, { metal: true });
  b.box([0.1, 0.05, 0.8], [-0.8, top + 0.03, -0.65], STEEL, { metal: true });
  b.box([0.1, 0.05, 0.8], [-0.1, top + 0.03, -0.65], STEEL, { metal: true });
  b.box([0.62, 0.03, 0.62], [-0.45, top + 0.015, -0.65], '#EDE7DA');
  for (let i = 0; i < 12; i += 1) for (let j = 0; j < 12; j += 1) {
    if (i > 3 && i < 8 && j > 3 && j < 8) continue;
    b.box([0.018, 0.012, 0.018], [-0.7 + i * 0.0455, top + 0.034, -0.9 + j * 0.0455], GOLD, { metal: true });
  }
  b.tube([[-0.02, 0.09, -0.98], [-0.02, 0.09, -0.4], [0.03, 0.1, -0.27]], 0.014, STEEL, { metal: true });
  for (const x of [-0.95, 0.05]) for (const z of [-1.15, -0.15]) b.cyl(0.05, 0.05, [x, top + 0.02, z], '#101113');
  // Power stage beside the socket: finned heatsinks, coils and capacitors.
  for (let i = 0; i < 9; i += 1) b.box([0.16, 0.2, 0.05], [-1.09, top + 0.13, -1.05 + i * 0.1], '#7C8086', { metal: true });
  b.box([0.18, 0.06, 0.92], [-1.09, top + 0.03, -0.65], '#7C8086', { metal: true });
  for (let i = 0; i < 9; i += 1) b.box([0.06, 0.2, 0.16], [-0.85 + i * 0.1, top + 0.13, -1.38], '#7C8086', { metal: true });
  for (let i = 0; i < 6; i += 1) b.round([0.1, 0.09, 0.1], [-0.75 + i * 0.125, top + 0.05, -1.22], '#4A4D52', { radius: 0.015 });
  for (let i = 0; i < 5; i += 1) b.capacitor([-0.75 + i * 0.14, top, -0.12], 0.042, 0.12);
  // Memory slots with end clips.
  for (let i = 0; i < 4; i += 1) {
    const x = 0.4 + i * 0.14;
    const color = i % 2 ? '#5A5D61' : BLACK;
    b.box([0.025, 0.1, 1.36], [x - 0.036, top + 0.05, -0.65], color);
    b.box([0.025, 0.1, 1.36], [x + 0.036, top + 0.05, -0.65], color);
    b.box([0.08, 0.04, 1.36], [x, top + 0.02, -0.65], color);
    for (const z of [-1.36, 0.06]) b.box([0.09, 0.17, 0.05], [x, top + 0.085, z], '#EDE7DA');
  }
  // 24-pin and 8-pin power sockets.
  const powerSocket = (x, z, cols, rows) => {
    b.box([cols * 0.05 + 0.03, 0.14, rows * 0.05 + 0.03], [x, top + 0.07, z], '#EDE7DA');
    for (let i = 0; i < cols; i += 1) for (let j = 0; j < rows; j += 1) b.box([0.034, 0.01, 0.034], [x + (i - (cols - 1) / 2) * 0.05, top + 0.142, z + (j - (rows - 1) / 2) * 0.05], BLACK);
  };
  powerSocket(1.28, -0.38, 2, 12);
  powerSocket(-0.98, -1.46, 4, 1);
  // Expansion slots.
  const slot = (z, length, color) => {
    b.box([length, 0.1, 0.035], [-1.1 + length / 2, top + 0.05, z - 0.035], color);
    b.box([length, 0.1, 0.035], [-1.1 + length / 2, top + 0.05, z + 0.035], color);
    b.box([length, 0.03, 0.09], [-1.1 + length / 2, top + 0.015, z], color);
    b.box([0.06, 0.13, 0.1], [-1.1 + length + 0.04, top + 0.065, z], '#EDE7DA');
  };
  slot(0.28, 0.42, BLACK);
  slot(0.62, 1.55, '#4A4D52');
  slot(1.2, 1.55, BLACK);
  // Chipset heatsink, clock battery, firmware chip, drive sockets, front-panel pins.
  b.round([0.56, 0.09, 0.56], [1.02, top + 0.045, 0.62], '#7C8086', { metal: true, radius: 0.02 });
  for (let i = 0; i < 6; i += 1) b.box([0.56, 0.06, 0.03], [1.02, top + 0.11, 0.39 + i * 0.092], '#8E9296', { metal: true });
  b.cyl(0.16, 0.03, [0.62, top + 0.02, 1.12], BLACK, { segments: 30 });
  b.cyl(0.135, 0.03, [0.62, top + 0.045, 1.12], '#D5D8DA', { metal: true, segments: 30 });
  b.chip([0.2, 0.16], [0.4, top, 1.33], { legs: 4 });
  for (const z of [0.98, 1.14]) {
    b.box([0.2, 0.12, 0.12], [1.4, top + 0.06, z], BLACK);
    b.box([0.02, 0.03, 0.08], [1.5, top + 0.06, z], GOLD, { metal: true });
  }
  for (let i = 0; i < 9; i += 1) for (const z of [1.36, 1.42]) b.box([0.014, 0.08, 0.014], [0.95 + i * 0.05, top + 0.04, z], GOLD, { metal: true });
  // Smaller chips and surface-mount parts.
  b.chip([0.26, 0.26], [-0.95, top, 0.9], { legs: 8, sides: 4 });
  b.chip([0.16, 0.24], [-0.5, top, 0.9], { legs: 4 });
  b.chip([0.18, 0.18], [0.75, top, 0.24], { legs: 5, sides: 4 });
  for (const [x, z] of [[-1.3, 0.05], [-1.3, 0.25], [0.6, 0.5], [0.6, 0.72], [0.1, 1.0], [-0.15, 1.0]]) b.capacitor([x, top, z], 0.045, 0.11);
  for (let i = 0; i < 46; i += 1) {
    const x = -1.25 + ((i * 0.377) % 2.5);
    const z = 0.12 + ((i * 0.231) % 1.3);
    b.box([0.05, 0.02, 0.025], [x, top + 0.01, z], i % 3 ? '#B9A182' : BLACK);
  }
  flat.add(b.mesh());
  const label = floorSign(0.4, 0.16, { bg: null, fg: INK });
  label.set('PACE CSE');
  flat.add(at(label.mesh, 1.02, 0.182, 0.62));

  flat.rotation.x = Math.PI / 2;
  const board = part('motherboard', flat);
  board.position.set(-0.45, 0.65, -0.86);
  return board;
}

function buildCpu(kit) {
  const { box, part, sign, batch, metal, at } = kit;
  const lid = metal('#C9CCCE', { roughness: 0.45 });
  const cpu = part('cpu', box(0.6, 0.6, 0.04, kit.plastic('#2F6B4A'), { radius: 0.01 }));
  cpu.add(at(box(0.46, 0.46, 0.06, lid, { hull: false, radius: 0.02 }), 0, 0, 0.045));
  const b = batch();
  b.box([0.5, 0.36, 0.02], [0, 0, 0.03], '#B5B8BB', { metal: true });
  b.plate([[-0.29, -0.29], [-0.22, -0.29], [-0.29, -0.22]], 0.004, [0, 0, 0.02], GOLD, { metal: true });
  for (let i = 0; i < 11; i += 1) for (let j = 0; j < 11; j += 1) b.box([0.026, 0.026, 0.006], [-0.25 + i * 0.05, -0.25 + j * 0.05, -0.022], GOLD, { metal: true });
  for (let i = 0; i < 6; i += 1) for (const x of [-0.265, 0.265]) b.box([0.02, 0.035, 0.012], [x, -0.18 + i * 0.07, 0.025], '#B9A182');
  cpu.add(b.mesh());
  const name = sign(0.38, 0.3, { bg: null });
  name.set(['CPU', '8 CORE']);
  cpu.add(at(name.mesh, 0, 0, 0.077));
  return { cpu, setHot(hot) { lid.color.set(hot ? '#D0402F' : '#C9CCCE'); } };
}

function buildCooler(kit) {
  const { box, part, batch, fan, at } = kit;
  const cooler = part('cooler', at(box(0.94, 0.94, 0.03, kit.mats.steel, { radius: 0.01 }), 0, 0, 0.13));
  const b = batch();
  b.box([0.5, 0.5, 0.07], [0, 0, -0.21], COPPER, { metal: true });
  b.box([0.36, 0.7, 0.06], [0, 0, -0.15], STEEL, { metal: true });
  for (let i = 0; i < 24; i += 1) b.box([0.012, 0.9, 0.22], [-0.44 + i * 0.0383, 0, 0], '#CDD0D3', { metal: true });
  for (const y of [-0.18, -0.06, 0.06, 0.18]) for (const side of [-1, 1]) {
    b.tube([[side * 0.12, y, -0.19], [side * 0.36, y, -0.17], [side * 0.48, y, -0.06], [side * 0.47, y, 0.06], [side * 0.3, y, 0.1]], 0.028, COPPER, { metal: true });
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    b.box([0.05, 0.3, 0.02], [x * 0.36, y * 0.36, -0.2], STEEL, { metal: true, rotate: [0, 0, x * y * -0.78] });
    b.screw([x * 0.46, y * 0.46, -0.18], 0.045, 'z');
  }
  b.tube([[0.4, 0.42, 0.2], [0.55, 0.5, 0.05], [0.62, 0.55, -0.2]], 0.018, BLACK);
  cooler.add(b.mesh());
  const { group, rotor } = fan(0.43, { blades: 9, color: '#3A62B8', depth: 0.16 });
  cooler.add(at(group, 0, 0, 0.23));
  return { cooler, rotor };
}

function buildRam(kit) {
  const { box, part, batch, sign, at } = kit;
  const ram = part('ram');
  for (let n = 0; n < 2; n += 1) {
    const stick = new THREE.Group();
    // Drawn from the side: the notch is off-centre on the contact edge.
    const outline = new THREE.Shape([[-0.625, -0.2], [0.06, -0.2], [0.06, -0.13], [0.12, -0.13], [0.12, -0.2], [0.625, -0.2], [0.625, 0.2], [-0.625, 0.2]].map(([y, z]) => new THREE.Vector2(y, z)));
    const slab = kit.solid(new THREE.ExtrudeGeometry(outline, { depth: 0.028, bevelEnabled: false }), kit.plastic('#1F5C43'), { hull: false });
    slab.setRotationFromMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
    slab.position.x = -0.014;
    // The rounded core above the notch carries the highlight outline.
    stick.add(slab, at(box(0.03, 1.25, 0.32, slab.material, { radius: 0.006 }), 0, 0, 0.04));
    const b = batch();
    for (let i = 0; i < 8; i += 1) {
      const y = -0.52 + i * 0.13 + (i > 3 ? 0.1 : 0);
      b.box([0.022, 0.1, 0.17], [0.024, y, 0.03], BLACK);
      b.box([0.022, 0.1, 0.17], [-0.024, y, 0.03], BLACK);
      b.box([0.012, 0.03, 0.014], [0.018, y, -0.1], '#B9A182');
    }
    b.box([0.02, 0.05, 0.05], [0.022, 0, 0.06], '#3A3D42');
    for (let i = 0; i < 44; i += 1) {
      const y = -0.59 + i * 0.0275;
      if (Math.abs(y - 0.09) < 0.04) continue;
      b.box([0.034, 0.016, 0.06], [0, y, -0.17], GOLD, { metal: true });
    }
    stick.add(b.mesh());
    const label = sign(0.5, 0.11, { bg: PAPER });
    label.set('8 GB RAM');
    label.mesh.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ');
    stick.add(at(label.mesh, 0.037, -0.3, 0.03));
    stick.position.x = n * 0.28;
    ram.add(stick);
  }
  return ram;
}

// Lies along x with its fans facing down, as it sits in a tower case.
function buildGpu(kit) {
  const { box, part, batch, fan, sign, at } = kit;
  const gpu = part('gpu', at(box(2.5, 0.3, 0.86, kit.mats.dark, { radius: 0.05 }), 0, -0.03, 0.05));
  const b = batch();
  b.box([2.56, 0.03, 0.92], [0, 0.14, 0.03], '#17191C');
  b.box([2.3, 0.02, 0.7], [0.02, 0.165, 0.05], '#6B6F75', { metal: true });
  for (let i = 0; i < 7; i += 1) b.box([0.05, 0.004, 0.44], [0.55 + i * 0.09, 0.177, 0.05], '#17191C', { rotate: [0, 0.4, 0] });
  // Heatsink fins showing along the open edge.
  for (let i = 0; i < 46; i += 1) b.box([0.012, 0.13, 0.03], [-1.13 + i * 0.05, 0.03, 0.487], '#C2C5C8', { metal: true });
  for (const x of [-0.7, 0.1, 0.9]) b.tube([[x - 0.3, 0.02, 0.5], [x, 0.06, 0.52], [x + 0.3, 0.02, 0.5]], 0.02, COPPER, { metal: true });
  // Edge connector that goes into the slot.
  b.box([1.5, 0.03, 0.09], [-0.2, 0.14, -0.46], '#17191C');
  for (let i = 0; i < 40; i += 1) if (i !== 6) b.box([0.02, 0.036, 0.07], [-0.92 + i * 0.037, 0.14, -0.465], GOLD, { metal: true });
  // Bracket with the monitor sockets, at the back of the case.
  b.box([0.03, 0.46, 1.05], [-1.29, -0.03, 0], STEEL, { metal: true });
  for (const z of [-0.3, -0.05, 0.2]) b.box([0.03, 0.09, 0.18], [-1.305, 0.03, z], BLACK);
  // Power socket.
  b.box([0.06, 0.12, 0.3], [1.27, 0.04, -0.1], BLACK);
  for (const x of [-1.1, 1.1]) for (const z of [-0.3, 0.38]) b.screw([x, 0.178, z], 0.035);
  gpu.add(b.mesh());
  const name = sign(1.1, 0.12, { bg: null, fg: SAFFRON });
  name.set('GRAPHICS CARD');
  gpu.add(at(name.mesh, 0.5, -0.12, 0.485));
  const rotors = [-0.62, 0.52].map((x) => {
    const { group, rotor } = fan(0.36, { blades: 11, color: '#565A60', depth: 0.06 });
    group.rotation.x = Math.PI / 2;
    group.position.set(x, -0.2, 0.05);
    gpu.add(group);
    return rotor;
  });
  return { gpu, rotors };
}

function buildPsu(kit) {
  const { box, part, batch, sign, fan, at } = kit;
  const psu = part('psu', box(1.5, 0.95, 1.4, kit.metal('#4A4D52', { roughness: 0.55 }), { radius: 0.03 }));
  const b = batch();
  for (const r of [0.08, 0.16, 0.24, 0.32, 0.4]) b.ring(r, 0.009, [-0.26, 0, 0.735], STEEL, { metal: true });
  for (const a of [0, 0.5]) b.box([0.84, 0.02, 0.012], [-0.26, 0, 0.73], STEEL, { metal: true, rotate: [0, 0, a * Math.PI] });
  for (const x of [-0.7, 0.7]) for (const y of [-0.42, 0.42]) b.screw([x, y, 0.705], 0.035, 'z');
  // Mains socket and switch at the back, cable exit at the front.
  b.box([0.03, 0.26, 0.36], [-0.755, 0.12, 0.2], BLACK);
  for (const z of [0.12, 0.2, 0.28]) b.box([0.02, 0.09, 0.025], [-0.77, 0.12, z], GOLD, { metal: true });
  b.box([0.03, 0.18, 0.12], [-0.755, 0.12, -0.2], '#B3261E');
  for (let i = 0; i < 5; i += 1) b.box([0.05, 0.12, 0.2], [0.76, 0.28 - i * 0.15, 0.1], BLACK);
  psu.add(b.mesh());
  const label = sign(0.46, 0.62, { bg: PAPER });
  label.set(['550 W', '+12 V', '+5 V', '+3.3 V']);
  psu.add(at(label.mesh, 0.45, 0, 0.703));
  const { group, rotor } = fan(0.4, { blades: 7, color: '#1A1B1D', frame: null, depth: 0.1 });
  const well = kit.cylinder(0.41, 0.01, kit.mats.ink, { hull: false });
  well.rotation.x = Math.PI / 2;
  psu.add(at(well, -0.26, 0, 0.699), at(group, -0.26, 0, 0.7));
  return { psu, rotor };
}

function buildSsd(kit) {
  const { box, part, batch, sign, at } = kit;
  const ssd = part('ssd', box(0.72, 1, 0.1, kit.metal('#6B6F75', { roughness: 0.5 }), { radius: 0.03 }));
  const b = batch();
  b.box([0.5, 0.05, 0.05], [0, -0.5, 0], BLACK);
  for (let i = 0; i < 7; i += 1) b.box([0.014, 0.05, 0.012], [-0.21 + i * 0.022, -0.51, 0.02], GOLD, { metal: true });
  for (let i = 0; i < 15; i += 1) b.box([0.012, 0.05, 0.012], [-0.03 + i * 0.018, -0.51, 0.02], GOLD, { metal: true });
  for (const x of [-0.31, 0.31]) for (const y of [-0.43, 0.43]) b.screw([x, y, 0.055], 0.028, 'z');
  ssd.add(b.mesh());
  const label = sign(0.52, 0.6, { bg: PAPER, fg: COBALT });
  label.set(['SSD', '512 GB', 'SATA']);
  ssd.add(at(label.mesh, 0, 0.04, 0.052));
  return ssd;
}

function buildMonitor(kit) {
  const { box, part, batch, sign, at } = kit;
  const monitor = part('monitor', at(box(3.04, 1.94, 0.1, kit.mats.dark, { radius: 0.03 }), 0, 0, 0));
  monitor.position.set(4.35, 0.3, 0);
  const b = batch();
  b.round([2.2, 1.3, 0.16], [0, 0, -0.1], '#232426', { radius: 0.06 });
  b.box([0.34, 2.36, 0.09], [0, -1.5, -0.2], '#6B6F75', { metal: true });
  b.box([0.5, 0.4, 0.06], [0, -0.35, -0.2], '#4A4D52', { metal: true });
  b.round([1.5, 0.06, 0.95], [0, -2.7, -0.1], '#6B6F75', { metal: true, radius: 0.025 });
  b.cyl(0.3, 0.05, [0, -2.66, -0.2], '#4A4D52', { metal: true, segments: 32 });
  for (let i = 0; i < 4; i += 1) b.box([0.07, 0.02, 0.03], [0.9 + i * 0.13, -0.98, 0.02], '#6B6F75');
  for (let i = 0; i < 14; i += 1) b.box([0.05, 0.02, 0.02], [-0.6 + i * 0.09, 0.5, -0.185], '#0D0E0F');
  monitor.add(b.mesh());
  const brand = sign(0.5, 0.09, { bg: null, fg: '#B8BBBE' });
  brand.set('PACE CSE');
  monitor.add(at(brand.mesh, 0, -0.905, 0.052));
  const screen = sign(2.86, 1.68, { bg: '#0B0C0E', fg: SAFFRON, font: 'ui-monospace, Consolas, monospace' });
  monitor.add(at(screen.mesh, 0, 0.06, 0.052));
  const lamp = kit.cylinder(0.02, 0.01, kit.mats.dark, { hull: false, segments: 12 });
  lamp.rotation.x = Math.PI / 2;
  monitor.add(at(lamp, 1.45, -0.905, 0.055));
  return { monitor, screen, lamp };
}

function buildCase(kit) {
  const { box, batch, at, mats, ignoreTaps } = kit;
  const shell = new THREE.Group();
  const skin = kit.surface('#BFB6A9', 0.6, 0.1);
  shell.add(
    at(box(4.24, 4.64, 0.06, skin), 0, 0, -1),
    at(box(4.24, 0.07, 2.06, skin), 0, 2.3, 0),
    at(box(4.24, 0.07, 2.06, skin), 0, -2.3, 0),
    at(box(0.07, 4.6, 2.06, skin), 2.1, 0, 0),
    at(box(0.07, 4.6, 2.06, skin), -2.1, 0, 0)
  );
  const b = batch();
  for (const x of [-1.8, 1.8]) for (const z of [-0.8, 0.8]) b.cyl(0.16, 0.12, [x, -2.38, z], '#232426', { top: 0.19 });
  // Vents in the roof, holes in the tray, drive bracket, thumbscrews.
  for (let i = 0; i < 22; i += 1) b.box([0.06, 0.012, 1.1], [-1.5 + i * 0.13, 2.337, 0], '#3A3B3D');
  for (let i = 0; i < 26; i += 1) b.box([0.012, 0.05, 1.5], [2.137, -1.7 + i * 0.12, 0], '#3A3B3D');
  for (const [x, y] of [[1.35, 1.5], [1.35, 0.2], [1.0, -1.05], [-1.2, -1.05]]) {
    b.round([0.2, 0.5, 0.012], [x, y, -0.965], '#232426', { radius: 0.005 });
    b.ring(0.05, 0.012, [x, y + 0.3, -0.96], '#8E9296', { metal: true });
  }
  b.box([0.95, 1.2, 0.05], [1.55, -1.5, -0.74], '#8E9296', { metal: true });
  for (const y of [-2.05, -0.95]) b.box([0.95, 0.03, 0.24], [1.55, y, -0.85], '#8E9296', { metal: true });
  for (const x of [-1.9, 1.9]) for (const y of [-2.2, 2.2]) b.screw([x, y, -0.955], 0.05, 'z');
  for (let i = 0; i < 5; i += 1) b.box([0.02, 0.06, 0.9], [-2.05, 0.5 - i * 0.12, -0.35], '#8E9296', { metal: true });
  // Power button and front sockets on the roof.
  b.cyl(0.13, 0.03, [1.8, 2.35, 0.6], '#8E9296', { metal: true, segments: 30 });
  for (const z of [0.25, 0.05]) b.box([0.1, 0.012, 0.14], [1.8, 2.337, z], '#1E3F8F');
  shell.add(b.mesh());
  const light = at(kit.cylinder(0.08, 0.03, mats.dark, { hull: false }), 1.8, 2.36, 0.6);
  shell.add(light);
  return { shell: ignoreTaps(shell), light };
}

// Wires run in bundles. Each bundle shows only while both of its ends are fitted.
function buildCables(kit) {
  const bundle = (needs, colors, points, radius = 0.022) => {
    const b = kit.batch();
    colors.forEach((color, i) => {
      const shift = (i - (colors.length - 1) / 2) * radius * 2;
      b.tube(points.map(([x, y, z]) => [x + shift * 0.35, y + shift, z + shift * 0.6]), radius, color, { steps: 40, sides: 6 });
    });
    const group = kit.ignoreTaps(b.mesh());
    group.userData.needs = needs;
    return group;
  };
  return [
    bundle(['psu'], [BLACK, '#B3261E', SAFFRON, '#D8742A', BLACK, '#B3261E'], [[-0.45, -1.6, -0.1], [0.55, -1.55, -0.3], [1.18, -0.9, -0.5], [1.32, 0.3, -0.5], [1.15, 1.0, -0.45], [0.85, 1.03, -0.66]], 0.03),
    bundle(['psu'], [BLACK, SAFFRON, BLACK], [[-1.75, 2.12, -0.95], [-1.6, 2.2, -0.65], [-1.43, 2.12, -0.62], [-1.43, 2.11, -0.7]]),
    bundle(['psu', 'gpu'], [BLACK, SAFFRON, BLACK, SAFFRON], [[-0.45, -1.42, 0.05], [0.5, -1.2, 0.2], [1.12, -0.6, 0.1], [1.05, 0.02, -0.25], [0.7, 0.07, -0.38]]),
    bundle(['psu', 'ssd'], [BLACK, '#B3261E', SAFFRON], [[-0.45, -1.9, 0], [0.3, -2.12, -0.1], [1.2, -2.2, -0.35], [1.62, -2.18, -0.5], [1.62, -2.03, -0.6]]),
    bundle(['ssd'], ['#B3261E'], [[1.05, -0.33, -0.76], [1.2, -0.4, -0.65], [1.12, -1.1, -0.5], [1.12, -1.95, -0.45], [1.4, -2.15, -0.55], [1.4, -2.03, -0.6]], 0.03)
  ];
}

// Open tower case seen from the side, with a monitor. Removed parts slide out onto the desk.
export default function buildPc(kit) {
  const { part, at, mats } = kit;
  const root = new THREE.Group();
  root.position.set(-1.35, 0.6, 0);

  const { shell, light } = buildCase(kit);
  const motherboard = buildBoard(kit);
  const { cpu, setHot } = buildCpu(kit);
  const { cooler, rotor } = buildCooler(kit);
  const ram = buildRam(kit);
  const { gpu, rotors } = buildGpu(kit);
  const { psu, rotor: psuRotor } = buildPsu(kit);
  const ssd = buildSsd(kit);
  const { monitor, screen, lamp } = buildMonitor(kit);
  const cables = buildCables(kit);

  const front = kit.fan(0.72, { blades: 9, color: '#565A60', depth: 0.16 });
  front.group.rotation.y = -Math.PI / 2;
  const rear = kit.fan(0.42, { blades: 7, color: '#565A60', depth: 0.14 });
  rear.group.rotation.y = Math.PI / 2;
  const rim = kit.box(0.14, 1.6, 1.6, mats.dark, { radius: 0.02 });
  const fans = part('fans', at(rim, 2.02, 0.75, 0), at(front.group, 1.9, 0.75, 0), at(rear.group, -1.98, 1.72, 0.05));

  root.add(shell, motherboard, psu, cpu, cooler, ram, gpu, ssd, monitor, fans, ...cables);

  // home: fitted. desk: removed, in front of the case and turned to show its working side.
  const facing = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const swap = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)));
  const slots = {
    psu: { object: psu, home: [-1.2, -1.72, -0.15], desk: [-1.4, -1.95, 3.2] },
    cpu: { object: cpu, home: [-0.9, 1.3, -0.77], desk: [-0.25, -2.2, 3.7], turn: facing(-0.7, 0, 0) },
    cooler: { object: cooler, home: [-0.9, 1.3, -0.45], desk: [0.7, -1.95, 3.5] },
    ram: { object: ram, home: [-0.05, 1.3, -0.56], desk: [2, -2.22, 3.4], turn: swap },
    gpu: { object: gpu, home: [-0.62, 0.17, -0.28], desk: [3.85, -1.92, 3.4], turn: facing(-Math.PI / 2, 0, 0) },
    ssd: { object: ssd, home: [1.55, -1.5, -0.66], desk: [5.6, -1.9, 3.2] }
  };
  const level = new THREE.Quaternion();
  Object.values(slots).forEach((s) => s.object.position.set(...s.home));

  let spin = 0;
  return {
    root,
    parts: { motherboard, psu, cpu, cooler, ram, gpu, ssd, fans, monitor },
    fit: { w: 10.6, h: 7.3 },
    floor: -1.85,
    view: { yaw: -0.1, pitch: 0.3 },
    closeUp: { fans: { yaw: -0.5 }, gpu: { pitch: 0.25 } },
    follow: true,
    update(frame, dt, still) {
      const fitted = frame.fitted || Object.keys(slots);
      let moving = false;
      for (const [id, slot] of Object.entries(slots)) {
        const target = fitted.includes(id) ? slot.home : slot.desk;
        const p = slot.object.position;
        p.set(ease(p.x, target[0], dt, still), ease(p.y, target[1], dt, still), ease(p.z, target[2], dt, still, 4));
        if (slot.turn) slot.object.quaternion.slerpQuaternions(level, slot.turn, (p.z - slot.home[2]) / (slot.desk[2] - slot.home[2]));
        if (Math.abs(p.z - target[2]) > 0.001) moving = true;
      }
      cables.forEach((c) => { c.visible = c.userData.needs.every((id) => fitted.includes(id)); });
      const on = Boolean(frame.power);
      light.material = on ? mats.glow : mats.dark;
      lamp.material = frame.screen?.length ? mats.glow : mats.dark;
      setHot(Boolean(frame.hot));
      screen.set(frame.screen?.length ? frame.screen : '', { bg: frame.screen?.length ? '#0B1F4A' : '#0B0C0E' });
      if (on && !still) {
        spin += dt * 9;
        front.rotor.rotation.z = spin * 0.6;
        rear.rotor.rotation.z = spin * 0.8;
        psuRotor.rotation.z = spin * 0.7;
        if (fitted.includes('cooler')) rotor.rotation.z = spin;
        if (fitted.includes('gpu')) rotors.forEach((r) => { r.rotation.z = -spin; });
        moving = true;
      }
      return moving;
    }
  };
}
