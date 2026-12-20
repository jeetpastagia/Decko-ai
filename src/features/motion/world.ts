/**
 * 3D world mode (v2, Sprint 9, ADR-024): where each slide floats in space and
 * how the camera flies from one slide to the next. Pure maths on Three.js
 * vectors, so it is unit-tested without a browser. Only the lazily loaded
 * WorldStage imports this file, so Three.js never lands in other pages.
 *
 * Units: one slide is SLIDE_W × SLIDE_H world units (= its CSS pixels in the
 * CSS3D layer). At rest the camera faces a slide squarely, so the flat slide
 * drawn on top lines up exactly and text stays sharp.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { MotionStyle, WorldKind } from "@/slide-engine/schema";
import type { MotionTier } from "./engine";

export const SLIDE_W = 1600;
export const SLIDE_H = 900;
export const FOV = 40;

export type SlidePose = { position: Vector3; quaternion: Quaternion };
/** The camera as "what it looks at, which way it faces, how far back it is". Interpolating these keeps flights smooth. */
export type CameraState = { target: Vector3; quaternion: Quaternion; distance: number };

/** Small deterministic noise in [0, 1), so a deck always gets the same world. */
const noise = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const pose = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): SlidePose => ({
  position: new Vector3(x, y, z),
  quaternion: new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ"))
});

/**
 * Where each of `count` slides sits:
 *  - path: a winding gallery walk, slides turned slightly towards the road;
 *  - orbit: a rising ring around a centre, slides facing outwards;
 *  - space: a deep flight forward, slides scattered and gently tilted.
 */
export function worldLayout(kind: Exclude<WorldKind, "off">, count: number): SlidePose[] {
  const poses: SlidePose[] = [];
  for (let i = 0; i < count; i++) {
    switch (kind) {
      case "path": {
        const wave = Math.sin(i * 0.8);
        poses.push(pose(i * 2100, Math.sin(i * 1.3) * 160, wave * 900, 0, -Math.cos(i * 0.8) * 0.32));
        break;
      }
      case "orbit": {
        const perRing = Math.max(6, Math.min(count, 10));
        const radius = (perRing * 2050) / (2 * Math.PI);
        const a = (i * 2 * Math.PI) / perRing;
        poses.push(pose(radius * Math.sin(a), i * 280, radius * Math.cos(a), 0, a));
        break;
      }
      case "space":
        poses.push(pose(
          i * 1500 + (noise(i, 1) - 0.5) * 900,
          (noise(i, 2) - 0.5) * 1300,
          -i * 1800,
          (noise(i, 3) - 0.5) * 0.24,
          (noise(i, 4) - 0.5) * 0.6,
          (noise(i, 5) - 0.5) * 0.08
        ));
        break;
    }
  }
  return poses;
}

/** Camera distance at which a slide fills the same box the flat presenter uses (letterboxed 16:9). */
export function restDistance(viewW: number, viewH: number): number {
  const slideW = Math.min(viewW, (viewH * 16) / 9);
  const slideH = (slideW * 9) / 16;
  return (SLIDE_H / 2 / Math.tan((FOV * Math.PI) / 360)) * (viewH / Math.max(1, slideH));
}

/** Facing a slide squarely, `distance` in front of it. */
export const cameraAt = (slide: SlidePose, distance: number): CameraState => ({
  target: slide.position.clone(),
  quaternion: slide.quaternion.clone(),
  distance
});

/** Pulled far back so the whole world is in view (shown at the end of the deck). */
export function overviewCamera(kind: Exclude<WorldKind, "off">, poses: SlidePose[], aspect: number): CameraState {
  const target = new Vector3();
  for (const p of poses) target.add(p.position);
  target.divideScalar(Math.max(1, poses.length));
  let radius = 0;
  for (const p of poses) radius = Math.max(radius, p.position.distanceTo(target));
  radius += SLIDE_W * 0.6;
  const dir = (kind === "orbit" ? new Vector3(0, 0.42, 1) : kind === "space" ? new Vector3(0.75, 0.35, 1) : new Vector3(0, 0.3, 1)).normalize();
  const halfFov = (FOV * Math.PI) / 360;
  const fit = Math.min(halfFov, Math.atan(Math.tan(halfFov) * aspect));
  const distance = (radius / Math.sin(fit)) * 1.1;
  const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(dir, new Vector3(), new Vector3(0, 1, 0)));
  // Aim a little above the slides, so they sit in the lower part of the screen under the closing words.
  target.add(new Vector3(0, 1, 0).applyQuaternion(quaternion).multiplyScalar(radius * 0.38));
  return { target, quaternion, distance };
}

/** Where the camera actually is for a state: behind the target along its own +Z. */
export const cameraPosition = (s: CameraState): Vector3 =>
  new Vector3(0, 0, 1).applyQuaternion(s.quaternion).multiplyScalar(s.distance).add(s.target);

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export type Flight = { from: CameraState; to: CameraState; durationMs: number; lift: number };

const styleLift: Record<MotionStyle, number> = { off: 0, subtle: 0.55, smooth: 1, cinematic: 1.35 };

/**
 * Plans a flight. The camera pulls back mid-way (more for far-apart slides and
 * bolder styles) so the audience sees the world, then lands square on the next slide.
 */
export function planFlight(from: CameraState, to: CameraState, style: MotionStyle, tier: MotionTier, jumps = 1): Flight {
  const gap = from.target.distanceTo(to.target);
  const overview = Math.abs(from.distance - to.distance) > Math.min(from.distance, to.distance);
  const lift = overview ? 0.12 : Math.min(1.2, Math.max(0.3, (gap / 2600) * 0.5)) * styleLift[style];
  const base = style === "cinematic" ? 1900 : style === "subtle" ? 1000 : 1400;
  const reach = 1 + Math.min(0.6, Math.max(0, jumps - 1) * 0.15);
  const durationMs = Math.round(base * reach * (overview ? 1.3 : 1) * (tier === "lite" ? 0.8 : 1));
  return { from, to, durationMs, lift };
}

/** Camera state `t` (0…1) into a flight. */
export function flightAt(f: Flight, t: number): CameraState {
  const k = Math.min(1, Math.max(0, t));
  const e = easeInOutCubic(k);
  return {
    target: f.from.target.clone().lerp(f.to.target, e),
    quaternion: f.from.quaternion.clone().slerp(f.to.quaternion, e),
    distance: (f.from.distance + (f.to.distance - f.from.distance) * e) * (1 + f.lift * Math.sin(Math.PI * k))
  };
}

/**
 * Slides further away fade a little, so the current one stands out and depth
 * reads clearly. Relative to how far back the camera is, so the overview at
 * the end still shows every slide.
 */
export function depthOpacity(distanceToCamera: number, cameraDistance: number): number {
  return 1 - Math.min(0.75, Math.max(0, (distanceToCamera - cameraDistance * 1.2) / (cameraDistance * 5)));
}
