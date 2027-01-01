import { describe, expect, it } from "vitest";
import { exampleKind, exampleSection } from "@/lib/ai/prompts/examples";
import { AISlides } from "@/features/generation/schemas";
import { fitContent, fitLayout } from "@/lib/ai/fit-content";
import { buildSlide } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { inspectFit, isThinSlide } from "@/features/quality/inspect";
import { fillerPhrases, overclaims } from "@/features/quality/content-checks";

describe("sample slides shown to the model (v4 Sprint 20C)", () => {
  it("picks the sample by the kind of deck", () => {
    expect(exampleKind("Intro to Python loops for beginners")).toBe("technical");
    expect(exampleKind("SQL joins explained")).toBe("technical");
    expect(exampleKind("Quarterly sales review", { deckType: "report" })).toBe("business");
    expect(exampleKind("History of the Internet", { deckType: "educational" })).toBe("teaching");
    expect(exampleKind("Coffee from farm to cup")).toBe("teaching");
  });

  for (const kind of ["teaching", "business", "technical"] as const) {
    it(`the ${kind} sample follows Decko's own rules`, () => {
      const section = exampleSection(kind);
      expect(section).toContain("Never copy their topic");
      const parsed = AISlides.parse(JSON.parse(section.split("\n").slice(1).join("\n")));
      // Teaching shows a third: a worked example with an audience prompt (v4 Sprint 22).
      expect(parsed.slides).toHaveLength(kind === "teaching" ? 3 : 2);
      for (const s of parsed.slides) {
        const fitted = fitLayout(s.layoutId, fitContent(s.content), 2);
        // The layout it shows is the one Decko keeps, and the slide is full, fits, and reads well.
        expect(fitted.layoutId).toBe(s.layoutId);
        const slide = { ...buildSlide(fitted.layoutId, fitted.content, sequentialIds("x")), speakerNotes: s.speakerNotes ?? "" };
        expect(isThinSlide(slide)).toBe(false);
        expect(inspectFit(slide).overflow).toEqual([]);
        const notes = (s.speakerNotes ?? "").split(/\s+/).length;
        expect(notes).toBeGreaterThanOrEqual(60);
        expect(notes).toBeLessThanOrEqual(110);
        const text = JSON.stringify(s.content);
        expect(fillerPhrases(text)).toEqual([]);
        expect(overclaims(text)).toEqual([]);
      }
    });
  }
});
