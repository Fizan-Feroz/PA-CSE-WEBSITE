import * as THREE from 'three';
import { SECTORS, TRACKS } from '../models/hdd.js';
import { ease } from './kit.js';

const TAU = Math.PI * 2;
const R_OUT = 2.35;
const R_IN = 0.95;
const STEP = (R_OUT - R_IN) / TRACKS;
const PIVOT = 3.55; // distance from the spindle to the arm pivot
const ARM = 3.1;
const trackRadius = (track) => R_OUT - (track + 0.5) * STEP;
const GOLD = '#D9AE52';
const STEEL = '#C2C5C8';
const COPPER = '#C98350';
const BLACK = '#1E1F22';
const FLAT = [-Math.PI / 2, 0, 0]; // lays a drawn shape down: its y points away from the viewer

function roundedOutline(path, w, h, r) {
  const x = w / 2;
  const y = h / 2;
  path.moveTo(-x + r, -y);
  path.lineTo(x - r, -y);
  path.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  path.lineTo(x, y - r);
  path.absarc(x - r, y - r, r, 0, Math.PI / 2);
  path.lineTo(-x + r, y);
  path.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  path.lineTo(-x, -y + r);
  path.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
}

// Cast metal tub the parts sit in.
function buildBase(kit) {
  const base = new THREE.Group();
  const cast = kit.mats.cast;
  const shape = new THREE.Shape();
  roundedOutline(shape, 7.9, 5.9, 0.4);
  const hole = new THREE.Path();
  roundedOutline(hole, 7.35, 5.35, 0.3);
  shape.holes.push(hole);
  const rim = kit.solid(new THREE.ExtrudeGeometry(shape, { depth: 0.72, bevelEnabled: false, curveSegments: 8 }), cast);
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(1.1, -0.65, 0);
  base.add(rim, kit.at(kit.box(7.7, 0.16, 5.7, cast, { hull: false }), 1.1, -0.57, 0));
  const b = kit.batch();
  for (const [x, z] of [[-2.55, -2.65], [1.1, -2.81], [4.75, -2.65], [-2.55, 2.65], [1.1, 2.81], [4.75, 2.65]]) {
    b.cyl(0.17, 0.05, [x, 0.07, z], '#9EA2A6', { metal: true });
    b.screw([x, 0.11, z], 0.1);
  }
  // Raised ring round the motor, ribs, and the air filter in the corner.
  b.cyl(0.95, 0.1, [0, -0.45, 0], '#8E9296', { metal: true, segments: 48 });
  for (const z of [-2.1, -1.75, -1.4]) b.box([1.1, 0.06, 0.06], [3.3, -0.47, z], '#8E9296', { metal: true });
  b.round([0.55, 0.42, 0.75], [4.3, -0.3, -2.1], '#EDE7DA', { radius: 0.06 });
  for (let i = 0; i < 6; i += 1) b.box([0.42, 0.01, 0.04], [4.3, -0.085, -2.36 + i * 0.1], '#B9B0A2');
  // Ribbon from the moving arm to the controller.
  for (let i = 0; i < 5; i += 1) b.tube([[3.75, 0.02 - i * 0.045, 0.3], [4.25, 0.02 - i * 0.045, 0.55], [4.35, 0.0 - i * 0.045, 1.1], [4.1, -0.12 - i * 0.03, 1.55], [4.0, -0.3, 1.8]], 0.024, i % 2 ? '#C9822B' : '#E0A24A', { steps: 30, sides: 5 });
  base.add(b.mesh());
  return kit.ignoreTaps(base);
}

function buildPlatter(kit) {
  const { cylinder, part, batch, at, track } = kit;
  const mirror = kit.metal('#DDE1E5', { roughness: 0.26, metalness: 0.9 });
  const platter = part('platter', at(cylinder(2.5, 0.05, mirror, { segments: 96 }), 0, 0.035, 0), at(cylinder(2.5, 0.05, mirror, { segments: 96 }), 0, -0.25, 0));
  // Real tracks are invisible. These faint lines only show where they are.
  const lineMaterial = track(new THREE.LineBasicMaterial({ color: 0x3a3f46, transparent: true, opacity: 0.55 }));
  const points = [];
  for (let t = 0; t <= TRACKS; t += 1) {
    const r = R_OUT - t * STEP;
    for (let i = 0; i < 96; i += 1) for (const j of [i, i + 1]) points.push(new THREE.Vector3(Math.cos((j / 96) * TAU) * r, 0.064, Math.sin((j / 96) * TAU) * r));
  }
  for (let s = 0; s < SECTORS; s += 1) {
    const a = (s / SECTORS) * TAU;
    for (const r of [R_IN, R_OUT]) points.push(new THREE.Vector3(Math.cos(a) * r, 0.064, Math.sin(a) * r));
  }
  platter.add(new THREE.LineSegments(track(new THREE.BufferGeometry().setFromPoints(points)), lineMaterial));

  const spindle = part('spindle', at(cylinder(0.66, 0.1, kit.mats.steel, { segments: 48 }), 0, 0.11, 0));
  const b = batch();
  b.cyl(0.42, 0.06, [0, 0.18, 0], '#8E9296', { metal: true, segments: 40 });
  b.cyl(0.7, 0.24, [0, -0.11, 0], '#8E9296', { metal: true, segments: 40 });
  b.cyl(0.2, 0.05, [0, 0.22, 0], '#5A5D61', { metal: true });
  for (let i = 0; i < 6; i += 1) b.screw([Math.cos((i / 6) * TAU) * 0.53, 0.17, Math.sin((i / 6) * TAU) * 0.53], 0.075);
  b.cyl(0.05, 0.02, [0.32, 0.215, 0], '#F5B700');
  spindle.add(b.mesh());
  platter.add(spindle);
  return { platter, spindle };
}

function buildArm(kit) {
  const { box, cylinder, part, batch, at, solid } = kit;
  const arm = part('arm');
  arm.position.set(PIVOT, 0.24, 0);
  // Tapered metal arm with a weight-saving hole.
  const shape = new THREE.Shape([[0.2, 0.33], [-0.4, 0.33], [-2.2, 0.12], [-2.2, -0.12], [-0.4, -0.33], [0.2, -0.33]].map(([x, y]) => new THREE.Vector2(x, y)));
  shape.holes.push(new THREE.Path([[-0.62, 0.18], [-0.62, -0.18], [-1.7, -0.06], [-1.7, 0.06]].map(([x, y]) => new THREE.Vector2(x, y))));
  const beam = solid(new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }), kit.mats.steel);
  beam.rotation.x = -Math.PI / 2;
  beam.position.y = -0.035;
  arm.add(beam, at(cylinder(0.34, 0.5, kit.mats.darkMetal), 0, -0.05, 0));
  const b = batch();
  b.plate([[0.2, 0.3], [-0.4, 0.3], [-2.2, 0.1], [-2.2, -0.1], [-0.4, -0.3], [0.2, -0.3]], 0.05, [0, -0.33, 0], '#9EA2A6', { rotate: FLAT, metal: true });
  b.cyl(0.2, 0.03, [0, 0.215, 0], STEEL, { metal: true, segments: 30 });
  b.screw([0, 0.235, 0], 0.12);
  // Thin spring that holds the head, and the wires running back along the arm.
  b.plate([[-2.05, 0.11], [-ARM + 0.05, 0.05], [-ARM + 0.05, -0.05], [-2.05, -0.11]], 0.015, [0, -0.06, 0], '#D9DCDE', { rotate: FLAT, metal: true });
  b.cyl(0.06, 0.03, [-2.12, 0.045, 0], '#8E9296', { metal: true });
  for (const z of [-0.03, 0, 0.03]) b.tube([[-ARM + 0.1, -0.03, z], [-2.2, 0.05, z * 2 + 0.06], [-1.2, 0.055, z * 2 + 0.17], [-0.35, 0.06, z * 2 + 0.24]], 0.009, COPPER, { metal: true });
  arm.add(b.mesh());

  const headBody = box(0.24, 0.08, 0.2, kit.mats.dark, { radius: 0.015 });
  const head = part('head', at(headBody, 0, -0.115, 0));
  const hb = batch();
  hb.box([0.05, 0.075, 0.16], [-0.12, -0.115, 0], GOLD, { metal: true });
  for (const z of [-0.06, 0, 0.06]) hb.box([0.03, 0.012, 0.03], [-0.03, -0.07, z], GOLD, { metal: true });
  head.add(hb.mesh());
  head.position.x = -ARM;
  arm.add(head);

  // Flat coil of copper wire on a plastic frame, on the far side of the pivot.
  const loop = (grow) => [[0.42 - grow, 0.2 + grow * 0.6], [0.86 + grow, 0.4 + grow], [0.86 + grow, -0.4 - grow], [0.42 - grow, -0.2 - grow * 0.6]];
  const coilShape = new THREE.Shape(loop(0.06).map(([x, y]) => new THREE.Vector2(x, y)));
  coilShape.holes.push(new THREE.Path(loop(-0.13).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
  const winding = solid(new THREE.ExtrudeGeometry(coilShape, { depth: 0.1, bevelEnabled: false }), kit.mats.copper);
  winding.rotation.x = -Math.PI / 2;
  winding.position.y = -0.05;
  const coil = part('coil', winding);
  const cb = batch();
  for (let i = 0; i < 5; i += 1) {
    const points = loop(0.04 - i * 0.038).map(([x, z]) => [x, 0.055, z]);
    for (let k = 0; k < 4; k += 1) cb.tube([points[k], points[(k + 1) % 4]], 0.01, '#8A5530', { steps: 2, sides: 5, metal: true });
  }
  for (const side of [-1, 1]) cb.box([0.3, 0.09, 0.07], [0.3, 0, side * 0.26], '#EDE7DA', { rotate: [0, side * -0.5, 0] });
  coil.add(cb.mesh());
  arm.add(coil);
  return { arm, head, headBody, coil };
}

// Bottom magnet and the bracket of the top one, cut away so the coil can be seen.
function buildMagnet(kit) {
  const sector = (inner, outer, from, to) => {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outer, from, to, false);
    shape.absarc(0, 0, inner, to, from, true);
    return shape;
  };
  const body = kit.solid(new THREE.ExtrudeGeometry(sector(0.42, 1.12, -0.2, 1.3), { depth: 0.12, bevelEnabled: false, curveSegments: 24 }), kit.mats.darkMetal);
  body.rotation.x = -Math.PI / 2;
  body.position.y = -0.14;
  const b = kit.batch();
  b.add(new THREE.ExtrudeGeometry(sector(0.46, 1.0, -0.12, 0.54), { depth: 0.04, bevelEnabled: false }), [0, -0.02, 0], '#B3564C', { rotate: FLAT, metal: true });
  b.add(new THREE.ExtrudeGeometry(sector(0.46, 1.0, 0.56, 1.22), { depth: 0.04, bevelEnabled: false }), [0, -0.02, 0], '#4B6FB5', { rotate: FLAT, metal: true });
  b.add(new THREE.ExtrudeGeometry(sector(1.03, 1.12, -0.2, 1.3), { depth: 0.52, bevelEnabled: false, curveSegments: 24 }), [0, -0.1, 0], '#8E9296', { rotate: FLAT, metal: true });
  b.add(new THREE.ExtrudeGeometry(sector(0.94, 1.12, -0.2, 1.3), { depth: 0.06, bevelEnabled: false, curveSegments: 24 }), [0, 0.42, 0], STEEL, { rotate: FLAT, metal: true });
  for (const a of [-0.1, 1.2]) b.screw([Math.cos(a) * 1.03, 0.5, -Math.sin(a) * 1.03], 0.06);
  const magnet = kit.part('magnet', body, b.mesh());
  magnet.position.set(PIVOT, 0, 0);
  return magnet;
}

function buildController(kit) {
  const { box, panel, part, batch, floorSign, at } = kit;
  const board = part('board', box(1.75, 0.06, 0.95, kit.mats.cobalt, { radius: 0.01 }));
  const art = panel(1.72, 0.92, { px: 220, lit: true });
  art.paint((ctx, w, h) => kit.paintBoard(ctx, w, h, { tracks: 30, seed: 5 }));
  art.mesh.rotation.x = -Math.PI / 2;
  board.add(at(art.mesh, 0, 0.031, 0));
  const b = batch();
  b.chip([0.46, 0.46], [-0.42, 0.03, 0.02], { legs: 9, sides: 4, height: 0.07 });
  b.chip([0.3, 0.42], [0.12, 0.03, 0.05], { legs: 6 });
  b.chip([0.24, 0.24], [0.52, 0.03, -0.24], { legs: 5, sides: 4 });
  for (let i = 0; i < 16; i += 1) b.box([0.05, 0.025, 0.03], [-0.8 + (i % 8) * 0.1, 0.045, i < 8 ? -0.38 : 0.4], i % 3 ? '#B9A182' : BLACK);
  // Data and power connector, sticking out through the end of the drive.
  b.box([0.3, 0.16, 0.86], [0.95, 0.04, 0], BLACK);
  for (let i = 0; i < 7; i += 1) b.box([0.2, 0.012, 0.022], [1.02, 0.125, -0.38 + i * 0.035], GOLD, { metal: true });
  for (let i = 0; i < 15; i += 1) b.box([0.2, 0.012, 0.022], [1.02, 0.125, -0.08 + i * 0.033], GOLD, { metal: true });
  board.add(b.mesh());
  const name = floorSign(0.4, 0.2, { bg: null, fg: '#D0D3D6' });
  name.set(['DRIVE', 'CHIP']);
  board.add(at(name.mesh, -0.42, 0.112, 0.02));
  board.position.set(3.75, -0.3, 2.12);
  return board;
}

// Open drive seen from above. The arm really swings about its pivot, so the head's
// position (and the platter angle that lines a sector up with it) comes from the triangle.
export default function buildHdd(kit) {
  const { box, part, batch, mats, at, track } = kit;
  const root = new THREE.Group();
  root.position.x = -1.1;
  root.add(buildBase(kit));

  const { platter, spindle } = buildPlatter(kit);
  root.add(platter);
  const sector = part('sector');
  const targets = Array.from({ length: TRACKS }, (_, t) => {
    const r = trackRadius(t);
    const geometry = track(new THREE.RingGeometry(r - STEP / 2, r + STEP / 2, 12, 1, -TAU / SECTORS, TAU / SECTORS));
    const mesh = new THREE.Mesh(geometry, mats.glow);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.068;
    mesh.visible = false;
    sector.add(mesh);
    return mesh;
  });
  platter.add(sector);

  const { arm, head, headBody, coil } = buildArm(kit);
  const magnet = buildMagnet(kit);
  const board = buildController(kit);

  // Plastic ramp just past the edge of the platter, where the head rests when power is off.
  const ramp = part('ramp', at(box(0.42, 0.26, 0.22, mats.paper), 0, 0.02, 0.02));
  const rb = batch();
  rb.box([0.2, 0.05, 0.26], [0.0, 0.13, -0.17], '#EDE7DA', { rotate: [0.25, 0, 0] });
  rb.box([0.3, 0.42, 0.14], [0, -0.3, 0.08], '#CFC4B6');
  rb.screw([0.12, 0.16, 0.06], 0.04);
  ramp.add(rb.mesh());
  ramp.position.set(1.42, 0, 2.5);
  root.add(arm, magnet, board, ramp);

  let headAt = null;
  let angle = 0;
  let from = 0;
  let progress = 1;
  let last = null;
  return {
    root,
    parts: { platter, sector, spindle, arm, head, coil, magnet, ramp, board },
    fit: { w: 8.7, h: 5.6 },
    floor: -0.66,
    view: { yaw: 0, pitch: 1 },
    anchors: { sector: () => targets.find((m) => m.visible) },
    update(frame, dt, still) {
      const wanted = frame.head ?? 0;
      if (headAt === null) headAt = wanted;
      headAt = ease(headAt, wanted, dt, still, 4);
      if (frame !== last) {
        from = last ? angle : frame.angle ?? 0;
        last = frame;
        progress = 0;
      }
      progress = still ? 1 : Math.min(1, progress + dt / 1.1);
      angle = from + ((frame.angle ?? 0) - from) * progress;
      headBody.material = frame.reading ? mats.glow : mats.dark;

      const r = trackRadius(headAt);
      const atPivot = Math.acos((PIVOT ** 2 + ARM ** 2 - r ** 2) / (2 * PIVOT * ARM));
      const atSpindle = Math.acos((PIVOT ** 2 + r ** 2 - ARM ** 2) / (2 * PIVOT * r));
      // The arm swings toward the viewer (+z), so the head's polar angle is negative.
      arm.rotation.y = atPivot;
      platter.rotation.y = -atSpindle + angle * TAU;

      targets.forEach((mesh, t) => {
        mesh.visible = frame.target?.track === t;
        if (mesh.visible) mesh.rotation.z = -(frame.target.sector / SECTORS) * TAU;
      });
      return progress < 1 || Math.abs(headAt - wanted) > 0.001;
    }
  };
}
