import { describe, expect, it } from "vitest";
import { chemicalWord, formatEquationLines, formatFormula } from "@/slide-engine/formula";
import { buildSlide, slideToContent, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { fitContent, fitLayout } from "@/lib/ai/fit-content";
import { capPromptStrips, isTeachingDeck, limitPrompts, numberSections, restoreNumbers, routeFormula } from "@/lib/ai/teaching";
import { listedTopics } from "@/features/quality/health-check";
import { checkDeck } from "@/features/quality/health-check";
import { getTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";

describe("formulas (Sprint 22)", () => {
  it("writes chemical formulas with subscripts and keeps coefficients", () => {
    expect(formatFormula("2Mg + O2 -> 2MgO")).toBe("2Mg + O₂ → 2MgO");
    expect(formatFormula("CaO(s) + H2O(l) -> Ca(OH)2(aq) + heat")).toBe("CaO(s) + H₂O(l) → Ca(OH)₂(aq) + heat");
    expect(formatFormula("Fe + CuSO4 -> FeSO4 + Cu")).toBe("Fe + CuSO₄ → FeSO₄ + Cu");
    expect(formatFormula("N2 + 3H2 <=> 2NH3")).toBe("N₂ + 3H₂ ⇌ 2NH₃");
  });

  it("writes powers and leaves ordinary words and numbers alone", () => {
    expect(formatFormula("Area = πr^2")).toBe("Area = πr²");
    expect(formatFormula("x^-1 + 10^3")).toBe("x⁻¹ + 10³");
    expect(formatFormula("V = I × R = 12 V ÷ 4 Ω = 3 A")).toBe("V = I × R = 12 V ÷ 4 Ω = 3 A");
    expect(chemicalWord("MP3")).toBe("MP3");
    expect(chemicalWord("COVID19")).toBe("COVID19");
    expect(chemicalWord("Q3")).toBe("Q3");
  });

  it("formats only equation lines inside normal text", () => {
    expect(formatEquationLines("Burning magnesium: 2Mg + O2 -> 2MgO\nUse H2O safely in Q3")).toBe("Burning magnesium: 2Mg + O₂ → 2MgO\nUse H2O safely in Q3");
  });
});

const ids = () => sequentialIds("t");

describe("worked example layout (Sprint 22)", () => {
  it("shows the formula large with the steps under it, and reads both back", () => {
    const content: SlideContent = { title: "Balancing a Combination Reaction", formula: "Mg + O2 -> MgO\n2Mg + O2 -> 2MgO", bullets: ["Count the atoms on each side.", "Add a 2 before Mg and MgO."] };
    const slide = buildSlide("example", content, ids());
    const formula = slide.elements.find((e) => e.type === "text" && e.morphKey === "formula");
    expect(formula && formula.type === "text" && formula.content).toBe("Mg + O₂ → MgO\n2Mg + O₂ → 2MgO");
    const back = slideToContent(slide);
    expect(back.formula).toBe("Mg + O₂ → MgO\n2Mg + O₂ → 2MgO");
    expect(back.bullets).toEqual(content.bullets);
  });

  it("falls back to a list when the AI gave no real formula, keeping every point", () => {
    const out = fitLayout("example", { title: "Reactions", formula: "Write the equation here", bullets: ["One point", "Two point"] }, 3);
    expect(out.layoutId).toBe("bullets");
    expect(out.content.bullets).toEqual(["One point", "Two point"]);
    expect(fitContent({ title: "x", formula: "Explain the reaction" }).formula).toBeUndefined();
    expect(fitContent({ title: "x", formula: "Zn + H2SO4 -> ZnSO4 + H2" }).formula).toBe("Zn + H₂SO₄ → ZnSO₄ + H₂");
  });

  it("a list slide that has a formula becomes a worked example with the same points", () => {
    const p = routeFormula({ layoutId: "cards" as LayoutId, content: { title: "Displacement", formula: "Fe + CuSO₄ → FeSO₄ + Cu", items: [{ label: "Iron", text: "Iron is more reactive." }, { label: "Copper", text: "Copper is pushed out." }] } as SlideContent });
    expect(p.layoutId).toBe("example");
    expect(p.content.bullets).toEqual(["Iron: Iron is more reactive.", "Copper: Copper is pushed out."]);
  });
});

describe("equations in any text, and no repeated formula point (Sprint 22)", () => {
  it("formats equations in diagram steps and cards, but never in code or photo words", () => {
    const c = fitContent({ title: "Combination", diagram: { type: "process", items: [{ label: "Quicklime", detail: "Equation: CaO(s) + H2O(l) -> Ca(OH)2(aq)" }, { label: "Heat", detail: "Heat is released" }] }, imageQuery: "lab -> beaker", code: { language: "javascript", text: "const f = (a) => a + 1;\nconsole.log(f(2));" } });
    expect(c.diagram?.items[0].detail).toBe("Equation: CaO(s) + H₂O(l) → Ca(OH)₂(aq)");
    expect(c.imageQuery).toBe("lab -> beaker");
    expect(c.code?.text).toContain("(a) => a + 1");
  });

  it("drops a point that only repeats the formula and keeps the rest without its label", () => {
    const out = fitLayout("example", { title: "Balancing", formula: "Mg + O₂ → MgO\n2Mg + O₂ → 2MgO", bullets: ["Worked example: 2Mg + O₂ → 2MgO.", "Worked example: count each atom, then add coefficients.", "Never change subscripts."] }, 2);
    expect(out.content.bullets).toEqual(["count each atom, then add coefficients.", "Never change subscripts."]);
  });
});

describe("audience prompts (Sprint 22)", () => {
  it("shows a 'Think about it' strip under the content when there is room", () => {
    const slide = buildSlide("bullets", { title: "Signs of a reaction", bullets: ["Colour change", "Gas bubbles"], prompt: "Look for clues: which of these did you see in the lab?" }, ids());
    const strip = slide.elements.find((e) => e.type === "text" && e.morphKey === "prompt");
    expect(strip).toBeTruthy();
    expect(strip!.y + strip!.height).toBeLessThanOrEqual(95);
    expect(slideToContent(slide).prompt).toBe("Look for clues: which of these did you see in the lab?");
  });

  it("keeps prompts only in teaching decks and never on the cover or closing", () => {
    const deck = Array.from({ length: 8 }, (_, i) => ({ layoutId: "bullets" as LayoutId, content: { title: `S${i}`, prompt: `Think about it: ${i}?` } as SlideContent, speakerNotes: "" }));
    const teaching = limitPrompts(deck, true);
    expect(teaching.map((p) => Boolean(p.content.prompt))).toEqual([false, true, true, true, true, true, true, false]);
    expect(limitPrompts(deck, false).every((p) => !p.content.prompt)).toBe(true);
  });

  it("shows strips on at most one content slide in three, never two in a row; the rest become questions in the notes", () => {
    const slides = Array.from({ length: 8 }, (_, i) => buildSlide("bullets", { title: `Slide ${i}`, bullets: ["One short point", "Another short point"], ...(i > 0 && i < 7 ? { prompt: `Think about it: question ${i}?` } : {}) }, sequentialIds(`s${i}`)));
    expect(capPromptStrips(slides)).toBe(2);
    const shown = slides.map((s, i) => (s.elements.some((e) => e.morphKey === "prompt") ? i : -1)).filter((i) => i >= 0);
    expect(shown).toEqual([1, 3]);
    expect(slides[2].elements.some((e) => e.morphKey === "prompt-rule")).toBe(false);
    expect(slides[2].speakerNotes).toContain("Ask the audience: Think about it: question 2?");
  });

  it("knows teaching decks", () => {
    expect(isTeachingDeck({ deckType: "educational" })).toBe(true);
    expect(isTeachingDeck({ deckType: "pitch" })).toBe(false);
    expect(isTeachingDeck(undefined)).toBe(false);
  });
});

describe("numbered sections (Sprint 22)", () => {
  it("numbers labels in order, shares a number for the same label, and skips cover, agenda and closing", () => {
    const p = (layoutId: LayoutId, title: string, eyebrow?: string) => ({ layoutId, content: { title, ...(eyebrow ? { eyebrow } : {}) } as SlideContent });
    const out = numberSections([
      p("cover-photo", "Chemical Reactions", "Class 10 Science"),
      p("agenda", "Agenda", "Overview"),
      p("cards", "Signs", "Observe"),
      p("example", "Equations", "Represent"),
      p("diagram", "Balancing", "Represent"),
      p("bullets", "No label"),
      p("cards", "Types", "Reaction types"),
      p("closing", "Thank you", "Questions?")
    ]);
    expect(out.map((s) => s.content.eyebrow)).toEqual(["Class 10 Science", "Overview", "01 · Observe", "02 · Represent", "02 · Represent", undefined, "03 · Reaction types", "Questions?"]);
  });
});

describe("user numbers stay in the deck (Sprint 22)", () => {
  it("adds back the outline point with a number the slide dropped", () => {
    const prompt = "Based only on these notes: Team Alpha finished 8 of 10 tasks this sprint, 2 delayed due to API issues; bug count fell from 31 to 12; demo planned for Friday.";
    const outline = { slides: [
      { title: "Cover", keyPoints: [] },
      { title: "Delivery", keyPoints: ["Team Alpha finished 8 of 10 planned tasks this sprint."] },
      { title: "Quality", keyPoints: ["The active bug count fell from 31 down to 12."] },
      { title: "End", keyPoints: [] }
    ] } as never;
    const deck = [
      { layoutId: "title" as LayoutId, content: { title: "Sprint review" } as SlideContent },
      { layoutId: "numbers" as LayoutId, content: { title: "Delivery", items: [{ value: "10", label: "Planned" }, { value: "2", label: "Delayed" }] } as SlideContent },
      { layoutId: "stat" as LayoutId, content: { title: "Fewer bugs", stat: "12" } as SlideContent },
      { layoutId: "closing" as LayoutId, content: { title: "Thank you" } as SlideContent }
    ];
    const { slides, restored } = restoreNumbers(deck, outline, prompt);
    expect(restored).toBe(2);
    expect(slides[1].content.items?.at(-1)).toEqual({ value: "8", text: "Team Alpha finished 8 of 10 planned tasks this sprint." });
    expect(slides[2].content.subtitle).toBe("The active bug count fell from 31 down to 12.");
  });
});

describe("summary coverage check (Sprint 22)", () => {
  it("finds the topics a summary lists", () => {
    expect(listedTopics("Reactions are classified into combination, decomposition, displacement, double displacement, and redox categories.")).toEqual(["combination", "decomposition", "displacement", "displacement", "categories"]);
    expect(listedTopics("Balance every equation.")).toEqual([]);
  });

  it("warns when the summary names topics no slide teaches", () => {
    const slide = (id: string, title: string, body: string) => buildSlide("bullets", { title, bullets: [body] }, sequentialIds(id));
    const doc = {
      schemaVersion: 1, id: "d", title: "Chemistry", origin: "ai", aspectRatio: "16:9", themeId: "aurora", createdAt: "", updatedAt: "",
      slides: [
        slide("a", "Chemical Reactions", "A lesson"),
        slide("b", "Displacement Reactions", "Iron displaces copper from copper sulphate."),
        slide("c", "Redox", "Oxidation and reduction happen together."),
        slide("d", "Chapter Summary", "Reactions are classified into combination, decomposition, displacement and redox.")
      ]
    } as unknown as PresentationDocument;
    const found = checkDeck(doc, getTheme("aurora")).filter((i) => i.kind === "uncovered_topic");
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('"combination", "decomposition"');
    expect(found[0].message).not.toContain("redox");
  });
});
