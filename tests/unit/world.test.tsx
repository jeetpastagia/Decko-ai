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
  cameraAt, cameraPosition, depthOpacity, flightAt, FOV, overviewCamera, planFlight, restDistance, SLIDE_H, worldLayout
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
  it.each(["path", "orbit", "space"] as const)("%s: one finite, distinct, well-spaced pose per slide, the same every time", (kind) => {
    const poses = worldLayout(kind, 12);
    expect(poses).toHaveLength(12);
    for (const p of poses) expect([p.position.x, p.position.y, p.position.z].every(Number.isFinite)).toBe(true);
    for (let i = 1; i < poses.length; i++) expect(poses[i].position.distanceTo(poses[i - 1].position)).toBeGreaterThan(1600); // neighbours never overlap
    expect(worldLayout(kind, 12)[5].position.equals(poses[5].position)).toBe(true);
  });

  it("orbit slides face outwards, away from the ring's centre", () => {
    for (const p of worldLayout("orbit", 8)) {
      const normal = new Vector3(0, 0, 1).applyQuaternion(p.quaternion);
      const outward = new Vector3(p.position.x, 0, p.position.z).normalize();
      expect(normal.dot(outward)).toBeGreaterThan(0.99);
    }
  });
});

describe("camera", () => {
  it("at rest, a slide fills the same 16:9 box as the flat presenter (so the swap is invisible)", () => {
    const wide = restDistance(1920, 1080);
    expect(wide).toBeCloseTo(SLIDE_H / 2 / Math.tan(halfFov), 6); // exact fit on a 16:9 screen
    // A taller screen letterboxes: the slide covers less of the height, so the camera sits further back.
    expect(restDistance(1280, 1024)).toBeGreaterThan(restDistance(1280, 720));
    expect(restDistance(2560, 1080)).toBeCloseTo(wide, 6); // ultra-wide: limited by height, same as 16:9
  });

  it("faces the slide squarely from in front", () => {
    const [p] = worldLayout("space", 3).slice(1);
    const at = cameraPosition(cameraAt(p, 1000));
    const normal = new Vector3(0, 0, 1).applyQuaternion(p.quaternion);
    expect(close(at, p.position.clone().addScaledVector(normal, 1000))).toBe(true);
  });

  it("flights start and end exactly on the slides and pull back in between", () => {
    const poses = worldLayout("path", 5);
    const a = cameraAt(poses[0], 1200);
    const b = cameraAt(poses[3], 1200);
    const f = planFlight(a, b, "smooth", "full", 3);
    expect(close(cameraPosition(flightAt(f, 0)), cameraPosition(a))).toBe(true);
    expect(close(cameraPosition(flightAt(f, 1)), cameraPosition(b))).toBe(true);
    expect(close(cameraPosition(flightAt(f, 7)), cameraPosition(b))).toBe(true); // clamped
    expect(flightAt(f, 0.5).distance).toBeGreaterThan(1200 * 1.2);
  });

  it("timing follows the style, the device and the distance", () => {
    const poses = worldLayout("orbit", 6);
    const a = cameraAt(poses[0], 1200);
    const b = cameraAt(poses[1], 1200);
    const ms = (style: "subtle" | "smooth" | "cinematic", tier: "full" | "lite" = "full", jumps = 1) => planFlight(a, b, style, tier, jumps).durationMs;
    expect(ms("subtle")).toBeLessThan(ms("smooth"));
    expect(ms("smooth")).toBeLessThan(ms("cinematic"));
    expect(ms("smooth", "lite")).toBeLessThan(ms("smooth"));
    expect(ms("smooth", "full", 4)).toBeGreaterThan(ms("smooth"));
    expect(ms("cinematic", "full", 50)).toBeLessThanOrEqual(1900 * 1.6); // long jumps are capped
    expect(planFlight(a, b, "cinematic", "full").lift).toBeGreaterThan(planFlight(a, b, "subtle", "full").lift);
  });

  it.each(["path", "orbit", "space"] as const)("%s overview keeps every slide on screen", (kind) => {
    const poses = worldLayout(kind, 10);
    const aspect = 16 / 9;
    const cam = overviewCamera(kind, poses, aspect);
    const eye = cameraPosition(cam);
    const forward = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = new Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    for (const p of poses) {
      const v = p.position.clone().sub(eye);
      const depth = v.dot(forward);
      expect(depth).toBeGreaterThan(0);
      expect(Math.abs(v.dot(up) / depth)).toBeLessThan(Math.tan(halfFov));
      expect(Math.abs(v.dot(right) / depth)).toBeLessThan(Math.tan(halfFov) * aspect);
    }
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
    expect(screen.getByRole("radio", { name: /Path/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/the camera flies here instead/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Deep space/ }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_world", world: "space" });
    expect(group).toBeInTheDocument();

    rerender(<MotionPanel doc={deck({ style: "off", world: "path" })} slideIndex={1} selectedId={null} onSelect={() => {}} dispatch={dispatch} onPreview={() => {}} />);
    expect(screen.getByRole("radio", { name: /Orbit/ })).toBeDisabled();
  });
});
