import * as THREE from 'three';
import { ease, INK } from './kit.js';

const DRUM_R = 1;
const PAPER_COLOR = '#FBF9F4';
const SMUDGE = 'rgba(17,17,17,0.18)';
const STEEL = '#C2C5C8';
const TONER = '#17181A';

// The inside of the printer from the side. The paper runs left to right under the drum.
export default function buildPrinter(kit) {
  const { box, cylinder, part, panel, batch, mats, at, track, solid } = kit;
  const root = new THREE.Group();
  root.position.y = -0.1;

  // Turning parts: `speed` is radians for each unit the drum surface moves.
  const turning = [];
  // Roller lying along z, with a steel shaft and a gear at the near end so turning can be seen.
  function roller(r, material, { width = 2.4, direction = 1, gear = true } = {}) {
    const group = new THREE.Group();
    const tube = cylinder(r, width, material);
    tube.rotation.x = Math.PI / 2;
    group.add(tube);
    const b = batch();
    b.cyl(r * 0.32, width + 0.4, [0, 0, 0], STEEL, { axis: 'z', metal: true });
    if (gear) {
      const teeth = Math.max(8, Math.round(r * 36));
      b.cyl(r * 0.78, 0.08, [0, 0, width / 2 + 0.08], '#EDE7DA', { axis: 'z', segments: 28 });
      for (let i = 0; i < teeth; i += 1) {
        const a = (i / teeth) * Math.PI * 2;
        b.box([r * 0.16, r * 0.12, 0.08], [Math.cos(a) * r * 0.83, Math.sin(a) * r * 0.83, width / 2 + 0.08], '#EDE7DA', { rotate: [0, 0, a] });
      }
      b.cyl(r * 0.12, 0.02, [r * 0.5, 0, width / 2 + 0.125], '#B3261E', { axis: 'z', segments: 12 });
    }
    group.add(b.mesh());
    turning.push({ group, speed: direction / r });
    return group;
  }

  // Casing: back wall with ribs, floor, and the bearing plate the shafts sit in.
  const casing = new THREE.Group();
  const skin = kit.surface('#BFB6A9', 0.65, 0);
  casing.add(at(box(9.6, 5.3, 0.1, skin), 0.4, 0.45, -1.72), at(box(9.6, 0.16, 3.6, skin), 0.4, -2.2, 0));
  const c = batch();
  for (let i = 0; i < 9; i += 1) c.box([0.06, 4.9, 0.08], [-3.9 + i * 1.08, 0.45, -1.64], '#A79E91');
  for (const y of [-0.7, 1.6]) c.box([9.3, 0.06, 0.08], [0.4, y, -1.64], '#A79E91');
  for (const x of [-4.2, 5]) for (const y of [-1.9, 2.8]) c.screw([x, y, -1.655], 0.08, 'z');
  for (let i = 0; i < 12; i += 1) c.box([0.5, 0.05, 0.02], [4.3, 1.9 + i * 0.09, -1.66], '#3A3B3D');
  // Main motor and the gear train on the back wall.
  c.cyl(0.42, 0.35, [-2.6, 1.9, -1.45], '#6B6F75', { axis: 'z', metal: true, segments: 32 });
  c.cyl(0.08, 0.6, [-2.6, 1.9, -1.35], STEEL, { axis: 'z', metal: true });
  c.cyl(0.55, 0.07, [-1.85, 1.35, -1.5], '#EDE7DA', { axis: 'z', segments: 36 });
  // Paper guides between the rollers.
  for (const [x, w] of [[-2.65, 1.0], [-1.0, 0.85], [1.55, 1.8]]) c.box([w, 0.03, 2.3], [x, -1.13, 0], '#8E9296', { metal: true });
  casing.add(c.mesh());
  root.add(kit.ignoreTaps(casing));

  // Drum: a painted sleeve shows charge, the invisible picture and toner.
  const drum = part('drum');
  const wrap = panel(6.28, 2.6, { px: 80 });
  wrap.texture.wrapS = THREE.RepeatWrapping;
  const sleeve = solid(new THREE.CylinderGeometry(DRUM_R, DRUM_R, 2.6, 72, 1, true), kit.surface('#ffffff', 0.35, 0.1, { map: wrap.texture }));
  sleeve.rotation.x = Math.PI / 2;
  const core = batch();
  core.cyl(DRUM_R - 0.015, 2.58, [0, 0, 0], '#8E9296', { axis: 'z', metal: true, segments: 64 });
  core.cyl(0.8, 0.1, [0, 0, 1.33], '#EDE7DA', { axis: 'z', segments: 48 });
  for (let i = 0; i < 40; i += 1) {
    const a = (i / 40) * Math.PI * 2;
    core.box([0.11, 0.06, 0.1], [Math.cos(a) * 0.84, Math.sin(a) * 0.84, 1.33], '#EDE7DA', { rotate: [0, 0, a] });
  }
  for (let i = 0; i < 5; i += 1) core.cyl(0.14, 0.02, [Math.cos(i * 1.2566) * 0.5, Math.sin(i * 1.2566) * 0.5, 1.385], '#A79E91', { axis: 'z' });
  core.cyl(0.14, 3.1, [0, 0, 0], STEEL, { axis: 'z', metal: true });
  const spinner = new THREE.Group();
  spinner.add(sleeve, core.mesh());
  drum.add(spinner);
  turning.push({ group: spinner, speed: 1 / DRUM_R });

  const charge = part('charge', roller(0.34, mats.rubber, { direction: -1 }));
  charge.position.set(-0.95, 0.946, 0);

  // Laser unit: laser, spinning mirror, long lens and a folding mirror that sends the beam down.
  const laser = part('laser', at(box(2.5, 0.1, 2.5, mats.dark), 0.3, -0.42, 0));
  const lb = batch();
  lb.box([2.5, 0.5, 0.06], [0.3, -0.15, -1.22], '#3A3D42');
  for (const x of [-0.93, 1.53]) lb.box([0.06, 0.34, 2.44], [x, -0.23, 0], '#3A3D42');
  lb.box([0.4, 0.26, 0.05], [0.95, -0.22, 0.98], '#2F6B4A');
  lb.cyl(0.09, 0.3, [0.95, -0.2, 0.8], '#D9AE52', { axis: 'z', metal: true });
  lb.ring(0.1, 0.02, [0.95, -0.2, 0.6], STEEL, { metal: true });
  lb.box([0.12, 0.26, 1.5], [0.32, -0.22, 0], '#A9CBE8');
  lb.box([0.05, 0.42, 2.2], [-0.25, -0.16, 0], '#E4EAF0', { metal: true, rotate: [0, 0, 0.75] });
  for (const z of [-1.05, 1.05]) lb.box([0.3, 0.3, 0.06], [-0.2, -0.2, z], '#4A4D52');
  for (const x of [-0.75, 1.35]) for (const z of [-1.05, 1.05]) lb.screw([x, -0.35, z], 0.06);
  laser.add(lb.mesh());
  laser.position.set(0.25, 2.3, 0);

  const mirror = part('mirror');
  const prism = solid(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 6), kit.metal('#E4EAF0', { roughness: 0.08, metalness: 1, flatShading: true }));
  const mb = batch();
  mb.cyl(0.1, 0.05, [0, 0.1, 0], '#5A5D61', { metal: true });
  mb.cyl(0.05, 0.02, [0.18, 0.09, 0], '#B3261E');
  const polygon = new THREE.Group();
  polygon.add(prism, mb.mesh());
  const motor = batch();
  motor.cyl(0.24, 0.12, [0, -0.2, 0], '#5A5D61', { metal: true, segments: 28 });
  mirror.add(polygon, motor.mesh());
  mirror.position.set(1.2, 2.12, 0);

  // Light: from the laser to the mirror, across to the folding mirror, then down to the drum.
  const glass = track(new THREE.MeshBasicMaterial({ color: 0xe5352b, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  const sheet = (points) => {
    const geometry = track(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p))));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return new THREE.Mesh(geometry, glass);
  };
  const beam = new THREE.Group();
  const [fold, high, low] = [0, 2.1, DRUM_R];
  beam.add(
    sheet([[1.0, high, -0.03], [1.0, high, 0.03], [fold, high, 1], [fold, high, -1]]),
    sheet([[fold, high, -1], [fold, high, 1], [fold, low, 1], [fold, low, -1]]),
    at(box(0.025, 0.025, 0.75, mats.red, { hull: false, shadow: false }), 1.2, high, 0.6)
  );
  const ray = box(0.035, high - low, 0.035, mats.red, { hull: false, shadow: false });
  ray.position.set(fold, (high + low) / 2, 0);
  const across = new THREE.Mesh(track(new THREE.BoxGeometry(1, 0.03, 0.03)), mats.red);
  const dot = new THREE.Mesh(track(new THREE.SphereGeometry(0.07, 14, 10)), mats.glow);
  beam.add(ray, across, dot);
  beam.visible = false;
  kit.ignoreTaps(beam);

  // Toner cartridge, open at the near end to show the powder, stirrer and blade.
  const toner = part('toner');
  const wall = [[0.28, 0.42], [0.42, 1.12], [1.6, 1.12], [1.6, -0.12], [1.2, -0.52], [0.3, -0.52], [0.22, -0.36]];
  const inner = [[0.36, 0.42], [0.49, 1.05], [1.53, 1.05], [1.53, -0.08], [1.16, -0.45], [0.34, -0.45]];
  const vector = ([x, y]) => new THREE.Vector2(x, y);
  const hopper = new THREE.Shape(wall.map(vector));
  hopper.holes.push(new THREE.Path(inner.map(vector)));
  toner.add(at(solid(new THREE.ExtrudeGeometry(hopper, { depth: 2.4, bevelEnabled: false }), mats.saffron), 0, 0, -1.2));
  const tb = batch();
  tb.plate(wall, 0.05, [0, 0, -1.25], '#D9A800');
  tb.box([0.05, 0.42, 2.3], [0.24, 0.52, 0], STEEL, { metal: true, rotate: [0, 0, 0.5] });
  tb.box([0.5, 0.05, 1.4], [1.0, 1.15, 0], '#D9A800');
  toner.add(tb.mesh());
  const pb = batch();
  pb.plate([[0.36, 0.2], [0.8, 0.34], [1.2, 0.28], [1.53, 0.4], [1.53, -0.08], [1.16, -0.45], [0.34, -0.45]], 2.1, [0, 0, -1.18], TONER);
  const powder = pb.mesh();
  toner.add(powder);
  const sb = batch();
  sb.cyl(0.05, 2.5, [0, 0, 0], STEEL, { axis: 'z', metal: true });
  for (const a of [0, Math.PI]) sb.box([0.5, 0.03, 2.1], [Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.05], '#EDE7DA', { rotate: [0, 0, a] });
  const stirrer = sb.mesh();
  stirrer.position.set(1.0, 0.34, 0.05);
  toner.add(stirrer);
  turning.push({ group: stirrer, speed: 0.8 });
  toner.add(at(roller(0.36, mats.darkMetal, { direction: -1 }), 0, 0, 0));
  toner.position.set(1.34, 0.25, 0);

  const transfer = part('transfer', roller(0.36, kit.surface('#6B6F75', 0.95, 0), { direction: -1 }));
  transfer.position.set(0, -1.42, 0);

  // Fuser: a hollow hot roller with a heater lamp inside, pressed by a soft roller.
  const fuser = part('fuser');
  const hot = new THREE.Group();
  const skinTube = solid(new THREE.CylinderGeometry(0.42, 0.42, 2.4, 44, 1, true), kit.surface('#9C4A2F', 0.35, 0.4, { side: THREE.DoubleSide }));
  skinTube.rotation.x = Math.PI / 2;
  const hb = batch();
  hb.ring(0.4, 0.035, [0, 0, 1.2], STEEL, { metal: true });
  hb.cyl(0.03, 0.03, [0.4, 0, 1.22], '#F5B700', { axis: 'z' });
  hot.add(skinTube, hb.mesh());
  turning.push({ group: hot, speed: 1 / 0.42 });
  const cold = kit.flat('#8C8F93');
  const burning = kit.flat('#FFB347');
  const heater = cylinder(0.11, 2.55, burning, { hull: false });
  heater.rotation.x = Math.PI / 2;
  fuser.add(at(hot, 0, 0.45, 0), at(heater, 0, 0.45, 0), at(roller(0.42, kit.plastic('#D8742A'), { direction: -1 }), 0, -0.43, 0));
  const fb = batch();
  fb.box([0.85, 0.07, 2.4], [0.15, 0.98, 0], '#4A4D52');
  fb.box([0.07, 0.6, 2.4], [0.55, 0.73, 0], '#4A4D52');
  fb.box([0.16, 0.08, 0.3], [0, 0.92, 0.6], '#EDE7DA');
  fb.tube([[0, 0.95, 0.6], [-0.3, 1.2, 0.3], [-0.5, 1.5, -1.2]], 0.02, '#B3261E');
  fuser.add(fb.mesh());
  fuser.position.set(3.1, -1.03, 0);

  // Blade against the drum, with a bin for the toner it scrapes off.
  const cleaner = part('cleaner', at(box(0.5, 0.09, 2.4, mats.steel), -0.28, 0.02, 0));
  const wb = batch();
  wb.box([0.26, 0.035, 2.35], [0.06, -0.02, 0], '#D8742A');
  wb.plate([[-0.95, 0.1], [-0.88, 0.1], [-0.88, -0.5], [-0.2, -0.5], [-0.2, -0.57], [-0.95, -0.57]], 2.4, [0, 0, -1.2], '#3A3D42');
  wb.plate([[-0.88, -0.25], [-0.6, -0.18], [-0.2, -0.38], [-0.2, -0.5], [-0.88, -0.5]], 2.3, [0, 0, -1.18], TONER);
  for (const z of [-0.9, 0, 0.9]) wb.screw([-0.38, 0.075, z], 0.05);
  cleaner.add(wb.mesh());
  cleaner.position.set(-1.16, -0.05, 0);

  // Paper tray, pick-up roller and the pair that feeds the sheet in.
  const tray = part('tray', at(box(3.3, 0.08, 2.6, mats.dark), -2.6, -2.06, 0));
  const yb = batch();
  for (let i = 0; i < 12; i += 1) yb.box([2.7, 0.024, 2.1], [-2.6 + (i % 3) * 0.012, -1.99 + i * 0.027, (i % 2) * 0.01], i % 2 ? '#F2EEE6' : '#DDD6C9');
  yb.box([0.06, 0.55, 2.6], [-4.22, -1.82, 0], '#3A3D42');
  yb.box([0.06, 0.3, 0.8], [-1.16, -1.92, 0], '#2A4FA0');
  yb.box([3.2, 0.3, 0.05], [-2.6, -1.92, -1.28], '#3A3D42');
  yb.box([2.6, 0.03, 2.2], [-3.4, -1.09, 0], '#8E9296', { metal: true });
  tray.add(yb.mesh());
  tray.add(at(roller(0.27, mats.rubber, { width: 0.9 }), -3.0, -0.745, 0));
  tray.add(at(roller(0.17, mats.rubber, { width: 2.1, gear: false }), -1.72, -0.845, 0));

  const exit = [at(roller(0.17, mats.rubber, { width: 2.1, gear: false }), 4.6, -0.845, 0), at(roller(0.17, mats.steel, { width: 2.1, direction: -1, gear: false }), 4.6, -1.26, 0)];
  exit.forEach(kit.ignoreTaps);

  const paper = part('paper', box(2.6, 0.03, 2.1, mats.paper, { radius: 0.005 }));
  const page = panel(2.56, 2.06, { px: 160, lit: true, material: { roughness: 0.85, metalness: 0 } });
  page.mesh.rotation.x = -Math.PI / 2;
  page.mesh.position.y = 0.018;
  paper.add(page.mesh);
  paper.position.set(-3.4, -1.035, 0);
  root.add(drum, charge, laser, mirror, beam, toner, transfer, fuser, cleaner, tray, ...exit, paper);

  const text = (ctx, value, x, y, size, width) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${size}px Rajdhani, sans-serif`;
    ctx.fillText(value, x, y, width);
  };
  function paintDrum(state, print) {
    wrap.paint((ctx, w, h) => {
      ctx.fillStyle = { clean: '#7FA59A', charged: '#5F86D8', latent: '#5F86D8', toned: '#5F86D8', black: INK }[state];
      ctx.fillRect(0, 0, w, h);
      if (state === 'charged' || state === 'latent' || state === 'toned') {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (let x = 10; x < w; x += 34) for (let y = 14; y < h; y += 34) ctx.fillRect(x, y, 9, 3);
      }
      if (state === 'latent' || state === 'toned') {
        ctx.fillStyle = state === 'toned' ? INK : '#C9D6F2';
        // Mirrored, as on a real drum, so it comes out the right way round on the paper.
        ctx.save();
        ctx.translate(0, h);
        ctx.scale(1, -1);
        [0.25, 0.75].forEach((x) => text(ctx, print, w * x, h / 2, 74, w * 0.42));
        ctx.restore();
      }
    });
  }
  function paintPage(state, print) {
    page.paint((ctx, w, h) => {
      ctx.fillStyle = state === 'black' ? INK : PAPER_COLOR;
      ctx.fillRect(0, 0, w, h);
      if (state === 'blank' || state === 'black') return;
      if (state === 'smudged') {
        ctx.fillStyle = SMUDGE;
        for (let i = 1; i < 7; i += 1) text(ctx, print, w / 2 + i * 11, h / 2 + i * 4, 92, w * 0.9);
      }
      ctx.fillStyle = state === 'loose' ? '#6B6B6B' : INK;
      text(ctx, print, w / 2, h / 2, 92, w * 0.9);
    });
  }

  let painted = '';
  let sweep = 0;
  return {
    root,
    parts: { drum, charge, laser, mirror, toner, transfer, paper, tray, fuser, cleaner },
    fit: { w: 10.8, h: 6.2 },
    floor: -2.39,
    view: { yaw: -0.12, pitch: 0.36 },
    closeUp: { laser: { pitch: 0.75 }, mirror: { pitch: 0.75 }, fuser: { yaw: 0.2, pitch: 0.2 } },
    update(frame, dt, still) {
      const key = [frame.drum, frame.page, frame.print].join('|');
      if (key !== painted) {
        painted = key;
        paintDrum(frame.drum || 'clean', frame.print || '');
        paintPage(frame.page || 'blank', frame.print || '');
      }
      powder.visible = !frame.empty;
      heater.material = frame.cold ? cold : burning;
      const target = -3.4 + (frame.paper ?? 0) * 7.5;
      const before = paper.position.x;
      paper.position.x = ease(before, target, dt, still, 2.6);
      const feeding = Math.abs(paper.position.x - target) > 0.002;
      const running = Boolean(frame.active?.includes('drum')) && !still;
      // Every surface moves at one speed, so small rollers turn faster than the drum.
      const travel = running || feeding ? dt * 1.4 : 0;
      for (const t of turning) t.group.rotation.z += travel * t.speed;

      beam.visible = Boolean(frame.beam);
      if (beam.visible) {
        // The mirror turns steadily; each face sweeps the dot once across the drum.
        if (!still) sweep += dt * 0.7;
        const z = -1 + (sweep % 1) * 2;
        polygon.rotation.y = -(sweep * Math.PI) / 3;
        ray.position.z = z;
        dot.position.set(fold, low, z);
        across.position.set((1 + fold) / 2, high, z / 2);
        across.scale.x = Math.hypot(1 - fold, z);
        across.rotation.y = Math.atan2(z, 1 - fold);
      }
      return running || feeding || (beam.visible && !still);
    }
  };
}
