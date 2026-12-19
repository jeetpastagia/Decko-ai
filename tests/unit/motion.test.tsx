import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSlide } from "@/slide-engine/layouts";
import { parsePresentation, type PresentationDocument, type Slide } from "@/slide-engine/schema";
import { getTheme } from "@/slide-engine/themes";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckStyle, flipFrom, morphPairs, motionTier, resolveTransition, revealSchedule, stepsPerSlide } from "@/features/motion/engine";
import { directMotion } from "@/features/motion/director";
import { applyOperation } from "@/features/editing/operations";
import { isSyncMessage, presentReducer } from "@/features/present/state";
import { MotionPanel } from "@/components/editor/MotionPanel";

afterEach(() => cleanup());

function ids(prefix: string) {
  let n = 0;
  return () => `${prefix}${++n}`;
}

function deck(slides: Slide[], motion?: PresentationDocument["motion"]): PresentationDocument {
  return {
    schemaVersion: 1, id: "d1", title: "Bees", aspectRatio: "16:9", themeId: "midnight-violet", locale: "en",
    slides, createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z", ...(motion ? { motion } : {})
  };
}

const title = buildSlide("title", { title: "Why bees matter", subtitle: "Farming and food" }, ids("t"));
const bullets = buildSlide("bullets", { title: "Pollination", bullets: ["Moves pollen", "Raises yields", "Better fruit"] }, ids("b"));
const twoCol = buildSlide("two-column", { title: "Wild vs managed", leftHeading: "Wild", leftBullets: ["Diverse"], rightHeading: "Managed", rightBullets: ["Scalable"] }, ids("c"));
const stat = buildSlide("stat", { title: "of crops need pollinators", stat: "75%" }, ids("s"));
const closing = buildSlide("closing", { title: "Protect the bees" }, ids("z"));
title.id = "s1"; bullets.id = "s2"; twoCol.id = "s3"; stat.id = "s4"; closing.id = "s5";
const base = deck([title, bullets, twoCol, stat, closing]);

describe("schema", () => {
  it("accepts decks with and without motion", () => {
    expect(parsePresentation(base).success).toBe(true);
    const planned = directMotion(base, "cinematic");
    expect(parsePresentation(planned).success).toBe(true);
    expect(parsePresentation({ ...base, motion: { style: "wild" } }).success).toBe(false);
  });
  it("defaults to Smooth when a deck has no motion settings", () => {
    expect(deckStyle(base)).toBe("smooth");
  });
});

describe("motion director", () => {
  const planned = directMotion(base, "smooth");
  const byId = (s: Slide) => new Map(s.elements.map((e) => [e.id, e]));

  it("links titles and accent bars for Smart Morph, but not the big number", () => {
    const keys = planned.slides.map((s) => s.elements.map((e) => e.morphKey).filter(Boolean));
    expect(keys[0]).toEqual(["accent-bar", "title"]);
    expect(keys[1]).toContain("title");
    expect(planned.slides[3].elements.find((e) => e.type === "text" && e.role === "title")?.morphKey).toBeUndefined();
    expect(keys[4]).toEqual(expect.arrayContaining(["title", "accent-bar"]));
  });

  it("builds key slides step by step and shows simple slides at once", () => {
    expect(revealSchedule(planned.slides[0]).total).toBe(0); // title
    expect(revealSchedule(planned.slides[1]).total).toBe(3); // one click per bullet
    expect(revealSchedule(planned.slides[2]).total).toBe(2); // left, then right
    expect(revealSchedule(planned.slides[3]).total).toBe(1); // number, then meaning
    expect(revealSchedule(planned.slides[4]).total).toBe(0); // closing
    expect(stepsPerSlide(planned)).toEqual([0, 3, 2, 1, 0]);
  });

  it("subtle has no builds; off removes every link and build", () => {
    expect(stepsPerSlide(directMotion(base, "subtle"))).toEqual([0, 0, 0, 0, 0]);
    const off = directMotion(planned, "off");
    expect(off.slides.flatMap((s) => s.elements).some((e) => e.build || e.morphKey)).toBe(false);
    expect(byId(off.slides[1]).size).toBe(bullets.elements.length);
  });
});

describe("build schedule", () => {
  it("closes gaps between steps and expands lists line by line", () => {
    const slide: Slide = {
      ...bullets,
      elements: bullets.elements.map((e) =>
        e.type === "text" && e.role === "body" ? { ...e, build: { step: 4, effect: "rise", byItem: true } } : e.type === "text" && e.role === "title" ? { ...e, build: { step: 1, effect: "fade" } } : e)
    };
    const s = revealSchedule(slide);
    expect(s.total).toBe(4);
    const body = slide.elements.find((e) => e.type === "text" && e.role === "body")!;
    expect(s.items.get(body.id)).toEqual([2, 3, 4]);
    expect(revealSchedule(slide, "off").total).toBe(0);
  });
});

describe("presenter with builds", () => {
  const steps = [0, 2, 0];
  const s0 = { index: 0, step: 0, black: false };
  it("reveals builds before moving on, and steps back through them", () => {
    let s = presentReducer(s0, { type: "next" }, steps);
    expect(s).toEqual({ index: 1, step: 0, black: false });
    s = presentReducer(s, { type: "next" }, steps);
    expect(s.step).toBe(1);
    s = presentReducer(presentReducer(s, { type: "next" }, steps), { type: "next" }, steps);
    expect(s).toEqual({ index: 2, step: 0, black: false });
    // Back to a built slide: shown complete, then builds undo one by one.
    s = presentReducer(s, { type: "prev" }, steps);
    expect(s).toEqual({ index: 1, step: 2, black: false });
    s = presentReducer(s, { type: "prev" }, steps);
    expect(s.step).toBe(1);
  });
  it("syncs the build step between windows", () => {
    expect(isSyncMessage({ type: "state", state: { index: 1, step: 2, black: false } })).toBe(true);
    expect(isSyncMessage({ type: "state", state: { index: 1, step: -1, black: false } })).toBe(false);
  });
});

describe("transitions", () => {
  const planned = directMotion(base, "smooth");
  it("follows the deck style", () => {
    expect(resolveTransition(planned, 1).kind).toBe("morph"); // titles are linked
    expect(resolveTransition(directMotion(base, "subtle"), 1).kind).toBe("fade");
    expect(resolveTransition(deck(base.slides, { style: "cinematic" }), 1).kind).toBe("zoom"); // nothing linked
    expect(resolveTransition(deck(base.slides, { style: "off" }), 1)).toMatchObject({ kind: "none", durationMs: 0 });
  });
  it("respects a per-slide choice and speed", () => {
    const custom = applyOperation(planned, { type: "set_slide_transition", slideId: "s3", transition: { kind: "push", durationMs: 1200 } });
    expect(resolveTransition(custom, 2)).toMatchObject({ kind: "push", durationMs: 1200 });
    const back = applyOperation(custom, { type: "set_slide_transition", slideId: "s3", transition: { kind: "auto" } });
    expect(back.slides[2].transition).toBeUndefined();
  });
  it("gets lighter on slow devices and calm with reduced motion", () => {
    const cine = directMotion(base, "cinematic");
    const zoomDeck = deck(cine.slides.map((s) => ({ ...s, transition: { kind: "zoom" as const } })), { style: "cinematic" });
    expect(resolveTransition(zoomDeck, 1, "lite")).toMatchObject({ kind: "fade", durationMs: 800 });
    expect(resolveTransition(zoomDeck, 1, "reduced")).toMatchObject({ kind: "fade", durationMs: 250 });
    expect(motionTier({ reducedMotion: true, cores: 16 })).toBe("reduced");
    expect(motionTier({ reducedMotion: false, cores: 4 })).toBe("lite");
    expect(motionTier({ reducedMotion: false, cores: 8, memoryGb: 2 })).toBe("lite");
    expect(motionTier({ reducedMotion: false, cores: 8, memoryGb: 8 })).toBe("full");
  });
});

describe("Smart Morph", () => {
  it("pairs elements by morph key, each once", () => {
    const planned = directMotion(base, "smooth");
    const pairs = morphPairs(planned.slides[0], planned.slides[1]);
    expect(pairs).toHaveLength(1); // title → title (slide 2 has no accent bar)
    expect(planned.slides[1].elements.find((e) => e.id === pairs[0].to)?.morphKey).toBe("title");
  });
  it("duplicating a slide links every element to its copy (Magic Move)", () => {
    const dup = applyOperation(base, { type: "duplicate_slide", slideId: "s2" });
    expect(morphPairs(dup.slides[1], dup.slides[2])).toHaveLength(bullets.elements.length);
    expect(new Set(dup.slides[2].elements.map((e) => e.id)).has(bullets.elements[0].id)).toBe(false);
  });
  it("computes a FLIP transform from the old box to the new one", () => {
    expect(flipFrom({ left: 10, top: 20, width: 100, height: 50 }, { left: 0, top: 0, width: 200, height: 100 }, true)).toBe("translate(10px, 20px) scale(0.5)");
    expect(flipFrom({ left: 0, top: 0, width: 100, height: 25 }, { left: 0, top: 0, width: 200, height: 100 }, false)).toBe("translate(0px, 0px) scale(0.5, 0.25)");
  });
});

describe("operations", () => {
  it("sets, clamps and removes element builds", () => {
    const el = base.slides[0].elements[1];
    let d = applyOperation(base, { type: "set_element_build", slideId: "s1", elementId: el.id, build: { step: 99, effect: "scale" } });
    expect(d.slides[0].elements[1].build).toEqual({ step: 30, effect: "scale" });
    d = applyOperation(d, { type: "set_element_build", slideId: "s1", elementId: el.id, build: null });
    expect(d.slides[0].elements[1].build).toBeUndefined();
  });
  it("keeps the motion plan when a slide is rewritten by AI", () => {
    const planned = directMotion(base, "smooth");
    const fresh = buildSlide("bullets", { title: "New", bullets: ["a", "b", "c", "d"] }, ids("n"));
    const d = applyOperation(planned, { type: "replace_slide", slideId: "s2", slide: fresh });
    expect(revealSchedule(d.slides[1]).total).toBe(4);
    expect(d.slides[1].elements.find((e) => e.type === "text" && e.role === "title")?.morphKey).toBe("title");
  });
  it("changing the style alone keeps builds; auto-plan replaces them", () => {
    const planned = directMotion(base, "smooth");
    const subtle = applyOperation(planned, { type: "set_motion_style", style: "subtle" });
    expect(subtle.motion?.style).toBe("subtle");
    expect(stepsPerSlide(subtle)).toEqual([0, 3, 2, 1, 0]);
    expect(stepsPerSlide(applyOperation(subtle, { type: "plan_motion", style: "subtle" }))).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("rendering builds", () => {
  const planned = directMotion(base, "smooth");
  const theme = getTheme(planned.themeId);
  it("hides list lines until their click, and shows everything without build info", () => {
    const { container, rerender } = render(<SlideRenderer slide={planned.slides[1]} theme={theme} build={{ step: 1, style: "smooth" }} />);
    const items = [...container.querySelectorAll("li")];
    expect(items.map((li) => li.style.opacity)).toEqual(["1", "0", "0"]);
    rerender(<SlideRenderer slide={planned.slides[1]} theme={theme} />);
    expect([...container.querySelectorAll("li")].every((li) => li.style.opacity === "")).toBe(true);
  });
  it("hides whole elements on later clicks", () => {
    const { container } = render(<SlideRenderer slide={planned.slides[2]} theme={theme} build={{ step: 1, style: "smooth" }} />);
    const later = [...container.querySelectorAll<HTMLElement>("[data-build-step='2']")];
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((el) => (el.firstElementChild as HTMLElement).style.opacity === "0")).toBe(true);
  });
});

describe("Motion tab", () => {
  it("changes the style, sets a build and offers auto-planning", () => {
    const dispatch = vi.fn();
    render(<MotionPanel doc={directMotion(base, "smooth")} slideIndex={1} selectedId={null} onSelect={() => {}} dispatch={dispatch} onPreview={() => {}} />);
    expect(screen.getByRole("radio", { name: /Smooth/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/glides from the previous slide/)).toBeInTheDocument();
    expect(screen.getByText("3 clicks")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Cinematic/ }));
    expect(dispatch).toHaveBeenCalledWith({ type: "set_motion_style", style: "cinematic" });
    fireEvent.change(screen.getByRole("combobox", { name: /When Title: Pollination appears/ }), { target: { value: "1" } });
    expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({ type: "set_element_build", build: { step: 1, effect: "fade", byItem: undefined } }));
    fireEvent.click(screen.getByRole("button", { name: /Auto-plan motion/ }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "plan_motion", style: "smooth" });
  });
});
