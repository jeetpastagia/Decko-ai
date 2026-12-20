/**
 * 3D world mode (v2, Sprint 9, ADR-024): where each slide floats and how the
 * camera moves between them. Each world has its own *kind* of motion, so they
 * feel different, not just arranged differently:
 *  - Mosaic   (stored as "path"):  slides pinned on a giant wall; the camera zooms far out, then dives in.
 *  - Carousel (stored as "orbit"): you stand inside a ring of slides; the camera turns to face each one.
 *  - Warp     (stored as "space"): slides float down a tunnel; each change is a hyperspace jump
 *                                   (the view stretches, the camera rolls, stars streak).
 * The stored ids stay as they were, so decks saved before the redesign keep working.
 *
 * Pure maths on Three.js vectors, unit-tested without a browser. Only the
 * lazily loaded WorldStage imports this file.
 *
 * Units: one slide is SLIDE_W × SLIDE_H world units (= its CSS pixels in the
 * CSS3D layer). At rest the camera faces a slide squarely with the normal
 * field of view, so the flat slide drawn on top lines up exactly.
 */
import { Euler, Quaternion, Vector3 } from "three";
import type { MotionStyle, WorldKind, WorldSpeed } from "@/slide-engine/schema";
import type { MotionTier } from "./engine";

export const SLIDE_W = 1600;
export const SLIDE_H = 900;
export const FOV = 40;

export type World = Exclude<WorldKind, "off">;
export type SlidePose = { position: Vector3; quaternion: Quaternion };
/** The camera as "what it looks at, which way it faces, how far back it is". Interpolating these keeps flights smooth. */
export type CameraState = { target: Vector3; quaternion: Quaternion; distance: number };

/** Small deterministic noise in [0, 1), so a deck always gets the same world. */
export const noise = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const pose = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): SlidePose => ({
  position: new Vector3(x, y, z),
  quaternion: new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ"))
});

/** Carousel ring radius: wide enough that neighbours don't overlap and the camera stands well inside. */
export const ringRadius = (count: number) => Math.max((Math.max(6, count) * 2100) / (2 * Math.PI), 3400);
/** Warp: distance between slides down the tunnel. */
export const WARP_GAP = 6500;
/** Mosaic: wall grid spacing and columns (a roughly 16:10 wall). */
export const CELL_X = 1950;
export const CELL_Y = 1200;
export const mosaicColumns = (count: number) => Math.max(2, Math.ceil(Math.sqrt(count * 1.6)));

/** Where each of `count` slides sits. */
export function worldLayout(kind: World, count: number): SlidePose[] {
  const poses: SlidePose[] = [];
  const cols = mosaicColumns(count);
  const rows = Math.ceil(count / cols);
  const radius = ringRadius(count);
  const perRing = Math.max(6, count);
  for (let i = 0; i < count; i++) {
    switch (kind) {
      case "path": {
        // Reading order on a wall: left to right, top to bottom, each slide pinned slightly askew.
        const col = i % cols;
        const row = Math.floor(i / cols);
        poses.push(pose(
          (col - (cols - 1) / 2) * CELL_X + (noise(i, 1) - 0.5) * 160,
          ((rows - 1) / 2 - row) * CELL_Y + (noise(i, 2) - 0.5) * 120,
          (noise(i, 3) - 0.5) * 260,
          0, 0, (noise(i, 4) - 0.5) * 0.07
        ));
        break;
      }
      case "orbit": {
        // A ring around the viewer, clockwise from straight ahead; every slide faces the centre.
        const a = (i * 2 * Math.PI) / perRing;
        poses.push(pose(radius * Math.sin(a), 0, -radius * Math.cos(a), 0, -a));
        break;
      }
      case "space":
        // Straight down a tunnel, swaying left/right and up/down, each with its own roll.
        poses.push(pose(Math.sin(i * 1.7) * 700, Math.cos(i * 1.3) * 380, -i * WARP_GAP, 0, 0, (noise(i, 5) - 0.5) * 0.24));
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

/**
 * Where the camera goes after the last slide:
 *  - Mosaic: pulled back to see the whole wall (slides in the lower part, under the closing words);
 *  - Carousel: raised inside the ring, looking out over it (WorldStage then turns it slowly);
 *  - Warp: flown on past the last slide into open space.
 */
export function endCamera(kind: World, poses: SlidePose[], aspect: number, rest: number): CameraState {
  const halfFov = (FOV * Math.PI) / 360;
  if (kind === "orbit") {
    const radius = poses.length ? Math.hypot(poses[0].position.x, poses[0].position.z) : ringRadius(0);
    const last = poses.at(-1);
    const yaw = last ? -Math.atan2(last.position.x, -last.position.z) : 0;
    // Facing the last slide's direction from above the middle, tilted down a little.
    const quaternion = new Quaternion().setFromEuler(new Euler(-0.12, yaw, 0, "YXZ"));
    return { target: new Vector3(0, radius * 0.45, 0), quaternion, distance: radius * 0.9 };
  }
  if (kind === "space") {
    const last = poses.at(-1) ?? pose(0, 0, 0);
    return { target: last.position.clone().add(new Vector3(0, 0, -WARP_GAP * 1.3)), quaternion: new Quaternion(), distance: rest };
  }
  const target = new Vector3();
  for (const p of poses) target.add(p.position);
  target.divideScalar(Math.max(1, poses.length));
  let halfW = SLIDE_W / 2;
  let halfH = SLIDE_H / 2;
  for (const p of poses) {
    halfW = Math.max(halfW, Math.abs(p.position.x - target.x) + SLIDE_W * 0.6);
    halfH = Math.max(halfH, Math.abs(p.position.y - target.y) + SLIDE_H * 0.6);
  }
  // Fit the wall into the lower ~60% of the screen, under the closing words.
  const distance = Math.max(halfH / (Math.tan(halfFov) * 0.62), halfW / (Math.tan(halfFov) * aspect * 0.92));
  target.y += distance * Math.tan(halfFov) * 0.36;
  return { target, quaternion: new Quaternion(), distance };
}

/** Where the camera actually is for a state: behind the target along its own +Z. */
export const cameraPosition = (s: CameraState): Vector3 =>
  new Vector3(0, 0, 1).applyQuaternion(s.quaternion).multiplyScalar(s.distance).add(s.target);

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeInOutQuint = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2);

export type Flight = {
  from: CameraState;
  to: CameraState;
  durationMs: number;
  /** How far the camera pulls back mid-way, as a fraction of its distance. */
  lift: number;
  /** Extra field of view at mid-flight, in degrees (the Warp "stretch"). */
  fovPulse: number;
  /** Roll at mid-flight, in radians (Warp). */
  roll: number;
  /** Carousel: turn around the ring's vertical axis instead of cutting across it. */
  spin: boolean;
  ease: (t: number) => number;
};

/**
 * Flight length per speed choice (owner feedback 2026-12-20: flights felt too fast).
 * "normal" is a little calmer than the first version; "fast" is about the original pace.
 */
export const worldSpeedFactor: Record<WorldSpeed, number> = { slow: 1.9, normal: 1.3, fast: 0.85 };

const boldness: Record<MotionStyle, number> = { off: 0, subtle: 0.6, smooth: 1, cinematic: 1.35 };

/**
 * Plans a flight between two camera states, in the manner of the deck's world.
 * `forward` says which way the deck is moving (the Warp roll alternates with it).
 */
export function planFlight(kind: World, from: CameraState, to: CameraState, style: MotionStyle, tier: MotionTier, jumps = 1, forward = true, speed: WorldSpeed = "normal"): Flight {
  const b = boldness[style];
  const gap = from.target.distanceTo(to.target);
  // Into or out of the end view (different distance or height), rather than slide to slide.
  const endLeg = Math.abs(from.distance - to.distance) > Math.min(from.distance, to.distance) * 0.3 || Math.abs(from.target.y - to.target.y) > SLIDE_H * 1.5 && kind === "orbit";
  const reach = 1 + Math.min(0.6, Math.max(0, jumps - 1) * 0.15);
  const pace = (tier === "lite" ? 0.8 : 1) * worldSpeedFactor[speed];
  const ms = (subtle: number, smooth: number, cinematic: number) => (style === "cinematic" ? cinematic : style === "subtle" ? subtle : smooth);
  const flight = (o: Partial<Flight> & { durationMs: number }): Flight =>
    ({ from, to, lift: 0, fovPulse: 0, roll: 0, spin: false, ease: easeInOutCubic, ...o, durationMs: Math.round(o.durationMs * pace) });

  if (kind === "path") {
    // Zoom out far enough to see the wall around both slides, then dive in.
    const lift = endLeg ? 0.1 : Math.min(2.8, Math.max(0.9, (gap / 1900) * 0.8)) * b;
    return flight({ lift, durationMs: ms(1200, 1600, 2000) * reach * (endLeg ? 1.2 : 1) });
  }
  if (kind === "orbit") {
    // Turn on the spot, stepping back to the middle of the ring so the neighbours swing into view around you.
    const ring = Math.hypot(from.target.x, from.target.z);
    const toCentre = Math.max(0.3, (ring * 0.92) / Math.max(1, from.distance) - 1);
    return flight({ spin: !endLeg, lift: endLeg ? 0 : toCentre * Math.min(1, b), durationMs: ms(1100, 1400, 1800) * reach * (endLeg ? 1.4 : 1) });
  }
  // Warp: a short, punchy jump with a stretch and a roll.
  return flight({
    lift: 0.05,
    fovPulse: (endLeg ? 18 : 30) * b,
    roll: (forward ? 1 : -1) * 0.32 * b,
    durationMs: ms(850, 1100, 1350) * Math.min(1.4, reach) * (endLeg ? 1.3 : 1),
    ease: easeInOutQuint
  });
}

/** Yaw of a camera that looks along -Z rotated by `q`. */
export const yawOf = (q: Quaternion) => {
  const f = new Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-f.x, -f.z);
};

export type FlightFrame = { state: CameraState; fov: number };

/** Camera state and field of view `t` (0…1) into a flight. */
export function flightAt(f: Flight, t: number): FlightFrame {
  const k = Math.min(1, Math.max(0, t));
  const e = f.ease(k);
  const bump = Math.sin(Math.PI * k);
  let target: Vector3;
  let quaternion: Quaternion;
  if (f.spin && k < 1) {
    // Carousel: swing the look-at point around the ring (the short way), so the camera turns in place.
    const y0 = yawOf(f.from.quaternion);
    let dy = yawOf(f.to.quaternion) - y0;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const yaw = y0 + dy * e;
    const r0 = Math.hypot(f.from.target.x, f.from.target.z);
    const r = r0 + (Math.hypot(f.to.target.x, f.to.target.z) - r0) * e;
    target = new Vector3(-Math.sin(yaw) * r, f.from.target.y + (f.to.target.y - f.from.target.y) * e, -Math.cos(yaw) * r);
    quaternion = new Quaternion().setFromEuler(new Euler(0, yaw, 0, "YXZ"));
  } else if (k >= 1) {
    target = f.to.target.clone();
    quaternion = f.to.quaternion.clone();
  } else {
    target = f.from.target.clone().lerp(f.to.target, e);
    quaternion = f.from.quaternion.clone().slerp(f.to.quaternion, e);
  }
  if (f.roll) quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), f.roll * bump));
  const distance = (f.from.distance + (f.to.distance - f.from.distance) * e) * (1 + f.lift * bump);
  return { state: { target, quaternion, distance }, fov: FOV + f.fovPulse * bump };
}

/**
 * Slides further away fade a little, so the current one stands out and depth
 * reads clearly. Relative to how far back the camera is, so the wall overview
 * still shows every slide.
 */
export function depthOpacity(distanceToCamera: number, cameraDistance: number): number {
  return 1 - Math.min(0.75, Math.max(0, (distanceToCamera - cameraDistance * 1.2) / (cameraDistance * 5)));
}
