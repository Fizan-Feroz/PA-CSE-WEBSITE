import * as THREE from 'three';
import { COBALT, INK, PAPER, SAFFRON } from './kit.js';

// CPU chip on the left, a memory board of 16 cells on the right, two buses between them.
export default function buildCpu(kit) {
  const { box, part, floorSign, mats, at } = kit;
  const root = new THREE.Group();
  const parts = {};
  const values = {};

  root.add(at(box(5.2, 0.24, 5.4, mats.paperDark), -2.5, -0.14, 0));
  const spots = [
    ['pc', 'PC', -3.9, -1.95], ['mar', 'MAR', -1.15, -1.95],
    ['cu', 'CONTROL', -3.9, -0.62], ['ir', 'IR', -1.15, -0.62],
    ['alu', 'ALU', -3.9, 0.7], ['mdr', 'MDR', -1.15, 0.7],
    ['acc', 'ACC', -2.52, 2]
  ];
  for (const [id, label, x, z] of spots) {
    const group = part(id, at(box(2.2, 0.5, 1.02, id === 'alu' || id === 'cu' ? mats.cobalt : mats.paper), 0, 0.25, 0));
    group.position.set(x, 0, z);
    const name = floorSign(2, id === 'alu' || id === 'cu' ? 0.6 : 0.34, { bg: null, fg: id === 'alu' || id === 'cu' ? PAPER : COBALT });
    name.set(label);
    group.add(at(name.mesh, 0, 0.51, id === 'alu' || id === 'cu' ? 0 : -0.27));
    if (id !== 'alu' && id !== 'cu') {
      values[id] = floorSign(2, 0.5, { bg: null, font: 'ui-monospace, Consolas, monospace' });
      group.add(at(values[id].mesh, 0, 0.51, 0.2));
    }
    root.add(group);
    parts[id] = group;
  }

  const ram = part('ram', at(box(3.5, 0.24, 5.4, mats.cobalt), 0, -0.14, 0));
  ram.position.x = 3.45;
  const cells = Array.from({ length: 16 }, (_, i) => {
    const cell = floorSign(1.58, 0.56, { font: 'ui-monospace, Consolas, monospace' });
    cell.mesh.position.set(i < 8 ? -0.84 : 0.84, 0.02, -2.2 + (i % 8) * 0.63);
    ram.add(cell.mesh);
    return cell;
  });
  root.add(ram);
  parts.ram = ram;

  const lanes = { abus: -1.95, dbus: 0.7 };
  for (const [id, z] of Object.entries(lanes)) {
    const bar = part(id, box(1.72, 0.12, 0.42, id === 'abus' ? mats.cobaltLight : mats.saffron));
    bar.position.set(0.85, 0.02, z);
    const name = floorSign(1.5, 0.3, { bg: null, fg: id === 'abus' ? PAPER : INK });
    name.set(id === 'abus' ? 'ADDRESS' : 'DATA');
    bar.add(at(name.mesh, 0, 0.065, 0));
    root.add(bar);
    parts[id] = bar;
  }

  const packet = new THREE.Group();
  packet.add(box(1.1, 0.3, 0.5, mats.saffron));
  const packetSign = floorSign(1, 0.4, { bg: null, font: 'ui-monospace, Consolas, monospace' });
  packet.add(at(packetSign.mesh, 0, 0.155, 0));
  packet.visible = false;
  root.add(packet);

  let lastFrame = null;
  let progress = 1;
  return {
    root,
    parts,
    labelled: true,
    fit: { w: 10.4, h: 6 },
    floor: -0.27,
    view: { yaw: 0, pitch: 1.02 },
    update(frame, dt, still) {
      const regs = frame.regs || {};
      for (const id of Object.keys(values)) values[id].set(regs[id] ?? '-');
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
      packet.position.set(0.45 + t * 0.9, 0.75, lanes[frame.flow.bus]);
      return progress < 1 && !still;
    }
  };
}
