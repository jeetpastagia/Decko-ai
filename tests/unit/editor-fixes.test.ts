/** Sprint 20C part 2: template false positives (D05), shrink-to-fit re-check (D06), placing new objects (D07), eight resize handles. */
import { describe, expect, it } from "vitest";
import { buildSlide } from "@/slide-engine/layouts";
import { checkDeck, findClaim, inkBox, LIMITS, shrinkStep, SHRINK_STEPS } from "@/features/quality/health-check";
import { placeInFreeSpace } from "@/features/editing/placement";
import { HANDLES, MIN_SIZE, resizeFrom } from "@/features/editing/snapping";
import { historyReducer, initHistory } from "@/features/editing/history";
import { newChartElement, newTableElement } from "@/features/editing/operations";
import { templateDeck, templates } from "@/features/templates/catalog";
import { deckTheme } from "@/slide-engine/themes";
import type { SlideElement, TextElement } from "@/slide-engine/schema";

let n = 0;
const id = () => `t${n++}`;

describe("D05: templates aren't flagged for problems they don't have", () => {
  it("the quote mark fits its box (it was measured as 24% cut off)", () => {
    const slide = buildSlide("quote", { title: "A short quote.", attribution: "Someone" }, id);
    const mark = slide.elements.find((e): e is TextElement => e.type === "text" && e.content === "\u201C")!;
    const lineHeight = (mark.style.fontSize / 10) * (16 / 9) * (mark.style.lineHeight ?? 1.2);
    expect(lineHeight).toBeLessThanOrEqual(mark.height);
  });

  it("a measured overflow on a lone decorative glyph isn't reported", () => {
    const doc = templateDeck(templates.find((t) => t.id === "company-profile")!);
    const mark = doc.slides[5].elements.find((e) => e.type === "text" && e.content === "\u201C")!;
    expect(checkDeck(doc, deckTheme(doc), new Map([[mark.id, 1.24]])).some((i) => i.kind === "overflow")).toBe(false);
  });

  it("all-zero placeholder figures aren't claims; real figures still are", () => {
    expect(findClaim("$0B market")).toBeNull();
    expect(findClaim("0% done, 000+ clients, 0× result")).toBeNull();
    expect(findClaim("$0.5B market")).toBe("$0");
    expect(findClaim("grew 10%")).toBe("10%");
    expect(findClaim("0% then 45%")).toBe("45%");
    expect(findClaim("the biggest win")).toBe("biggest");
  });

  it("every template opens with no problems or warnings", () => {
    for (const template of templates) {
      const doc = templateDeck(template);
      const issues = checkDeck(doc, deckTheme(doc)).filter((i) => i.severity !== "tip" && i.kind !== "empty_photo");
      expect(issues.map((i) => `${template.id} ${i.slideIndex + 1}: ${i.message}`)).toEqual([]);
    }
  });
});

describe("D06: shrink to fit checks again and says what's left", () => {
  it("is done when the issue is gone", () => {
    expect(shrinkStep(30, false, undefined, 1)).toEqual({ done: "fixed" });
  });
  it("shrinks again while the issue is still there", () => {
    const step = shrinkStep(30, true, 1.3, 1);
    expect("fontSize" in step && step.fontSize).toBeLessThan(30);
  });
  it("never goes below the readable size, and stops there", () => {
    const step = shrinkStep(15, true, 3, 1);
    expect("fontSize" in step && step.fontSize).toBe(LIMITS.minFontSize);
    expect(shrinkStep(LIMITS.minFontSize, true, 1.5, 2)).toEqual({ done: "stuck" });
    expect(shrinkStep(40, true, 1.5, SHRINK_STEPS)).toEqual({ done: "stuck" });
  });
  it("still shrinks a text with no measured overflow (a word breaking mid-way)", () => {
    const step = shrinkStep(30, true, undefined, 0);
    expect("fontSize" in step && step.fontSize).toBeLessThan(30);
  });
});

describe("D07: a new object goes into free space", () => {
  const box = (e: SlideElement) => (e.type === "text" ? inkBox(e) : e);
  const clear = (elements: SlideElement[], el: SlideElement) =>
    elements.filter((e) => e.type !== "shape" && (e.type !== "text" || e.content.trim())).every((e) => {
      const b = box(e);
      return el.x >= b.x + b.width || b.x >= el.x + el.width || el.y >= b.y + b.height || b.y >= el.y + el.height;
    });

  it("a chart doesn't cover the title or a short list", () => {
    const slide = buildSlide("bullets", { title: "Quarterly results", bullets: ["Sales grew", "Costs fell"] }, id);
    const placed = placeInFreeSpace(slide.elements, newChartElement())!;
    expect(placed).not.toBeNull();
    expect(clear(slide.elements, placed)).toBe(true);
    expect(placed.x).toBeGreaterThanOrEqual(4);
    expect(placed.x + placed.width).toBeLessThanOrEqual(96.1);
    expect(placed.y + placed.height).toBeLessThanOrEqual(96.1);
  });

  it("a slide with only a title takes the chart below it at full size", () => {
    const slide = buildSlide("bullets", { title: "New slide" }, id);
    const chart = newChartElement();
    const placed = placeInFreeSpace(slide.elements, chart)!;
    expect(clear(slide.elements, placed)).toBe(true);
    expect([placed.width, placed.height]).toEqual([chart.width, chart.height]);
  });

  it("a full slide has no room (the editor then uses a new slide)", () => {
    const long = "A much longer point that runs across most of the line on this slide";
    const slide = buildSlide("bullets", { title: "Everything", bullets: [long, long, "A third point", "A fourth point with words", "Fifth"] }, id);
    expect(placeInFreeSpace(slide.elements, newChartElement())).toBeNull();
    // A smaller table still finds room under the points.
    const table = placeInFreeSpace(slide.elements, newTableElement());
    if (table) expect(clear(slide.elements, table)).toBe(true);
  });

  it("an empty slide keeps the default spot", () => {
    const chart = newChartElement();
    expect(placeInFreeSpace([], chart)).toBe(chart);
  });
});

describe("Resize handles on all sides, as in PowerPoint", () => {
  const box = { x: 20, y: 20, width: 40, height: 30 };
  it("has eight handles: four corners and four side midpoints", () => {
    expect(HANDLES).toHaveLength(8);
    expect(new Set(HANDLES.map((h) => `${h.handle.h},${h.handle.v}`)).size).toBe(8);
    expect(HANDLES.some((h) => h.handle.h === 0 && h.handle.v === 0)).toBe(false);
  });
  it("a side handle moves only its own edge", () => {
    expect(resizeFrom(box, { h: 1, v: 0 }, 10, 7, [], 0)).toMatchObject({ x: 20, y: 20, width: 50, height: 30 });
    expect(resizeFrom(box, { h: 0, v: -1 }, 9, -5, [], 0)).toMatchObject({ x: 20, y: 15, width: 40, height: 35 });
    expect(resizeFrom(box, { h: -1, v: 0 }, 5, 0, [], 0)).toMatchObject({ x: 25, width: 35 });
  });
  it("a top-left corner moves both its edges and keeps the opposite corner fixed", () => {
    const r = resizeFrom(box, { h: -1, v: -1 }, -5, -4, [], 0);
    expect(r).toMatchObject({ x: 15, y: 16, width: 45, height: 34 });
    expect(r.x + r.width).toBe(60);
  });
  it("can't flip or shrink to nothing", () => {
    const r = resizeFrom(box, { h: -1, v: 0 }, 80, 0, [], 0);
    expect(r.width).toBe(MIN_SIZE);
    expect(r.x + r.width).toBe(60);
  });
  it("Shift on a corner keeps the proportions", () => {
    const r = resizeFrom(box, { h: 1, v: 1 }, 20, 0, [], 0, true);
    expect(r.width / r.height).toBeCloseTo(box.width / box.height);
  });
  it("the moving edge snaps to the slide centre", () => {
    const r = resizeFrom(box, { h: 1, v: 0 }, -10.6, 0, []);
    expect(r.x + r.width).toBe(50);
  });
  it("dragging a left handle (move + resize together) is one undo step", () => {
    const doc = templateDeck(templates[0]);
    const s = doc.slides[1], el = s.elements[0];
    let state = initHistory(doc);
    for (const [i, x] of [10, 9, 8].entries()) {
      state = historyReducer(state, { type: "apply", now: 1000 + i * 50, op: { type: "batch", ops: [
        { type: "move_element", slideId: s.id, elementId: el.id, x, y: el.y },
        { type: "resize_element", slideId: s.id, elementId: el.id, width: el.width + (el.x - x), height: el.height }] } });
    }
    expect(state.past).toHaveLength(1);
  });
});
