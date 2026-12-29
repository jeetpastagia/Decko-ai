import { describe, expect, it } from "vitest";
import { buildSlide, itemContainers, layouts, slideToContent, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { fillThin, fitContent, fitLayout, pairItems } from "@/lib/ai/fit-content";
import type { Slide, TextElement } from "@/slide-engine/schema";

/** Headings with nothing under them: an empty text box with a role, or a box whose heading has no text. */
function blankAreas(slide: Slide): string[] {
  const texts = slide.elements.filter((e): e is TextElement => e.type === "text");
  const out = texts.filter((t) => t.role && t.role !== "label" && !t.content.trim()).map((t) => `empty ${t.role}`);
  for (const box of itemContainers(slide)) {
    const inside = texts.filter((e) => e.x >= box.x - 0.5 && e.x + e.width <= box.x + box.width + 0.5 && e.y >= box.y - 0.5 && e.y + e.height <= box.y + box.height + 0.5);
    if (inside.some((e) => e.role === "subtitle" && e.content.trim()) && !inside.some((e) => e.role === "body" && e.content.trim())) out.push("heading without text");
  }
  const diagram = slide.elements.find((e) => e.type === "diagram");
  if (diagram?.type === "diagram" && diagram.nodes.some((n) => /^Step \d$/.test(n.label))) out.push("placeholder steps");
  const table = slide.elements.find((e) => e.type === "table");
  if (table?.type === "table" && table.rows.slice(1).every((r) => r.every((c) => !c.trim()))) out.push("empty table");
  return out;
}

const SOURCES: Record<string, SlideContent> = {
  bullets: { title: "Why sleep matters", bullets: ["Deep sleep moves the day's memories into long-term storage.", "REM sleep links new ideas with old ones.", "Too little sleep raises stress hormones the next day."] },
  labelled: { title: "Market", items: [{ label: "Limited competition", text: "Only supermarket bread is sold in town." }, { label: "Quality demand", text: "Families pay more for local food." }, { label: "Low rent", text: "Shops cost less than in the city." }] },
  headingsOnly: { title: "Agenda", items: [{ label: "Welcome" }, { label: "The plan" }, { label: "Questions" }] },
  sides: { title: "Two sites", leftHeading: "Centre", leftBullets: ["Busy on weekdays.", "Higher rent."], rightHeading: "Suburb", rightBullets: ["Busy all week.", "Lower rent."] }
};
const SWITCHABLE = Object.keys(layouts).filter((l) => !["cover-photo", "cover-split", "chart", "sources"].includes(l)) as LayoutId[];

describe("no blank areas (v4 Sprint 20C part 2)", () => {
  for (const [name, content] of Object.entries(SOURCES)) {
    it(`switching ${name} content to any layout leaves no heading without content`, () => {
      const from = buildSlide(name === "sides" ? "two-column" : name === "bullets" ? "bullets" : "cards", content, sequentialIds("a"));
      const problems: string[] = [];
      for (const to of SWITCHABLE) {
        if (!layouts[to]) continue;
        const slide = buildSlide(to, slideToContent(from), sequentialIds("b"));
        for (const p of blankAreas(slide)) problems.push(`${to}: ${p}`);
      }
      expect(problems).toEqual([]);
    });
  }

  it("pairs items the model split into headings and texts", () => {
    const split = [{ label: "A" }, { label: "B" }, { label: "C" }, { text: "a." }, { text: "b." }, { text: "c." }];
    expect(pairItems(split)).toEqual([{ label: "A", text: "a." }, { label: "B", text: "b." }, { label: "C", text: "c." }]);
    expect(pairItems([{ label: "A" }, { text: "a." }, { label: "B", text: "b." }])).toEqual([{ label: "A", text: "a." }, { label: "B", text: "b." }]);
    const whole = [{ label: "A", text: "a." }, { label: "B", text: "b." }];
    expect(pairItems(whole)).toEqual(whole);
  });

  it("the real bakery slide becomes 3 whole cards", () => {
    const raw = { title: "The Opportunity", items: [{ label: "Limited Competition" }, { label: "Rising Quality Demand" }, { label: "Favorable Overhead" }, { text: "Current options are limited to supermarket bread." }, { text: "Growing demand for local food." }, { text: "Affordable rent compared to nearby cities." }] };
    const fitted = fitLayout("cards", fitContent(raw), 2);
    expect(fitted.layoutId).toBe("cards");
    expect(fitted.content.items).toHaveLength(3);
    expect(blankAreas(buildSlide(fitted.layoutId, fitted.content, sequentialIds("c")))).toEqual([]);
  });

  it("cards where some have only a heading become a numbered list", () => {
    const fitted = fitLayout("cards", fitContent({ title: "Mixed", items: [{ label: "Alone" }, { label: "Full", text: "Has a sentence." }, { label: "Other", text: "Also has one." }] }), 2);
    expect(fitted.layoutId).toBe("agenda");
  });

  it("a diagram of bare step names gets the outline's points", () => {
    const p = { layoutId: "diagram" as const, content: { title: "Steps", diagram: { type: "process" as const, items: [{ label: "Plan" }, { label: "Build" }, { label: "Test" }] } } };
    const filled = fillThin(p, ["Agree what the app must do [1]", "Write the code in small parts", "Check each part works"]);
    expect(filled.content.diagram?.items.map((it) => it.detail)).toEqual(["Agree what the app must do", "Write the code in small parts", "Check each part works"]);
    expect(fillThin(p, ["Only one point"]).content.diagram?.items.every((it) => !it.detail)).toBe(true);
  });

  it("a round trip through Big number keeps every point", () => {
    const from = buildSlide("bullets", SOURCES.bullets, sequentialIds("r"));
    const stat = buildSlide("stat", slideToContent(from), sequentialIds("s"));
    const back = slideToContent(stat);
    expect(back.bullets).toEqual(SOURCES.bullets.bullets);
    expect(back.stat).toBeUndefined();
  });
});
