import { describe, expect, it } from "vitest";
import { buildSlide, layoutIds, layouts } from "@/slide-engine/layouts";
import { Slide } from "@/slide-engine/schema";
import { getTheme, themes } from "@/slide-engine/themes";
import { contrastRatio } from "@/slide-engine/validation/contrast";
import { sequentialIds } from "@/slide-engine/ids";

const fullContent = {
  eyebrow: "Eyebrow",
  title: "A reasonably long title that tests wrapping behaviour",
  subtitle: "Subtitle text",
  bullets: ["One", "Two", "Three"],
  leftHeading: "Left",
  leftBullets: ["A", "B"],
  rightHeading: "Right",
  rightBullets: ["C", "D"],
  stat: "42%",
  attribution: "Someone"
};

describe("layout catalog", () => {
  it.each(layoutIds)("%s builds a schema-valid slide inside the canvas", (layoutId) => {
    const slide = buildSlide(layoutId, fullContent, sequentialIds());
    expect(Slide.safeParse(slide).success).toBe(true);
    for (const el of slide.elements) {
      expect(el.x + el.width).toBeLessThanOrEqual(100);
      expect(el.y + el.height).toBeLessThanOrEqual(100);
    }
    expect(slide.elements.some((el) => el.type === "text" && el.role === "title")).toBe(true);
  });

  it("works with only a title", () => {
    for (const layoutId of layoutIds) {
      expect(Slide.safeParse(buildSlide(layoutId, { title: "Only a title" }, sequentialIds())).success).toBe(true);
    }
  });

  it("rejects content over the length budget", () => {
    expect(() => buildSlide("bullets", { title: "x".repeat(121) }, sequentialIds())).toThrow();
    expect(() => buildSlide("bullets", { title: "ok", bullets: Array(7).fill("b") }, sequentialIds())).toThrow();
  });

  it("every layout has guidance for the AI", () => {
    for (const layout of Object.values(layouts)) expect(layout.purpose.length).toBeGreaterThan(10);
  });
});

describe("themes", () => {
  it("offers 8–12 themes with unique ids (P0)", () => {
    expect(themes.length).toBeGreaterThanOrEqual(8);
    expect(themes.length).toBeLessThanOrEqual(12);
    expect(new Set(themes.map((t) => t.id)).size).toBe(themes.length);
  });

  it.each(themes.map((t) => [t.id, t] as const))("%s meets WCAG AA contrast", (_id, theme) => {
    const { colors } = theme;
    for (const bg of [colors.background, colors.surface]) {
      expect(contrastRatio(colors.text, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.muted, bg)).toBeGreaterThanOrEqual(4.5);
      // accent is used for large headings/labels: AA large-text threshold
      expect(contrastRatio(colors.accent, bg)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(colors.accent2, bg)).toBeGreaterThanOrEqual(3);
    }
    expect(contrastRatio(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("falls back to the default theme for unknown ids", () => {
    expect(getTheme("does-not-exist").id).toBe("midnight-violet");
  });
});
