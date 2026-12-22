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

// Open drive seen from above. The arm really swings about its pivot, so the head's
// position (and the platter angle that lines a sector up with it) comes from the triangle.
export default function buildHdd(kit) {
  const { box, cylinder, part, mats, at, track } = kit;
  const root = new THREE.Group();
  root.position.x = -0.95;
  root.add(at(box(7.6, 0.4, 5.6, mats.paperDark), 1, -0.45, 0));

  const platter = part('platter');
  platter.add(cylinder(2.5, 0.12, mats.steel, { segments: 72 }));
  const lineMaterial = track(new THREE.LineBasicMaterial({ color: 0x111111 }));
  for (let t = 0; t <= TRACKS; t += 1) {
    const r = R_OUT - t * STEP;
    const points = Array.from({ length: 73 }, (_, i) => new THREE.Vector3(Math.cos((i / 72) * TAU) * r, 0.065, Math.sin((i / 72) * TAU) * r));
    platter.add(new THREE.Line(track(new THREE.BufferGeometry().setFromPoints(points)), lineMaterial));
  }
  for (let s = 0; s < SECTORS; s += 1) {
    const a = -(s / SECTORS) * TAU;
    const dir = (r) => new THREE.Vector3(Math.cos(a) * r, 0.065, -Math.sin(a) * r);
    platter.add(new THREE.Line(track(new THREE.BufferGeometry().setFromPoints([dir(R_IN), dir(R_OUT)])), lineMaterial));
  }
  root.add(platter);

  const sector = part('sector');
  const targets = Array.from({ length: TRACKS }, (_, t) => {
    const r = trackRadius(t);
    const geometry = track(new THREE.RingGeometry(r - STEP / 2, r + STEP / 2, 12, 1, -TAU / SECTORS, TAU / SECTORS));
    const mesh = new THREE.Mesh(geometry, mats.glow);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.075;
    mesh.visible = false;
    sector.add(mesh);
    return mesh;
  });
  platter.add(sector);

  const spindle = part('spindle', at(cylinder(0.62, 0.3, mats.cobalt), 0, 0.12, 0));
  spindle.add(at(cylinder(0.12, 0.08, mats.saffron), 0.32, 0.28, 0));
  platter.add(spindle);

  const arm = part('arm');
  arm.position.set(PIVOT, 0.3, 0);
  const beam = at(box(ARM - 0.2, 0.12, 0.26, mats.paper), -ARM / 2, 0, 0);
  arm.add(beam, cylinder(0.36, 0.42, mats.cobalt));
  const head = part('head', at(box(0.26, 0.14, 0.24, mats.red), 0, -0.1, 0));
  head.position.x = -ARM;
  arm.add(head);
  const coil = part('coil', at(box(0.75, 0.14, 0.95, mats.saffron), 0.72, 0, 0));
  arm.add(coil);
  root.add(arm);
  root.add(at(box(0.55, 0.2, 2.3, mats.dark), 4.4, -0.15, 0));

  const board = part('board', at(box(1.5, 0.12, 0.8, mats.cobalt), 0, 0, 0), at(box(0.5, 0.12, 0.45, mats.dark), 0, 0.12, 0));
  board.position.set(3.7, -0.18, 2.15);
  root.add(board);

  let headAt = null;
  let angle = 0;
  let from = 0;
  let progress = 1;
  let last = null;
  return {
    root,
    parts: { platter, sector, spindle, arm, head, coil, board },
    fit: { w: 8.4, h: 5.4 },
    floor: -0.67,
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
