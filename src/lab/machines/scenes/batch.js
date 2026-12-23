import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TURN = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };
const SLOT = '#2A2B2D';

// Collects many small shapes and merges them into one mesh per finish, so a board with
// hundreds of components costs two draw calls. Colours are stored on the vertices.
export function createBatch({ track, finishes }) {
  const lists = { plastic: [], metal: [] };
  const matrix = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const turn = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const tint = new THREE.Color();

  function add(source, position, color, { rotate = [0, 0, 0], metal = false } = {}) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    geometry.deleteAttribute('uv');
    geometry.clearGroups();
    geometry.applyMatrix4(matrix.compose(new THREE.Vector3(...position), turn.setFromEuler(euler.set(...rotate)), one));
    tint.set(color);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) tint.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    lists[metal ? 'metal' : 'plastic'].push(geometry);
  }

  const box = (size, position, color, options) => add(new THREE.BoxGeometry(...size), position, color, options);
  const cyl = (r, h, position, color, { axis = 'y', top = r, segments = 20, ...options } = {}) =>
    add(new THREE.CylinderGeometry(top, r, h, segments), position, color, { rotate: TURN[axis], ...options });

  const batch = {
    add,
    box,
    cyl,
    round: (size, position, color, { radius, ...options } = {}) =>
      add(new RoundedBoxGeometry(...size, 2, radius ?? Math.min(...size) * 0.25), position, color, options),
    // A flat ring whose axis points along `axis`.
    ring: (radius, thickness, position, color, { axis = 'z', segments = 36, ...options } = {}) =>
      add(new THREE.TorusGeometry(radius, thickness, 8, segments), position, color, { rotate: { x: [0, Math.PI / 2, 0], y: [Math.PI / 2, 0, 0], z: [0, 0, 0] }[axis], ...options }),
    tube: (points, radius, color, { steps = 24, sides = 8, ...options } = {}) =>
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, radius, sides), [0, 0, 0], color, options),
    // Outline [[x, y], ...] pushed out along +z by depth.
    plate(outline, depth, position, color, options) {
      const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
      add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), position, color, options);
    },
    // Screw head standing on a surface that faces `axis`.
    screw(position, r = 0.05, axis = 'y') {
      const [x, y, z] = position;
      cyl(r, r * 0.6, position, '#B8BBBE', { axis, metal: true, segments: 14 });
      const lift = r * 0.31;
      for (const quarter of [0, 1]) {
        const long = quarter ? r * 0.3 : r * 1.4;
        const short = quarter ? r * 1.4 : r * 0.3;
        if (axis === 'y') box([long, 0.004, short], [x, y + lift, z], SLOT);
        else if (axis === 'z') box([long, short, 0.004], [x, y, z + lift], SLOT);
        else box([0.004, long, short], [x + lift, y, z], SLOT);
      }
    },
    // Chip lying flat (top faces +y) with legs on two or four sides.
    chip([w, d], [x, y, z], { height = 0.06, legs = 6, sides = 2, color = '#1E1F22' } = {}) {
      box([w, height, d], [x, y + height / 2 + 0.01, z], color);
      cyl(Math.min(w, d) * 0.06, 0.004, [x - w * 0.36, y + height + 0.012, z - d * 0.34], '#6C6F74', { segments: 10 });
      for (let i = 0; i < legs; i += 1) {
        const along = (i + 0.5) / legs - 0.5;
        for (const side of [-1, 1]) {
          box([(w / legs) * 0.45, 0.02, 0.05], [x + along * w * 0.94, y + 0.012, z + side * (d / 2 + 0.02)], '#C7CACD', { metal: true });
          if (sides === 4) box([0.05, 0.02, (d / legs) * 0.45], [x + side * (w / 2 + 0.02), y + 0.012, z + along * d * 0.94], '#C7CACD', { metal: true });
        }
      }
    },
    // Electrolytic capacitor standing on +y.
    capacitor([x, y, z], r = 0.05, h = 0.13) {
      cyl(r, h, [x, y + h / 2, z], '#25272B', { segments: 16 });
      cyl(r * 0.9, 0.006, [x, y + h + 0.002, z], '#D0D3D6', { metal: true, segments: 16 });
      box([r * 0.35, h * 0.9, 0.004], [x, y + h / 2, z + r], '#AEB4BD');
    },
    // One curved fan blade in the plane facing z.
    blade(inner, outer, width, twist, start, color) {
      const across = 5;
      const along = 6;
      const points = [];
      const corner = (i, j) => {
        const u = i / along;
        const v = j / across;
        const r = inner + (outer - inner) * u;
        const a = start + u * u * 0.55 + v * width * (0.75 + 0.25 * u);
        return [Math.cos(a) * r, Math.sin(a) * r, (v - 0.5) * twist * (1.3 - 0.5 * u) + Math.sin(v * Math.PI) * twist * 0.12];
      };
      for (let i = 0; i < along; i += 1) {
        for (let j = 0; j < across; j += 1) {
          const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
          points.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      geometry.computeVertexNormals();
      add(geometry, [0, 0, 0], color);
    },
    // Square fan housing with a round opening, four spokes and corner screws.
    fanFrame(radius, depth, color) {
      const s = radius * 1.08;
      const shape = new THREE.Shape([[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, y]) => new THREE.Vector2(x, y)));
      const hole = new THREE.Path();
      hole.absarc(0, 0, radius, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 28 }), [0, 0, -depth / 2], color);
      for (const a of [0.25, 0.75]) box([radius * 2, radius * 0.07, 0.02], [0, 0, -depth / 2], color, { rotate: [0, 0, a * Math.PI] });
      for (const x of [-1, 1]) for (const y of [-1, 1]) batch.screw([x * radius * 0.93, y * radius * 0.93, depth / 2 + 0.008], radius * 0.07, 'z');
    },
    // Merge everything into a group of at most two meshes. `shadow` also casts shadows.
    mesh({ shadow = true } = {}) {
      const group = new THREE.Group();
      for (const [finish, list] of Object.entries(lists)) {
        if (!list.length) continue;
        const merged = track(mergeGeometries(list));
        list.forEach((g) => g.dispose());
        list.length = 0;
        const mesh = new THREE.Mesh(merged, finishes[finish]);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      return group;
    }
  };
  return batch;
}
