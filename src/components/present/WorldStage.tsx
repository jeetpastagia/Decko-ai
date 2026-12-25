"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Color, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from "three";
import { CSS3DObject, CSS3DRenderer } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import type { Theme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { deckStyle, deckWorld, type MotionTier } from "@/features/motion/engine";
import {
  cameraAt, cameraPosition, depthOpacity, endCamera, flightAt, FOV, planFlight, restDistance, SLIDE_H, SLIDE_W, worldLayout,
  type CameraState, type Flight, type World
} from "@/features/motion/world";
import { buildScenery, type Scenery } from "./world-scenery";

export type WorldStageProps = {
  deck: PresentationDocument;
  theme: Theme;
  index: number;
  step: number;
  tier: MotionTier;
  label: (i: number) => string;
  /** Shown over the world once the camera has pulled back at the end. */
  endContent: ReactNode;
};

type Shown = { index: number; step: number; from: { index: number; step: number } | null; id: number };
type Engine = {
  camera: PerspectiveCamera;
  css: CSS3DRenderer;
  cssScene: Scene;
  objects: CSS3DObject[];
  gl: WebGLRenderer | null;
  glScene: Scene;
  scenery: Scenery | null;
  cam: CameraState;
  /** True once the camera has arrived at the end view (Carousel turns, Warp cruises on). */
  atEnd: boolean;
  flight: { plan: Flight; start: number; id: number } | null;
  rest: number;
  raf: number;
  last: number;
  kick: () => void;
  place: (index: number) => CameraState;
};

/** Slides further than this from where the camera is or is going aren't drawn (saves GPU memory on long decks). */
const NEARBY = 4;
/** Any step beyond the last build shows a slide complete. */
const COMPLETE = 999;

const rgb = (hex: string) => {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: string, b: string, t: number) =>
  "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");
const isDark = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45;
};

/** The space around the slides: a deeper shade of the theme, so slide edges stay visible. */
function worldColor(theme: Theme): string {
  const { background, accent, text } = theme.colors;
  return isDark(background) ? mix(mix(background, "#000000", 0.5), accent, 0.04) : mix(mix(background, text, 0.09), accent, 0.05);
}

/**
 * Audience stage for 3D world mode (v2, Sprint 9, ADR-024). Every slide floats
 * in a 3D space (CSS3D, so slides keep their real text, photos and links) over
 * WebGL scenery in the theme's colours. Each world moves differently: Mosaic
 * zooms out over a wall, Carousel turns inside a ring, Warp jumps through
 * hyperspace (see features/motion/world.ts). At rest, the normal flat slide sits exactly on top, so text is
 * sharp and builds work as usual. Loaded lazily: Three.js only downloads for
 * decks that use it.
 */
export default function WorldStage({ deck, theme, index, step, tier, label, endContent }: WorldStageProps) {
  const total = deck.slides.length;
  const kind: World = deckWorld(deck) === "off" ? "path" : (deckWorld(deck) as World);
  const style = deckStyle(deck);
  const poses = useMemo(() => worldLayout(kind, total), [kind, total]);
  const worldRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [shown, setShown] = useState<Shown>({ index, step, from: null, id: 0 });

  // One plain element per slide; CSS3D moves them in 3D and React portals draw the slides into them.
  const hosts = useMemo(
    () =>
      Array.from({ length: total }, () => {
        const el = document.createElement("div");
        el.style.width = `${SLIDE_W}px`;
        el.style.height = `${SLIDE_H}px`;
        el.style.backfaceVisibility = "hidden";
        return el;
      }),
    [total]
  );

  // A change of slide starts a flight (React's "adjust state while rendering" pattern, as in MotionStage).
  if (shown.index !== index) {
    setShown({ index, step, from: { index: shown.index, step: shown.step }, id: shown.id + 1 });
  } else if (shown.step !== step) {
    setShown({ ...shown, step });
  }

  // Latest slide index, for resizes that happen while the world is set up.
  const shownRef = useRef(shown.index);
  useEffect(() => { shownRef.current = shown.index; }, [shown.index]);

  // Build the world once per deck shape, theme and device tier.
  useEffect(() => {
    const root = worldRef.current;
    if (!root) return;
    const width = () => root.clientWidth || window.innerWidth;
    const height = () => root.clientHeight || window.innerHeight;
    const dark = isDark(theme.colors.background);
    const space = worldColor(theme);

    const camera = new PerspectiveCamera(FOV, width() / height(), 10, 200_000);
    const css = new CSS3DRenderer();
    css.domElement.style.position = "absolute";
    css.domElement.style.inset = "0";
    const cssScene = new Scene();
    const objects = poses.map((p, i) => {
      const host = hosts[i];
      host.style.boxShadow = dark ? "0 30px 120px rgba(0,0,0,0.6), 0 0 0 2px rgba(255,255,255,0.06)" : "0 24px 90px rgba(30,20,60,0.22)";
      const obj = new CSS3DObject(host);
      obj.position.copy(p.position);
      obj.quaternion.copy(p.quaternion);
      cssScene.add(obj);
      return obj;
    });

    // Scenery. Optional: if WebGL isn't available, the slides still fly.
    const glScene = new Scene();
    let gl: WebGLRenderer | null = null;
    let scenery: Scenery | null = null;
    try {
      gl = new WebGLRenderer({ antialias: kind === "orbit" && tier === "full", alpha: false, powerPreference: "low-power" });
      gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier === "lite" ? 1 : 1.5));
      gl.setClearColor(new Color(space), 1);
      gl.domElement.style.position = "absolute";
      gl.domElement.style.inset = "0";
      gl.domElement.style.width = "100%";
      gl.domElement.style.height = "100%";
      scenery = buildScenery(kind, poses, { accent: theme.colors.accent, accent2: theme.colors.accent2, space, dark }, tier);
      glScene.add(scenery.root);
      root.appendChild(gl.domElement);
    } catch {
      gl?.dispose();
      gl = null;
      scenery = null;
    }
    root.appendChild(css.domElement);

    const place = (i: number): CameraState =>
      i >= total || !poses[i] ? endCamera(kind, poses, width() / height(), restDistance(width(), height())) : cameraAt(poses[i], restDistance(width(), height()));

    const engine: Engine = {
      camera, css, cssScene, objects, gl, glScene, scenery,
      cam: place(index),
      atEnd: index >= total,
      flight: null,
      rest: restDistance(width(), height()),
      raf: 0,
      last: performance.now(),
      kick: () => { if (!engine.raf) engine.raf = requestAnimationFrame(frame); },
      place
    };
    engineRef.current = engine;

    const lastPos = cameraPosition(engine.cam);
    const draw = (moved: boolean, fov: number) => {
      if (moved) {
        if (camera.fov !== fov) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
        camera.position.copy(cameraPosition(engine.cam));
        camera.quaternion.copy(engine.cam.quaternion);
        camera.updateMatrixWorld();
        for (const obj of objects) obj.element.style.opacity = String(depthOpacity(camera.position.distanceTo(obj.position), engine.cam.distance));
        css.render(cssScene, camera);
      }
      gl?.render(glScene, camera);
    };

    const up = new Vector3(0, 1, 0);
    function frame(now: number) {
      engine.raf = 0;
      const dt = Math.min(64, now - engine.last);
      engine.last = now;
      let moved = false;
      let fov = FOV;
      const f = engine.flight;
      if (f) {
        const t = (now - f.start) / f.plan.durationMs;
        const at = flightAt(f.plan, t);
        engine.cam = at.state;
        fov = at.fov;
        moved = true;
        if (t >= 1) {
          engine.flight = null;
          setShown((s) => (s.id === f.id ? { ...s, from: null } : s));
        }
      } else if (engine.atEnd && kind === "orbit") {
        // The carousel slowly turns, showing every slide around you.
        engine.cam = { ...engine.cam, quaternion: new Quaternion().setFromAxisAngle(up, dt * 0.00009).multiply(engine.cam.quaternion) };
        moved = true;
      } else if (engine.atEnd && kind === "space") {
        // Cruise on through open space.
        engine.cam = { ...engine.cam, target: engine.cam.target.clone().add(new Vector3(0, 0, -dt * (tier === "full" ? 2.6 : 1.4))) };
        moved = true;
      }
      const pos = cameraPosition(engine.cam);
      const speed = dt > 0 ? pos.distanceTo(lastPos) / dt : 0;
      lastPos.copy(pos);
      const ambient = engine.scenery?.update(dt, speed, pos) ?? false;
      draw(moved, fov);
      if (engine.flight || moved || ambient) engine.raf = requestAnimationFrame(frame);
    }

    const resize = () => {
      camera.aspect = width() / height();
      camera.updateProjectionMatrix();
      css.setSize(width(), height());
      gl?.setSize(width(), height(), false);
      engine.rest = restDistance(width(), height());
      glScene.fog = scenery?.fog(engine.rest) ?? null;
      if (!engine.flight) engine.cam = place(shownRef.current);
      draw(true, camera.fov);
    };
    resize();
    // Compile the scenery's shaders now, so the first flight doesn't stutter.
    try { gl?.compile(glScene, camera); } catch { /* decoration only */ }
    window.addEventListener("resize", resize);
    engine.kick();

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(engine.raf);
      engineRef.current = null;
      cssScene.clear();
      css.domElement.remove();
      scenery?.dispose();
      if (gl) {
        gl.dispose();
        gl.domElement.remove();
      }
    };
    // `index` is read through shownRef so slide changes don't rebuild the world.
  }, [hosts, poses, kind, theme, tier, total]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fly to the new slide, starting from wherever the camera is now (so a quick second press just re-aims).
  useEffect(() => {
    const from = shown.from;
    if (!from) return;
    const engine = engineRef.current;
    if (!engine) {
      setShown((s) => (s.id === shown.id ? { ...s, from: null } : s)); // no world yet: land at once
      return;
    }
    const jumps = Math.abs(shown.index - from.index);
    engine.atEnd = false;
    engine.flight = { plan: planFlight(kind, engine.cam, engine.place(shown.index), style, tier, jumps, shown.index > from.index, deck.motion?.worldSpeed ?? "normal"), start: performance.now(), id: shown.id };
    engine.kick();
  }, [shown.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once per slide change

  // Once the camera has landed at the end, the end view keeps moving (Carousel, Warp).
  const landedAtEnd = shown.index >= total && shown.from === null;
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.atEnd = landedAtEnd;
    if (landedAtEnd) engine.kick();
  }, [landedAtEnd]);

  const ended = shown.index >= total;
  const flying = shown.from !== null;
  const near = (i: number) => ended || Math.abs(i - shown.index) <= NEARBY || (shown.from !== null && Math.abs(i - shown.from.index) <= NEARBY);
  const copyStep = (i: number) => (shown.from && i === shown.from.index ? shown.from.step : i < shown.index ? COMPLETE : i === shown.index ? shown.step : 0);

  return (
    <div className="relative" style={{ containerType: "inline-size" }}>
      <div ref={worldRef} aria-hidden data-world={kind} style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none", overflow: "hidden", background: worldColor(theme) }} />
      {hosts.map((host, i) =>
        createPortal(
          near(i) ? <SlideRenderer slide={deck.slides[i]} theme={theme} label={label(i)} build={{ step: copyStep(i), style, tier }} /> : null,
          host,
          deck.slides[i]?.id ?? String(i)
        )
      )}
      <div data-world-overlay style={{ position: "relative", zIndex: 1, visibility: flying || ended ? "hidden" : "visible" }}>
        {ended ? (
          <div className="aspect-video" />
        ) : (
          <ModelMode mode="live" interactive><SlideRenderer links slide={deck.slides[shown.index]} theme={theme} label={label(shown.index)} build={{ step: shown.step, style, tier }} /></ModelMode>
        )}
      </div>
      {ended && !flying && (
        <div className="decko-world-end pointer-events-none fixed inset-x-0 top-[14vh] z-[2] grid justify-items-center text-center" style={{ color: theme.colors.text }}>
          {endContent}
        </div>
      )}
    </div>
  );
}
