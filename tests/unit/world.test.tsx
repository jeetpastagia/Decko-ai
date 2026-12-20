/** v2 Motion, Sprint 9: 3D world mode (layouts, camera flights, schema, operations, AI plan, Motion tab). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Vector3 } from "three";
import { buildSlide } from "@/slide-engine/layouts";
import { parsePresentation, type PresentationDocument, type Slide } from "@/slide-engine/schema";
import { deckWorld, worldActive } from "@/features/motion/engine";
import { directMotion } from "@/features/motion/director";
import { motionPlanInput, resolveMotionPlan, type AIMotionPlan } from "@/features/motion/ai-plan";
import {
  cameraAt, cameraPosition, depthOpacity, endCamera, flightAt, FOV, planFlight, restDistance, ringRadius, SLIDE_H, WARP_GAP, worldLayout, yawOf
} from "@/features/motion/world";
import { applyOperation } from "@/features/editing/operations";
import { planMotion } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { MotionPanel } from "@/components/editor/MotionPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function ids(prefix: string) {
  let n = 0;
  return () => `${prefix}${++n}`;
}
const slides: Slide[] = Array.from({ length: 6 }, (_, i) => ({ ...buildSlide(i === 0 ? "title" : "bullets", { title: `Slide ${i + 1}`, bullets: ["One", "Two", "Three"] }, ids(`s${i}e`)), id: `s${i + 1}` }));
const deck = (motion?: PresentationDocument["motion"]): PresentationDocument => ({
  schemaVersion: 1, id: "d1", title: "World", aspectRatio: "16:9", themeId: "midnight-violet", locale: "en",
  slides, createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z", ...(motion ? { motion } : {})
});

const halfFov = (FOV * Math.PI) / 360;
const close = (a: Vector3, b: Vector3) => a.distanceTo(b) < 1e-6;

describe("world layouts", () => {
  it.each(["path", "orbit", "space"] as const)("%s: one finite, non-overlapping pose per slide, the same every time", (kind) => {
    const poses = worldLayout(kind, 12);
    expect(poses).toHaveLength(12);
    for (const p of poses) expect([p.position.x, p.position.y, p.position.z].every(Number.isFinite)).toBe(true);
    for (let i = 0; i < poses.length; i++)
      for (let j = i + 1; j < poses.length; j++) {
        const d = poses[i].position.clone().sub(poses[j].position);
        // Boxes don't overlap: apart sideways, vertically, or in depth.
        expect(Math.abs(d.x) > 1650 || Math.abs(d.y) > 950 || Math.hypot(d.x, d.z) > 1650 || Math.abs(d.z) > 1600).toBe(true);
      }
    expect(worldLayout(kind, 12)[5].position.equals(poses[5].position)).toBe(true);
  });

  it("Mosaic: a flat wall in reading order (left to right, then the next row down)", () => {
    const poses = worldLayout("path", 9);
    for (const p of poses) expect(Math.abs(p.position.z)).toBeLessThan(200);
    expect(poses[1].position.x).toBeGreaterThan(poses[0].position.x);
    expect(poses.at(-1)!.position.y).toBeLessThan(poses[0].position.y);
  });

  it("Carousel: a ring around the viewer, every slide facing the centre", () => {
    const poses = worldLayout("orbit", 8);
    for (const p of poses) {
      expect(Math.hypot(p.position.x, p.position.z)).toBeCloseTo(ringRadius(8), 6);
      const normal = new Vector3(0, 0, 1).applyQuaternion(p.quaternion);
      const inward = new Vector3(-p.position.x, 0, -p.position.z).normalize();
      expect(normal.dot(inward)).toBeGreaterThan(0.999);
      // At rest the camera stands inside the ring.
      expect(Math.hypot(cameraPosition(cameraAt(p, restDistance(1920, 1080))).x, cameraPosition(cameraAt(p, restDistance(1920, 1080))).z)).toBeLessThan(ringRadius(8));
    }
  });

  it("Warp: straight down a tunnel", () => {
    const poses = worldLayout("space", 5);
    for (let i = 1; i < poses.length; i++) expect(poses[i].position.z).toBeCloseTo(poses[i - 1].position.z - WARP_GAP, 6);
  });
});

describe("camera", () => {
  it("at rest, a slide fills the same 16:9 box as the flat presenter (so the swap is invisible)", () => {
    const wide = restDistance(1920, 1080);
    expect(wide).toBeCloseTo(SLIDE_H / 2 / Math.tan(halfFov), 6);
    expect(restDistance(1280, 1024)).toBeGreaterThan(restDistance(1280, 720)); // letterboxed: further back
    expect(restDistance(2560, 1080)).toBeCloseTo(wide, 6);
  });

  it.each(["path", "orbit", "space"] as const)("%s flights start and end exactly on the slides, with the normal field of view", (kind) => {
    const poses = worldLayout(kind, 6);
    const a = cameraAt(poses[1], 1200);
    const b = cameraAt(poses[4], 1200);
    const f = planFlight(kind, a, b, "smooth", "full", 3);
    expect(close(cameraPosition(flightAt(f, 0).state), cameraPosition(a))).toBe(true);
    expect(close(cameraPosition(flightAt(f, 1).state), cameraPosition(b))).toBe(true);
    expect(close(cameraPosition(flightAt(f, 7).state), cameraPosition(b))).toBe(true); // clamped
    expect(flightAt(f, 0).fov).toBeCloseTo(FOV, 6);
    expect(flightAt(f, 1).fov).toBeCloseTo(FOV, 6);
  });

  it("each world moves in its own way", () => {
    const flight = (kind: "path" | "orbit" | "space") => {
      const poses = worldLayout(kind, 8);
      return planFlight(kind, cameraAt(poses[1], 1200), cameraAt(poses[2], 1200), "smooth", "full");
    };
    // Mosaic zooms far out mid-way.
    const mosaic = flight("path");
    expect(flightAt(mosaic, 0.5).state.distance).toBeGreaterThan(1200 * 1.8);
    expect(mosaic.fovPulse).toBe(0);
    // Carousel turns in place: the camera stays inside the ring the whole way.
    const carousel = flight("orbit");
    expect(carousel.spin).toBe(true);
    for (const t of [0.25, 0.5, 0.75]) {
      const p = cameraPosition(flightAt(carousel, t).state);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(ringRadius(8));
    }
    // Warp stretches the view and rolls.
    const warp = flight("space");
    expect(flightAt(warp, 0.5).fov).toBeGreaterThan(FOV + 20);
    expect(Math.abs(warp.roll)).toBeGreaterThan(0.2);
    expect(warp.durationMs).toBeLessThan(mosaic.durationMs);
  });

  it("Carousel turns the short way round, even across the ring's seam", () => {
    const poses = worldLayout("orbit", 8);
    const f = planFlight("orbit", cameraAt(poses[7], 1200), cameraAt(poses[0], 1200), "smooth", "full");
    const yaws = [0, 0.5, 1].map((t) => yawOf(flightAt(f, t).state.quaternion));
    const turned = Math.abs(Math.atan2(Math.sin(yaws[1] - yaws[0]), Math.cos(yaws[1] - yaws[0])));
    expect(turned).toBeLessThan(Math.PI / 8 + 1e-6); // half of one 45° step, not 157°
  });

  it("timing follows the style, the device and the distance", () => {
    const poses = worldLayout("path", 6);
    const a = cameraAt(poses[0], 1200);
    const b = cameraAt(poses[1], 1200);
    const ms = (style: "subtle" | "smooth" | "cinematic", tier: "full" | "lite" = "full", jumps = 1) => planFlight("path", a, b, style, tier, jumps).durationMs;
    expect(ms("subtle")).toBeLessThan(ms("smooth"));
    expect(ms("smooth")).toBeLessThan(ms("cinematic"));
    expect(ms("smooth", "lite")).toBeLessThan(ms("smooth"));
    expect(ms("smooth", "full", 4)).toBeGreaterThan(ms("smooth"));
    expect(ms("cinematic", "full", 50)).toBeLessThanOrEqual(2000 * 1.6 * 1.3); // long jumps are capped
  });

  it("camera speed: Slow is calmer, Fast is quicker, Normal is the default", () => {
    const poses = worldLayout("space", 4);
    const a = cameraAt(poses[0], 1200);
    const b = cameraAt(poses[1], 1200);
    const ms = (speed?: "slow" | "normal" | "fast") => planFlight("space", a, b, "smooth", "full", 1, true, speed).durationMs;
    expect(ms()).toBe(ms("normal"));
    expect(ms("slow")).toBeGreaterThan(ms("normal") * 1.3);
    expect(ms("fast")).toBeLessThan(ms("normal") * 0.75);
    expect(ms("slow")).toBeGreaterThan(1800); // a calm jump, about 2 seconds
  });

  it("Mosaic ends with the whole wall on screen, below the closing words", () => {
    const poses = worldLayout("path", 10);
    const aspect = 16 / 9;
    const cam = endCamera("path", poses, aspect, 1200);
    const eye = cameraPosition(cam);
    for (const p of poses) {
      const v = p.position.clone().sub(eye);
      const depth = -v.z;
      expect(depth).toBeGreaterThan(0);
      expect(v.y / depth).toBeLessThan(Math.tan(halfFov) * 0.3); // lower part of the screen
      expect(v.y / depth).toBeGreaterThan(-Math.tan(halfFov));
      expect(Math.abs(v.x / depth)).toBeLessThan(Math.tan(halfFov) * aspect);
    }
  });

  it("Carousel ends above the middle of the ring; Warp flies on past the last slide", () => {
    const ring = worldLayout("orbit", 8);
    const end = cameraPosition(endCamera("orbit", ring, 16 / 9, 1200));
    expect(Math.hypot(end.x, end.z)).toBeLessThan(ringRadius(8));
    expect(end.y).toBeGreaterThan(0);
    const tunnel = worldLayout("space", 5);
    expect(endCamera("space", tunnel, 16 / 9, 1200).target.z).toBeLessThan(tunnel.at(-1)!.position.z - WARP_GAP);
  });

  it("fades far slides, never completely", () => {
    expect(depthOpacity(1000, 1000)).toBe(1);
    expect(depthOpacity(4000, 1000)).toBeLessThan(1);
    expect(depthOpacity(1e9, 1000)).toBeCloseTo(0.25, 6);
  });
});

describe("deck setting", () => {
  it("is optional: old decks load and stay flat; unknown worlds are rejected", () => {
    expect(parsePresentation(deck()).success).toBe(true);
    expect(deckWorld(deck())).toBe("off");
    expect(parsePresentation(deck({ style: "smooth", world: "orbit" })).success).toBe(true);
    expect(parsePresentation({ ...deck(), motion: { style: "smooth", world: "tunnel" } }).success).toBe(false);
  });

  it("flies only when motion is on and the viewer hasn't asked for reduced motion", () => {
    expect(worldActive(deck({ style: "smooth", world: "orbit" }), "full")).toBe(true);
    expect(worldActive(deck({ style: "smooth", world: "orbit" }), "lite")).toBe(true);
    expect(worldActive(deck({ style: "smooth", world: "orbit" }), "reduced")).toBe(false);
    expect(worldActive(deck({ style: "off", world: "orbit" }), "full")).toBe(false);
    expect(worldActive(deck({ style: "smooth" }), "full")).toBe(false);
  });

  it("set_world_speed stores Slow/Fast, Normal removes it, and re-planning keeps it", () => {
    const slow = applyOperation(deck({ style: "smooth", world: "orbit" }), { type: "set_world_speed", speed: "slow" });
    expect(slow.motion).toMatchObject({ world: "orbit", worldSpeed: "slow" });
    expect(parsePresentation(slow).success).toBe(true);
    expect(applyOperation(slow, { type: "set_world_speed", speed: "normal" }).motion?.worldSpeed).toBeUndefined();
    expect(applyOperation(slow, { type: "plan_motion", style: "cinematic" }).motion?.worldSpeed).toBe("slow");
    const { body, refs } = motionPlanInput(slow, "make it cinematic");
    void body;
    expect(applyOperation(slow, { type: "apply_motion_plan", plan: resolveMotionPlan(slow, refs, { summary: "ok", style: "cinematic", ambient: "none", world: "space", slides: [] }) }).motion?.worldSpeed).toBe("slow");
    expect(parsePresentation({ ...deck(), motion: { style: "smooth", worldSpeed: "turbo" } }).success).toBe(false);
  });

  it("set_world stores it, Off removes it, and re-planning motion keeps it", () => {
    const on = applyOperation(deck(), { type: "set_world", world: "space" });
    expect(on.motion).toMatchObject({ style: "smooth", world: "space" });
    expect(applyOperation(on, { type: "set_world", world: "off" }).motion?.world).toBeUndefined();
    expect(applyOperation(on, { type: "plan_motion", style: "cinematic" }).motion?.world).toBe("space");
    expect(applyOperation(on, { type: "set_motion_style", style: "subtle" }).motion?.world).toBe("space");
    expect(directMotion(on, "smooth").motion?.world).toBe("space");
  });
});

describe("AI motion plan", () => {
  const aiPlan = (world: AIMotionPlan["world"]): AIMotionPlan => ({ summary: "ok", style: "cinematic", ambient: "none", world, slides: [] });

  it("tells the AI the current world and applies the AI's choice as one undoable step", () => {
    const doc = deck({ style: "smooth", world: "path" });
    const { body, refs } = motionPlanInput(doc, "fly through it in 3D");
    expect(body.currentWorld).toBe("path");
    expect(motionPlanInput(deck(), "x").body.currentWorld).toBe("off");

    const orbit = applyOperation(doc, { type: "apply_motion_plan", plan: resolveMotionPlan(doc, refs, aiPlan("orbit")) });
    expect(orbit.motion).toMatchObject({ style: "cinematic", plannedBy: "ai", world: "orbit" });
    const flat = applyOperation(doc, { type: "apply_motion_plan", plan: resolveMotionPlan(doc, refs, aiPlan("off")) });
    expect(flat.motion?.world).toBeUndefined();
    // A plan without the field (made before Sprint 9) keeps the deck's world.
    const { world: _omit, ...older } = resolveMotionPlan(doc, refs, aiPlan("off")); // eslint-disable-line @typescript-eslint/no-unused-vars
    expect(applyOperation(doc, { type: "apply_motion_plan", plan: older }).motion?.world).toBe("path");
  });

  it("mock provider turns 3D on when asked, otherwise keeps the current world", async () => {
    const provider = createMockProvider();
    const ask = async (instruction: string, doc: PresentationDocument) => (await planMotion(provider, motionPlanInput(doc, instruction).body, 5000)).world;
    expect(await ask("Fly through it in 3D", deck())).toBe("orbit");
    expect(await ask("calm please", deck({ style: "smooth", world: "space" }))).toBe("space");
  });
});

describe("Motion tab", () => {
  it("shows the 3D world choice and dispatches set_world; disabled when motion is off", () => {
    const dispatch = vi.fn();
    const { rerender } = render(<MotionPanel doc={deck({ style: "smooth", world: "path" })} slideIndex={1} selectedId={null} onSelect={() => {}} dispatch={dispatch} onPreview={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "3D world" });
    expect(screen.getByRole("radio", { name: /Mosaic/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/the camera flies here instead/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Warp/ }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_world", world: "space" });
    expect(group).toBeInTheDocument();

    expect(screen.getByRole("radio", { name: "Normal" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Slow" }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_world_speed", speed: "slow" });

    rerender(<MotionPanel doc={deck({ style: "off", world: "path" })} slideIndex={1} selectedId={null} onSelect={() => {}} dispatch={dispatch} onPreview={() => {}} />);
    expect(screen.getByRole("radio", { name: /Carousel/ })).toBeDisabled();
  });
});
