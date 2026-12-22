import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Building blocks for the machine scenes, in the same silkscreen style as HeroStage3D:
// toon shading, ink outlines, flat signs. Everything made here is freed by dispose().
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

  const gradientMap = track(new THREE.DataTexture(new Uint8Array([120, 195, 255]), 3, 1, THREE.RedFormat));
  gradientMap.needsUpdate = true;
  const toon = (hex, extra) => track(new THREE.MeshToonMaterial({ color: new THREE.Color(hex), gradientMap, ...extra }));
  const flat = (hex, extra) => track(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), ...extra }));

  const mats = {
    paper: toon(PAPER),
    paperDark: toon('#CFC4B6'),
    steel: toon('#A9A9A5'),
    cobalt: toon(COBALT),
    cobaltLight: toon('#3A62B8'),
    saffron: toon(SAFFRON),
    dark: toon('#3A3A3A'),
    red: toon('#B3261E'),
    ink: flat(INK),
    glow: flat(SAFFRON)
  };

  const outline = (hex, thickness) => track(new THREE.ShaderMaterial({
    uniforms: { thickness: { value: thickness }, tint: { value: new THREE.Color(hex).convertLinearToSRGB() } },
    vertexShader: 'uniform float thickness; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * thickness, 1.0); }',
    fragmentShader: 'uniform vec3 tint; void main() { gl_FragColor = vec4(tint, 1.0); }',
    side: THREE.BackSide
  }));
  const hullInk = outline(INK, 0.03);
  const hullActive = outline('#E08A00', 0.1);

  function solid(geometry, material, { hull = true, shadow = true } = {}) {
    track(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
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
  const box = (w, h, d, material, options) =>
    solid(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.18), material, options);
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
  function panel(w, h, { px = 128, material = {} } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * px);
    canvas.height = Math.round(h * px);
    const ctx = canvas.getContext('2d');
    const texture = track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(w, h)),
      track(new THREE.MeshBasicMaterial({ map: texture, transparent: true, ...material }))
    );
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

  return {
    track, mats, toon, flat, solid, box, cylinder, part, panel, sign, floorSign, at, hullInk, hullActive,
    dispose: () => disposables.forEach((d) => d.dispose())
  };
}

// Moves a number toward a target; jumps there when motion is off.
export function ease(current, target, dt, still, rate = 5) {
  if (still || Math.abs(target - current) < 0.0005) return target;
  return current + (target - current) * Math.min(1, dt * rate);
}
