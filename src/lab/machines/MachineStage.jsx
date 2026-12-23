import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Minus, Plus, RotateCcw, RotateCw, Undo2 } from 'lucide-react';
import { createKit } from './scenes/kit.js';
import { SCENES } from './scenes/index.js';

const VIEW_BUTTON = 'inline-flex h-11 w-11 items-center justify-center rounded-[2px] border-2 border-ink bg-paper-50 hover:bg-saffron cursor-pointer';
const PITCH_MIN = 0.05;
const PITCH_MAX = 1.45;
const MAX_LABELS = 4;
const ZOOM_MAX = 6;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const isShown = (object) => !object || (object.visible && isShown(object.parent));

// One renderer for the whole tab. Changing `machine` swaps the model inside it, so moving between
// machines never opens a second WebGL context. Draws only while something is moving and on screen.
export default function MachineStage({ machine, frame, selected, still, names, onPick, onFail }) {
  const hostRef = useRef(null);
  const labelRefs = useRef([]);
  const live = useRef({ machine, frame, selected, still, names, onPick, onFail });
  const api = useRef(null);

  useEffect(() => {
    live.current = { machine, frame, selected, still, names, onPick, onFail };
    api.current?.wake();
  }, [machine, frame, selected, still, names, onPick, onFail]);

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      live.current.onFail?.();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Redrawn only when the model moves, not when the student only turns the view.
    renderer.shadowMap.autoUpdate = false;
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab';
    canvas.setAttribute('aria-hidden', 'true');
    host.prepend(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
    // A soft indoor room for metal parts to reflect.
    const room = new RoomEnvironment();
    const baker = new THREE.PMREMGenerator(renderer);
    const reflections = baker.fromScene(room, 0.04);
    room.dispose();
    baker.dispose();
    scene.environment = reflections.texture;
    scene.environmentIntensity = 0.34;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc4b6, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.75);
    key.position.set(-5, 13, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    const floorGeometry = new THREE.PlaneGeometry(60, 60);
    const floorMaterial = new THREE.ShadowMaterial({ color: 0x111111, opacity: 0.28 });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    let kit = null;
    let model = null;
    const AXES = ['yaw', 'pitch', 'zoom', 'x', 'y', 'z'];
    const view = { yaw: 0, pitch: 0.4, zoom: 1, x: 0, y: 0, z: 0 };
    const goal = { ...view };
    const WHOLE = { zoom: 1, x: 0, y: 0, z: 0 };
    let focused = '';
    let follows = false;
    let angled = false;
    let lastState = null;
    let wasBusy = false;
    let size = { w: 0, h: 0 };
    let frameId = 0;
    let visible = false;
    let awakeUntil = 0;
    let previous = 0;
    let marked = '';

    function unload() {
      if (!model) return;
      scene.remove(model.root);
      kit.dispose();
      model = null;
      kit = null;
    }
    function load(id) {
      unload();
      kit = createKit();
      model = SCENES[id](kit);
      model.id = id;
      scene.add(model.root);
      floor.position.y = model.floor;
      Object.assign(goal, model.view, WHOLE);
      Object.assign(view, goal);
      marked = '';
      focused = '';
      follows = false;
      angled = false;
      lastState = null;
      wake();
    }

    function placeCamera() {
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const aspect = size.w / size.h;
      const dist = Math.max(model.fit.h / 2 / tan, model.fit.w / 2 / (tan * aspect)) * 1.12 / view.zoom;
      camera.aspect = aspect;
      camera.position.set(
        view.x + Math.sin(view.yaw) * Math.cos(view.pitch) * dist,
        view.y + Math.sin(view.pitch) * dist,
        view.z + Math.cos(view.yaw) * Math.cos(view.pitch) * dist
      );
      camera.lookAt(view.x, view.y, view.z);
      camera.updateProjectionMatrix();
    }

    // Lit parts get a thick orange outline.
    function mark(ids) {
      const stamp = ids.join();
      if (stamp === marked) return;
      marked = stamp;
      const visit = (object, lit) => {
        const on = object.userData.part ? ids.includes(object.userData.part) : lit;
        if (object.userData.hull) object.material = on ? kit.hullActive : kit.hullInk;
        object.children.forEach((child) => visit(child, on));
      };
      visit(model.root, false);
    }

    const bounds = new THREE.Box3();
    const point = new THREE.Vector3();

    const objectFor = (id) => model.anchors?.[id]?.() || model.parts[id];
    // Choosing a part brings the camera to it; choosing nothing goes back to the whole machine.
    function focusOn(id) {
      const next = id && objectFor(id) ? id : '';
      // `follow` models move whole parts about, so keep the chosen one in the middle.
      if (next === focused && !(next && follows)) return;
      const fresh = next !== focused;
      focused = next;
      follows = Boolean(next && model.follow);
      // Some parts are best seen from a set angle; put the view back afterwards.
      const angle = model.closeUp?.[next];
      if (fresh && (angle || angled)) Object.assign(goal, model.view, angle);
      if (fresh) angled = Boolean(angle);
      if (!next) {
        Object.assign(goal, WHOLE);
        return;
      }
      model.root.updateMatrixWorld(true); // the first frame may not be drawn yet
      bounds.setFromObject(objectFor(next));
      bounds.getCenter(point);
      const span = bounds.getSize(new THREE.Vector3());
      const across = Math.hypot(span.x, span.z);
      const up = Math.hypot(span.y, span.z);
      if (fresh) goal.zoom = clamp(0.6 * Math.min(model.fit.w / across, model.fit.h / up), 1, 3.4);
      Object.assign(goal, { x: point.x, y: point.y, z: point.z });
    }
    function placeLabels(ids) {
      const taken = [];
      labelRefs.current.forEach((element, i) => {
        if (!element) return;
        const id = ids[i];
        const object = id && objectFor(id);
        if (!object) {
          element.style.opacity = '0';
          return;
        }
        element.textContent = live.current.names[id] || id;
        bounds.setFromObject(object);
        bounds.getCenter(point);
        point.y = bounds.max.y;
        point.project(camera);
        const half = element.offsetWidth / 2 + 4;
        const height = element.offsetHeight + 3;
        const x = clamp((point.x * 0.5 + 0.5) * size.w, half, Math.max(half, size.w - half));
        let y = clamp((-point.y * 0.5 + 0.5) * size.h - 16, height, size.h - 4);
        // Stack upward past labels already placed, so names cover neither each other nor the parts
        // below. At the top edge there is no room, so go under instead.
        for (let guard = 0; guard < MAX_LABELS; guard += 1) {
          const hit = taken.find((t) => Math.abs(t.x - x) < t.half + half && Math.abs(t.y - y) < height);
          if (!hit) break;
          y = hit.y - height >= height ? hit.y - height : hit.y + height;
        }
        taken.push({ x, y, half });
        element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        element.style.opacity = '1';
      });
    }

    function tick(now) {
      frameId = 0;
      // Long enough that slow phones drop frames instead of falling behind the steps.
      const dt = Math.min((now - previous) / 1000, 0.25);
      previous = now;
      const { frame: current, selected: chosen, still: noMotion } = live.current;
      if (model && size.w && size.h) {
        // The panel for a new machine reports its first frame just after the swap.
        const state = current?.machine === model.id ? current : {};
        const busy = model.update(state, dt, noMotion);
        focusOn(chosen);
        for (const k of AXES) view[k] = noMotion ? goal[k] : view[k] + (goal[k] - view[k]) * Math.min(1, dt * 7);
        placeCamera();
        if (busy || wasBusy || state !== lastState) renderer.shadowMap.needsUpdate = true;
        wasBusy = busy;
        lastState = state;
        const ids = [...new Set([...(chosen ? [chosen] : []), ...(state.active || [])])].filter((id) => model.parts[id]);
        mark(ids);
        // Keep outlines about the same width on screen however close the camera is.
        kit.hullActive.uniforms.thickness.value = 0.075 / view.zoom;
        kit.hullInk.uniforms.thickness.value = 0.018 / view.zoom;
        renderer.render(scene, camera);
        // Models with names painted on them only need a label for the part being asked about.
        placeLabels(model.labelled ? ids.filter((id) => id === chosen) : ids);
        if (busy) awakeUntil = Math.max(awakeUntil, now + 100);
      }
      if (visible && !document.hidden && now < awakeUntil) frameId = requestAnimationFrame(tick);
    }
    function wake() {
      awakeUntil = performance.now() + 1500;
      if (!frameId && visible && !document.hidden) {
        previous = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    }

    const resizer = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      size = { w, h };
      renderer.setSize(w, h, false);
      wake();
    });
    resizer.observe(host);
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake();
    });
    watcher.observe(host);

    let drag = null;
    const caster = new THREE.Raycaster();
    function onDown(event) {
      // One finger only: a second finger would make the model jump.
      if (!event.isPrimary) return;
      drag = { x: event.clientX, y: event.clientY, moved: false };
      canvas.setPointerCapture?.(event.pointerId);
    }
    function onMove(event) {
      if (!drag || !event.isPrimary) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag = { x: event.clientX, y: event.clientY, moved: true };
      goal.yaw -= dx * 0.008;
      goal.pitch = clamp(goal.pitch + dy * 0.006, PITCH_MIN, PITCH_MAX);
      wake();
    }
    function onUp(event) {
      if (!event.isPrimary) return;
      const tap = drag && !drag.moved;
      drag = null;
      if (!tap || !model) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
      caster.setFromCamera(ndc, camera);
      // Skip grid lines and hidden shapes, which three.js also reports.
      const hit = caster.intersectObject(model.root, true).find((h) => h.object.isMesh && isShown(h.object));
      let object = hit?.object;
      let pressed = hit?.object.userData.key || null;
      while (object && !object.userData.part) {
        pressed = pressed || object.userData.key || null;
        object = object.parent;
      }
      if (object) live.current.onPick?.(object.userData.part, pressed);
    }
    const onCancel = () => { drag = null; };
    const onLost = (event) => {
      event.preventDefault();
      live.current.onFail?.();
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);
    canvas.addEventListener('webglcontextlost', onLost);
    document.addEventListener('visibilitychange', wake);

    // Signs are painted on canvas, so wait for the web fonts before building a model.
    let wanted = '';
    let closed = false;
    function show(id) {
      if (id === wanted) return;
      wanted = id;
      const fonts = document.fonts?.load ? document.fonts.load('700 20px Rajdhani').catch(() => {}) : Promise.resolve();
      Promise.race([fonts, new Promise((done) => { window.setTimeout(done, 1200); })]).then(() => {
        if (!closed && wanted === id) load(id);
      });
    }

    if (import.meta.env.DEV) window.machineStage = { renderer, scene, camera, get model() { return model; } };
    api.current = {
      show,
      wake,
      turn(yaw, pitch) {
        goal.yaw += yaw;
        goal.pitch = clamp(goal.pitch + pitch, PITCH_MIN, PITCH_MAX);
        wake();
      },
      zoom(by) {
        goal.zoom = clamp(goal.zoom * by, 0.7, ZOOM_MAX);
        wake();
      },
      reset() {
        if (model) Object.assign(goal, model.view, WHOLE);
        follows = false;
        wake();
      }
    };
    show(live.current.machine);

    return () => {
      api.current = null;
      closed = true;
      cancelAnimationFrame(frameId);
      visible = false;
      resizer.disconnect();
      watcher.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('webglcontextlost', onLost);
      document.removeEventListener('visibilitychange', wake);
      unload();
      floorGeometry.dispose();
      floorMaterial.dispose();
      key.dispose();
      reflections.dispose();
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, []);

  useEffect(() => {
    api.current?.show(machine);
  }, [machine]);

  return (
    <div>
      <div ref={hostRef} className="relative h-60 overflow-hidden border-b-2 border-ink bg-paper sm:h-[28rem]">
        {Array.from({ length: MAX_LABELS }, (_, i) => (
          <span
            key={i}
            ref={(element) => { labelRefs.current[i] = element; }}
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-[2px] border-2 border-ink bg-saffron px-1.5 font-tech text-xs font-bold uppercase text-ink opacity-0"
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 p-2">
        <button type="button" className={VIEW_BUTTON} aria-label="Turn left" onClick={() => api.current?.turn(-0.4, 0)}><RotateCw className="h-4 w-4" /></button>
        <button type="button" className={VIEW_BUTTON} aria-label="Turn right" onClick={() => api.current?.turn(0.4, 0)}><RotateCcw className="h-4 w-4" /></button>
        <button type="button" className={VIEW_BUTTON} aria-label="Zoom in" onClick={() => api.current?.zoom(1.25)}><Plus className="h-4 w-4" /></button>
        <button type="button" className={VIEW_BUTTON} aria-label="Zoom out" onClick={() => api.current?.zoom(0.8)}><Minus className="h-4 w-4" /></button>
        <button type="button" className={VIEW_BUTTON} aria-label="Reset view" onClick={() => api.current?.reset()}><Undo2 className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
