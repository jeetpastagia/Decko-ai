/**
 * The built-in 3D models (Sprint 10, ADR-026), made from three.js geometry in
 * code: no downloads, no licences, and every colour comes from the deck theme.
 * Each builder returns a group around the origin; the stage centres and
 * scales it, so sizes here are only relative.
 */
import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  Group, IcosahedronGeometry, LatheGeometry, Line, LineBasicMaterial, LineLoop, Mesh, MeshStandardMaterial, OctahedronGeometry,
  Path, RingGeometry, Shape, SphereGeometry, TorusGeometry, TorusKnotGeometry, TubeGeometry, Vector2, Vector3,
  type ColorRepresentation, type Material, type Object3D
} from "three";
import type { LibraryModel } from "@/slide-engine/schema";
import type { ModelPalette } from "./catalog";

const mat = (color: ColorRepresentation, roughness = 0.45, metalness = 0.1, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}) =>
  new MeshStandardMaterial({ color, roughness, metalness, ...extra });

const mesh = (geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) => {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
};

const circle = (radius: number, y: number, segments = 96) => {
  const points: Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    points.push(new Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
  }
  return new BufferGeometry().setFromPoints(points);
};

function globe(p: ModelPalette): Object3D {
  const g = new Group();
  g.add(mesh(new SphereGeometry(1, 64, 48), mat(p.main, 0.55, 0.05)));
  const lines = new LineBasicMaterial({ color: p.neutral, transparent: true, opacity: 0.75 });
  for (const lat of [-60, -30, 0, 30, 60]) {
    const r = Math.cos((lat * Math.PI) / 180) * 1.006;
    g.add(new LineLoop(circle(r, Math.sin((lat * Math.PI) / 180) * 1.006), lines));
  }
  for (let i = 0; i < 6; i++) {
    const meridian = new LineLoop(circle(1.006, 0), lines);
    meridian.rotation.set(Math.PI / 2, 0, (i / 6) * Math.PI);
    g.add(meridian);
  }
  // Desk-globe frame: a half ring around the axis and a small stand.
  const frame = mesh(new TorusGeometry(1.16, 0.025, 12, 96, Math.PI), mat(p.second, 0.3, 0.6));
  frame.rotation.z = Math.PI / 2;
  g.add(frame);
  g.rotation.z = (-23.4 * Math.PI) / 180;
  const holder = new Group();
  holder.add(g);
  holder.add(mesh(new CylinderGeometry(0.04, 0.04, 0.4, 12), mat(p.second, 0.3, 0.6), 0, -1.3, 0));
  holder.add(mesh(new CylinderGeometry(0.45, 0.55, 0.1, 48), mat(p.second, 0.3, 0.6), 0, -1.52, 0));
  return holder;
}

function planet(p: ModelPalette): Object3D {
  const g = new Group();
  const sphere = new SphereGeometry(1, 64, 48);
  // Soft bands of the two theme colours, by latitude.
  const a = new Color(p.main);
  const b = new Color(p.second);
  const pos = sphere.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const t = 0.5 + 0.5 * Math.sin(pos.getY(i) * 7.5 + Math.sin(pos.getY(i) * 2.3) * 1.4);
    const c = a.clone().lerp(b, t * 0.55);
    colors.push(c.r, c.g, c.b);
  }
  sphere.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.add(mesh(sphere, mat(0xffffff, 0.7, 0, { vertexColors: true })));
  const ring = mesh(new RingGeometry(1.35, 2.05, 128), mat(p.neutral, 0.6, 0.1, { side: DoubleSide, transparent: true, opacity: 0.7 }));
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  g.rotation.set(0.42, 0, 0.18);
  const holder = new Group();
  holder.add(g);
  holder.add(mesh(new SphereGeometry(0.17, 32, 24), mat(p.neutral, 0.8), 2.3, 0.75, -0.4));
  return holder;
}

function dna(p: ModelPalette): Object3D {
  const g = new Group();
  const steps = 22;
  const turns = 2;
  const left: Vector3[] = [];
  const right: Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * turns * Math.PI * 2;
    const y = (i / steps - 0.5) * 4.2;
    left.push(new Vector3(Math.cos(t) * 0.8, y, Math.sin(t) * 0.8));
    right.push(new Vector3(-Math.cos(t) * 0.8, y, -Math.sin(t) * 0.8));
  }
  const strandA = mat(p.main, 0.35, 0.2);
  const strandB = mat(p.second, 0.35, 0.2);
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(left), 200, 0.07, 12), strandA));
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(right), 200, 0.07, 12), strandB));
  const bead = new SphereGeometry(0.14, 24, 16);
  const rung = mat(p.neutral, 0.5);
  for (let i = 0; i <= steps; i++) {
    g.add(mesh(bead, strandA, left[i].x, left[i].y, left[i].z));
    g.add(mesh(bead, strandB, right[i].x, right[i].y, right[i].z));
    const mid = left[i].clone().add(right[i]).multiplyScalar(0.5);
    const bar = mesh(new CylinderGeometry(0.035, 0.035, left[i].distanceTo(right[i]), 8), rung, mid.x, mid.y, mid.z);
    bar.lookAt(left[i]);
    bar.rotateX(Math.PI / 2);
    g.add(bar);
  }
  g.rotation.z = 0.35;
  return g;
}

function atom(p: ModelPalette): Object3D {
  const g = new Group();
  const ball = new SphereGeometry(0.27, 32, 24);
  const proton = mat(p.main, 0.35, 0.15);
  const neutron = mat(p.second, 0.35, 0.15);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 9; i++) {
    const y = 1 - (i / 8) * 2;
    const r = Math.sqrt(1 - y * y);
    g.add(mesh(ball, i % 2 ? neutron : proton, Math.cos(golden * i) * r * 0.3, y * 0.3, Math.sin(golden * i) * r * 0.3));
  }
  const orbit = mat(p.neutral, 0.4, 0.3);
  const electron = mat(p.second, 0.3, 0.1, { emissive: new Color(p.second), emissiveIntensity: 0.6 });
  const tilts: [number, number][] = [[Math.PI / 2, 0], [Math.PI / 2 + 1.05, 0.5], [Math.PI / 2 - 1.05, -0.5]];
  tilts.forEach(([x, z], i) => {
    const ring = new Group();
    ring.add(new Mesh(new TorusGeometry(1.5, 0.026, 10, 160), orbit));
    const a = i * 2.1;
    ring.add(mesh(new SphereGeometry(0.12, 20, 14), electron, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0));
    ring.rotation.set(x, 0, z);
    g.add(ring);
  });
  return g;
}

function rocket(p: ModelPalette): Object3D {
  const g = new Group();
  const body = [[0, -1.1], [0.4, -1.1], [0.5, -0.6], [0.52, 0.2], [0.46, 0.7]].map(([x, y]) => new Vector2(x, y));
  g.add(new Mesh(new LatheGeometry(body, 64), mat(p.neutral, 0.35, 0.35)));
  const nose = [[0.46, 0.7], [0.36, 1.05], [0.2, 1.35], [0, 1.55]].map(([x, y]) => new Vector2(x, y));
  g.add(new Mesh(new LatheGeometry(nose, 64), mat(p.main, 0.35, 0.2)));
  // Round window with a rim.
  const rim = mesh(new TorusGeometry(0.17, 0.035, 12, 40), mat(p.main, 0.3, 0.5), 0, 0.25, 0.51);
  g.add(rim);
  const glass = mesh(new SphereGeometry(0.16, 32, 16), mat(p.second, 0.1, 0.3, { emissive: new Color(p.second), emissiveIntensity: 0.35 }), 0, 0.25, 0.46);
  glass.scale.z = 0.45;
  g.add(glass);
  // Three fins.
  const fin = new Shape();
  fin.moveTo(0, 0);
  fin.lineTo(0.5, -0.35);
  fin.lineTo(0.5, -0.65);
  fin.lineTo(0, -0.35);
  fin.closePath();
  const finGeometry = new ExtrudeGeometry(fin, { depth: 0.06, bevelEnabled: false });
  finGeometry.translate(0.42, -0.45, -0.03);
  for (let i = 0; i < 3; i++) {
    const m = new Mesh(finGeometry, mat(p.main, 0.35, 0.2));
    m.rotation.y = (i / 3) * Math.PI * 2 + Math.PI / 2;
    g.add(m);
  }
  g.add(mesh(new CylinderGeometry(0.28, 0.36, 0.18, 32), mat(p.dark, 0.5, 0.6), 0, -1.18, 0));
  const flame = mesh(new ConeGeometry(0.24, 0.7, 32), mat(p.second, 0.4, 0, { emissive: new Color(p.second), emissiveIntensity: 0.9, transparent: true, opacity: 0.85 }), 0, -1.6, 0);
  flame.rotation.x = Math.PI;
  g.add(flame);
  g.rotation.z = -0.5;
  return g;
}

function gearShape(teeth: number, outer: number, root: number, hole: number): Shape {
  const shape = new Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts: [number, number][] = [[root, a], [outer, a + step * 0.18], [outer, a + step * 0.48], [root, a + step * 0.66]];
    pts.forEach(([r, t], j) => {
      const x = Math.cos(t) * r;
      const y = Math.sin(t) * r;
      if (i === 0 && j === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const h = new Path();
  h.absarc(0, 0, hole, 0, Math.PI * 2, true);
  shape.holes.push(h);
  return shape;
}

function gear(p: ModelPalette): Object3D {
  const g = new Group();
  const settings = { depth: 0.28, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2, curveSegments: 24 };
  const big = new Mesh(new ExtrudeGeometry(gearShape(14, 1.05, 0.88, 0.28), settings), mat(p.main, 0.32, 0.55));
  const small = new Mesh(new ExtrudeGeometry(gearShape(9, 0.7, 0.54, 0.18), settings), mat(p.second, 0.32, 0.55));
  big.position.set(-0.55, 0.25, -0.14);
  small.position.set(1.0, -0.62, -0.14);
  small.rotation.z = 0.18;
  big.name = "spin:1";
  small.name = "spin:-1.556";
  g.add(big, small);
  g.add(mesh(new CylinderGeometry(0.27, 0.27, 0.5, 32), mat(p.neutral, 0.35, 0.6), -0.55, 0.25, 0).rotateX(Math.PI / 2));
  g.add(mesh(new CylinderGeometry(0.17, 0.17, 0.5, 32), mat(p.neutral, 0.35, 0.6), 1.0, -0.62, 0).rotateX(Math.PI / 2));
  return g;
}

function crystal(p: ModelPalette): Object3D {
  const g = new Group();
  const colors = [p.main, p.second, p.main, p.neutral, p.second];
  const spikes: [number, number, number, number, number][] = [
    [0, 0.35, 0, 0, 1.25], [0.42, 0.05, 0.15, -0.38, 0.85], [-0.4, 0.0, 0.1, 0.42, 0.8], [0.12, -0.05, -0.4, -0.25, 0.7], [-0.15, -0.1, 0.42, 0.3, 0.62]
  ];
  spikes.forEach(([x, y, z, tilt, h], i) => {
    const geo = new OctahedronGeometry(1, 0);
    geo.scale(0.3, h, 0.3);
    const m = mesh(geo, mat(colors[i], 0.12, 0.15, { flatShading: true, transparent: true, opacity: 0.92 }), x, y + h * 0.55, z);
    m.rotation.set(tilt * 0.6, i * 0.9, tilt);
    g.add(m);
  });
  const rock = new IcosahedronGeometry(0.75, 0);
  rock.scale(1.2, 0.35, 1);
  g.add(mesh(rock, mat(p.dark, 0.9, 0, { flatShading: true }), 0, -0.25, 0));
  return g;
}

function bars(p: ModelPalette): Object3D {
  const g = new Group();
  const heights = [0.7, 1.15, 0.95, 1.6, 2.15];
  g.add(mesh(new BoxGeometry(3.4, 0.1, 1.3), mat(p.dark, 0.75, 0.1), 0, -0.05, 0));
  heights.forEach((h, i) => {
    const bar = mesh(new BoxGeometry(0.44, h, 0.44), mat(i % 2 ? p.second : p.main, 0.35, 0.15), -1.28 + i * 0.64, h / 2, 0);
    g.add(bar);
  });
  // A rising trend line over the bars.
  const points = heights.map((h, i) => new Vector3(-1.28 + i * 0.64, h + 0.25, 0));
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 80, 0.03, 8), mat(p.neutral, 0.4, 0.2, { emissive: new Color(p.neutral), emissiveIntensity: 0.2 })));
  for (const pt of points) g.add(mesh(new SphereGeometry(0.07, 16, 12), mat(p.neutral, 0.4, 0.2), pt.x, pt.y, pt.z));
  g.position.y = -1;
  const holder = new Group();
  holder.add(g);
  return holder;
}

function knot(p: ModelPalette): Object3D {
  const geo = new TorusKnotGeometry(1, 0.3, 260, 36, 2, 3);
  const a = new Color(p.main);
  const b = new Color(p.second);
  const pos = geo.getAttribute("position");
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const c = a.clone().lerp(b, (pos.getX(i) + 1.4) / 2.8);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return new Mesh(geo, mat(0xffffff, 0.28, 0.35, { vertexColors: true }));
}

function bulb(p: ModelPalette): Object3D {
  const g = new Group();
  const profile: Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = -0.3 * Math.PI + (i / 24) * Math.PI * 0.8; // from the neck (-54°) up to the top (90°)
    profile.push(new Vector2(Math.cos(t) * 0.85, Math.sin(t) * 0.85 + 0.55));
  }
  const glassProfile = [...profile.reverse(), new Vector2(0.4, -0.45), new Vector2(0.36, -0.6)].reverse();
  g.add(new Mesh(new LatheGeometry(glassProfile, 64), mat(p.main, 0.05, 0.1, { emissive: new Color(p.main), emissiveIntensity: 0.25, transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false })));
  const glow = mat(0xffffff, 0.4, 0, { emissive: new Color(p.neutral), emissiveIntensity: 2 });
  const coil: Vector3[] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    coil.push(new Vector3((t - 0.5) * 0.6, 0.55 + Math.sin(t * Math.PI * 8) * 0.06, Math.cos(t * Math.PI * 8) * 0.06));
  }
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(coil), 160, 0.018, 6), glow));
  for (const x of [-0.3, 0.3]) {
    g.add(new Line(new BufferGeometry().setFromPoints([new Vector3(x, 0.55, 0), new Vector3(x * 0.4, -0.5, 0)]), new LineBasicMaterial({ color: p.neutral })));
  }
  g.add(mesh(new SphereGeometry(0.55, 32, 24), mat(p.main, 1, 0, { emissive: new Color(p.main), emissiveIntensity: 1, transparent: true, opacity: 0.3, depthWrite: false }), 0, 0.55, 0));
  const metal = mat(p.second, 0.3, 0.7);
  g.add(mesh(new CylinderGeometry(0.37, 0.33, 0.55, 48), metal, 0, -0.85, 0));
  for (let i = 0; i < 4; i++) {
    const ridge = mesh(new TorusGeometry(0.36 - i * 0.01, 0.03, 10, 48), metal, 0, -0.66 - i * 0.12, 0);
    ridge.rotation.x = Math.PI / 2;
    g.add(ridge);
  }
  g.add(mesh(new ConeGeometry(0.2, 0.22, 32), mat(p.dark, 0.5, 0.5), 0, -1.22, 0).rotateX(Math.PI));
  return g;
}

const builders: Record<LibraryModel, (p: ModelPalette) => Object3D> = { globe, planet, dna, atom, rocket, gear, crystal, bars, knot, bulb };

export function buildLibraryModel(model: LibraryModel, palette: ModelPalette): Object3D {
  return builders[model](palette);
}
