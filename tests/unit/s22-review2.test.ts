import { describe, expect, it } from "vitest";
import { atomsOf, balanceEquations, formatChemicalWords, isBalanced } from "@/slide-engine/formula";
import { dropGluedFragment, fillThin, pairLabels, underHeadings } from "@/lib/ai/fit-content";
import { capPromptStrips, withChemistry } from "@/lib/ai/teaching";
import { buildSlide } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { ensureVisual } from "@/lib/ai/visuals";
import { directSlide } from "@/features/motion/director";
import { slideToContent } from "@/slide-engine/layouts";
import { mergeRepeatedTopics } from "@/lib/ai/prompt-plan";
import type { LayoutId, SlideContent } from "@/slide-engine/layouts";

describe("second blind review (Sprint 22)", () => {
  it("counts atoms and checks whether equations balance", () => {
    expect(Object.fromEntries(atomsOf("Ca(OH)₂")!)).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(isBalanced("2H₂ + O₂ → 2H₂O")).toBe(true);
    expect(isBalanced("H₂ + O₂ → H₂O")).toBe(false);
    expect(isBalanced("CaO + H₂O → Ca(OH)₂ + Heat")).toBe(true);
    expect(isBalanced("2FeSO₄ → Fe₂O₃ + SO₂ + SO₃")).toBe(true);
    expect(isBalanced("Magnesium + Oxygen → Magnesium Oxide")).toBeUndefined();
  });

  it("balances a wrong equation with the smallest coefficients and leaves the rest alone", () => {
    expect(balanceEquations("Example: Fe + O₂ → Fe₂O₃ in rust.")).toEqual({ text: "Example: 4Fe + 3O₂ → 2Fe₂O₃ in rust.", fixed: 1 });
    expect(balanceEquations("Example: 2Cu + O₂ → 2CuO.").fixed).toBe(0);
    expect(balanceEquations("Magnesium + Oxygen → Magnesium Oxide").fixed).toBe(0);
    expect(balanceEquations("Revenue -> profit").fixed).toBe(0);
  });

  it("keeps unbalanced equations on slides that teach balancing", () => {
    const skeletal = withChemistry({ layoutId: "example" as LayoutId, content: { title: "Writing Skeletal Equations", formula: "Mg + O2 -> MgO" } as SlideContent });
    expect(skeletal.content.formula).toBe("Mg + O₂ → MgO");
    const other = withChemistry({ layoutId: "bullets" as LayoutId, content: { title: "Rusting", bullets: ["Iron rusts: Fe + O2 -> Fe2O3."] } as SlideContent });
    expect(other.content.bullets).toEqual(["Iron rusts: 4Fe + 3O₂ → 2Fe₂O₃."]);
    expect(other.balanced).toBe(1);
  });

  it("writes gases alone with subscripts in teaching decks", () => {
    expect(formatChemicalWords("Use symbols like H2 for hydrogen and O2 for oxygen.")).toBe("Use symbols like H₂ for hydrogen and O₂ for oxygen.");
  });

  it("removes a word fragment glued after a full stop, never a web address", () => {
    expect(dropGluedFragment("Look at the oxygen atoms.ing.")).toBe("Look at the oxygen atoms.");
    expect(dropGluedFragment("Visit decko.com. Or e.g. this.")).toBe("Visit decko.com. Or e.g. this.");
    expect(dropGluedFragment("heat, light (photolytic), or electricity ( electrolytic ).")).toBe("heat, light (photolytic), or electricity (electrolytic).");
  });

  it("puts outline points under the heading-only cards they belong to", () => {
    const heads = ["Change in State", "Color Change", "Evolution of Gas", "Temperature Change"].map((label) => ({ label }));
    const { items, rest } = underHeadings(heads, ["Look for a change in state, such as a solid forming from liquids.", "Observe color changes that indicate a new substance has formed.", "Something unrelated entirely."]);
    expect(items[0].text).toContain("solid forming");
    expect(items[1].text).toContain("color changes");
    expect(rest).toEqual(["Something unrelated entirely."]);
    const filled = fillThin({ layoutId: "cards", content: { title: "Identifying a reaction", items: heads } }, ["Look for a change in state, such as a solid forming.", "Observe color changes that show a new substance."]);
    expect(filled.layoutId).toBe("agenda");
    expect(filled.content.items).toHaveLength(4);
  });

  it("never cuts a two-column side when drawing a comparison", () => {
    const side = ["An iron nail dipped in copper sulfate solution displaces copper metal because iron is more reactive.", "The blue copper sulfate solution gradually fades to a light green as ferrous sulfate forms.", "Expressed as the equation Fe + CuSO₄ → FeSO₄ + Cu."];
    const mk = (i: number, layoutId: LayoutId, content: Partial<SlideContent> = {}) => ({ layoutId, content: { title: `Slide ${i}`, bullets: ["A point here.", "Another point."], ...content } as SlideContent });
    const deck = [mk(0, "title"), mk(1, "bullets"), mk(2, "bullets"), mk(3, "bullets"), mk(4, "two-column", { bullets: undefined, leftHeading: "Iron and Copper Sulfate", rightHeading: "Reactivity Rules", leftBullets: side, rightBullets: ["A more reactive metal displaces a less reactive one.", "Unreactive metals like gold and silver do not displace."] }), mk(5, "bullets"), mk(6, "bullets"), mk(7, "closing")];
    const out = ensureVisual(deck);
    const d = out[4].content.diagram;
    expect(d?.type).toBe("comparison");
    expect(d?.items[0].detail).toContain("Fe + CuSO₄ → FeSO₄ + Cu.");
    expect(d?.items[1].detail).toContain("gold and silver do not displace.");
  });

  it("merges two outline slides on the same topic when their points fit one slide", () => {
    const s = (title: string, keyPoints: string[]) => ({ title, purpose: "", keyPoints });
    const out = mergeRepeatedTopics([s("Intro", ["a"]), s("Oxidation and Reduction", ["Gain of oxygen.", "Loss of oxygen."]), s("Oxidation and Reduction (Redox)", ["Loss of electrons.", "Gain of oxygen."]), s("Summary", ["b"])], 3);
    expect(out.merged).toBe(1);
    expect(out.slides.map((x) => x.title)).toEqual(["Intro", "Oxidation and Reduction", "Summary"]);
    expect(out.slides[1].keyPoints).toEqual(["Gain of oxygen.", "Loss of oxygen.", "Loss of electrons."]);
    expect(mergeRepeatedTopics([s("A", []), s("Oxidation", ["1", "2", "3", "4"]), s("Oxidation", ["5", "6", "7"])], 1).merged).toBe(0);
    expect(mergeRepeatedTopics([s("Oxidation", ["1"]), s("Oxidation and Reduction", ["2"])], 1).merged).toBe(0);
  });

  it("joins a Title Case heading written as its own point to the point after it", () => {
    const pts = ["Metal Corrosion: Corrosion attacks metals.", "Food Rancidity: Fats and oils oxidise.", "Preservation Methods", "Antioxidants and airtight containers slow oxidation."];
    expect(pairLabels(pts)).toEqual(["Metal Corrosion: Corrosion attacks metals.", "Food Rancidity: Fats and oils oxidise.", "Preservation Methods: Antioxidants and airtight containers slow oxidation."]);
    const plain = ["First point is a full sentence.", "short note", "Another full sentence here."];
    expect(pairLabels(plain)).toBe(plain);
  });

  it("gives text boxes their room back when a prompt strip moves to the notes", () => {
    const ids = sequentialIds("t");
    const mk = (title: string) => buildSlide("example", { title, formula: "Mg + O2 -> MgO\n2Mg + O2 -> 2MgO", bullets: ["Count the atoms of each element on both sides.", "Use coefficients, never change subscripts."], prompt: "Try it: count the atoms on both sides." } as SlideContent, ids);
    const slides = [mk("a"), mk("b"), mk("c"), mk("d")];
    expect(slides.every((x) => x.elements.some((e) => e.morphKey === "prompt"))).toBe(true);
    const before = slides[2].elements.filter((e) => e.type === "text" && e.role === "body").map((e) => e.height);
    capPromptStrips(slides);
    const stripGone = !slides[2].elements.some((e) => e.morphKey === "prompt");
    expect(stripGone).toBe(true);
    const after = slides[2].elements.filter((e) => e.type === "text" && e.role === "body").map((e) => e.height);
    expect(Math.max(...after)).toBeGreaterThan(Math.max(...before));
  });

  it("sizes the formula box so every equation line fits", () => {
    for (const formula of ["Mg + O2 -> MgO", "Mg + O2 -> MgO\n2Mg + O2 -> 2MgO", "A\nB\nC\nD", "2H2 + O2 -> 2H2O\nCH4 + 2O2 -> CO2 + 2H2O\nN2 + 3H2 -> 2NH3"]) {
      const slide = buildSlide("example", { title: "T", formula, bullets: ["One point."] } as SlideContent, sequentialIds("f"));
      const box = slide.elements.find((e) => e.morphKey === "formula");
      if (!box || box.type !== "text") throw new Error("no formula box");
      const lines = box.content.split("\n").length;
      expect(lines * box.style.fontSize * 1.35 / 5.625).toBeLessThanOrEqual(box.height);
    }
  });

  it("keeps the formula and prompt tags through motion planning, so the slide reads back whole", () => {
    const slide = buildSlide("example", { title: "T", formula: "2H2 + O2 -> 2H2O", bullets: ["Count atoms."], prompt: "Try it: balance N2 + H2 -> NH3." } as SlideContent, sequentialIds("m"));
    for (const style of ["off", "subtle", "cinematic"] as const) {
      const back = slideToContent(directSlide(slide, style));
      expect(back.formula).toBe("2H₂ + O₂ → 2H₂O");
      expect(back.prompt).toContain("Try it");
    }
  });
});
