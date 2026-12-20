/**
 * The WebGL scenery behind the slides in 3D world mode, one look per world:
 *  - Mosaic:   a glowing blueprint grid behind the wall, with a little floating dust;
 *  - Carousel: a dome of stars all around and glowing rings on the floor under the slides;
 *  - Warp:     a tunnel of stars that stretch into light streaks while the camera jumps.
 * Colours come from the theme. Everything here is decoration: if WebGL is missing,
 * WorldStage simply runs without it.
 */
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Fog, GridHelper, Group,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, Points, PointsMaterial, RingGeometry, type Material, type Object3D, type Vector3
} from "three";
import type { MotionTier } from "@/features/motion/engine";
import { noise, ringRadius, SLIDE_H, SLIDE_W, WARP_GAP, type SlidePose, type World } from "@/features/motion/world";

export type Scenery = {
  root: Group;
  fog: (rest: number) => Fog | null;
  /** Per frame. `speed` is how fast the camera moves (units/ms). Returns true while it wants to keep animating at rest. */
  update: (dt: number, speed: number, camera: Vector3) => boolean;
  dispose: () => void;
};

function dotTexture(): CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

type Colors = { accent: string; accent2: string; space: string; dark: boolean };

function points(positions: number[], c: Colors, size: number, opacity: number, fog: boolean): Points {
  const a = new Color(c.accent);
  const b = new Color(c.accent2);
  const white = new Color(c.dark ? "#ffffff" : c.accent);
  const col: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const pick = i % 5 === 0 ? b : i % 3 === 0 ? white : a;
    col.push(pick.r, pick.g, pick.b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(col, 3));
  const material = new PointsMaterial({
    size, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, opacity, fog,
    map: dotTexture() ?? undefined, blending: c.dark ? AdditiveBlending : undefined
  });
  return new Points(geometry, material);
}

export function buildScenery(kind: World, poses: SlidePose[], c: Colors, tier: MotionTier): Scenery {
  const root = new Group();
  const lite = tier !== "full";
  const disposables: { geometry?: BufferGeometry; material?: Material | Material[] }[] = [];
  const keep = <T extends Object3D & { geometry?: BufferGeometry; material?: Material | Material[] }>(o: T) => { disposables.push(o); root.add(o); return o; };
  let update: Scenery["update"] = () => false;
  let fog: Scenery["fog"] = () => null;

  if (kind === "path") {
    // Mosaic: blueprint grid behind the wall.
    let w = SLIDE_W;
    let h = SLIDE_H;
    for (const p of poses) { w = Math.max(w, Math.abs(p.position.x) * 2 + SLIDE_W); h = Math.max(h, Math.abs(p.position.y) * 2 + SLIDE_H); }
    const size = Math.ceil((Math.max(w, h) * 4) / 2000) * 2000;
    const fine = keep(new GridHelper(size, size / 250, c.accent, c.accent));
    const coarse = keep(new GridHelper(size, size / 1000, c.accent2, c.accent));
    for (const [grid, opacity, z] of [[fine, c.dark ? 0.07 : 0.06, -420], [coarse, c.dark ? 0.2 : 0.14, -410]] as const) {
      grid.rotation.x = Math.PI / 2;
      grid.position.z = z;
      const m = grid.material as LineBasicMaterial;
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
    }
    const dust: number[] = [];
    const n = lite ? 140 : 380;
    for (let i = 0; i < n; i++) dust.push((noise(i, 11) - 0.5) * w * 1.6, (noise(i, 12) - 0.5) * h * 1.8, -300 + noise(i, 13) * 3200);
    const motes = keep(points(dust, c, 14, c.dark ? 0.55 : 0.4, false));
    fog = (rest) => new Fog(new Color(c.space), rest * 3, rest * 30);
    update = (dt) => {
      if (lite) return false;
      motes.position.y = Math.sin(performance.now() / 4000) * 60;
      motes.rotation.z += dt * 0.000004;
      return true;
    };
  } else if (kind === "orbit") {
    // Carousel: star dome all around, glowing rings on the floor.
    const radius = ringRadius(poses.length);
    const stars: number[] = [];
    const n = lite ? 600 : 1800;
    for (let i = 0; i < n; i++) {
      const u = noise(i, 21) * 2 - 1;
      const t = noise(i, 22) * Math.PI * 2;
      const r = 16000 + noise(i, 23) * 9000;
      const s = Math.sqrt(1 - u * u);
      stars.push(r * s * Math.cos(t), r * u * 0.8 + 2000, r * s * Math.sin(t));
    }
    const dome = keep(points(stars, c, 70, c.dark ? 0.9 : 0.5, false));
    const floorY = -SLIDE_H * 0.78;
    const ring = (inner: number, outer: number, color: string, opacity: number) => {
      const mesh = keep(new Mesh(new RingGeometry(inner, outer, 192), new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthWrite: false, blending: c.dark ? AdditiveBlending : undefined })));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = floorY;
      return mesh;
    };
    ring(radius - 25, radius + 25, c.accent, 0.85);
    ring(radius - 520, radius + 520, c.accent, c.dark ? 0.07 : 0.05);
    ring(radius * 0.42 - 12, radius * 0.42 + 12, c.accent2, 0.5);
    const inner = ring(radius * 0.18 - 6, radius * 0.18 + 6, c.accent2, 0.35);
    update = (dt) => {
      if (lite) return false;
      dome.rotation.y += dt * 0.000006;
      inner.rotation.z -= dt * 0.00004;
      return true;
    };
  } else {
    // Warp: a tunnel of stars down the deck's path, streaking while the camera jumps.
    const length = Math.max(1, poses.length) * WARP_GAP + WARP_GAP * 4;
    const n = lite ? 700 : 1800;
    const pos: number[] = [];
    for (let i = 0; i < n; i++) {
      const angle = noise(i, 31) * Math.PI * 2;
      const r = 1900 + noise(i, 32) * 5200;
      pos.push(Math.cos(angle) * r, Math.sin(angle) * r * 0.7, 9000 - noise(i, 33) * (length + 9000));
    }
    const stars = keep(points(pos, c, 22, c.dark ? 0.95 : 0.55, true));
    const starAttr = stars.geometry.getAttribute("position") as Float32BufferAttribute;
    const linePos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      linePos.set([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], i * 6);
    }
    const lineGeometry = new BufferGeometry();
    const attr = new Float32BufferAttribute(linePos, 3);
    lineGeometry.setAttribute("position", attr);
    const lineMaterial = new LineBasicMaterial({ color: c.dark ? "#ffffff" : c.accent, transparent: true, opacity: 0, depthWrite: false, fog: true, blending: c.dark ? AdditiveBlending : undefined });
    const streaks = keep(new LineSegments(lineGeometry, lineMaterial));
    streaks.visible = false;
    let shown = 0;
    fog = (rest) => new Fog(new Color(c.space), rest * 2, rest * 22);
    const span = length + 9000;
    update = (_dt, speed, camera) => {
      const len = Math.min(5200, speed * 70);
      const lines = attr.array as Float32Array;
      const dots = starAttr.array as Float32Array;
      // Stars that fall behind the camera come round again far ahead, so the tunnel never ends.
      let recycled = false;
      for (let i = 0; i < n; i++) {
        if (dots[i * 3 + 2] > camera.z + 3000) {
          dots[i * 3 + 2] -= span;
          lines[i * 6 + 2] = dots[i * 3 + 2];
          recycled = true;
        }
      }
      if (recycled) starAttr.needsUpdate = true;
      if (!recycled && Math.abs(len - shown) < 4) return false;
      shown = len;
      streaks.visible = len > 30;
      lineMaterial.opacity = Math.min(0.85, len / 1600);
      for (let i = 0; i < n; i++) lines[i * 6 + 5] = lines[i * 6 + 2] + len;
      attr.needsUpdate = true;
      return false;
    };
  }

  return {
    root,
    fog,
    update,
    dispose: () => {
      for (const o of disposables) {
        o.geometry?.dispose();
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
          (m as Material & { map?: { dispose: () => void } | null }).map?.dispose();
          m.dispose();
        }
      }
    }
  };
}
