import * as THREE from 'three';
import { KEYS } from '../models/keyboard.js';
import { ease, INK, PAPER, SAFFRON } from './kit.js';

const GAP = 1.2;
const X0 = -4.1;
const Z0 = -1.6;

// Sixteen keys over their wire grid, a controller chip and the computer the cable leads to.
export default function buildKeyboard(kit) {
  const { box, part, sign, floorSign, mats, at } = kit;
  const root = new THREE.Group();
  root.add(at(box(7.6, 0.24, 5.6, mats.paperDark), -1.55, -0.3, 0.2));

  const columns = part('columns');
  const rows = part('rows');
  const wire = (w, d) => box(w, 0.07, d, mats.dark, { hull: false });
  const columnWires = [0, 1, 2, 3].map((c) => at(wire(0.13, 5), X0 + c * GAP + 0.6, -0.1, 0.1));
  const rowWires = [0, 1, 2, 3].map((r) => at(wire(5.6, 0.13), X0 + 2.15, -0.03, Z0 + r * GAP + 0.6));
  columns.add(...columnWires);
  rows.add(...rowWires);

  const keys = part('keys');
  const caps = KEYS.map((key) => {
    const group = new THREE.Group();
    group.position.set(X0 + key.col * GAP, 0.25, Z0 + key.row * GAP);
    group.userData.key = key.id;
    group.add(box(0.9, 0.5, 0.9, key.modifier ? mats.saffron : mats.paper));
    const face = floorSign(0.76, 0.6, { bg: null });
    face.set(key.label);
    group.add(at(face.mesh, 0, 0.255, 0));
    keys.add(group);
    return { id: key.id, group };
  });

  const controller = part('controller', box(1, 0.3, 1.5, mats.cobalt));
  controller.position.set(1.45, 0, 0.6);
  const chipSign = floorSign(0.9, 0.7, { bg: null, fg: PAPER });
  chipSign.set(['KEY', 'CHIP']);
  controller.add(at(chipSign.mesh, 0, 0.155, 0));

  const curve = new THREE.CatmullRomCurve3([[1.95, 0, 0.6], [2.7, -0.15, 0.9], [3.3, -0.25, 0], [4.1, -0.2, -0.9]].map((p) => new THREE.Vector3(...p)));
  const cable = part('cable', kit.solid(new THREE.TubeGeometry(curve, 40, 0.09, 10), mats.dark));
  const pulse = new THREE.Mesh(kit.track(new THREE.SphereGeometry(0.2, 16, 12)), mats.glow);
  pulse.visible = false;

  const screen = part('screen', at(box(3, 2.2, 0.2, mats.dark), 0, 1.3, 0), at(box(0.9, 0.5, 0.7, mats.paperDark), 0, 0, 0));
  screen.position.set(4.3, 0, -1.4);
  const display = sign(2.7, 1.9, { bg: INK, fg: SAFFRON, font: 'ui-monospace, Consolas, monospace' });
  screen.add(at(display.mesh, 0, 1.3, 0.11));
  root.add(columns, rows, keys, controller, cable, pulse, screen);

  let sent = 1;
  let last = null;
  return {
    root,
    parts: { keys, columns, rows, controller, cable, screen },
    fit: { w: 11.6, h: 6.6 },
    floor: -0.43,
    view: { yaw: 0.08, pitch: 0.82 },
    update(frame, dt, still) {
      let moving = false;
      for (const cap of caps) {
        const y = frame.down?.includes(cap.id) ? 0.02 : 0.25;
        cap.group.position.y = ease(cap.group.position.y, y, dt, still, 14);
        if (Math.abs(cap.group.position.y - y) > 0.001) moving = true;
      }
      columnWires.forEach((w, i) => { w.material = frame.column === i ? mats.glow : mats.dark; });
      rowWires.forEach((w, i) => { w.material = frame.rows?.includes(i) ? mats.glow : mats.dark; });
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
