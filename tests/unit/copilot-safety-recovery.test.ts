/** v4 Sprint 21 part 1 (ADR-050): Copilot safety, bounded repair, recovery and progress. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { buildSlide } from "@/slide-engine/layouts";
import { newId } from "@/slide-engine/ids";
import type { ChartElement, PresentationDocument, TextElement } from "@/slide-engine/schema";
import { copilotInput, CopilotRequest, resolveCopilot, type CopilotPlan } from "@/features/copilot/plan";
import { asciiDigits, asksForData, checkNumbers, inScope, keepInScope, numbersIn } from "@/features/copilot/safety";
import { generateDeckWithReport, generateOutline, planCopilot, slideFromOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { AIError, type StructuredRequest } from "@/lib/ai/types";
import { GenerationRequest } from "@/features/generation/schemas";
import { postWithStages } from "@/features/generation/client";
import { parseStage, stageLabel, stepsFor, type GenerationStage } from "@/features/generation/stages";
import { streamResponse } from "@/lib/api/stream";
import { clearCreateDraft, fallbackNotice, readCreateDraft, saveCreateDraft, saveDeckNotice, takeDeckNotice } from "@/features/generation/create-draft";
import { isPlatformFailure } from "@/features/usage/quota";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const request = GenerationRequest.parse({ topic: "Solar energy for schools", lengthMode: "exact", slideCount: 6 });

/** The demo deck with slide 4 as a revenue chart (the PDF's Copilot fixture). */
function deckWithChart(): PresentationDocument {
  const doc = createDemoDeck();
  const chart = buildSlide("chart", { title: "Revenue by quarter", chart: { type: "bar", categories: ["Q1", "Q2", "Q3", "Q4"], series: [{ label: "Revenue ($000)", values: [120, 180, 240, 320] }], note: "Source: your prompt" } }, () => newId("el"));
  chart.id = "sl-chart";
  doc.slides[3] = chart;
  return doc;
}
const chartValues = (doc: PresentationDocument, i: number) => {
  const el = doc.slides[i].elements.find((e): e is ChartElement => e.type === "chart");
  return el ? el.data.map((row) => row[el.series[0].key]) : undefined;
};

describe("Copilot safety: numbers", () => {
  it("reads numbers in any digits, with separators and decimals", () => {
    expect(asciiDigits("१२० and ૩૨૦")).toBe("120 and 320");
    expect([...numbersIn("Revenue grew from 1,200 to 3.50 (12%) in 2024")]).toEqual(["1200", "3.5", "12", "2024"]);
  });

  it("flags new numbers (needs review) and names dropped ones", () => {
    const known = numbersIn("Revenue 120 180 240");
    const invented = checkNumbers("Revenue was 120", "Revenue was 950", known, "Make it more formal");
    expect(invented.review).toBe(true);
    expect(invented.warnings.join(" ")).toMatch(/950/);
    expect(invented.warnings.join(" ")).toMatch(/Removes the number 120/);
    const dropped = checkNumbers("Revenue was 120 in Q1", "Revenue grew in Q1", known, "Shorter");
    expect(dropped.review).toBe(false);
    expect(dropped.warnings).toHaveLength(1);
    // A translation that writes the same numbers in other digits is fine.
    expect(checkNumbers("Revenue 120", "राजस्व १२०", known, "Translate into Hindi")).toEqual({ warnings: [], review: false });
    // The instruction asks for numbers: no warning.
    expect(checkNumbers("Q3 was 240", "Q3 was 260", known, "Update Q3 to 260")).toEqual({ warnings: [], review: false });
  });

  it("knows when an instruction is about the slide's data", () => {
    expect(asksForData("Turn the chart into a table")).toBe(true);
    expect(asksForData("Update Q3 to 260")).toBe(true);
    expect(asksForData("Make this slide more professional")).toBe(false);
  });
});

describe("Copilot safety: the PDF fixture (rewrite slide 4 only; keep its chart and all other slides)", () => {
  /** The AI over-reaches: it rewrites slide 4 with made-up numbers and also edits slide 2. */
  const greedy = (input: StructuredRequest) => {
    const body = input.user as CopilotRequest;
    return {
      summary: "Rewrote slide 4.",
      changes: [
        { action: "rewrite", slide: 4, why: "New layout.", newSlide: { layoutId: "chart", content: { title: "Quarterly revenue, clearly up", bullets: ["Revenue rose every quarter"], chart: { type: "line", categories: ["Q1", "Q2", "Q3", "Q4"], series: [{ label: "Revenue", values: [120, 180, 240, 999] }] } }, speakerNotes: "Revenue grew each quarter of the year, and the last quarter was the strongest of all." } },
        { action: "edit", slide: 2, why: "Also improved.", texts: [{ ref: "t1", text: "Something else" }] },
        { action: "edit", slide: body.currentSlide, why: "Tweak.", texts: [] }
      ]
    };
  };

  it("changes only slide 4 and keeps the user's chart numbers", async () => {
    const doc = deckWithChart();
    const { body, refs } = copilotInput(doc, "Rewrite this slide to be more persuasive", { scope: "slide", slideIndex: 3, context: {} });
    const plan = await planCopilot(createMockProvider(greedy), CopilotRequest.parse(body), 1000);
    expect(plan.changes.map((c) => [c.action, c.slide])).toEqual([["rewrite", 4]]);
    const after = resolveCopilot(doc, refs, plan, new Set([0])).doc;
    expect(chartValues(after, 3)).toEqual([120, 180, 240, 320]);
    // Every other slide is exactly as it was.
    doc.slides.forEach((s, i) => { if (i !== 3) expect(after.slides[i]).toEqual(s); });
  });

  it("lets the user change the data when that's what they asked", async () => {
    const doc = deckWithChart();
    const { body } = copilotInput(doc, "Make it a line chart with Q4 at 999", { scope: "slide", slideIndex: 3, context: {} });
    const plan = await planCopilot(createMockProvider(greedy), CopilotRequest.parse(body), 1000);
    expect(plan.changes[0].newSlide?.elements.some((e) => e.type === "chart" && e.chartType === "line")).toBe(true);
    expect(plan.changes[0].review).toBeUndefined();
  });

  it("flags an edit that invents a number and leaves it for review", async () => {
    const doc = createDemoDeck();
    const { body } = copilotInput(doc, "Make the title punchier", { scope: "slide", slideIndex: 0, context: {} });
    const plan = await planCopilot(createMockProvider(() => ({ summary: "Done.", changes: [{ action: "edit", slide: 1, texts: [{ ref: "t1", text: "Save 73% with Decko" }] }] })), CopilotRequest.parse(body), 1000);
    expect(plan.changes[0]).toMatchObject({ review: true });
    expect(plan.changes[0].warnings?.[0]).toMatch(/73/);
  });

  it("doesn't hold back speaker notes that mention a number (the presenter's own words)", async () => {
    const doc = createDemoDeck();
    const { body } = copilotInput(doc, "Write speaker notes", { scope: "slide", slideIndex: 0, context: {} });
    const plan = await planCopilot(createMockProvider(() => ({ summary: "Done.", changes: [{ action: "edit", slide: 1, notes: "Open with a question, then take 2 minutes on the main idea and give one example." }] })), CopilotRequest.parse(body), 1000);
    expect(plan.changes[0].review).toBeUndefined();
    expect(plan.changes[0].warnings).toBeUndefined();
  });
});

describe("Copilot safety: the browser checks the scope again", () => {
  const plan: CopilotPlan = {
    summary: "x",
    world: "space",
    language: "Hindi",
    changes: [
      { action: "edit", slide: 2, why: "", texts: [{ ref: "t1", text: "a" }] },
      { action: "edit", slide: 3, why: "", texts: [{ ref: "t1", text: "b" }], notes: "new notes" },
      { action: "edit", slide: 3, why: "", texts: [{ ref: "t2", text: "c" }] },
      { action: "delete", slide: 3, why: "" }
    ]
  };

  it("slide scope keeps only that slide's changes, never a delete or a deck-wide world", () => {
    const { plan: kept, removed } = keepInScope(plan, { scope: "slide", currentSlide: 3 });
    expect(kept.changes.map((c) => c.texts?.[0].text)).toEqual(["b", "c"]);
    expect(removed).toBe(2);
    expect(kept.world).toBeUndefined();
    expect(kept.language).toBeUndefined();
  });

  it("selection keeps only an edit of the selected box, without notes", () => {
    const { plan: kept } = keepInScope(plan, { scope: "selection", currentSlide: 3, selection: "t2" });
    expect(kept.changes.map((c) => c.texts?.[0].text)).toEqual(["c"]);
    expect(inScope({ action: "edit", slide: 3, why: "", texts: [{ ref: "t1", text: "b" }], notes: "n" }, { scope: "selection", currentSlide: 3, selection: "t1" })).toBe(false);
  });

  it("deck scope keeps everything", () => {
    expect(keepInScope(plan, { scope: "deck", currentSlide: 1 }).plan).toEqual(plan);
  });
});

/** A provider that fails some calls: `fail(input, call)` returns an error to throw, or nothing. */
function flaky(fail: (input: StructuredRequest, call: number) => Error | undefined) {
  const inner = createMockProvider();
  let call = 0;
  const calls: StructuredRequest[] = [];
  const provider = {
    ...inner,
    async generateStructured(input: StructuredRequest) {
      calls.push(input);
      const error = fail(input, ++call);
      if (error) throw error;
      return inner.generateStructured(input);
    }
  };
  return { provider, calls };
}
const batchHas = (input: StructuredRequest, n: number) => input.task === "slide_content" && (input.user as { writeSlides: { slideNumber: number }[] }).writeSlides.some((s) => s.slideNumber === n);

describe("Bounded repair", () => {
  it("asks once more when an answer doesn't match the schema, then stops", async () => {
    let calls = 0;
    const good = createMockProvider();
    const provider = createMockProvider(() => (calls++, { nonsense: true }));
    // First answer malformed, second fine.
    let n = 0;
    const once = { ...good, async generateStructured(input: StructuredRequest) { n++; return n === 1 ? { data: { nonsense: true }, provider: "mock", model: "m" } : good.generateStructured(input); } };
    const outline = await generateOutline(once, request, 1000);
    expect(outline.slides.length).toBeGreaterThan(0);
    expect(n).toBe(2);
    // Always malformed: exactly two tries, then a clear error.
    await expect(generateOutline(provider, request, 1000)).rejects.toMatchObject({ code: "AI_BAD_RESPONSE" });
    expect(calls).toBe(2);
  });

  it("retries only the batch that failed", async () => {
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const { provider, calls } = flaky((input) => {
      const tries = calls.filter((c) => batchHas(c, 5)).length;
      return batchHas(input, 5) && tries === 1 ? new AIError("AI_UNAVAILABLE", "temporary", true) : undefined;
    });
    const { deck, report } = await generateDeckWithReport(provider, request, outline, 1000);
    expect(report).toMatchObject({ retried: 1, fallback: [] });
    expect(calls.filter((c) => c.task === "slide_content")).toHaveLength(3); // 2 batches + 1 retry of the second
    expect(deck.slides).toHaveLength(outline.slides.length);
  });

  it("writes a batch that fails twice from the outline, so the deck still arrives whole", async () => {
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const { provider } = flaky((input) => (batchHas(input, 5) ? new AIError("AI_BAD_RESPONSE", "bad", true) : undefined));
    const { deck, report } = await generateDeckWithReport(provider, request, outline, 1000);
    const last = outline.slides.length;
    expect(report.fallback).toEqual(Array.from({ length: last - 4 }, (_, i) => i + 5));
    expect(deck.slides).toHaveLength(last);
    const titleOf = (i: number) => deck.slides[i].elements.find((e): e is TextElement => e.type === "text" && e.role === "title")?.content;
    expect(titleOf(4)).toBe(outline.slides[4].title);
    // Nothing from the outline is lost: every point is on the slide.
    const text = deck.slides[4].elements.filter((e): e is TextElement => e.type === "text").map((e) => e.content).join("\n");
    for (const p of outline.slides[4].keyPoints) expect(text).toContain(p);
  });

  it("doesn't retry a rate limit (the free quota won't clear in seconds)", async () => {
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const { provider, calls } = flaky((input) => (batchHas(input, 5) ? new AIError("AI_RATE_LIMITED", "busy", true, 30) : undefined));
    const { report } = await generateDeckWithReport(provider, request, outline, 1000);
    expect(report).toMatchObject({ retried: 0, fallback: Array.from({ length: outline.slides.length - 4 }, (_, i) => i + 5) });
    expect(calls.filter((c) => batchHas(c, 5))).toHaveLength(1);
  });

  it("reports the real problem when no slide could be written", async () => {
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const { provider } = flaky((input) => (input.task === "slide_content" ? new AIError("AI_RATE_LIMITED", "busy", true, 30) : undefined));
    await expect(generateDeckWithReport(provider, request, outline, 1000)).rejects.toMatchObject({ code: "AI_RATE_LIMITED" });
  });

  it("builds outline slides: a cover, content with all points, a closing", () => {
    expect(slideFromOutline({ title: "Solar", purpose: "Why it matters", keyPoints: [] }, 0, 5).layoutId).toBe("title");
    expect(slideFromOutline({ title: "Costs", purpose: "p", keyPoints: ["a", "b"] }, 2, 5).content.bullets).toEqual(["a", "b"]);
    expect(slideFromOutline({ title: "Thank you", purpose: "", keyPoints: [], kind: "thank-you" }, 4, 5).layoutId).toBe("closing");
  });

  it("only a blocked topic or an invalid request still counts as a try", () => {
    expect(isPlatformFailure("AI_UNAVAILABLE")).toBe(true);
    expect(isPlatformFailure("AI_RATE_LIMITED")).toBe(true);
    expect(isPlatformFailure("INTERNAL_ERROR")).toBe(true);
    expect(isPlatformFailure("AI_BLOCKED")).toBe(false);
  });
});

describe("Staged progress", () => {
  it("sends each step as it happens, with live slide counts", async () => {
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const seen: GenerationStage[] = [];
    await generateDeckWithReport(createMockProvider(), request, outline, 1000, async () => [], { onStage: (s) => seen.push(s) });
    const total = outline.slides.length;
    expect(seen[0]).toEqual({ stage: "write", done: 0, total });
    expect(seen.filter((s) => s.stage === "write").at(-1)).toEqual({ stage: "write", done: total, total });
    expect(seen.map((s) => s.stage).filter((s, i, a) => a.indexOf(s) === i)).toEqual(["write", "photos", "check"]);
    const outlineSteps: GenerationStage[] = [];
    await generateOutline(createMockProvider(), { ...request, research: true }, 1000, [], (s) => outlineSteps.push(s));
    expect(outlineSteps.map((s) => s.stage)).toEqual(["research", "outline"]);
  });

  it("labels steps in plain words", () => {
    expect(stageLabel({ stage: "write", done: 4, total: 9 })).toBe("Writing slides (4 of 9)");
    expect(stepsFor("outline", { research: true })).toEqual(["research", "outline"]);
    expect(parseStage({ stage: "write", done: "2", total: 6 })).toEqual({ stage: "write", done: 2, total: 6 });
    expect(parseStage({ stage: "hack" })).toBeNull();
  });

  it("streams stages then the result, and the browser reads them", async () => {
    const response = streamResponse("req-1", async (send) => {
      send({ stage: "write", done: 0, total: 2 });
      send({ stage: "check" });
      return { deck: { title: "ok" }, report: { fallback: [2] } };
    });
    vi.stubGlobal("fetch", vi.fn(async () => response));
    const stages: GenerationStage[] = [];
    const result = await postWithStages<{ deck: { title: string }; report: { fallback: number[] } }>("/api/x", {}, (s) => stages.push(s));
    expect(result.deck.title).toBe("ok");
    expect(result.report.fallback).toEqual([2]);
    expect(stages.map((s) => s.stage)).toEqual(["write", "check"]);
  });

  it("turns an error after the start into a clear error, with the refund", async () => {
    const response = streamResponse("req-2", async () => { throw new AIError("AI_TIMEOUT", "The AI took too long to respond.", true); }, async () => ({ refunded: true }));
    vi.stubGlobal("fetch", vi.fn(async () => response));
    await expect(postWithStages("/api/x", {}, () => {})).rejects.toMatchObject({ code: "AI_TIMEOUT", refunded: true, retryable: true });
  });

  it("a stream that stops early is a network problem, not a finished deck", async () => {
    const body = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"type":"stage","stage":"write","done":0,"total":6}\n')); c.close(); } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { headers: { "content-type": "application/x-ndjson" } })));
    await expect(postWithStages("/api/x", {}, () => {})).rejects.toMatchObject({ code: "NETWORK" });
  });
});

describe("Recovery on the Create page", () => {
  it("keeps the settings and the outline in this tab, validated", async () => {
    const outline = await generateOutline(createMockProvider(), request, 1000);
    saveCreateDraft({ form: request, outline });
    expect(readCreateDraft()).toEqual({ form: request, outline });
    sessionStorage.setItem("decko:create-draft", JSON.stringify({ v: 1, form: { topic: 1 } }));
    expect(readCreateDraft()).toBeNull();
    clearCreateDraft();
    expect(readCreateDraft()).toBeNull();
  });

  it("tells the editor once which slides came from the outline", () => {
    expect(fallbackNotice([])).toBeNull();
    expect(fallbackNotice([5])).toMatch(/^Slide 5 was written from your outline/);
    expect(fallbackNotice([3, 5, 8])).toMatch(/^Slides 3, 5 and 8 were/);
    saveDeckNotice("note");
    expect(takeDeckNotice()).toBe("note");
    expect(takeDeckNotice()).toBeNull();
  });
});
