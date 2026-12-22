import * as THREE from 'three';
import { ease, INK } from './kit.js';

const DRUM_R = 1;
const PAPER_COLOR = '#FBF9F4';
const SMUDGE = 'rgba(17,17,17,0.18)';

// The inside of the printer from the side. The paper runs left to right under the drum.
export default function buildPrinter(kit) {
  const { box, cylinder, part, panel, mats, at, track } = kit;
  const root = new THREE.Group();
  const roller = (r, w, material) => {
    const mesh = cylinder(r, w, material);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  };
  root.add(at(box(9, 4.9, 0.12, mats.paperDark), 0.4, 0.4, -1.6), at(box(9, 0.2, 3.3, mats.paperDark), 0.4, -2.1, 0));

  // Drum: a painted sleeve shows charge, the invisible picture and toner.
  const drum = part('drum');
  const wrap = panel(6.28, 2.6, { px: 80 });
  wrap.texture.wrapS = THREE.RepeatWrapping;
  const sleeve = kit.solid(new THREE.CylinderGeometry(DRUM_R, DRUM_R, 2.6, 56, 1, true), track(new THREE.MeshBasicMaterial({ map: wrap.texture })));
  const axle = cylinder(DRUM_R - 0.02, 2.58, mats.cobalt, { hull: false, segments: 56 });
  const spinner = new THREE.Group();
  spinner.add(sleeve, axle, at(cylinder(0.18, 2.8, mats.saffron), 0, 0, 0), at(cylinder(0.09, 2.7, mats.paper), 0.6, 0, 0));
  spinner.rotation.x = Math.PI / 2;
  drum.add(spinner);

  const charge = part('charge', roller(0.34, 2.5, mats.cobaltLight));
  charge.position.set(-1.05, 0.98, 0);
  const laser = part('laser', box(1.7, 0.6, 1.6, mats.dark), at(box(0.3, 0.16, 1.2, mats.red), 0, -0.34, 0));
  laser.position.set(0.05, 2.35, 0);
  const beam = at(box(0.07, 0.95, 2.1, mats.red, { hull: false, shadow: false }), 0.05, 1.45, 0);
  beam.visible = false;
  const toner = part('toner', at(box(1.5, 1.1, 2.4, mats.saffron), 1, 0.25, 0), roller(0.36, 2.5, mats.dark));
  toner.position.set(1.38, 0.25, 0);
  const transfer = part('transfer', roller(0.36, 2.5, mats.steel));
  transfer.position.set(0, -1.5, 0);
  const fuser = part('fuser', at(roller(0.42, 2.5, mats.red), 0, 0.46, 0), at(roller(0.42, 2.5, mats.steel), 0, -0.5, 0));
  fuser.position.set(3.1, -1.07, 0);
  const cleaner = part('cleaner', box(0.75, 0.12, 2.4, mats.steel));
  cleaner.position.set(-1.42, -0.12, 0);
  cleaner.rotation.z = -0.25;

  const paper = part('paper', box(2.6, 0.05, 2.1, mats.paper));
  const page = panel(2.5, 2, { px: 128 });
  page.mesh.rotation.x = -Math.PI / 2;
  page.mesh.position.y = 0.032;
  paper.add(page.mesh);
  paper.position.set(-3.4, -1.07, 0);
  root.add(drum, charge, laser, beam, toner, transfer, fuser, cleaner, paper);

  const text = (ctx, value, x, y, size, width) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${size}px Rajdhani, sans-serif`;
    ctx.fillText(value, x, y, width);
  };
  function paintDrum(state, print) {
    wrap.paint((ctx, w, h) => {
      ctx.fillStyle = { clean: '#B9C4B4', charged: '#5F86D8', latent: '#5F86D8', toned: '#5F86D8', black: INK }[state];
      ctx.fillRect(0, 0, w, h);
      if (state === 'charged' || state === 'latent' || state === 'toned') {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (let x = 10; x < w; x += 34) for (let y = 14; y < h; y += 34) ctx.fillRect(x, y, 9, 3);
      }
      if (state === 'latent' || state === 'toned') {
        ctx.fillStyle = state === 'toned' ? INK : '#C9D6F2';
        [0.25, 0.75].forEach((x) => text(ctx, print, w * x, h / 2, 62, w * 0.42));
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
        for (let i = 1; i < 7; i += 1) text(ctx, print, w / 2 + i * 9, h / 2 + i * 3, 74, w * 0.9);
      }
      ctx.fillStyle = state === 'loose' ? '#6B6B6B' : INK;
      text(ctx, print, w / 2, h / 2, 74, w * 0.9);
    });
  }

  let painted = '';
  return {
    root,
    parts: { drum, charge, laser, toner, transfer, paper, fuser, cleaner },
    fit: { w: 11, h: 6.2 },
    floor: -2.22,
    view: { yaw: -0.15, pitch: 0.4 },
    update(frame, dt, still) {
      const key = [frame.drum, frame.page, frame.print].join('|');
      if (key !== painted) {
        painted = key;
        paintDrum(frame.drum || 'clean', frame.print || '');
        paintPage(frame.page || 'blank', frame.print || '');
      }
      beam.visible = Boolean(frame.beam);
      const target = -3.4 + (frame.paper ?? 0) * 7.5;
      const before = paper.position.x;
      paper.position.x = ease(before, target, dt, still, 2.6);
      const turning = frame.active?.includes('drum') && !still;
      // Paper and drum surface move together; otherwise the drum turns on its own.
      spinner.rotation.y += turning ? dt * 1.4 : 0;
      return Boolean(turning) || Math.abs(paper.position.x - target) > 0.002;
    }
  };
}
