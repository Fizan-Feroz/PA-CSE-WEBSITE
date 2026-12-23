import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createBatch } from './batch.js';

// Building blocks for the machine scenes: lit metal and plastic, thin ink outlines, painted signs.
// Small detail goes through batch(), which merges it into one or two meshes per part.
// Everything made here is freed by dispose().
export const INK = '#111111';
export const PAPER = '#F6F2EB';
export const COBALT = '#102D69';
export const SAFFRON = '#F5B700';

export function createKit() {
  const disposables = [];
  const track = (resource) => {
    disposables.push(resource);
    return resource;
  };

  const surface = (hex, roughness, metalness, extra) => track(new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness, metalness, ...extra }));
  const plastic = (hex, extra) => surface(hex, 0.62, 0, extra);
  const metal = (hex, extra) => surface(hex, 0.36, 0.85, extra);
  const flat = (hex, extra) => track(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), ...extra }));

  const mats = {
    paper: plastic(PAPER),
    paperDark: plastic('#CFC4B6'),
    steel: metal('#C2C5C8'),
    cast: surface('#A7ABAF', 0.55, 0.6),
    darkMetal: metal('#5A5D61'),
    copper: metal('#C98350'),
    gold: metal('#D9AE52'),
    cobalt: plastic(COBALT),
    cobaltLight: plastic('#3A62B8'),
    saffron: plastic(SAFFRON),
    dark: plastic('#2E2F31'),
    rubber: surface('#232426', 0.9, 0),
    red: plastic('#B3261E'),
    ink: flat(INK),
    glow: flat(SAFFRON)
  };
  // Shared by every batch: the colour is stored on the vertices.
  const finishes = {
    plastic: surface('#ffffff', 0.6, 0, { vertexColors: true, side: THREE.DoubleSide }),
    metal: surface('#ffffff', 0.34, 0.85, { vertexColors: true, side: THREE.DoubleSide })
  };

  const outline = (hex, thickness) => track(new THREE.ShaderMaterial({
    uniforms: { thickness: { value: thickness }, tint: { value: new THREE.Color(hex).convertLinearToSRGB() } },
    vertexShader: 'uniform float thickness; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * thickness, 1.0); }',
    fragmentShader: 'uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }',
    side: THREE.BackSide
  }));
  const hullInk = outline(INK, 0.014);
  const hullActive = outline('#E08A00', 0.07);

  function solid(geometry, material, { hull = true, shadow = true } = {}) {
    track(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (hull) {
      const shell = new THREE.Mesh(geometry, hullInk);
      shell.userData.hull = true;
      shell.raycast = () => {};
      mesh.add(shell);
    }
    return mesh;
  }

  const at = (object, x, y, z) => {
    object.position.set(x, y, z);
    return object;
  };
  const box = (w, h, d, material, options = {}) =>
    solid(new RoundedBoxGeometry(w, h, d, 2, options.radius ?? Math.min(0.06, Math.min(w, h, d) * 0.18)), material, options);
  const cylinder = (r, h, material, options = {}) =>
    solid(new THREE.CylinderGeometry(r, r, h, options.segments || 40), material, options);

  // A clickable, highlightable part: a group tagged with its part id.
  function part(id, ...children) {
    const group = new THREE.Group();
    group.userData.part = id;
    if (children.length) group.add(...children);
    return group;
  }

  // Flat rectangle painted with a canvas. paint(draw) redraws it.
  function panel(w, h, { px = 128, lit = false, material = {} } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * px);
    canvas.height = Math.round(h * px);
    const ctx = canvas.getContext('2d');
    const texture = track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(w, h)),
      track(lit
        ? new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55, metalness: 0.1, ...material })
        : new THREE.MeshBasicMaterial({ map: texture, transparent: true, ...material }))
    );
    mesh.receiveShadow = lit;
    return {
      mesh,
      texture,
      paint(draw) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        draw(ctx, canvas.width, canvas.height);
        texture.needsUpdate = true;
      }
    };
  }

  // Text sign. set() repaints only when something changed.
  function sign(w, h, { bg = PAPER, fg = INK, font = 'Rajdhani, sans-serif', px } = {}) {
    const board = panel(w, h, { px });
    let last = '';
    function set(value, colors = {}) {
      const lines = (Array.isArray(value) ? value : [value]).map(String);
      const back = colors.bg ?? bg;
      const front = colors.fg ?? fg;
      const key = JSON.stringify([lines, back, front]);
      if (key === last) return;
      last = key;
      board.paint((ctx, cw, ch) => {
        if (back) {
          ctx.fillStyle = back;
          ctx.fillRect(0, 0, cw, ch);
        }
        ctx.fillStyle = front;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const rowH = ch / Math.max(1, lines.length);
        lines.forEach((line, i) => {
          let size = rowH * 0.74;
          ctx.font = `700 ${size}px ${font}`;
          const width = ctx.measureText(line).width;
          if (width > cw * 0.92) {
            size *= (cw * 0.92) / width;
            ctx.font = `700 ${size}px ${font}`;
          }
          ctx.fillText(line, cw / 2, rowH * (i + 0.54));
        });
      });
    }
    return { mesh: board.mesh, set };
  }

  // A sign lying flat, readable from above.
  function floorSign(w, h, options) {
    const s = sign(w, h, options);
    s.mesh.rotation.x = -Math.PI / 2;
    return s;
  }

  // Decoration that never takes a tap: the part behind it gets it instead.
  function ignoreTaps(object) {
    object.traverse((o) => { o.raycast = () => {}; });
    return object;
  }

  const batch = () => createBatch({ track, finishes });

  // Fan facing +z. Turn `rotor` about z to spin it.
  function fan(radius, { blades = 9, color = '#33363B', frame = '#1E1F21', depth = 0.18 } = {}) {
    const group = new THREE.Group();
    if (frame) {
      const b = batch();
      b.fanFrame(radius, depth, frame);
      group.add(b.mesh());
    }
    const rotor = batch();
    for (let i = 0; i < blades; i += 1) rotor.blade(radius * 0.3, radius * 0.93, (Math.PI * 2 * 0.8) / blades, depth * 0.55, (i / blades) * Math.PI * 2, color);
    rotor.cyl(radius * 0.33, depth * 0.7, [0, 0, 0], color, { axis: 'z' });
    rotor.cyl(radius * 0.22, 0.01, [0, 0, depth * 0.36], SAFFRON, { axis: 'z' });
    const spinner = rotor.mesh();
    group.add(spinner);
    return { group, rotor: spinner };
  }

  // Circuit board artwork: bent copper tracks, drill holes and white part outlines.
  function paintBoard(ctx, w, h, { base = '#12306B', copper = '#3560AE', seed = 7, tracks = 60 } = {}) {
    let state = seed;
    const random = () => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = copper;
    ctx.lineWidth = Math.max(1, w / 420);
    for (let i = 0; i < tracks; i += 1) {
      let x = random() * w;
      let y = random() * h;
      const lines = 2 + Math.floor(random() * 5);
      const across = random() > 0.5;
      const run = (0.1 + random() * 0.25) * w;
      const bend = (random() - 0.5) * 0.16 * w;
      const gap = w / 130;
      for (let n = 0; n < lines; n += 1) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        if (across) {
          ctx.lineTo(x + run, y);
          ctx.lineTo(x + run + Math.abs(bend), y + bend);
          ctx.lineTo(x + run * 1.6 + Math.abs(bend), y + bend);
        } else {
          ctx.lineTo(x, y + run);
          ctx.lineTo(x + bend, y + run + Math.abs(bend));
          ctx.lineTo(x + bend, y + run * 1.6 + Math.abs(bend));
        }
        ctx.stroke();
        if (across) y += gap; else x += gap;
      }
    }
    for (let i = 0; i < tracks * 3; i += 1) {
      ctx.fillStyle = '#C9A24B';
      ctx.beginPath();
      ctx.arc(random() * w, random() * h, w / 300, 0, 7);
      ctx.fill();
    }
  }

  return {
    track, mats, plastic, metal, surface, batch, fan, paintBoard, ignoreTaps, flat, solid, box, cylinder, part, panel, sign, floorSign, at, hullInk, hullActive,
    dispose: () => disposables.forEach((d) => d.dispose())
  };
}

// Moves a number toward a target; jumps there when motion is off.
export function ease(current, target, dt, still, rate = 5) {
  if (still || Math.abs(target - current) < 0.0005) return target;
  return current + (target - current) * Math.min(1, dt * rate);
}
