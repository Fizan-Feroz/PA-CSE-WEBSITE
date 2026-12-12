import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Hero "print plate": three typing keycaps spell C·S·E while one semester's
// courses orbit them as ink-outlined silkscreen objects. Each course has a
// `kind` that picks its object; the orbit is rebuilt when the list changes.
// Palette and line weight follow THEME.md (paper, ink, cobalt, saffron).

const INK = 0x111111;
const COLORS = {
  paper: '#F6F2EB',
  paperDark: '#DCD2C6',
  cobalt: '#102D69',
  cobaltLight: '#204B99',
  saffron: '#F5B700',
  ink: '#111111'
};

const ORBIT_A = 4.35;
const ORBIT_B = 2.05;
const FLOOR_Y = -1.35;

export default function HeroStage3D({
  items = [],
  itemLabels = {},
  highlightedId = null,
  onHoverItem,
  onSelectItem,
  onReady,
  onError,
  reducedMotion = false
}) {
  const containerRef = useRef(null);
  const labelRef = useRef(null);
  const labelTextRef = useRef(null);
  const itemLabelsRef = useRef(itemLabels);
  const itemsRef = useRef(items);
  const setItemsRef = useRef(null);
  const highlightRef = useRef(highlightedId);
  const callbacksRef = useRef({ onHoverItem, onSelectItem, onReady, onError });

  useEffect(() => {
    highlightRef.current = highlightedId;
  }, [highlightedId]);

  useEffect(() => {
    itemLabelsRef.current = itemLabels;
  }, [itemLabels]);

  // Swap the orbiting objects without rebuilding the scene
  useEffect(() => {
    itemsRef.current = items;
    setItemsRef.current?.(items);
  }, [items]);

  useEffect(() => {
    callbacksRef.current = { onHoverItem, onSelectItem, onReady, onError };
  }, [onHoverItem, onSelectItem, onReady, onError]);

  useEffect(() => {
    const container = containerRef.current;
    const label = labelRef.current;
    const labelText = labelTextRef.current;
    let labelItemId = null;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      callbacksRef.current.onError?.();
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'pan-y';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    // Resources go to the scene-wide list, or to one orbiter's list while
    // that orbiter is being built, so it can be disposed on its own.
    const disposables = [];
    let bucket = disposables;
    const track = (resource) => {
      bucket.push(resource);
      return resource;
    };

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);

    // --- Lighting: flat ambient plus one hard key light for ink shadows -----
    scene.add(new THREE.AmbientLight(0xffffff, 1.35));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(-5, 11, 7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.bias = -0.0008;
    keyLight.shadow.radius = 0;
    scene.add(keyLight);

    // --- Silkscreen materials: three-step toon banding ----------------------
    const gradientMap = track(new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat));
    gradientMap.minFilter = THREE.NearestFilter;
    gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.needsUpdate = true;

    const toon = (hex) => track(new THREE.MeshToonMaterial({ color: new THREE.Color(hex), gradientMap }));
    const mat = {
      paper: toon(COLORS.paper),
      paperDark: toon(COLORS.paperDark),
      cobalt: toon(COLORS.cobalt),
      cobaltLight: toon(COLORS.cobaltLight),
      saffron: toon(COLORS.saffron),
      ink: track(new THREE.MeshBasicMaterial({ color: INK }))
    };

    // Inverted-hull ink outline, pushed out along normals
    const outlineMaterial = (thickness) => track(new THREE.ShaderMaterial({
      uniforms: { thickness: { value: thickness } },
      vertexShader: `
        uniform float thickness;
        void main() {
          vec3 pushed = position + normal * thickness;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pushed, 1.0);
        }
      `,
      fragmentShader: `
        void main() {
          gl_FragColor = vec4(0.0667, 0.0667, 0.0667, 1.0);
        }
      `,
      side: THREE.BackSide
    }));
    const outlineThick = outlineMaterial(0.045);
    const outlineThin = outlineMaterial(0.025);

    function inkMesh(geometry, material, { outline = outlineThick, shadow = true } = {}) {
      track(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = shadow;
      if (outline) {
        const hull = new THREE.Mesh(geometry, outline);
        hull.raycast = () => {};
        mesh.add(hull);
      }
      return mesh;
    }

    function canvasTexture(width, height, draw) {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d');
      draw(ctx, width, height);
      const texture = track(new THREE.CanvasTexture(c));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      return { texture, redraw: () => { draw(ctx, width, height); texture.needsUpdate = true; } };
    }

    // --- Ground: transparent plane that only receives hard ink shadows ------
    const floor = new THREE.Mesh(
      track(new THREE.PlaneGeometry(40, 40)),
      track(new THREE.ShadowMaterial({ color: INK, opacity: 0.9 }))
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    scene.add(floor);

    const world = new THREE.Group();
    scene.add(world);

    // --- Centrepiece: keyboard plate with C · S · E keycaps -----------------
    const keyboard = new THREE.Group();
    world.add(keyboard);

    const plate = inkMesh(new RoundedBoxGeometry(5.5, 0.32, 2.05, 3, 0.08), mat.paperDark);
    plate.position.y = -0.62;
    keyboard.add(plate);

    const keySpecs = [
      { letter: 'C', base: mat.cobalt, ink: COLORS.paper, sub: '01' },
      { letter: 'S', base: mat.saffron, ink: COLORS.ink, sub: '02' },
      { letter: 'E', base: mat.paper, ink: COLORS.cobalt, sub: '03' }
    ];
    const labelRedraws = [];

    const keys = keySpecs.map((spec, index) => {
      const key = new THREE.Group();
      key.position.set((index - 1) * 1.75, 0, 0);
      const cap = inkMesh(new RoundedBoxGeometry(1.5, 0.72, 1.5, 4, 0.16), spec.base);
      cap.userData.keyIndex = index;
      key.add(cap);

      const drawLabel = (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = spec.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${Math.round(h * 0.78)}px Teko, Impact, sans-serif`;
        ctx.fillText(spec.letter, w / 2, h * 0.58);
        ctx.font = `700 ${Math.round(h * 0.12)}px Rajdhani, monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(spec.sub, w * 0.09, h * 0.13);
      };
      const { texture, redraw } = canvasTexture(256, 256, drawLabel);
      labelRedraws.push(redraw);
      const face = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1.24, 1.24)),
        track(new THREE.MeshBasicMaterial({ map: texture, transparent: true }))
      );
      face.rotation.x = -Math.PI / 2;
      face.position.y = 0.362;
      face.raycast = () => {};
      key.add(face);

      keyboard.add(key);
      return { group: key, cap, press: 0 };
    });

    // Fonts may arrive after first paint; redraw key legends once they do.
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => labelRedraws.forEach((redraw) => redraw())).catch(() => {});
    }

    // --- Orbit path: dashed ink ellipse ------------------------------------
    const orbitCurve = new THREE.EllipseCurve(0, 0, ORBIT_A, ORBIT_B, 0, Math.PI * 2);
    const orbitPoints = orbitCurve.getPoints(160).map((p) => new THREE.Vector3(p.x, 0.15, p.y));
    const orbitLine = new THREE.Line(
      track(new THREE.BufferGeometry().setFromPoints(orbitPoints)),
      track(new THREE.LineDashedMaterial({ color: INK, dashSize: 0.16, gapSize: 0.13 }))
    );
    orbitLine.computeLineDistances();
    world.add(orbitLine);

    // --- Subject objects ---------------------------------------------------
    // AI, ML and vision: a neural lattice with a saffron core
    function buildNeuralLattice() {
      const g = new THREE.Group();
      const ico = track(new THREE.IcosahedronGeometry(0.78, 0));
      const pos = ico.getAttribute('position');
      const vertices = [];
      for (let i = 0; i < pos.count; i += 1) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        if (!vertices.some((u) => u.distanceTo(v) < 1e-4)) vertices.push(v);
      }
      const nodeGeo = new THREE.SphereGeometry(0.12, 12, 10);
      vertices.forEach((v) => {
        const node = inkMesh(nodeGeo.clone(), mat.cobalt, { outline: outlineThin });
        node.position.copy(v);
        g.add(node);
      });
      nodeGeo.dispose();
      const edgeLength = vertices[0].distanceTo(
        vertices.slice(1).reduce((best, v) => (vertices[0].distanceTo(v) < vertices[0].distanceTo(best) ? v : best))
      );
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < vertices.length; i += 1) {
        for (let j = i + 1; j < vertices.length; j += 1) {
          const d = vertices[i].distanceTo(vertices[j]);
          if (Math.abs(d - edgeLength) < 0.01) {
            const edge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, d, 6)), mat.ink);
            edge.position.copy(vertices[i]).add(vertices[j]).multiplyScalar(0.5);
            edge.quaternion.setFromUnitVectors(up, vertices[j].clone().sub(vertices[i]).normalize());
            g.add(edge);
          }
        }
      }
      const core = inkMesh(new THREE.SphereGeometry(0.3, 20, 16), mat.saffron);
      g.add(core);
      return g;
    }

    // Algorithms and data structures: bars mid-sort, the tallest in saffron
    function buildSortBars() {
      const g = new THREE.Group();
      const base = inkMesh(new RoundedBoxGeometry(1.5, 0.12, 0.5, 2, 0.03), mat.paperDark, { outline: outlineThin });
      base.position.y = -0.62;
      g.add(base);
      [0.35, 0.6, 0.85, 1.1, 1.35].forEach((h, i) => {
        const bar = inkMesh(new RoundedBoxGeometry(0.2, h, 0.3, 2, 0.03), i === 4 ? mat.saffron : mat.cobalt, { outline: outlineThin });
        bar.position.set(-0.56 + i * 0.28, -0.56 + h / 2, 0);
        g.add(bar);
      });
      return g;
    }

    // Databases and data analytics: the stacked-disk database drum
    function buildDatabase() {
      const g = new THREE.Group();
      [-0.42, 0, 0.42].forEach((y, i) => {
        const disk = inkMesh(new THREE.CylinderGeometry(0.55, 0.55, 0.34, 32), i === 1 ? mat.saffron : mat.paper);
        disk.position.y = y;
        g.add(disk);
      });
      const lid = new THREE.Mesh(track(new THREE.CircleGeometry(0.42, 32)), mat.cobalt);
      lid.rotation.x = -Math.PI / 2;
      lid.position.y = 0.595;
      g.add(lid);
      return g;
    }

    // Networks and cloud: a cloud over server blades
    function buildCloud() {
      const g = new THREE.Group();
      [
        [-0.48, -0.06, 0, 0.36],
        [0, 0.14, 0, 0.5],
        [0.48, -0.06, 0, 0.36],
        [0.18, -0.12, 0.2, 0.32],
        [-0.2, -0.12, 0.18, 0.3]
      ].forEach(([x, y, z, r]) => {
        const puff = inkMesh(new THREE.SphereGeometry(r, 20, 16), mat.paper);
        puff.position.set(x, y, z);
        g.add(puff);
      });
      // Two server blades under the cloud
      [-0.55, -0.72].forEach((y, i) => {
        const blade = inkMesh(new RoundedBoxGeometry(0.8, 0.13, 0.36, 2, 0.03), i === 0 ? mat.cobalt : mat.cobaltLight, { outline: outlineThin });
        blade.position.y = y;
        g.add(blade);
      });
      return g;
    }

    // Programming, systems and online courses: a shell window
    function buildTerminal(item) {
      const [line1, line2] = item?.screen?.length ? item.screen : ['$ make', 'ok'];
      const g = new THREE.Group();
      const body = inkMesh(new RoundedBoxGeometry(1.5, 1.05, 0.22, 3, 0.05), mat.cobalt);
      g.add(body);
      const { texture } = canvasTexture(320, 200, (ctx, w, h) => {
        ctx.fillStyle = COLORS.ink;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = COLORS.saffron;
        ctx.font = '700 34px ui-monospace, Consolas, monospace';
        ctx.textBaseline = 'top';
        ctx.fillText(line1, 18, 22);
        ctx.fillStyle = COLORS.paper;
        ctx.fillText(line2, 18, 72);
        ctx.fillStyle = COLORS.saffron;
        ctx.fillRect(18, 128, 22, 36);
      });
      const screen = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1.26, 0.72)),
        track(new THREE.MeshBasicMaterial({ map: texture }))
      );
      screen.position.set(0, -0.06, 0.115);
      g.add(screen);
      [COLORS.saffron, COLORS.paper, COLORS.paperDark].forEach((hex, i) => {
        const dot = new THREE.Mesh(track(new THREE.CircleGeometry(0.045, 16)), track(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex) })));
        dot.position.set(-0.6 + i * 0.13, 0.4, 0.114);
        g.add(dot);
      });
      return g;
    }

    // Security: a padlock
    function buildPadlock() {
      const g = new THREE.Group();
      const body = inkMesh(new RoundedBoxGeometry(1.0, 0.8, 0.46, 3, 0.08), mat.saffron);
      body.position.y = -0.2;
      g.add(body);
      const shackle = inkMesh(new THREE.TorusGeometry(0.32, 0.085, 12, 28, Math.PI), mat.paperDark, { outline: outlineThin });
      shackle.position.y = 0.32;
      g.add(shackle);
      [-0.32, 0.32].forEach((x) => {
        const leg = inkMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 12), mat.paperDark, { outline: outlineThin });
        leg.position.set(x, 0.22, 0);
        g.add(leg);
      });
      const keyhole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 16)), mat.ink);
      keyhole.rotation.x = Math.PI / 2;
      keyhole.position.set(0, -0.12, 0.24);
      g.add(keyhole);
      const slot = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.2, 0.04)), mat.ink);
      slot.position.set(0, -0.26, 0.24);
      g.add(slot);
      return g;
    }

    // Hardware, IoT and computer organization: a microchip
    function buildChip() {
      const g = new THREE.Group();
      const body = inkMesh(new RoundedBoxGeometry(1.05, 0.24, 1.05, 2, 0.04), mat.paperDark);
      g.add(body);
      const die = inkMesh(new RoundedBoxGeometry(0.52, 0.08, 0.52, 2, 0.02), mat.cobalt, { outline: outlineThin });
      die.position.y = 0.15;
      g.add(die);
      const pin1 = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16)), mat.saffron);
      pin1.position.set(-0.36, 0.13, -0.36);
      g.add(pin1);
      const pinGeo = track(new THREE.BoxGeometry(0.08, 0.06, 0.24));
      for (let i = 0; i < 5; i += 1) {
        const offset = -0.36 + i * 0.18;
        [
          [offset, -0.6, 0],
          [offset, 0.6, 0],
          [-0.6, offset, Math.PI / 2],
          [0.6, offset, Math.PI / 2]
        ].forEach(([a, b, rot]) => {
          const pin = new THREE.Mesh(pinGeo, mat.ink);
          pin.position.set(a, -0.04, b);
          pin.rotation.y = rot;
          pin.castShadow = true;
          g.add(pin);
        });
      }
      g.rotation.x = 0.55;
      return g;
    }

    // Mathematics and theory: a set of drafting solids
    function buildSolids() {
      const g = new THREE.Group();
      const base = inkMesh(new RoundedBoxGeometry(1.5, 0.12, 0.8, 2, 0.03), mat.paperDark, { outline: outlineThin });
      base.position.y = -0.55;
      g.add(base);
      const cone = inkMesh(new THREE.ConeGeometry(0.34, 0.85, 4), mat.saffron);
      cone.position.set(-0.42, -0.07, 0);
      g.add(cone);
      const cube = inkMesh(new RoundedBoxGeometry(0.5, 0.5, 0.5, 2, 0.03), mat.cobalt);
      cube.position.set(0.12, -0.24, 0.05);
      cube.rotation.y = 0.5;
      g.add(cube);
      const ball = inkMesh(new THREE.SphereGeometry(0.22, 18, 14), mat.paper);
      ball.position.set(0.52, -0.27, -0.05);
      g.add(ball);
      return g;
    }

    // Projects and internships: a kanban board with three cards
    function buildBoard() {
      const g = new THREE.Group();
      const board = inkMesh(new RoundedBoxGeometry(1.5, 1.05, 0.12, 2, 0.03), mat.paper);
      g.add(board);
      [
        [-0.45, 0.12, 0.34, mat.cobalt],
        [0.02, 0.02, 0.54, mat.saffron],
        [0.46, 0.18, 0.22, mat.paperDark]
      ].forEach(([x, y, h, material]) => {
        const card = inkMesh(new RoundedBoxGeometry(0.34, h, 0.06, 2, 0.02), material, { outline: outlineThin });
        card.position.set(x, y, 0.09);
        g.add(card);
      });
      const leg = inkMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10), mat.paperDark, { outline: outlineThin });
      leg.position.y = -0.75;
      g.add(leg);
      return g;
    }

    const builders = {
      algo: buildSortBars,
      terminal: buildTerminal,
      data: buildDatabase,
      network: buildCloud,
      ai: buildNeuralLattice,
      security: buildPadlock,
      hardware: buildChip,
      math: buildSolids,
      project: buildBoard
    };

    let orbiters = [];
    let pickables = [];
    const keyCaps = keys.map((k) => k.cap);

    function disposeOrbiter(o) {
      world.remove(o.holder);
      o.resources.forEach((resource) => resource.dispose?.());
    }

    function setItems(nextItems) {
      orbiters.forEach(disposeOrbiter);
      const list = Array.isArray(nextItems) ? nextItems.slice(0, 6) : [];
      orbiters = list.map((item, index) => {
        const holder = new THREE.Group();
        const resources = [];
        bucket = resources;
        const model = (builders[item.kind] || buildTerminal)(item);
        bucket = disposables;
        model.traverse((child) => {
          child.userData.itemId = item.id;
        });
        holder.add(model);
        world.add(holder);
        return {
          id: item.id,
          holder,
          model,
          resources,
          phase: (index / list.length) * Math.PI * 2 + 0.35,
          lift: 0,
          scale: 1,
          spin: index * 1.3
        };
      });
      pickables = [...orbiters.map((o) => o.model), ...keyCaps];
    }
    setItems(itemsRef.current);
    setItemsRef.current = setItems;

    // --- Fit camera to the stage aspect ------------------------------------
    const target = new THREE.Vector3(0, -0.05, 0);
    // Narrow (portrait) stages pull the orbit in so the scene can fill them.
    let orbitA = ORBIT_A;
    const viewDir = new THREE.Vector3(0, 0.5, 1).normalize();
    function applyViewport() {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      const aspect = width / height;
      camera.aspect = aspect;
      const narrow = aspect < 1.2;
      orbitA = narrow ? 3.1 : ORBIT_A;
      orbitLine.scale.x = orbitA / ORBIT_A;
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      // Half-extents of the composition (orbit plus object size) to keep in frame
      const distForHeight = 2.75 / tanHalf;
      const distForWidth = (orbitA + (narrow ? 1.0 : 1.3)) / (tanHalf * aspect);
      const dist = Math.max(distForHeight, distForWidth);
      camera.position.copy(target).addScaledVector(viewDir, dist);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    const resizeObserver = new ResizeObserver(applyViewport);
    resizeObserver.observe(container);
    applyViewport();

    // --- Pointer: parallax, drag to spin, hover and click -------------------
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2(10, 10);
    const pointer = { x: 0, y: 0, inside: false, down: false, startX: 0, lastX: 0, dragged: false };
    let spinOffset = 0;
    let spinVelocity = 0;
    let hoveredItem = null;
    let hoveredKey = null;

    function updateNdc(event) {
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      pointer.x = ndc.x;
      pointer.y = ndc.y;
    }

    function pick() {
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(pickables, true)[0];
      const itemId = hit?.object.userData.itemId || null;
      const keyIndex = hit?.object.userData.keyIndex;
      if (itemId !== hoveredItem) {
        hoveredItem = itemId;
        callbacksRef.current.onHoverItem?.(itemId);
      }
      hoveredKey = Number.isInteger(keyIndex) ? keyIndex : null;
      canvas.style.cursor = pointer.down && pointer.dragged ? 'grabbing' : (itemId || hoveredKey !== null ? 'pointer' : 'grab');
    }

    function onPointerMove(event) {
      updateNdc(event);
      pointer.inside = true;
      if (pointer.down) {
        const dx = event.clientX - pointer.lastX;
        pointer.lastX = event.clientX;
        if (Math.abs(event.clientX - pointer.startX) > 5) pointer.dragged = true;
        if (pointer.dragged) {
          spinVelocity = dx * 0.006;
          spinOffset += dx * 0.006;
        }
      }
      pick();
    }

    function onPointerDown(event) {
      updateNdc(event);
      pointer.down = true;
      pointer.dragged = false;
      pointer.startX = event.clientX;
      pointer.lastX = event.clientX;
      spinVelocity = 0;
      pick();
    }

    function onPointerUp() {
      if (!pointer.down) return;
      pointer.down = false;
      if (!pointer.dragged) {
        if (hoveredItem) {
          callbacksRef.current.onSelectItem?.(hoveredItem);
        } else if (hoveredKey !== null) {
          keys[hoveredKey].press = 1;
        }
      }
      pick();
    }

    function onPointerLeave() {
      pointer.inside = false;
      pointer.x = 0;
      pointer.y = 0;
      ndc.set(10, 10);
      if (hoveredItem) {
        hoveredItem = null;
        callbacksRef.current.onHoverItem?.(null);
      }
      hoveredKey = null;
    }

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    // --- Visibility: stop drawing when offscreen or tab hidden -------------
    let visible = true;
    const visibilityObserver = typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    visibilityObserver?.observe(container);

    // --- Animation ---------------------------------------------------------
    const clock = new THREE.Clock();
    let elapsed = 0;
    let typingClock = 0;
    let typingStep = 0;
    const typingPattern = [0, 1, 2, -1, -1, -1];
    const labelAnchor = new THREE.Vector3();
    let frameId = 0;
    let readySent = false;

    function render() {
      frameId = requestAnimationFrame(render);
      const delta = Math.min(clock.getDelta(), 0.05);
      if (!visible || document.hidden) return;

      const motion = reducedMotion ? 0 : 1;
      elapsed += delta * motion;

      // Typing: press C, S, E in turn, then rest
      if (motion) {
        typingClock += delta;
        if (typingClock > 0.42) {
          typingClock = 0;
          const step = typingPattern[typingStep % typingPattern.length];
          if (step >= 0) keys[step].press = 1;
          typingStep += 1;
        }
      }
      keys.forEach((key) => {
        key.press = Math.max(0, key.press - delta * 3.2);
        const depth = Math.sin(Math.min(1, key.press) * Math.PI) * 0.17;
        key.group.position.y = -depth;
      });

      // Drag inertia
      if (!pointer.down) {
        spinOffset += spinVelocity;
        spinVelocity *= 0.93;
      }

      const activeId = hoveredItem || highlightRef.current;
      const orbitSpeed = activeId ? 0.04 : 0.16;
      orbiters.forEach((o) => {
        o.phase += delta * orbitSpeed * motion;
        const angle = o.phase + spinOffset;
        const isActive = o.id === activeId;
        o.lift += ((isActive ? 0.45 : 0) - o.lift) * Math.min(1, delta * 7);
        o.scale += ((isActive ? 1.22 : 1) - o.scale) * Math.min(1, delta * 7);
        const bob = Math.sin(elapsed * 1.4 + o.spin) * 0.12;
        o.holder.position.set(Math.cos(angle) * orbitA, 0.55 + bob + o.lift, Math.sin(angle) * ORBIT_B);
        o.holder.scale.setScalar(o.scale);
        o.spin += delta * (isActive ? 1.4 : 0.35) * (motion || (isActive ? 1 : 0));
        o.model.rotation.y = o.spin;
      });

      // Gentle parallax toward the pointer
      const tiltY = pointer.inside ? pointer.x * 0.22 : 0;
      const tiltX = pointer.inside ? -pointer.y * 0.08 : 0;
      world.rotation.y += (tiltY - world.rotation.y) * Math.min(1, delta * 3);
      world.rotation.x += (tiltX - world.rotation.x) * Math.min(1, delta * 3);

      renderer.render(scene, camera);

      // Floating DOM label above the active object
      if (label) {
        const active = orbiters.find((o) => o.id === activeId);
        if (active) {
          active.holder.getWorldPosition(labelAnchor);
          labelAnchor.y += 1.15 * active.scale;
          labelAnchor.project(camera);
          if (labelText && labelItemId !== active.id) {
            labelItemId = active.id;
            labelText.textContent = itemLabelsRef.current[active.id] || active.id;
          }
          // Keep the whole label inside the plate, even for edge objects
          const halfLabel = (labelText?.offsetWidth || 0) / 2;
          const rawX = (labelAnchor.x * 0.5 + 0.5) * container.clientWidth;
          const x = Math.min(Math.max(rawX, halfLabel + 10), container.clientWidth - halfLabel - 10);
          const y = Math.max((-labelAnchor.y * 0.5 + 0.5) * container.clientHeight, 40);
          label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
          label.style.opacity = '1';
        } else {
          label.style.opacity = '0';
        }
      }

      if (!readySent) {
        readySent = true;
        callbacksRef.current.onReady?.();
      }
    }
    render();

    return () => {
      cancelAnimationFrame(frameId);
      setItemsRef.current = null;
      orbiters.forEach(disposeOrbiter);
      resizeObserver.disconnect();
      visibilityObserver?.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      disposables.forEach((resource) => resource.dispose?.());
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [reducedMotion]);

  return (
    <div ref={containerRef} className="absolute inset-0">
      <div
        ref={labelRef}
        className="pointer-events-none absolute left-0 top-0 z-10 opacity-0 transition-opacity duration-150"
        aria-hidden="true"
      >
        {/* Text is written by the render loop, so hovering never re-renders React */}
        <div
          ref={labelTextRef}
          className="whitespace-nowrap rounded-[2px] border-2 border-[#111111] bg-[#F5B700] px-2 py-0.5 font-tech text-xs font-bold uppercase tracking-wider text-[#111111] shadow-print-sm"
        />
      </div>
    </div>
  );
}
