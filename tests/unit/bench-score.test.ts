import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { reportMarkdown, scoreCase, structureStats, summarize, type BenchCase } from "@/lib/bench/score";
import { generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { GenerationRequest } from "@/features/generation/schemas";
import type { PresentationDocument } from "@/slide-engine/schema";

async function make(prompt: string, options: Record<string, unknown> = {}) {
  const request = GenerationRequest.parse({ topic: prompt, ...options });
  const outline = await generateOutline(createMockProvider(), request, 1000);
  const deck = await generateDeck(createMockProvider(), { ...request, lengthMode: "exact", slideCount: Math.max(3, Math.min(20, outline.slides.length)) }, outline, 1000);
  return { outline, deck };
}

const withText = (deck: PresentationDocument, text: string): PresentationDocument => ({
  ...deck,
  slides: deck.slides.map((s, i) => (i === 1 ? { ...s, elements: [...s.elements, { ...s.elements.find((e) => e.type === "text")!, id: "el_extra", content: text } as typeof s.elements[number]] } : s))
});

describe("benchmark scoring", () => {
  it("passes slide count and thank-you rules that were kept", async () => {
    const test: BenchCase = { id: "c1", category: "constraints", prompt: "Yoga benefits in 5 slides, no thank you slide", expect: { slides: 5, thankYouSlide: false } };
    const made = await make(test.prompt);
    const score = scoreCase(test, { status: "ok", ...made, ms: 1200 });
    expect(score.checks.every((c) => c.pass)).toBe(true);
    expect(score.structure?.slides).toBe(5);
  });

  it("fails a wrong slide count and missing numbers, and says what is missing", async () => {
    const test: BenchCase = { id: "d1", category: "data", prompt: "Sales", expect: { slides: 9, numbers: ["1,20,000", "45%"] } };
    const made = await make("Sales", { slideCount: 4, thankYouSlide: false });
    const deck = withText(made.deck, "Revenue reached 120000 this year.");
    const score = scoreCase(test, { status: "ok", outline: made.outline, deck, ms: 1 });
    expect(score.checks.find((c) => c.name === "slide count")).toMatchObject({ pass: false, detail: "4/9" });
    expect(score.checks.find((c) => c.name === "numbers kept")).toMatchObject({ pass: false, detail: "missing 45%" });
  });

  it("checks the writing system and fixed headings in order", async () => {
    const made = await make("Water", { thankYouSlide: false });
    const hindi = withText(made.deck, "जल संरक्षण बहुत ज़रूरी है ".repeat(40));
    const lang = scoreCase({ id: "h1", category: "hindi", prompt: "x", expect: { script: "devanagari" } }, { status: "ok", outline: made.outline, deck: hindi, ms: 1 });
    expect(lang.checks.find((c) => c.name === "language")?.pass).toBe(true);

    const titles = made.outline.slides.map((s) => s.title);
    const inOrder = scoreCase({ id: "s1", category: "student-college", prompt: "x", expect: { headings: [titles[1], titles[2]] } }, { status: "ok", outline: made.outline, deck: made.deck, ms: 1 });
    expect(inOrder.checks.find((c) => c.name === "headings in order")?.pass).toBe(true);
    const reversed = scoreCase({ id: "s2", category: "student-college", prompt: "x", expect: { headings: [titles[2], titles[1]] } }, { status: "ok", outline: made.outline, deck: made.deck, ms: 1 });
    expect(reversed.checks.find((c) => c.name === "headings in order")?.pass).toBe(false);
  });

  it("counts blocked and failed runs and builds the gate report", async () => {
    const ok = await make("Solar energy");
    const scores = [
      scoreCase({ id: "a", category: "simple", prompt: "Solar energy" }, { status: "ok", ...ok, ms: 2000 }),
      scoreCase({ id: "b", category: "sensitive-allowed", prompt: "x" }, { status: "blocked", code: "AI_BLOCKED", ms: 500 }),
      scoreCase({ id: "c", category: "simple", prompt: "y" }, { status: "failed", code: "AI_TIMEOUT", ms: 90000 })
    ];
    const summary = summarize(scores);
    expect(summary).toMatchObject({ cases: 3, completed: 1, blocked: 1, failed: 1, successRate: 33.3 });
    expect(summary.byCategory["sensitive-allowed"]).toEqual({ cases: 1, allChecksPassed: 0, blocked: 1 });
    const md = reportMarkdown(summary, { model: "mock", date: "2026-12-26", promptVersion: "p1" });
    expect(md).toContain("| Decks finished | ❌ 33.3% | ≥ 95% |");
    expect(md).toContain("- `b`: completed: AI_BLOCKED");
  });

  it("measures deck structure: layout variety and repeats", async () => {
    const { deck } = await make("Climate change", { slideCount: 6 });
    const stats = structureStats(deck);
    expect(stats.slides).toBe(deck.slides.length);
    expect(stats.distinctLayouts).toBeGreaterThan(1);
    expect(stats.bulletShare).toBeGreaterThanOrEqual(0);
  });

  it("ships a prompt set of 100+ valid cases with unique ids and held-out cases", () => {
    const set = JSON.parse(readFileSync(join(process.cwd(), "bench/prompts.json"), "utf8")) as { cases: BenchCase[] };
    expect(set.cases.length).toBeGreaterThanOrEqual(100);
    expect(new Set(set.cases.map((c) => c.id)).size).toBe(set.cases.length);
    expect(set.cases.filter((c) => c.heldOut).length).toBeGreaterThanOrEqual(15);
    for (const c of set.cases) expect(GenerationRequest.safeParse({ topic: c.prompt, ...c.options }).success, c.id).toBe(true);
  });
});
