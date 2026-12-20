/** v2 Motion, Sprint 8: AI motion plan, builds that follow the speaker notes, living backgrounds. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { buildSlide } from "@/slide-engine/layouts";
import { parsePresentation, type PresentationDocument, type Slide } from "@/slide-engine/schema";
import { getTheme } from "@/slide-engine/themes";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { revealSchedule } from "@/features/motion/engine";
import { directMotion } from "@/features/motion/director";
import { keywords, syncBuildsToNotes } from "@/features/motion/notes-sync";
import { AIMotionPlan, motionPlanInput, MotionPlanRequest, resolveMotionPlan } from "@/features/motion/ai-plan";
import { applyOperation } from "@/features/editing/operations";
import { planMotion } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { MotionPanel } from "@/components/editor/MotionPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function ids(prefix: string) {
  let n = 0;
  return () => `${prefix}${++n}`;
}

function deck(slides: Slide[]): PresentationDocument {
  return {
    schemaVersion: 1, id: "d1", title: "Bees", aspectRatio: "16:9", themeId: "midnight-violet", locale: "en",
    slides, createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z"
  };
}

const title = buildSlide("title", { title: "Why bees matter", subtitle: "Farming and food" }, ids("t"));
const bullets = buildSlide("bullets", { title: "Pollination", bullets: ["Moves pollen", "Raises yields", "Better fruit"] }, ids("b"));
const twoCol = buildSlide("two-column", { title: "Wild versus managed", leftHeading: "Wild bees", leftBullets: ["Diverse species nest underground"], rightHeading: "Honeybees", rightBullets: ["Managed hives travel to farms"] }, ids("c"));
title.id = "s1"; bullets.id = "s2"; twoCol.id = "s3";
const base = deck([title, bullets, twoCol]);

const leftRight = (slide: Slide) => {
  const body = slide.elements.filter((e) => e.type === "text" && e.role === "body");
  return { left: body.find((e) => e.x < 50)!.build?.step, right: body.find((e) => e.x >= 50)!.build?.step };
};

describe("builds follow the speaker notes", () => {
  it("extracts meaningful words", () => {
    expect([...keywords("The honeybees travel to the farms!")]).toEqual(["honeybee", "travel", "farm"]);
  });

  it("reveals the side the presenter talks about first", () => {
    const planned = directMotion(deck([{ ...twoCol, speakerNotes: "Start with honeybees: managed hives travel to farms. Then wild bees, which nest underground." }]), "smooth");
    expect(leftRight(planned.slides[0])).toEqual({ left: 2, right: 1 });
  });

  it("keeps the layout order when the notes follow it or don't decide", () => {
    const natural = directMotion(deck([{ ...twoCol, speakerNotes: "Wild bees nest underground. Honeybees live in managed hives." }]), "smooth");
    expect(leftRight(natural.slides[0])).toEqual({ left: 1, right: 2 });
    const vague = directMotion(deck([{ ...twoCol, speakerNotes: "Let's compare them." }]), "smooth");
    expect(leftRight(vague.slides[0])).toEqual({ left: 1, right: 2 });
    expect(syncBuildsToNotes(vague.slides[0])).toBe(vague.slides[0]); // unchanged object
  });

  it("the sync operation reorders one slide and is undoable data", () => {
    // Planned before there were notes (left first); then the presenter writes notes that start on the right.
    const planned = directMotion(deck([twoCol]), "smooth");
    expect(leftRight(planned.slides[0])).toEqual({ left: 1, right: 2 });
    const noted = applyOperation(planned, { type: "update_notes", slideId: "s3", speakerNotes: "Honeybees travel to farms. Wild bees nest underground." });
    const synced = applyOperation(noted, { type: "sync_builds_to_notes", slideId: "s3" });
    expect(leftRight(noted.slides[0])).toEqual({ left: 1, right: 2 });
    expect(leftRight(synced.slides[0]).right).toBeLessThan(leftRight(synced.slides[0]).left!);
  });
});

describe("AI motion plan", () => {
  it("describes the deck compactly: refs, kinds, sides — no ids or decorations", () => {
    const { body, refs } = motionPlanInput(base, "Make it cinematic");
    expect(MotionPlanRequest.safeParse(body).success).toBe(true);
    expect(body.slides).toHaveLength(3);
    const tc = body.slides[2];
    expect(tc.elements.map((e) => e.kind)).toEqual(["title", "card", "card", "subtitle", "list", "subtitle", "list"]);
    expect(tc.elements.find((e) => e.text === "Honeybees")?.side).toBe("right");
    expect(JSON.stringify(body)).not.toContain('"c1"'); // element ids stay in the browser
    expect(refs[2].ids.get("e1")).toBe(twoCol.elements.find((e) => e.type === "text" && e.role === "title")!.id);
    expect(body.slides[0].elements.some((e) => e.kind === "other" && e.text === "")).toBe(false); // accent bar skipped
  });

  const plan = (over: Partial<AIMotionPlan["slides"][number]>[] = []): AIMotionPlan => ({
    summary: "ok",
    style: "cinematic",
    ambient: "aurora",
    world: "off",
    slides: over.map((o, i) => ({ slide: i + 1, transition: "auto", speed: "default", builds: [], ...o }))
  });

  it("binds the plan to real elements: drops unknown refs, never builds titles, makes clicks consecutive", () => {
    const { refs } = motionPlanInput(base, "x");
    const resolved = resolveMotionPlan(base, refs, plan([
      { transition: "zoom", speed: "slow" },
      { builds: [{ ref: "e1", click: 1, effect: "rise" }, { ref: "e2", click: 5, effect: "rise", onePerLine: true }, { ref: "e99", click: 2, effect: "fade" }] },
      { builds: [{ ref: "e5", click: 2, effect: "fade" }, { ref: "e7", click: 9, effect: "scale" }] }
    ]));
    expect(resolved.slides[0].transition).toEqual({ kind: "zoom", durationMs: 1200 });
    expect(resolved.slides[1].transition).toBeNull();
    const bulletList = bullets.elements.find((e) => e.type === "text" && e.role === "body")!.id;
    expect(resolved.slides[1].builds).toEqual({ [bulletList]: { step: 1, effect: "rise", byItem: true } }); // title (e1) and e99 dropped
    expect(Object.values(resolved.slides[2].builds).map((b) => b.step)).toEqual([1, 2]);
  });

  it("apply_motion_plan sets style, background and the AI's builds in one step", () => {
    const { refs } = motionPlanInput(base, "x");
    const resolved = resolveMotionPlan(base, refs, plan([{ transition: "zoom" }, { builds: [{ ref: "e2", click: 1, effect: "rise", onePerLine: true }] }]));
    const next = applyOperation(base, { type: "apply_motion_plan", plan: resolved });
    expect(parsePresentation(next).success).toBe(true);
    expect(next.motion).toEqual({ style: "cinematic", plannedBy: "ai", ambient: "aurora" });
    expect(next.slides[0].transition).toEqual({ kind: "zoom" });
    expect(revealSchedule(next.slides[1], "cinematic").total).toBe(3);
    expect(next.slides[0].elements.find((e) => e.type === "text" && e.role === "title")?.morphKey).toBe("title"); // director links kept
    expect(base.motion).toBeUndefined(); // input untouched (undo works)
  });

  it("the orchestrator validates the model's plan (mock provider)", async () => {
    const { body } = motionPlanInput(base, "Make it cinematic");
    const result = await planMotion(createMockProvider(), body, 1000);
    expect(result).toMatchObject({ style: "cinematic", ambient: "aurora" });
    expect(result.slides).toHaveLength(3);
    await expect(planMotion(createMockProvider(() => ({ style: "wild" })), body, 1000)).rejects.toMatchObject({ code: "AI_BAD_RESPONSE" });
  });

  it("the API route plans motion end to end and rejects bad input", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const { POST } = await import("@/app/api/generations/motion/route");
    const post = (b: unknown) => new Request("http://test/api", { method: "POST", body: JSON.stringify(b), headers: { "x-forwarded-for": `ip-${Math.random()}` } });
    const ok = await POST(post(motionPlanInput(base, "Calm please").body));
    expect(ok.status).toBe(200);
    expect((await ok.json()).plan.slides).toHaveLength(3);
    const bad = await POST(post({ instruction: "x", currentStyle: "smooth", slides: [] }));
    expect(bad.status).toBe(400);
  });
});

describe("living backgrounds", () => {
  const theme = getTheme("midnight-violet");

  it("set_ambient stores the choice; None removes it; style changes keep it", () => {
    const aurora = applyOperation(base, { type: "set_ambient", ambient: "aurora" });
    expect(aurora.motion?.ambient).toBe("aurora");
    expect(applyOperation(aurora, { type: "set_motion_style", style: "cinematic" }).motion?.ambient).toBe("aurora");
    expect(applyOperation(aurora, { type: "plan_motion", style: "smooth" }).motion?.ambient).toBe("aurora");
    expect(applyOperation(aurora, { type: "set_ambient", ambient: "none" }).motion?.ambient).toBeUndefined();
  });

  it("renders only while presenting, animates on capable devices and stays still with reduced motion", () => {
    const { container, rerender } = render(<SlideRenderer slide={title} theme={theme} />);
    expect(container.querySelector("[data-ambient]")).toBeNull();
    rerender(<SlideRenderer slide={title} theme={theme} ambient={{ kind: "aurora", tier: "full" }} />);
    const layer = container.querySelector("[data-ambient=aurora]")!;
    expect(layer).toHaveAttribute("aria-hidden");
    expect(layer.querySelectorAll("[data-ambient-part]")).toHaveLength(2);
    expect((layer.querySelector("[data-ambient-part]") as HTMLElement).style.animation).toContain("decko-aurora-a");
    rerender(<SlideRenderer slide={title} theme={theme} ambient={{ kind: "drift", tier: "reduced" }} />);
    const dots = container.querySelectorAll<HTMLElement>("[data-ambient=drift] [data-ambient-part]");
    expect(dots.length).toBeGreaterThan(0);
    expect([...dots].every((d) => !d.style.animation)).toBe(true);
    rerender(<SlideRenderer slide={title} theme={theme} ambient={{ kind: "drift", tier: "lite" }} />);
    expect(container.querySelectorAll("[data-ambient=drift] [data-ambient-part]")).toHaveLength(6);
  });
});

describe("Motion tab (Sprint 8)", () => {
  it("asks the AI in words and applies the plan as one operation", async () => {
    const dispatch = vi.fn();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ plan: { summary: "Cinematic with aurora.", style: "cinematic", ambient: "aurora", slides: body.slides.map((_: unknown, i: number) => ({ slide: i + 1, transition: "auto", speed: "default", builds: [] })) } }), { status: 200 });
    });
    render(<MotionPanel doc={directMotion(base, "smooth")} slideIndex={1} selectedId={null} onSelect={() => {}} dispatch={dispatch} onPreview={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Make it cinematic and dynamic" }));
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "apply_motion_plan", plan: expect.objectContaining({ style: "cinematic", ambient: "aurora" }) })));
    expect(await screen.findByText(/Cinematic with aurora\. Undo with Ctrl\+Z/)).toBeInTheDocument();
  });

  it("shows AI errors, picks a living background and offers to follow the notes", async () => {
    const dispatch = vi.fn();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Please sign in to use AI features." } }), { status: 401 }));
    const doc = directMotion(deck([title, { ...twoCol, speakerNotes: "Wild bees nest underground. Honeybees travel." }]), "smooth");
    // Make the order disagree with the notes so the button appears.
    const flipped = applyOperation(applyOperation(doc, { type: "set_element_build", slideId: "s3", elementId: twoCol.elements.find((e) => e.type === "text" && e.role === "body" && e.x < 50)!.id, build: { step: 3, effect: "fade" } }),
      { type: "set_element_build", slideId: "s3", elementId: twoCol.elements.find((e) => e.type === "text" && e.role === "subtitle" && e.x < 50)!.id, build: { step: 3, effect: "fade" } });
    render(<MotionPanel doc={flipped} slideIndex={1} selectedId={null} onSelect={() => {}} dispatch={dispatch} onPreview={() => {}} />);

    fireEvent.change(screen.getByRole("textbox", { name: /Describe the motion/ }), { target: { value: "calm" } });
    fireEvent.click(screen.getByRole("button", { name: "Plan with AI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please sign in");

    fireEvent.click(screen.getByRole("radio", { name: /Drift/ }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_ambient", ambient: "drift" });
    fireEvent.click(screen.getByRole("button", { name: /match my speaker notes/ }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "sync_builds_to_notes", slideId: "s3" });
  });
});
