import { describe, expect, it } from "vitest";
import { readCharts, readHeadings, readPromptRules, describePromptRules } from "@/features/generation/prompt-rules";
import { applyChartRequests, cleanPlan, lockHeadings, slidesForHeadings, titleOverlap } from "@/lib/ai/prompt-plan";
import { doubledWords, fillerPhrases, fixDoubledWords, mapStrings, overclaims, repeatedSentences } from "@/features/quality/content-checks";
import { generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { GenerationRequest, type OutlineSlide } from "@/features/generation/schemas";
import { checkDeck } from "@/features/quality/health-check";
import { getTheme } from "@/slide-engine/themes";
import { outlineSystemPrompt, slidesSystemPrompt } from "@/lib/ai/prompts";
import { SAFETY_SETTINGS } from "@/lib/ai/providers/gemini";
import { writingStats } from "@/lib/bench/score";
import type { StructuredRequest } from "@/lib/ai/types";
import type { LayoutId, SlideContent } from "@/slide-engine/layouts";

const slide = (title: string, kind?: "thank-you"): OutlineSlide => ({ title, purpose: "", keyPoints: [], ...(kind ? { kind } : {}) });

describe("fixed headings from the prompt (v4 Sprint 19A)", () => {
  it("reads headings after 'headings in this order:' on one line", () => {
    expect(readHeadings("AI in schools. Use these headings in this order: Title, Benefits, Risks and limits, What to do next. Keep it short.")).toEqual(["Title", "Benefits", "Risks and limits", "What to do next"]);
    expect(readHeadings("Slide titles: Why sleep matters; How much we need; Tips")).toEqual(["Why sleep matters", "How much we need", "Tips"]);
    expect(readHeadings("Cover these sections: Problem, Solution and Market")).toEqual(["Problem", "Solution", "Market"]);
  });

  it("reads a list on the following lines", () => {
    expect(readHeadings("Make a deck on recycling with these headings:\n- Why recycle\n- What can be recycled\n2) How to sort waste\n\nAudience: kids")).toEqual(["Why recycle", "What can be recycled", "How to sort waste"]);
  });

  it("ignores prompts that only describe the topic", () => {
    expect(readHeadings("Topic: AI in education, its benefits and risks")).toBeUndefined();
    expect(readHeadings("Structure of an atom - protons, neutrons and electrons")).toBeUndefined();
    expect(readHeadings("Solar energy for schools")).toBeUndefined();
    expect(readHeadings("Headings: just one")).toBeUndefined();
  });

  it("works in other languages after the keyword", () => {
    expect(readHeadings("Headings in this order: परिचय, लाभ, जोखिम")).toEqual(["परिचय", "लाभ", "जोखिम"]);
  });

  it("locks headings as titles in order, keeping matches and renaming the rest", () => {
    const slides = [slide("AI in Education"), slide("The benefits of AI tools"), slide("Something else"), slide("Risks"), slide("Thank you", "thank-you")];
    const locked = lockHeadings(slides, ["Benefits of AI", "Challenges", "Risks"]);
    expect(locked.map((s) => s.title)).toEqual(["AI in Education", "Benefits of AI", "Challenges", "Risks", "Thank you"]);
  });

  it("puts 'Title' on the cover and 'Questions' on the last slide", () => {
    const slides = [slide("Deck"), slide("A"), slide("B"), slide("C")];
    const locked = lockHeadings(slides, ["Title", "One", "Two", "Questions"]);
    expect(locked.map((s) => s.title)).toEqual(["Deck", "One", "Two", "Questions"]);
    expect(slidesForHeadings(["Title", "One", "Two", "Questions"], false)).toBe(4);
    expect(slidesForHeadings(["One", "Two", "Three"], true)).toBe(5);
  });

  it("uses the cover too when headings need every slide", () => {
    const locked = lockHeadings([slide("x"), slide("y"), slide("z")], ["A", "B", "C"]);
    expect(locked.map((s) => s.title)).toEqual(["A", "B", "C"]);
  });

  it("scores title overlap on words, not letters", () => {
    expect(titleOverlap("Saving teachers' time", "How AI saves time for teachers")).toBeGreaterThanOrEqual(0.5);
    expect(titleOverlap("Risks", "Benefits")).toBe(0);
  });
});

describe("chart requests from the prompt", () => {
  it("reads type, slide and label-number pairs after a colon", () => {
    expect(readCharts("Add a column chart on slide 3: Students 68%, Teachers 41%, Admin staff 23%.")).toEqual([
      { type: "column", position: 2, categories: ["Students", "Teachers", "Admin staff"], values: [68, 41, 23], valueSuffix: "%" }
    ]);
  });

  it("reads numbers from the sentence before", () => {
    const [chart] = readCharts("Revenue: Q1 120, Q2 150, Q3 135 and Q4 180. Show this as a line chart.");
    expect(chart).toMatchObject({ type: "line", categories: ["Q1", "Q2", "Q3", "Q4"], values: [120, 150, 135, 180] });
    expect(chart.position).toBeUndefined();
    expect(chart.valueSuffix).toBeUndefined();
  });

  it("keeps 'and' inside labels and needs at least two numbers", () => {
    expect(readCharts("pie chart of budget: Research and Development 40%, Marketing 35%, Other 25%")[0].categories).toEqual(["Research and Development", "Marketing", "Other"]);
    expect(readCharts("Make a bar chart about growth")).toEqual([]);
  });

  it("shows up in the create screen note", () => {
    expect(describePromptRules(readPromptRules("8 slides. Headings in this order: A, B, C. Add a pie chart: Yes 60%, No 40%"))).toBe("From your prompt: exactly 8 slides, 3 fixed headings in your order, a pie chart with your numbers.");
  });

  const planned = (layouts: LayoutId[], texts: string[] = []) => layouts.map((layoutId, i) => ({ layoutId, content: { title: `Slide ${i + 1}`, bullets: [texts[i] ?? "Point"] } as SlideContent }));

  it("forces the chart onto the named slide with exactly the user's numbers", () => {
    const out = applyChartRequests(planned(["title", "bullets", "cards", "bullets", "closing"]), [{ type: "column", position: 2, categories: ["A", "B"], values: [68, 41], valueSuffix: "%" }]);
    expect(out[2].layoutId).toBe("chart");
    expect(out[2].content.chart).toMatchObject({ type: "column", categories: ["A", "B"], series: [{ values: [68, 41] }], valueSuffix: "%", note: "Source: your prompt" });
    expect(out[2].content.title).toBe("Slide 3");
  });

  it("otherwise picks the slide that talks about the numbers, never the first or last", () => {
    const out = applyChartRequests(planned(["title", "bullets", "bullets", "bullets", "closing"], ["", "x", "Q2 rose to 150 from 120", "y"]), [{ type: "line", categories: ["Q1", "Q2"], values: [120, 150] }]);
    expect(out.map((p) => p.layoutId)).toEqual(["title", "bullets", "chart", "bullets", "closing"]);
    const middle = applyChartRequests(planned(["title", "bullets", "bullets", "bullets", "closing"]), [{ type: "pie", position: 0, categories: ["a", "b"], values: [11, 22] }]);
    expect(middle[2].layoutId).toBe("chart");
  });

  it("corrects a chart the AI already drew with wrong numbers", () => {
    const deck = planned(["title", "bullets", "bullets", "closing"]);
    deck[1] = { layoutId: "chart", content: { title: "Survey", chart: { type: "bar", categories: ["A", "B", "C"], series: [{ label: "Share", values: [68, 40, 23] }] } } };
    const out = applyChartRequests(deck, [{ type: "column", categories: ["A", "B", "C"], values: [68, 41, 23], valueSuffix: "%" }]);
    expect(out[1].content.chart?.series).toEqual([{ label: "Share", values: [68, 41, 23] }]);
    expect(out[2].layoutId).toBe("bullets");
  });
});

describe("deck plan (what Decko understood)", () => {
  it("cleans the model's plan and drops unknown values to safe defaults", () => {
    expect(cleanPlan({ purpose: "Teach basics", audienceLevel: "Beginner", deckType: "lecture", assumptions: ["School level", ""], conflict: { question: "Short or long?", options: ["Short"] } })).toEqual({
      purpose: "Teach basics", audienceLevel: "beginner", deckType: "other", assumptions: ["School level"]
    });
    expect(cleanPlan(undefined)).toBeUndefined();
    expect(cleanPlan({ purpose: "" })).toBeUndefined();
  });

  it("keeps a real conflict question with 2–4 options", () => {
    expect(cleanPlan({ purpose: "p", audienceLevel: "mixed", deckType: "pitch", conflict: { question: "Kids or experts?", options: ["Kids", "Experts"] } })?.conflict).toEqual({ question: "Kids or experts?", options: ["Kids", "Experts"] });
  });
});

describe("writing checks", () => {
  it("fixes doubled words in any script but keeps correct doubles", () => {
    expect(fixDoubledWords("Why the the future matters")).toBe("Why the future matters");
    expect(fixDoubledWords("यह यह सही है")).toBe("यह सही है");
    expect(fixDoubledWords("She had had enough; I know that that works; 10 10")).toBe("She had had enough; I know that that works; 10 10");
    expect(doubledWords("is is fine and The the end")).toEqual(["is", "The"]);
    expect(mapStrings({ a: ["to to go"], b: { c: "ok ok" }, n: 3 }, fixDoubledWords)).toEqual({ a: ["to go"], b: { c: "ok" }, n: 3 });
  });

  it("finds generic AI phrases and overclaims", () => {
    expect(fillerPhrases("In today’s fast-paced world, AI is a game-changer that will delve deeper.")).toEqual(["in today's fast-paced world", "game-changer", "delve"]);
    expect(overclaims("This completely removes errors and guarantees success.")).toEqual(["completely", "guarantees"]);
    expect(fillerPhrases("Students learn faster with feedback.")).toEqual([]);
  });

  it("finds near-repeated sentences across slides", () => {
    const texts = ["AI tutors give every student instant feedback on their work.", "Other content entirely here today folks.", "AI tutors give each student instant feedback on their work!"];
    expect(repeatedSentences(texts)).toEqual([[0, 2]]);
    expect(repeatedSentences(["Short one.", "Short one."])).toEqual([]);
  });
});

describe("prompts and provider settings", () => {
  it("tells the model about plan, headings, charts and writing rules", () => {
    expect(outlineSystemPrompt).toContain("requiredHeadings");
    expect(outlineSystemPrompt).toContain("conflict");
    expect(outlineSystemPrompt).toContain("Sensitive topics");
    expect(slidesSystemPrompt).toContain("requestedCharts");
    expect(slidesSystemPrompt).toContain("No filler");
  });

  it("asks Gemini to block only clearly harmful content", () => {
    expect(SAFETY_SETTINGS).toHaveLength(5);
    expect(SAFETY_SETTINGS.every((s) => s.threshold === "BLOCK_ONLY_HIGH")).toBe(true);
  });
});

describe("generation keeps what the prompt fixed", () => {
  it("locks headings, forces the chart and fixes doubled words end to end", async () => {
    const seen: StructuredRequest[] = [];
    const base = createMockProvider();
    const provider = createMockProvider((input) => {
      seen.push(input);
      if (input.task === "outline") {
        return {
          title: "The the AI classroom",
          plan: { purpose: "Help teachers use AI well", audienceLevel: "intermediate", deckType: "educational" },
          slides: [slide("Cover"), slide("Meaning of AI"), slide("Personal learning"), slide("Risks and ethics"), slide("Next steps"), slide("Wrap")]
        };
      }
      return undefined;
    });
    const topic = "AI in schools. Headings in this order: What AI means, Personalised learning, Risks and ethics, Next steps. Add a column chart: Students 68%, Teachers 41%. 6 slides, no thank-you slide.";
    const request = GenerationRequest.parse({ topic, slideCount: 6, thankYouSlide: false });
    const outline = await generateOutline(provider, request, 1000);
    expect(outline.title).toBe("The AI classroom");
    expect(outline.slides.map((s) => s.title)).toEqual(["Cover", "What AI means", "Personalised learning", "Risks and ethics", "Next steps", "Wrap"]);
    expect(outline.plan).toMatchObject({ audienceLevel: "intermediate", deckType: "educational" });
    const user = seen[0].user as { requiredHeadings?: string[]; requestedCharts?: unknown[] };
    expect(user.requiredHeadings).toHaveLength(4);
    expect(user.requestedCharts).toHaveLength(1);

    const deck = await generateDeck(base, request, outline, 1000);
    const charts = deck.slides.filter((s) => s.elements.some((e) => e.type === "chart"));
    expect(charts).toHaveLength(1);
    const chart = charts[0].elements.find((e) => e.type === "chart");
    expect(chart && chart.type === "chart" && chart.data.map((r) => r.s1)).toEqual([68, 41]);
    expect(deck.slides.indexOf(charts[0])).not.toBe(0);
  });

  it("makes room for fixed headings when the prompt sets no count", async () => {
    const request = GenerationRequest.parse({ topic: "Sleep. Headings in this order: A1, B2, C3, D4, E5, F6, G7, H8", slideCount: 4, thankYouSlide: false });
    const outline = await generateOutline(createMockProvider(), request, 1000);
    expect(outline.slides.length).toBeGreaterThanOrEqual(9);
    expect(outline.slides.slice(1, 9).map((s) => s.title)).toEqual(["A1", "B2", "C3", "D4", "E5", "F6", "G7", "H8"]);
  });

  it("the mock returns a conflict question only until it is answered", async () => {
    const ask = await generateOutline(createMockProvider(), GenerationRequest.parse({ topic: "conflict test", slideCount: 4 }), 1000);
    expect(ask.plan?.conflict?.options).toHaveLength(2);
    const answered = await generateOutline(createMockProvider(), GenerationRequest.parse({ topic: "conflict test\nClarification: Short overview", slideCount: 4 }), 1000);
    expect(answered.plan?.conflict).toBeUndefined();
  });
});

describe("Check tab and benchmark see writing problems", () => {
  it("flags doubled words with a fix, filler and overclaims as tips, and repeats", async () => {
    const request = GenerationRequest.parse({ topic: "Solar energy", slideCount: 5, thankYouSlide: false });
    const outline = await generateOutline(createMockProvider(), request, 1000);
    const deck = await generateDeck(createMockProvider(), request, outline, 1000);
    const title = deck.slides[1].elements.find((e) => e.type === "text" && e.role === "title");
    if (!title || title.type !== "text") throw new Error("no title");
    title.content = "The the game-changer that completely works";
    const issues = checkDeck(deck, getTheme(deck.themeId)).filter((i) => i.slideIndex === 1);
    expect(issues.find((i) => i.kind === "doubled_word")).toMatchObject({ severity: "warning", fix: "remove_doubled_word", elementId: title.id });
    expect(issues.find((i) => i.kind === "filler_phrase")?.severity).toBe("tip");
    expect(issues.find((i) => i.kind === "overclaim")?.severity).toBe("tip");
    expect(writingStats(deck)).toMatchObject({ doubledWords: 1, fillerPhrases: 1, overclaims: 1 });
  });
});
