import * as THREE from 'three';
import { ease, INK, SAFFRON } from './kit.js';

// Open tower case seen from the side, with a monitor. Removed parts slide out onto the desk.
export default function buildPc(kit) {
  const { box, cylinder, part, sign, mats, at } = kit;
  const root = new THREE.Group();
  root.position.set(-1.2, 0.75, 0);

  const shell = new THREE.Group();
  shell.add(
    at(box(4.2, 4.6, 0.12, mats.paperDark), 0, 0, -1),
    at(box(4.2, 0.12, 2, mats.paperDark), 0, 2.3, 0),
    at(box(4.2, 0.12, 2, mats.paperDark), 0, -2.3, 0),
    at(box(0.12, 4.6, 2, mats.paperDark), 2.1, 0, 0),
    at(box(0.12, 4.6, 2, mats.paperDark), -2.1, 0, 0)
  );
  root.add(shell);
  const light = at(new THREE.Mesh(kit.track(new THREE.SphereGeometry(0.09, 16, 12)), mats.dark), 2.18, 1.9, 0.7);
  root.add(light);

  const motherboard = part('motherboard', box(2.9, 2.9, 0.1, mats.cobalt));
  motherboard.position.set(-0.45, 0.65, -0.86);
  const chip = at(box(0.32, 0.32, 0.1, mats.dark), 1.15, -0.45, 0.1);
  const socket = at(box(0.72, 0.72, 0.06, mats.paper), -0.45, 0.65, 0.07);
  motherboard.add(chip, socket);
  for (let i = 0; i < 2; i += 1) motherboard.add(at(box(0.09, 1.3, 0.08, mats.dark), 0.4 + i * 0.28, 0.65, 0.08));
  motherboard.add(at(box(1.9, 0.09, 0.08, mats.dark), -0.2, -0.62, 0.08));

  const psu = part('psu', box(1.5, 0.95, 1.4, mats.steel));
  const psuFan = at(cylinder(0.34, 0.04, mats.dark), 0, 0, 0.72);
  psuFan.rotation.x = Math.PI / 2;
  psu.add(psuFan);

  const cpu = part('cpu', box(0.58, 0.58, 0.1, mats.steel));
  const cpuSign = sign(0.42, 0.24, { bg: null });
  cpuSign.set('CPU');
  cpu.add(at(cpuSign.mesh, 0, 0, 0.056));

  const cooler = part('cooler', box(0.95, 0.95, 0.42, mats.paper));
  const rotor = new THREE.Group();
  for (let i = 0; i < 5; i += 1) {
    const blade = box(0.16, 0.4, 0.05, mats.cobaltLight, { hull: false });
    blade.position.y = 0.2;
    const holder = new THREE.Group();
    holder.rotation.z = (i / 5) * Math.PI * 2;
    holder.add(blade);
    rotor.add(holder);
  }
  const hub = cylinder(0.1, 0.08, mats.dark, { hull: false });
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);
  rotor.position.z = 0.25;
  cooler.add(rotor);

  const ram = part('ram');
  for (let i = 0; i < 2; i += 1) ram.add(at(box(0.08, 1.25, 0.42, mats.saffron), i * 0.28, 0, 0));

  const gpu = part('gpu', box(2.1, 0.32, 0.85, mats.dark));
  const gpuFan = at(cylinder(0.12, 0.05, mats.saffron), 0.55, 0, 0.43);
  gpuFan.rotation.x = Math.PI / 2;
  const gpuFan2 = gpuFan.clone();
  gpuFan2.position.x = -0.35;
  gpu.add(gpuFan, gpuFan2);

  const ssd = part('ssd', box(0.72, 1, 0.14, mats.paper));
  const ssdSign = sign(0.52, 0.3, { bg: null });
  ssdSign.set('SSD');
  ssd.add(at(ssdSign.mesh, 0, 0, 0.075));

  const monitor = part('monitor');
  monitor.position.set(4.35, 0.3, 0);
  monitor.add(at(box(3, 2.1, 0.18, mats.dark), 0, 0, 0), at(box(0.3, 1.6, 0.16, mats.paperDark), 0, -1.7, -0.1), at(box(1.4, 0.12, 0.9, mats.paperDark), 0, -2.36, 0));
  const screen = sign(2.72, 1.82, { bg: INK, fg: SAFFRON, font: 'ui-monospace, Consolas, monospace' });
  screen.set('');
  monitor.add(at(screen.mesh, 0, 0, 0.1));

  root.add(motherboard, psu, cpu, cooler, ram, gpu, ssd, monitor);

  // home: fitted. desk: removed, lying in front of the case.
  const slots = {
    psu: { object: psu, home: [-1.2, -1.72, -0.15], desk: [-1.6, -1.85, 3.3] },
    cpu: { object: cpu, home: [-0.9, 1.3, -0.74], desk: [-0.2, -2.05, 3.6] },
    cooler: { object: cooler, home: [-0.9, 1.3, -0.44], desk: [0.85, -1.87, 3.5] },
    ram: { object: ram, home: [-0.05, 1.3, -0.56], desk: [1.75, -1.72, 3.5] },
    gpu: { object: gpu, home: [-0.65, 0.03, -0.32], desk: [3.5, -2.19, 3.5] },
    ssd: { object: ssd, home: [1.55, -1.5, -0.6], desk: [5.2, -1.85, 3.4] }
  };
  Object.values(slots).forEach((s) => s.object.position.set(...s.home));

  let spin = 0;
  return {
    root,
    parts: { motherboard, psu, cpu, cooler, ram, gpu, ssd, monitor },
    fit: { w: 9.6, h: 7 },
    floor: -1.68,
    view: { yaw: -0.1, pitch: 0.38 },
    update(frame, dt, still) {
      const fitted = frame.fitted || [];
      let moving = false;
      for (const [id, slot] of Object.entries(slots)) {
        const target = fitted.includes(id) ? slot.home : slot.desk;
        const p = slot.object.position;
        p.set(ease(p.x, target[0], dt, still), ease(p.y, target[1], dt, still), ease(p.z, target[2], dt, still, 4));
        if (Math.abs(p.z - target[2]) > 0.001) moving = true;
      }
      const on = Boolean(frame.power);
      light.material = on ? mats.glow : mats.dark;
      cpu.children[0].material = frame.hot ? mats.red : mats.steel;
      screen.set(frame.screen?.length ? frame.screen : '', { bg: frame.screen?.length ? '#0B1F4A' : INK });
      if (on && !still && fitted.includes('cooler')) {
        spin += dt * 9;
        rotor.rotation.z = spin;
        moving = true;
      }
      return moving;
    }
  };
}
