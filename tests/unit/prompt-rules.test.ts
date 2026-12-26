import { describe, expect, it } from "vitest";
import { describePromptRules, readPromptRules } from "@/features/generation/prompt-rules";
import { generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { GenerationRequest } from "@/features/generation/schemas";

describe("readPromptRules", () => {
  it.each([
    ["Make a presentation on solar energy in 12 slides", 12],
    ["exactly 6 slides about GreenBox, in this order", 6],
    ["8-slide deck on climate change", 8],
    ["Climate change ppt, ten slides please", 10],
    ["12 slide ki ppt banao AI par", 12],
    ["AI पर 9 स्लाइड की प्रस्तुति", 9],
    ["AI પર ૭ સ્લાઇડ બનાવો", 7]
  ])("reads the slide count from %j", (prompt, n) => {
    expect(readPromptRules(prompt).slides).toEqual({ min: n, max: n });
  });

  it("reads a range and clamps to the limits", () => {
    expect(readPromptRules("History of India, 8 to 10 slides").slides).toEqual({ min: 8, max: 10 });
    expect(readPromptRules("History of India, 10–8 slides").slides).toEqual({ min: 8, max: 10 });
    expect(readPromptRules("make 40 slides").slides).toEqual({ min: 21, max: 21 });
  });

  it("ignores numbers that are not the deck length", () => {
    expect(readPromptRules("Revenue Q1 120, Q2 180 for 2026").slides).toBeUndefined();
    expect(readPromptRules("Put the chart on 2 slides").slides).toBeUndefined();
    expect(readPromptRules("Version 2.5 slides feature").slides).toBeUndefined();
  });

  it("reads thank-you slide wishes", () => {
    expect(readPromptRules("6 slides, no thank-you slide").thankYouSlide).toBe(false);
    expect(readPromptRules("Don't add a thank you slide").thankYouSlide).toBe(false);
    expect(readPromptRules("End with a thank you slide").thankYouSlide).toBe(true);
    expect(readPromptRules("Thank you notes for teachers").thankYouSlide).toBeUndefined();
  });

  it("describes the rules for the create screen", () => {
    expect(describePromptRules(readPromptRules("6 slides, no thank you slide"))).toBe("From your prompt: exactly 6 slides, no thank-you slide.");
    expect(describePromptRules(readPromptRules("Solar energy"))).toBeUndefined();
  });
});

describe("prompt rules beat the picker settings", () => {
  it("makes exactly the number of slides the prompt asks for, thank-you included", async () => {
    // Picker says 7 + thank-you (8 total); the prompt says 12.
    const request = GenerationRequest.parse({ topic: "Make a presentation on solar energy in 12 slides", slideCount: 7, thankYouSlide: true });
    const outline = await generateOutline(createMockProvider(), request, 1000);
    expect(outline.slides).toHaveLength(12);
    expect(outline.slides.at(-1)?.kind).toBe("thank-you");
  });

  it("drops the thank-you slide when the prompt says so", async () => {
    const request = GenerationRequest.parse({ topic: "GreenBox update, exactly 6 slides, no thank-you slide", slideCount: 9, thankYouSlide: true });
    const outline = await generateOutline(createMockProvider(), request, 1000);
    expect(outline.slides).toHaveLength(6);
    expect(outline.slides.some((s) => s.kind === "thank-you")).toBe(false);
  });
});
