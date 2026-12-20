"use client";

/**
 * Draws 3D models (Sprint 10, ADR-026). Loaded on demand (dynamic import), so
 * three.js only reaches pages that show a model.
 *
 * - Live: one small WebGL canvas per model, only where it matters (the editor
 *   canvas and the slide being presented). Renders only while turning or being
 *   dragged, and pauses when off screen or the tab is hidden.
 * - Poster: a still picture from one shared offscreen renderer, cached, for
 *   thumbnails, PDF and PowerPoint.
 */
import {
  Box3, Color, DirectionalLight, Group, HemisphereLight, LoadingManager, Mesh, PerspectiveCamera, PMREMGenerator, Scene,
  Sphere, WebGLRenderer, type Material, type Object3D, type Texture
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ModelSource } from "@/slide-engine/schema";
import type { ModelPalette } from "./catalog";
import { buildLibraryModel } from "./library";
import { downloadModel } from "./uploads";

const FOV = 30;
/** Resting view: three-quarters from the front, a little from above. */
const REST_YAW = -0.55;
const REST_PITCH = 0.16;

// --- Loading -----------------------------------------------------------------------

const uploads = new Map<string, Promise<Object3D>>();

/** Parse an uploaded model once per page; every view gets a clone. Never fetches anything the file names. */
function loadUpload(path: string): Promise<Object3D> {
  let pending = uploads.get(path);
  if (!pending) {
    pending = downloadModel(path).then((buffer) => {
      const manager = new LoadingManager();
      // Embedded textures arrive as blob: URLs; anything else is refused (checkGlb already rejects URIs).
      manager.setURLModifier((url) => (url.startsWith("blob:") || url.startsWith("data:") ? url : "data:,"));
      return new GLTFLoader(manager).parseAsync(buffer, "").then((gltf) => gltf.scene as Object3D);
    });
    pending.catch(() => uploads.delete(path)); // let a later view retry
    uploads.set(path, pending);
  }
  return pending.then((scene) => scene.clone(true));
}

async function loadObject(source: ModelSource, palette: ModelPalette): Promise<{ object: Object3D; owned: boolean }> {
  if (source.kind === "library") return { object: buildLibraryModel(source.model, palette), owned: true };
  return { object: await loadUpload(source.path), owned: false };
}

/** Centre the model and scale it to a unit sphere, inside a pivot we can turn. */
function frame(object: Object3D): Group {
  const box = new Box3().setFromObject(object);
  const sphere = box.getBoundingSphere(new Sphere());
  const scale = sphere.radius > 0 ? 1 / sphere.radius : 1;
  const inner = new Group();
  inner.add(object);
  object.position.sub(sphere.center);
  inner.scale.setScalar(scale);
  const pivot = new Group();
  pivot.add(inner);
  return pivot;
}

function disposeObject(object: Object3D) {
  object.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose?.();
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as Material[];
    for (const mat of mats) mat.dispose();
  });
}

// --- Scene -----------------------------------------------------------------------

type Rig = { scene: Scene; camera: PerspectiveCamera; pivot: Group; spinners: { o: Object3D; rate: number }[]; env: Texture };

function makeRig(renderer: WebGLRenderer, object: Object3D, palette: ModelPalette | null): Rig {
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.55; // reflections, without washing out the theme colours
  scene.add(new HemisphereLight(0xffffff, 0x3a3550, 1.1));
  const key = new DirectionalLight(0xffffff, 1.8);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new DirectionalLight(palette ? new Color(palette.second) : 0xffffff, 1.1);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  const pivot = frame(object);
  pivot.rotation.set(REST_PITCH, REST_YAW, 0);
  scene.add(pivot);
  // Parts that turn on their own while live (the gears mesh with each other).
  const spinners: Rig["spinners"] = [];
  object.traverse((o) => {
    const m = /^spin:(-?[\d.]+)$/.exec(o.name);
    if (m) spinners.push({ o, rate: Number(m[1]) });
  });
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 50);
  return { scene, camera, pivot, spinners, env };
}

/** Place the camera so the unit sphere fits the frame at this aspect. */
function aim(camera: PerspectiveCamera, aspect: number) {
  camera.aspect = aspect;
  const v = (FOV * Math.PI) / 360;
  const h = Math.atan(Math.tan(v) * aspect);
  const distance = (1 / Math.sin(Math.min(v, h))) * 1.04;
  camera.position.set(0, 0, distance);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}

// --- Live view ---------------------------------------------------------------------

export type LiveOptions = { source: ModelSource; palette: ModelPalette; autoSpin: boolean; interactive: boolean };
export type LiveHandle = { update(opts: Pick<LiveOptions, "autoSpin" | "interactive">): void; dispose(): void };

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Mount a live, turning model filling `host`. Rejects if WebGL or the model isn't available. */
export async function mountLive(host: HTMLElement, options: LiveOptions): Promise<LiveHandle> {
  const { object, owned } = await loadObject(options.source, options.palette);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { width: "100%", height: "100%", display: "block", touchAction: "none" });
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const rig = makeRig(renderer, object, options.source.kind === "library" ? options.palette : null);

  let autoSpin = options.autoSpin && !reducedMotion();
  let interactive = options.interactive;
  let visible = true;
  let raf = 0;
  let last = 0;
  let dirty = true;
  let yaw = REST_YAW;
  let pitch = REST_PITCH;
  let velocity = 0;
  let drag: { x: number; y: number; t: number } | null = null;
  let travelled = 0; // pixels moved in the current press: a tap still advances the slide

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    aim(rig.camera, w / h);
    dirty = true;
    kick();
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    let moving = false;
    if (!drag) {
      if (Math.abs(velocity) > 0.02) {
        yaw += velocity * dt;
        velocity *= Math.pow(0.04, dt); // drag inertia fades out in about a second
        moving = true;
      } else velocity = 0;
      if (autoSpin) {
        yaw += 0.35 * dt;
        pitch += (REST_PITCH - pitch) * Math.min(1, dt * 1.5);
        moving = true;
      }
    }
    if (autoSpin) for (const s of rig.spinners) s.o.rotation.z += s.rate * 0.5 * dt;
    if (moving || dirty || drag) {
      rig.pivot.rotation.set(pitch, yaw, 0);
      renderer.render(rig.scene, rig.camera);
      dirty = false;
    }
    if ((moving || drag) && visible && !document.hidden) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  function kick() {
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(tick);
  }

  const onDown = (e: PointerEvent) => {
    if (!interactive) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, t: performance.now() };
    travelled = 0;
    velocity = 0;
    kick();
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const now = performance.now();
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    travelled += Math.abs(dx) + Math.abs(dy);
    const turn = dx / Math.max(120, host.clientWidth) * Math.PI * 1.6;
    yaw += turn;
    pitch = Math.max(-1.1, Math.min(1.1, pitch + (dy / Math.max(120, host.clientHeight)) * Math.PI));
    velocity = turn / Math.max(0.008, (now - drag.t) / 1000);
    drag = { x: e.clientX, y: e.clientY, t: now };
    dirty = true;
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (performance.now() - drag.t > 80) velocity = 0; // held still before letting go
    drag = null;
    kick();
  };
  // A drag on the model must not also advance the slide (click) or count as a swipe (touch); a tap still does.
  const stop = (e: Event) => { if (interactive && travelled > 6) e.stopPropagation(); };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("click", stop);
  canvas.addEventListener("touchstart", stop, { passive: true });
  canvas.addEventListener("touchend", stop);

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    if (visible) kick();
  });
  io.observe(host);
  const onVisibility = () => kick();
  document.addEventListener("visibilitychange", onVisibility);
  resize();

  return {
    update(next) {
      autoSpin = next.autoSpin && !reducedMotion();
      interactive = next.interactive;
      canvas.style.cursor = interactive ? "grab" : "";
      kick();
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      rig.env.dispose();
      if (owned) disposeObject(object);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}

// --- Posters -------------------------------------------------------------------------

let shared: WebGLRenderer | null = null;
let queue: Promise<unknown> = Promise.resolve();
const posters = new Map<string, Promise<string>>();
const MAX_POSTERS = 80;

function sharedRenderer(): WebGLRenderer {
  if (!shared) {
    shared = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, canvas: document.createElement("canvas") });
    shared.setPixelRatio(1);
  }
  return shared;
}

/**
 * A still picture (PNG data URL) of the model at its resting angle, `width` × `height`
 * pixels. Cached by model, colours and size; drawn one at a time on a shared renderer.
 */
export function posterUrl(source: ModelSource, palette: ModelPalette, width: number, height: number): Promise<string> {
  const w = Math.max(16, Math.min(2048, Math.round(width)));
  const h = Math.max(16, Math.min(2048, Math.round(height)));
  const key = JSON.stringify([source, source.kind === "library" ? palette : null, w, h]);
  const hit = posters.get(key);
  if (hit) {
    posters.delete(key); // keep recently used ones at the end
    posters.set(key, hit);
    return hit;
  }
  const job = queue.then(async () => {
    const { object, owned } = await loadObject(source, palette);
    const renderer = sharedRenderer();
    const rig = makeRig(renderer, object, source.kind === "library" ? palette : null);
    try {
      renderer.setSize(w, h, false);
      aim(rig.camera, w / h);
      renderer.setClearColor(0x000000, 0);
      renderer.render(rig.scene, rig.camera);
      return renderer.domElement.toDataURL("image/png");
    } finally {
      rig.env.dispose();
      if (owned) disposeObject(object);
    }
  });
  queue = job.catch(() => undefined);
  posters.set(key, job);
  job.catch(() => posters.delete(key));
  while (posters.size > MAX_POSTERS) posters.delete(posters.keys().next().value as string);
  return job;
}
