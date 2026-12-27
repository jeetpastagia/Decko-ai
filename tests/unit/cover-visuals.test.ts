import { describe, expect, it } from "vitest";
import { buildSlide, layouts, slideToContent, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { agendaFromTitles, coverFor, ensureVisual, visualFor } from "@/lib/ai/visuals";
import { backgroundFits, planStructure } from "@/lib/ai/structure";
import { fitLayout, fitPosition } from "@/lib/ai/fit-content";
import { designDeck, generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { GenerationRequest, type Outline } from "@/features/generation/schemas";
import { backgroundBehind, checkDeck } from "@/features/quality/health-check";
import { planDeck } from "@/features/export/pptx";
import { getTheme } from "@/slide-engine/themes";
import { slidesSystemPrompt, outlineSystemPrompt } from "@/lib/ai/prompts";
import { SCHEMA_VERSION, type Photo, type PresentationDocument, type Slide, type TextElement } from "@/slide-engine/schema";

let n = 0;
const id = () => `e${++n}`;
const photo: Photo = { provider: "unsplash", id: "p1", url: "https://images.unsplash.com/p", author: "A", authorUrl: "https://unsplash.com/@a", color: "#c8b89a" };
const deckOf = (slides: Slide[]): PresentationDocument => ({
  schemaVersion: SCHEMA_VERSION, id: "d", title: "T", aspectRatio: "16:9", themeId: "ocean", locale: "en", slides, createdAt: "2026-12-27T00:00:00.000Z", updatedAt: "2026-12-27T00:00:00.000Z"
});
const p = (layoutId: LayoutId, content: Partial<SlideContent> = {}) => ({ layoutId, content: { title: "Slide", ...content } as SlideContent });
const texts = (s: Slide) => s.elements.filter((e): e is TextElement => e.type === "text");
const cover: SlideContent = { eyebrow: "Teacher workshop", title: "How AI is Transforming Modern Education", subtitle: "Practical classroom uses, real risks and the next steps for your school." };

describe("covers (v4 Sprint 19B)", () => {
  for (const layout of ["title", "cover-photo", "cover-split"] as const) {
    it(`${layout}: label, bar, title and promise stack with no gaps and stay on the slide`, () => {
      const slide = buildSlide(layout, { ...cover, imageQuery: "classroom" }, id, undefined, { photo });
      const [label, title, sub] = ["label", "title", "subtitle"].map((r) => texts(slide).find((t) => t.role === r)!);
      expect(label.y + label.height).toBeLessThanOrEqual(title.y);
      expect(sub.y - (title.y + title.height)).toBeCloseTo(2.5, 5);
      for (const el of slide.elements) {
        expect(el.x).toBeGreaterThanOrEqual(0);
        expect(el.y).toBeGreaterThanOrEqual(0);
        expect(el.x + el.width).toBeLessThanOrEqual(100.01);
        expect(el.y + el.height).toBeLessThanOrEqual(100.01);
      }
      const issues = checkDeck(deckOf([{ ...slide, speakerNotes: "Notes" }]), getTheme("ocean")).filter((i) => i.severity !== "tip");
      expect(issues).toEqual([]);
    });
  }

  it("a short title sits right above the promise, a long one shrinks but keeps the stack", () => {
    const shortT = buildSlide("title", { ...cover, title: "Solar" }, id);
    const longT = buildSlide("title", { ...cover, title: "A very long presentation title that goes on and on about many different things at once" }, id);
    const t = (s: Slide) => texts(s).find((e) => e.role === "title")!;
    expect(t(shortT).style.fontSize).toBe(64);
    expect(t(longT).style.fontSize).toBeLessThan(64);
    expect(t(longT).style.fontSize).toBeGreaterThanOrEqual(34);
    // A long title in the narrow split column wraps to more lines but never climbs over the label.
    const split = buildSlide("cover-split", cover, id, undefined, { photo });
    const [label, title] = ["label", "title"].map((r) => texts(split).find((e) => e.role === r)!);
    expect(title.height).toBeGreaterThan(30);
    expect(label.y + label.height).toBeLessThanOrEqual(title.y);
    expect(label.y).toBeGreaterThanOrEqual(8);
  });

  it("the photo cover puts white text on a dark wash that reads on any photo", () => {
    const slide = buildSlide("cover-photo", { ...cover, imageQuery: "classroom" }, id, undefined, { photo: { ...photo, color: "#ffffff" } });
    const title = texts(slide).find((e) => e.role === "title")!;
    expect(title.style.customColor).toBe("#FFFFFF");
    const washes = slide.elements.filter((e) => e.type === "shape" && e.opacity !== undefined);
    expect(washes).toHaveLength(1);
    const behind = backgroundBehind(slide, title, getTheme("paper"))!;
    // A white photo under the washes still ends up dark behind the title.
    expect(parseInt(behind.slice(1, 3), 16)).toBeLessThan(110);
  });

  it("exports the wash as PowerPoint transparency", () => {
    const slide = buildSlide("cover-photo", { ...cover, imageQuery: "classroom" }, id, undefined, { photo });
    const shapes = planDeck(deckOf([slide])).slides[0].items.filter((i) => i.kind === "shape");
    expect(shapes.map((s) => s.kind === "shape" && s.transparency)).toEqual(expect.arrayContaining([38]));
  });

  it("only the first slide may be a cover; without a photo a cover falls back to the typographic one", async () => {
    expect(fitPosition("cover-photo", cover, 0, 5).layoutId).toBe("cover-photo");
    expect(fitPosition("cover-split", cover, 2, 5).layoutId).toBe("section");
    expect(fitPosition("bullets", cover, 0, 5).layoutId).toBe("title");
    expect(coverFor("pitch")).toBe("cover-split");
    expect(coverFor("academic")).toBe("cover-split");
    expect(coverFor("educational")).toBe("cover-photo");
    expect(coverFor(undefined)).toBe("cover-photo");

    const request = GenerationRequest.parse({ topic: "Solar energy for schools", slideCount: 5, thankYouSlide: false });
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const withPhoto = await generateDeck(createMockProvider(), request, outline, 1000, async () => [photo]);
    expect(withPhoto.slides[0].layoutId).toBe("cover-photo"); // the mock's plan is educational
    expect(texts(withPhoto.slides[0]).find((t) => t.role === "label")?.content).toBe("SAMPLE DECK");
    const noFinder = await generateDeck(createMockProvider(), request, outline, 1000, async () => []);
    expect(noFinder.slides[0].layoutId).toBe("title");
    expect(noFinder.slides[0].elements.some((e) => e.type === "image")).toBe(false);
  });
});

describe("photo placements", () => {
  it("banner: photo on top, text below; background: short text over a washed photo", () => {
    const banner = buildSlide("photo-banner", { title: "Field trips", bullets: ["One", "Two", "Three", "Four"], imageQuery: "museum" }, id, undefined, { photo });
    expect(banner.elements[0]).toMatchObject({ type: "image", x: 0, y: 0, width: 100, height: 36 });
    expect(texts(banner).filter((t) => t.role === "body")).toHaveLength(2); // two columns from 4 points
    expect(slideToContent(banner).bullets).toEqual(["One", "Two", "Three", "Four"]);

    const bg = buildSlide("photo-background", { title: "Why it matters", bullets: ["Short point"], imageQuery: "city" }, id, undefined, { photo });
    expect(bg.elements[0]).toMatchObject({ type: "image", width: 100, height: 100 });
    expect(checkDeck(deckOf([{ ...bg, speakerNotes: "n" }]), getTheme("paper")).filter((i) => i.severity !== "tip")).toEqual([]);
  });

  it("background only takes 1–3 short points; otherwise it becomes a side photo", () => {
    expect(backgroundFits({ title: "t", bullets: ["a b c"] })).toBe(true);
    expect(backgroundFits({ title: "t", bullets: ["1", "2", "3", "4"] })).toBe(false);
    expect(fitLayout("photo-background", { title: "t", bullets: ["1", "2", "3", "4"], imageQuery: "x" }, 2).layoutId).toBe("photo");
  });

  it("the planner rotates right, banner, left and background", () => {
    const short = { bullets: ["a"], imageQuery: "x" };
    const deck = [p("title"), p("photo", short), p("quote"), p("photo", short), p("quote"), p("photo", short), p("stat"), p("photo", short), p("closing")];
    expect(planStructure(deck).filter((s) => s.layoutId.startsWith("photo")).map((s) => s.layoutId)).toEqual(["photo", "photo-banner", "photo-left", "photo-background"]);
  });

  it("every layout says what it is for in the editor", () => {
    for (const layout of Object.values(layouts)) expect(layout.purpose.length).toBeGreaterThan(10);
  });
});

describe("visuals from the content's shape", () => {
  const items = (labels: string[]) => labels.map((label, i) => ({ label, text: `Point number ${i + 1} explained in one sentence.` }));

  it("dated points become a timeline with the date on top", () => {
    const out = visualFor(p("cards", { items: items(["1990s", "2005", "2016", "2023"]) }));
    expect(out.layoutId).toBe("diagram");
    expect(out.content.diagram?.type).toBe("timeline");
    expect(out.content.diagram?.items[0]).toEqual({ label: "Point number 1 explained in one sentence.", detail: "1990s" });
    expect(out.content.items).toBeUndefined();
  });

  it("ordered steps become a process; titles about steps too", () => {
    expect(visualFor(p("agenda", { items: items(["Step 1 Plan", "Step 2 Build", "Step 3 Test"]) })).content.diagram?.type).toBe("process");
    expect(visualFor(p("bullets", { title: "How to apply for a scholarship", bullets: ["Check rules", "Write essay", "Submit form"] })).content.diagram?.type).toBe("process");
  });

  it("'A vs B' becomes a comparison, two-column stays", () => {
    expect(visualFor(p("cards", { title: "Solar vs wind", items: items(["Solar", "Wind"]) })).content.diagram?.type).toBe("comparison");
    const two = p("two-column", { title: "Before and after", leftHeading: "Before", leftBullets: ["a"], rightHeading: "After", rightBullets: ["b"] });
    expect(visualFor(two).layoutId).toBe("two-column");
  });

  it("roles become columns; ordinary points stay as they are", () => {
    expect(visualFor(p("cards", { title: "Roles in the team", items: items(["Lead", "Designer", "Engineer"]) })).layoutId).toBe("columns");
    const plain = p("cards", { title: "Benefits of reading", items: items(["Focus", "Vocabulary", "Empathy"]) });
    expect(visualFor(plain)).toBe(plain);
    expect(visualFor(p("quote", { title: "Steps to success" })).layoutId).toBe("quote");
  });

  it("a deck of 8+ slides with no visual gets one in the middle", () => {
    const deck = [p("title"), p("cards", { items: items(["A", "B", "C"]) }), p("bullets", { bullets: ["x"] }), p("agenda", { items: items(["Plan", "Do", "Check", "Act"]) }), p("quote"), p("bullets", { bullets: ["y"] }), p("stat"), p("closing")];
    const out = ensureVisual(deck);
    expect(out.filter((s) => s.layoutId === "diagram")).toHaveLength(1);
    expect(out[3].content.diagram?.type).toBe("process");
    expect(ensureVisual(deck.slice(0, 7))).toEqual(deck.slice(0, 7));
  });

  it("decks of 10+ slides: an overview slide lists the slides that follow", () => {
    const titles = ["Cover", "Agenda", "Why", "How", "Risks", "Costs", "Cases", "Plan", "Summary", "Thank you"];
    const deck = titles.map((t) => p("bullets", { title: t, bullets: ["x"] }));
    const out = agendaFromTitles(deck, titles, true);
    expect(out[1].layoutId).toBe("agenda");
    expect(out[1].content.items?.map((i) => i.label)).toEqual(["Why", "How", "Risks", "Costs", "Cases", "Plan", "Summary"]);
    expect(agendaFromTitles(deck.slice(0, 9), titles.slice(0, 9), false)[1].layoutId).toBe("bullets");
  });

  it("numbered cards appear at most twice in a deck", () => {
    const cards = (k: number) => p("cards", { title: `C${k}`, items: items(["A", "B", "C"]) });
    const deck = [p("title"), cards(1), p("quote"), cards(2), p("stat"), cards(3), p("quote"), cards(4), p("closing")];
    expect(planStructure(deck).filter((s) => s.layoutId === "cards")).toHaveLength(2);
  });

  it("designDeck keeps templates' first slide and words, and only covers with photos", () => {
    const outline: Outline = { title: "T", slides: Array.from({ length: 5 }, (_, i) => ({ title: `S${i}`, purpose: "", keyPoints: [] })), plan: { purpose: "p", audienceLevel: "mixed", deckType: "pitch", assumptions: [] } };
    const deck = [p("title", { imageQuery: "office" }), p("cards", { items: items(["A", "B"]) }), p("quote"), p("bullets", { bullets: ["x"] }), p("closing")];
    expect(designDeck(deck, outline, true)[0].layoutId).toBe("cover-split");
    expect(designDeck(deck, outline, false)[0].layoutId).toBe("title");
  });
});

describe("prompts", () => {
  it("asks for cover words, story arcs and visual variety", () => {
    expect(slidesSystemPrompt).toContain("First slide (the cover)");
    expect(slidesSystemPrompt).toContain("at least one diagram");
    expect(outlineSystemPrompt).toContain("pitch: problem");
    expect(outlineSystemPrompt).toContain("slide 2 is an agenda");
  });
});
