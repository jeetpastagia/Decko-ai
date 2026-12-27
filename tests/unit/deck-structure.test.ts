import { describe, expect, it } from "vitest";
import { buildSlide, bulletsToItems, layouts, slideToContent, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { planStructure } from "@/lib/ai/structure";
import { fitLayout } from "@/lib/ai/fit-content";
import { directSlide } from "@/features/motion/director";
import { applyOperation } from "@/features/editing/operations";
import { planDeck } from "@/features/export/pptx";
import { slidesSystemPrompt } from "@/lib/ai/prompts";
import { generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { GenerationRequest } from "@/features/generation/schemas";
import { SCHEMA_VERSION, type PresentationDocument } from "@/slide-engine/schema";

let n = 0;
const id = () => `e${++n}`;
const items = [
  { label: "Authentication", text: "Role-based login, secure sessions and password reset by email OTP." },
  { label: "Database", text: "19 relational tables for users, timetable, attendance and settings." },
  { label: "QR attendance", text: "The QR code rotates every 10 seconds and students scan it." },
  { label: "Reports", text: "Attendance percentages with warning bands and printable reports." }
];
const p = (layoutId: LayoutId, content: Partial<SlideContent> = {}) => ({ layoutId, content: { title: layoutId, ...content } as SlideContent });
const bulletSlide = () => p("bullets", { bullets: ["Paper registers", "Excel sheets per faculty", "Totals by hand"] });

describe("structured layouts (v4 Sprint 18)", () => {
  it.each(["cards", "agenda", "columns", "terms", "numbers"] as const)("%s keeps every element on the slide and gives items back", (layoutId) => {
    const content: SlideContent = { eyebrow: "Snapshot", title: "Core components", items: layoutId === "numbers" ? items.slice(0, 3).map((it, i) => ({ ...it, value: `${i + 1}0%` })) : items };
    const slide = buildSlide(layoutId, content, id);
    for (const el of slide.elements) {
      expect(el.x).toBeGreaterThanOrEqual(0);
      expect(el.y).toBeGreaterThanOrEqual(0);
      expect(el.x + el.width).toBeLessThanOrEqual(100.01);
      expect(el.y + el.height).toBeLessThanOrEqual(100.01);
    }
    const back = slideToContent(slide);
    expect(back.title).toBe("Core components");
    expect(back.eyebrow).toBe("SNAPSHOT");
    expect(back.items?.map((it) => it.label)).toEqual(content.items!.map((it) => it.label));
    expect(back.items?.map((it) => it.text)).toEqual(content.items!.map((it) => it.text));
    if (layoutId === "numbers") expect(back.items?.map((it) => it.value)).toEqual(["10%", "20%", "30%"]);
    // Badges are decoration: never read back as text.
    expect(back.bullets?.some((b) => /^\d$/.test(b))).toBeFalsy();
  });

  it("splits 'Label: text' bullets into items and keeps other bullets as text", () => {
    expect(bulletsToItems(["Speed: answers in seconds", "Works offline"])).toEqual([{ label: "Speed", text: "answers in seconds" }, { text: "Works offline" }]);
  });

  it("switching layouts in the editor keeps every point (bullets → cards → bullets)", () => {
    const slide = buildSlide("bullets", { title: "Why QR", bullets: ["Speed: answers in seconds", "Accuracy: no proxy marks", "Records: stored centrally"] }, id);
    const deck: PresentationDocument = { schemaVersion: SCHEMA_VERSION, id: "d1", title: "T", aspectRatio: "16:9", themeId: "paper-light", locale: "en", slides: [slide], createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z" };
    const asCards = applyOperation(deck, { type: "change_layout", slideId: slide.id, layoutId: "cards" });
    expect(slideToContent(asCards.slides[0]).items?.map((it) => it.label)).toEqual(["Speed", "Accuracy", "Records"]);
    const back = applyOperation(asCards, { type: "change_layout", slideId: slide.id, layoutId: "bullets" });
    expect(slideToContent(back.slides[0]).bullets).toEqual(["Speed: answers in seconds", "Accuracy: no proxy marks", "Records: stored centrally"]);
  });

  it("motion: each card arrives on its own click with everything on it", () => {
    const slide = directSlide(buildSlide("cards", { title: "Core", items }, id), "smooth");
    const steps = slide.elements.filter((e) => e.build).map((e) => e.build!.step);
    expect(new Set(steps)).toEqual(new Set([1, 2, 3, 4]));
    const title = slide.elements.find((e) => e.type === "text" && e.role === "title")!;
    expect(title.build).toBeUndefined();
    const firstCard = slide.elements.filter((e) => e.build?.step === 1);
    expect(firstCard.map((e) => e.type).sort()).toEqual(["shape", "shape", "text", "text", "text"]); // card, badge circle, number, label, text
  });

  it("exports to PowerPoint as native shapes and text", () => {
    const deck: PresentationDocument = { schemaVersion: SCHEMA_VERSION, id: "d2", title: "T", aspectRatio: "16:9", themeId: "paper-light", locale: "en", slides: (["cards", "agenda", "columns", "terms", "two-column"] as const).map((l) => buildSlide(l, { title: l, items, leftHeading: "Pros", leftBullets: ["a"], rightHeading: "Cons", rightBullets: ["b"] }, id)), createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z" };
    const plan = planDeck(deck);
    for (const s of plan.slides) {
      expect(s.items.some((i) => i.kind === "shape")).toBe(true);
      expect(s.items.some((i) => i.kind === "text")).toBe(true);
    }
  });

  it("the AI is offered the new layouts but not the planner-only photo-left", () => {
    for (const l of ["cards", "agenda", "columns", "terms", "numbers"]) expect(slidesSystemPrompt).toContain(`- ${l}: `);
    expect(slidesSystemPrompt).not.toContain("- photo-left:");
    expect(layouts["photo-left"].aiChoice).toBe(false);
  });
});

describe("fitLayout for structured layouts", () => {
  it("key numbers need the user's own figures, otherwise they become cards", () => {
    const content: SlideContent = { title: "Results", items: [{ value: "62%", label: "Prefer online" }, { value: "28%", label: "Prefer offline" }] };
    expect(fitLayout("numbers", content, 3, "Survey: 62% online, 28% offline").layoutId).toBe("numbers");
    const invented = fitLayout("numbers", content, 3, "Survey of students");
    expect(invented.layoutId).toBe("cards");
    expect(invented.content.items?.every((it) => !it.value)).toBe(true);
  });

  it("columns without text fall back to cards; terms without meanings to a numbered list; too little to bullets", () => {
    expect(fitLayout("columns", { title: "Roles", items: [{ label: "Student" }, { label: "Faculty" }, { label: "Admin" }] }, 2).layoutId).toBe("cards");
    expect(fitLayout("terms", { title: "Terms", items: [{ label: "CPU" }, { label: "RAM" }] }, 2).layoutId).toBe("agenda");
    expect(fitLayout("cards", { title: "One", bullets: ["Only one point"] }, 2).layoutId).toBe("bullets");
  });

  it("cards made from bullets get their items", () => {
    const out = fitLayout("cards", { title: "Why", bullets: ["Speed: fast", "Cost: low", "Scale: big"] }, 2);
    expect(out.content.items).toHaveLength(3);
  });
});

describe("deck structure planner", () => {
  it("allows one plain bullet slide in four and turns the rest into cards or numbered lists", () => {
    const deck = [p("title"), ...Array.from({ length: 8 }, bulletSlide), p("closing")];
    const out = planStructure(deck);
    const content = out.slice(1, -1).map((s) => s.layoutId);
    expect(content.filter((l) => l === "bullets").length).toBeLessThanOrEqual(2);
    content.forEach((l, i) => i > 0 && expect(l).not.toBe(content[i - 1]));
    expect(out[0].layoutId).toBe("title");
    expect(out.at(-1)!.layoutId).toBe("closing");
  });

  it("never puts the same layout on slides 2 and 3, and rotates photo placements", () => {
    const deck = [p("title"), p("cards", { items }), p("cards", { items }), p("photo", { bullets: ["a"], imageQuery: "x" }), p("quote"), p("photo", { bullets: ["b"], imageQuery: "y" }), p("closing")];
    const out = planStructure(deck);
    expect(out[1].layoutId).not.toBe(out[2].layoutId);
    // v4 Sprint 19B: right, then a banner across the top.
    expect([out[3].layoutId, out[5].layoutId]).toEqual(["photo", "photo-banner"]);
  });

  it("leaves content alone: only the layout changes", () => {
    const deck = [p("title"), bulletSlide(), bulletSlide(), p("closing")];
    const out = planStructure(deck);
    expect(slideTexts(out[2].content)).toEqual(["Paper registers", "Excel sheets per faculty", "Totals by hand"]);
  });

  it("a generated deck mixes layouts instead of repeating bullets", async () => {
    const request = GenerationRequest.parse({ topic: "Solar energy for schools", slideCount: 9, thankYouSlide: false });
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const deck = await generateDeck(createMockProvider(), request, outline, 1000);
    const layoutsUsed = deck.slides.map((s) => s.layoutId);
    layoutsUsed.forEach((l, i) => i > 0 && expect(l).not.toBe(layoutsUsed[i - 1]));
    expect(new Set(layoutsUsed).size).toBeGreaterThanOrEqual(5);
    expect(layoutsUsed).toContain("cards");
  });
});

function slideTexts(c: SlideContent): string[] {
  return c.items?.map((it) => it.text ?? it.label ?? "") ?? c.bullets ?? [];
}
