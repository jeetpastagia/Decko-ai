import { describe, expect, it } from "vitest";
import { clickTarget, elementsInBox } from "@/features/editing/arrange";
import { buildSlide } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import type { SlideElement } from "@/slide-engine/schema";

const cover = buildSlide("cover-photo", { title: "History of the Internet", subtitle: "From ARPANET to today", eyebrow: "College lecture", imageQuery: "network" }, sequentialIds("c"));
const els = cover.elements;
const photo = els.find((e) => e.type === "image")!;
const wash = els.find((e) => e.type === "shape" && e.opacity !== undefined)!;

describe("selecting on the canvas (v4 Sprint 19B fix)", () => {
  it("a click on a cover's see-through wash selects the photo under it", () => {
    expect(wash).toBeDefined();
    expect(clickTarget(els, wash).id).toBe(photo.id);
  });

  it("solid shapes, text and see-through shapes without a photo underneath select themselves", () => {
    const title = els.find((e) => e.type === "text")!;
    expect(clickTarget(els, title).id).toBe(title.id);
    const solid = { ...wash, id: "solid", opacity: undefined } as SlideElement;
    expect(clickTarget([photo, solid], solid).id).toBe("solid");
    const small = { ...wash, id: "tint", x: 10, y: 10, width: 20, height: 20 } as SlideElement;
    expect(clickTarget([small], small).id).toBe("tint");
    // A photo laid on top of the wash is not "under" it.
    expect(clickTarget([wash, photo], wash).id).toBe(wash.id);
  });

  it("a box dragged on the background catches the text it touches, never the full-slide photo or wash", () => {
    const caught = elementsInBox(els, { x: 0, y: 0, width: 100, height: 100 });
    expect(caught).not.toContain(photo.id);
    expect(caught).not.toContain(wash.id);
    expect(caught.length).toBe(els.filter((e) => e.type === "text" || (e.type === "shape" && e.width < 99)).length);
    expect(elementsInBox(els, { x: 0, y: 0, width: 1, height: 1 })).toEqual([]);
  });

  it("locked elements stay out of a box; a grouped element brings its group", () => {
    const [a, b, c] = [
      { id: "a", type: "shape", shape: "rectangle", x: 10, y: 10, width: 10, height: 10, fillToken: "accent", groupId: "g" },
      { id: "b", type: "shape", shape: "rectangle", x: 70, y: 70, width: 10, height: 10, fillToken: "accent", groupId: "g" },
      { id: "c", type: "shape", shape: "rectangle", x: 12, y: 12, width: 5, height: 5, fillToken: "accent", locked: true }
    ] as SlideElement[];
    expect(elementsInBox([a, b, c], { x: 5, y: 5, width: 20, height: 20 }).sort()).toEqual(["a", "b"]);
  });
});

describe("section break label", () => {
  it("shrinks so no word breaks in the middle, and stays large for short words", async () => {
    const { bigWordSize } = await import("@/slide-engine/layouts");
    const fits = (word: string, size: number) => word.length * 0.78 * size <= 280;
    for (const label of ["ORIGINS", "COLLEGE LECTURE", "TRANSFORMATION", "Part 2"]) {
      const size = bigWordSize(label, 28, 30);
      for (const w of label.split(" ")) expect(fits(w, size)).toBe(true);
      expect(size).toBeGreaterThanOrEqual(14);
    }
    expect(bigWordSize("01", 28, 30)).toBe(96);
    const slide = buildSlide("section", { title: "The Dawn of Connected Computing in 1969", eyebrow: "Origins" }, sequentialIds("s"));
    const label = slide.elements.find((e) => e.type === "text" && e.role === "label");
    expect(label && label.type === "text" && label.style.fontSize).toBeLessThan(96);
  });
});
