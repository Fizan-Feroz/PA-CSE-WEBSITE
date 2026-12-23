import * as THREE from 'three';
import { KEYS } from '../models/keyboard.js';
import { ease, PAPER, SAFFRON } from './kit.js';

const GAP = 1.2;
const X0 = -4.1;
const Z0 = -1.6;
const TOP = -0.2; // top of the circuit board
const UP = 0.4;
const DOWN = 0.2;
const COPPER = '#C98350';
const STEEL = '#C2C5C8';
const BLACK = '#1E1F22';

// Key cap: wide at the bottom, narrow at the top, with a shallow dip for the finger.
function capGeometry(kit, size) {
  const cap = kit.box(size, 0.4, size, kit.mats.paper, { radius: 0.07 });
  const at = cap.geometry.attributes.position;
  for (let i = 0; i < at.count; i += 1) {
    const t = at.getY(i) / 0.4 + 0.5;
    const squeeze = 1 - 0.2 * t;
    const x = at.getX(i) * squeeze;
    const z = at.getZ(i) * squeeze - 0.03 * t;
    const dip = t > 0.9 ? 0.035 * Math.max(0, 1 - (x * x) / (size * size * 0.16)) : 0;
    at.setXYZ(i, x, at.getY(i) - dip, z);
  }
  return cap.geometry;
}

// Coil spring, drawn at height 1 so it can be squashed by scaling.
function spring(radius, turns) {
  return Array.from({ length: turns * 12 + 1 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return [Math.cos(a) * radius, i / (turns * 12), Math.sin(a) * radius];
  });
}

function buildTray(kit) {
  const { box, panel, batch, at } = kit;
  const tray = new THREE.Group();
  tray.add(at(box(7.9, 0.2, 5.9, kit.plastic('#4A4D52'), { radius: 0.08 }), -1.55, -0.42, 0.2));
  tray.add(at(box(7.45, 0.1, 5.45, kit.mats.cobalt, { radius: 0.02, hull: false }), -1.55, -0.255, 0.2));
  const art = panel(7.4, 5.4, { px: 130, lit: true });
  art.paint((ctx, w, h) => kit.paintBoard(ctx, w, h, { base: '#123A2C', copper: '#1F5A45', tracks: 40, seed: 11 }));
  art.mesh.rotation.x = -Math.PI / 2;
  tray.add(at(art.mesh, -1.55, -0.203, 0.2));
  const b = batch();
  // Raised edge of the case.
  for (const z of [-2.68, 3.08]) b.round([7.9, 0.34, 0.14], [-1.55, -0.24, z], '#5A5D61', { radius: 0.05 });
  for (const x of [-5.43, 2.33]) b.round([0.14, 0.34, 5.9], [x, -0.24, 0.2], '#5A5D61', { radius: 0.05 });
  for (const x of [-5.15, 2.05]) for (const z of [-2.4, 2.8]) b.screw([x, TOP + 0.02, z], 0.08);
  for (const x of [-4.8, 1.7]) for (const z of [-2.3, 2.7]) b.cyl(0.25, 0.08, [x, -0.55, z], BLACK);
  tray.add(b.mesh());
  return kit.ignoreTaps(tray);
}

// One switch, enlarged and cut open, that moves with the keys.
function buildCutaway(kit) {
  const { box, part, batch, floorSign, at, mats } = kit;
  const group = part('switch', at(box(1.7, 0.14, 1.5, mats.dark, { radius: 0.03 }), 0, 0.07, 0));
  const b = batch();
  b.box([1.6, 0.85, 0.07], [0, 0.55, -0.68], '#3A3D42');
  for (const x of [-0.77, 0.77]) b.box([0.07, 0.85, 1.0], [x, 0.55, -0.2], '#3A3D42');
  b.box([0.5, 0.05, 0.1], [-0.55, 0.98, -0.62], '#4A4D52');
  b.box([0.5, 0.05, 0.1], [0.55, 0.98, -0.62], '#4A4D52');
  b.cyl(0.13, 0.3, [0, 0.28, 0], '#4A4D52');
  // Fixed contact and the two pins that go down to the circuit board.
  b.box([0.05, 0.62, 0.26], [0.62, 0.42, 0.1], COPPER, { metal: true });
  b.cyl(0.05, 0.06, [0.575, 0.66, 0.1], '#D9AE52', { axis: 'x', metal: true });
  for (const x of [-0.42, 0.52]) b.box([0.07, 0.22, 0.12], [x, -0.06, 0.1], COPPER, { metal: true });
  group.add(b.mesh());

  const leafBatch = batch();
  leafBatch.box([0.03, 0.6, 0.24], [0, 0.3, 0], '#E0A06C', { metal: true });
  leafBatch.cyl(0.045, 0.06, [0.035, 0.52, 0], '#D9AE52', { axis: 'x', metal: true });
  const leaf = leafBatch.mesh();
  leaf.position.set(0.44, 0.14, 0.1);
  group.add(leaf);

  const plunger = new THREE.Group();
  const stem = batch();
  stem.round([0.62, 0.3, 0.62], [0, 0.78, 0], SAFFRON, { radius: 0.04 });
  stem.box([0.1, 0.42, 0.3], [0, 1.1, 0], SAFFRON);
  stem.box([0.3, 0.42, 0.1], [0, 1.1, 0], SAFFRON);
  stem.box([0.12, 0.24, 0.2], [0.34, 0.72, 0.1], SAFFRON, { rotate: [0, 0, 0.35] });
  plunger.add(stem.mesh(), at(new THREE.Mesh(capGeometry(kit, 1.1), mats.paper), 0, 1.5, 0));
  plunger.children[1].castShadow = true;
  const letter = floorSign(0.7, 0.6, { bg: null });
  letter.set('KEY');
  plunger.add(at(letter.mesh, 0, 1.705, -0.03));
  group.add(plunger);

  const coil = batch();
  coil.tube(spring(0.2, 5), 0.022, STEEL, { steps: 150, sides: 6, metal: true });
  const coilMesh = coil.mesh();
  coilMesh.position.y = 0.15;
  group.add(coilMesh);
  const lamp = at(kit.cylinder(0.07, 0.05, mats.dark, { hull: false }), 0.65, 0.17, 0.62);
  group.add(lamp);
  const name = kit.sign(1.5, 0.2, { bg: PAPER });
  name.set('SWITCH, CUT OPEN');
  name.mesh.rotation.x = -0.9;
  group.add(at(name.mesh, 0, 0.0, 0.92));

  let press = 0;
  return {
    group,
    // Returns true while the plunger is still travelling.
    move(down, dt, still) {
      press = ease(press, down ? 1 : 0, dt, still, 14);
      plunger.position.y = -0.24 * press;
      coilMesh.scale.y = 0.52 - 0.24 * press;
      // The stem holds the leaf back until the key goes down.
      leaf.rotation.z = 0.14 * (1 - press) - 0.02 * press;
      lamp.material = press > 0.9 ? mats.glow : mats.dark;
      return Math.abs(press - (down ? 1 : 0)) > 0.001;
    }
  };
}

// Sixteen keys over their wire grid, a controller chip and the computer the cable leads to.
export default function buildKeyboard(kit) {
  const { box, part, sign, floorSign, batch, mats, at } = kit;
  const root = new THREE.Group();
  root.position.z = -0.25;
  root.add(buildTray(kit));

  const columns = part('columns');
  const rows = part('rows');
  const wire = (w, d) => box(w, 0.045, d, mats.copper, { radius: 0.01 });
  const columnWires = [0, 1, 2, 3].map((c) => at(wire(0.12, 5), X0 + c * GAP + 0.6, TOP + 0.03, 0.1));
  const rowWires = [0, 1, 2, 3].map((r) => at(wire(5.55, 0.12), X0 + 2.15, TOP + 0.09, Z0 + r * GAP + 0.6));
  columns.add(...columnWires);
  rows.add(...rowWires);

  // Fixed parts of all sixteen switches in one mesh, with a diode beside each.
  const fixed = batch();
  for (const key of KEYS) {
    const x = X0 + key.col * GAP;
    const z = Z0 + key.row * GAP;
    fixed.round([0.66, 0.26, 0.66], [x, TOP + 0.13, z], '#2E3034', { radius: 0.04 });
    fixed.box([0.56, 0.05, 0.56], [x, TOP + 0.28, z], '#4A4D52');
    fixed.box([0.24, 0.02, 0.05], [x + 0.44, TOP + 0.02, z - 0.1], COPPER, { metal: true });
    fixed.box([0.05, 0.02, 0.24], [x + 0.2, TOP + 0.02, z + 0.44], COPPER, { metal: true });
    fixed.cyl(0.045, 0.16, [x - 0.2, TOP + 0.06, z + 0.46], '#C8662E', { axis: 'x', segments: 12 });
    fixed.cyl(0.047, 0.03, [x - 0.25, TOP + 0.06, z + 0.46], BLACK, { axis: 'x', segments: 12 });
  }
  const keys = part('keys', fixed.mesh());
  const shape = capGeometry(kit, 0.98);
  const caps = KEYS.map((key) => {
    const group = new THREE.Group();
    group.position.set(X0 + key.col * GAP, UP, Z0 + key.row * GAP);
    group.userData.key = key.id;
    group.add(kit.solid(shape, key.modifier ? mats.saffron : mats.paper));
    const face = floorSign(0.66, 0.5, { bg: null });
    face.set(key.label);
    group.add(at(face.mesh, 0, 0.204, -0.03));
    keys.add(group);
    return { id: key.id, group };
  });

  const controller = part('controller', at(box(0.95, 0.14, 0.95, mats.dark, { radius: 0.02 }), 0, 0.09, 0));
  controller.position.set(1.6, TOP, 0.6);
  const cb = batch();
  for (let i = 0; i < 11; i += 1) {
    const t = -0.4 + i * 0.08;
    for (const side of [-1, 1]) {
      cb.box([0.035, 0.03, 0.12], [t, 0.03, side * 0.52], STEEL, { metal: true });
      cb.box([0.12, 0.03, 0.035], [side * 0.52, 0.03, t], STEEL, { metal: true });
    }
  }
  cb.round([0.42, 0.14, 0.2], [0, 0.07, 1.05], STEEL, { metal: true, radius: 0.06 });
  for (const x of [-0.35, 0.35]) cb.box([0.1, 0.06, 0.14], [x, 0.03, 1.05], '#B9A182');
  for (let i = 0; i < 5; i += 1) cb.box([0.06, 0.05, 0.1], [-0.3 + i * 0.15, 0.03, -0.85], i % 2 ? '#B9A182' : BLACK);
  controller.add(cb.mesh());
  const chipSign = floorSign(0.8, 0.6, { bg: null, fg: PAPER });
  chipSign.set(['KEY', 'CHIP']);
  controller.add(at(chipSign.mesh, 0, 0.164, 0));

  // Cable ends in a USB plug that sits in the computer's socket.
  const curve = new THREE.CatmullRomCurve3([[2.25, -0.12, 0.6], [2.75, -0.25, 0.75], [3.15, -0.38, 0.1], [3.2, -0.38, -0.8], [3.7, -0.3, -1.3]].map((p) => new THREE.Vector3(...p)));
  const cable = part('cable', kit.solid(new THREE.TubeGeometry(curve, 50, 0.08, 12), mats.rubber));
  const ub = batch();
  ub.cyl(0.13, 0.3, [2.42, -0.15, 0.65], BLACK, { axis: 'x' });
  ub.round([0.5, 0.2, 0.34], [3.85, -0.28, -1.36], BLACK, { radius: 0.04 });
  ub.box([0.34, 0.13, 0.26], [4.22, -0.28, -1.36], STEEL, { metal: true });
  ub.box([0.3, 0.03, 0.2], [4.24, -0.3, -1.36], '#2A4FA0');
  cable.add(ub.mesh());
  const pulse = new THREE.Mesh(kit.track(new THREE.SphereGeometry(0.17, 20, 14)), mats.glow);
  pulse.visible = false;

  const screen = part('screen', at(box(3, 2.05, 0.12, mats.dark, { radius: 0.04 }), 0, 1.6, 0));
  const sb = batch();
  sb.round([2.2, 1.4, 0.16], [0, 1.6, -0.12], '#232426', { radius: 0.05 });
  sb.box([0.3, 1.2, 0.09], [0, 0.4, -0.2], '#6B6F75', { metal: true });
  sb.round([1.7, 0.22, 1.1], [0, -0.25, -0.05], '#4A4D52', { radius: 0.05 });
  for (let i = 0; i < 3; i += 1) sb.box([0.22, 0.07, 0.02], [-0.45 + i * 0.4, -0.24, 0.505], BLACK);
  sb.cyl(0.025, 0.02, [1.4, 0.64, 0.065], SAFFRON, { axis: 'z', segments: 12 });
  screen.add(sb.mesh());
  screen.position.set(4.6, 0, -1.6);
  const display = sign(2.8, 1.8, { bg: '#0B1F4A', fg: SAFFRON, font: 'ui-monospace, Consolas, monospace' });
  screen.add(at(display.mesh, 0, 1.62, 0.062));

  const cutaway = buildCutaway(kit);
  cutaway.group.position.set(4.35, -0.45, 1.75);
  root.add(columns, rows, keys, controller, cable, pulse, screen, cutaway.group);

  let sent = 1;
  let last = null;
  return {
    root,
    parts: { keys, switch: cutaway.group, columns, rows, controller, cable, screen },
    fit: { w: 12, h: 7.2 },
    floor: -0.6,
    view: { yaw: 0.06, pitch: 0.82 },
    closeUp: { switch: { yaw: 0.25, pitch: 0.28 }, screen: { pitch: 0.3 } },
    update(frame, dt, still) {
      let moving = cutaway.move(Boolean(frame.down?.length), dt, still);
      for (const cap of caps) {
        const y = frame.down?.includes(cap.id) ? DOWN : UP;
        cap.group.position.y = ease(cap.group.position.y, y, dt, still, 14);
        if (Math.abs(cap.group.position.y - y) > 0.001) moving = true;
      }
      columnWires.forEach((w, i) => { w.material = frame.column === i ? mats.glow : mats.copper; });
      rowWires.forEach((w, i) => { w.material = frame.rows?.includes(i) ? mats.glow : mats.copper; });
      const lines = `${frame.screenText || ''}_`.split('\n').slice(-3);
      while (lines.length < 3) lines.push('');
      display.set(lines);

      if (frame !== last) {
        last = frame;
        sent = 0;
      }
      pulse.visible = Boolean(frame.active?.includes('cable'));
      if (pulse.visible) {
        sent = still ? 0.5 : Math.min(1, sent + dt * 1.2);
        pulse.position.copy(curve.getPoint(sent));
        moving = moving || sent < 1;
      }
      return moving && !still;
    }
  };
}
