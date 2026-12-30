import { describe, expect, it } from "vitest";
import type { ChartElement } from "@/slide-engine/schema";
import type { LayoutId, SlideContent } from "@/slide-engine/layouts";
import { honestNote } from "@/lib/ai/chart-notes";
import { separateDiagrams } from "@/lib/ai/visuals";
import { repairLayouts } from "@/lib/ai/repair";

const chart = (dataNote: string | undefined, values: number[]): ChartElement =>
  ({
    id: "c1", type: "chart", chartType: "column", title: "Spend", categoryKey: "label",
    series: [{ key: "s1", label: "Cost" }],
    data: values.map((v, i) => ({ label: `Item ${i + 1}`, s1: v })),
    ...(dataNote === undefined ? {} : { dataNote })
  }) as unknown as ChartElement;

const prompt = "Quarterly expenses: Salaries 4.2 crore, Rent 0.8 crore, Marketing 1.1 crore, Software 0.4 crore. Make a budget review presentation.";

describe("honest chart notes (Sprint 22)", () => {
  it("replaces an invented report name with 'your prompt' when the numbers came from the prompt", () => {
    expect(honestNote(chart("Source: Quarterly financial report", [4.2, 0.8, 1.1, 0.4]), { prompt })).toBe("Source: your prompt");
    expect(honestNote(chart("Source: Quarterly expense records", [4.2, 0.8]), { prompt })).toBe("Source: your prompt");
  });

  it("uses 'your files' when the numbers came from an attached file", () => {
    expect(honestNote(chart("Source: Annual Survey 2025", [12, 30]), { prompt: "Make a deck", files: "Sales rose 12% and churn fell to 30" })).toBe("Source: your files");
  });

  it("removes an invented source when the numbers are found nowhere", () => {
    expect(honestNote(chart("Source: Gartner 2026 study", [73, 18]), { prompt: "AI in schools" })).toBeUndefined();
  });

  it("keeps a source that really is in the research or the prompt", () => {
    expect(honestNote(chart("Source: World Bank", [3, 5]), { prompt: "Growth", research: "The World Bank reports growth of 3% and 5% [1]" })).toBe("Source: World Bank");
    expect(honestNote(chart("Source: britannica.com", [1969]), { prompt: "Internet history", sourceNames: ["britannica.com"] })).toBe("Source: britannica.com");
    expect(honestNote(chart("Source: company sales team", [10]), { prompt: "Data from our company sales team: 10 units" })).toBe("Source: company sales team");
  });

  it("leaves Decko's own honest notes and notes without a source alone", () => {
    expect(honestNote(chart("Source: your prompt", [1]), { prompt: "x" })).toBe("Source: your prompt");
    expect(honestNote(chart("From your PowerPoint", [1]), { prompt: "x" })).toBe("From your PowerPoint");
    expect(honestNote(chart("Example data: replace with yours", [1]), { prompt: "x" })).toBe("Example data: replace with yours");
    expect(honestNote(chart("Values in crore", [1]), { prompt: "x" })).toBe("Values in crore");
    expect(honestNote(chart(undefined, [1]), { prompt: "x" })).toBeUndefined();
  });
});

type P = { layoutId: LayoutId; content: SlideContent };
const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Step ${i + 1}`, detail: `What happens in step ${i + 1}` }));
const diagram = (title: string, n = 4): P => ({ layoutId: "diagram", content: { title, diagram: { type: "process", items: steps(n) } } as SlideContent });
const text = (layoutId: LayoutId, title: string): P => ({ layoutId, content: { title, items: [{ label: "One", text: "First point" }, { label: "Two", text: "Second point" }, { label: "Three", text: "Third point" }] } });

describe("never two diagrams in a row (Sprint 22)", () => {
  it("puts the second diagram back to the layout the AI wrote", () => {
    const written = [text("title", "Cover"), text("cards", "A"), diagram("B"), text("columns", "C"), text("closing", "End")];
    const designed = [written[0], written[1], diagram("B"), diagram("C"), written[4]];
    const out = separateDiagrams(designed, [written[0], written[1], written[2], written[3], written[4]]);
    expect(out.map((p) => p.layoutId)).toEqual(["title", "cards", "diagram", "columns", "closing"]);
  });

  it("turns the second of two AI-written diagrams into a numbered list with every step kept", () => {
    const deck = [text("title", "Cover"), text("cards", "A"), diagram("B"), diagram("C", 5), text("closing", "End")];
    const out = separateDiagrams(deck, deck);
    expect(out[3].layoutId).toBe("agenda");
    expect(out[3].content.diagram).toBeUndefined();
    expect(out[3].content.items).toEqual(steps(5).map((s) => ({ label: s.label, text: s.detail })));
  });

  it("leaves diagrams that aren't next to each other alone", () => {
    const deck = [text("title", "Cover"), diagram("A"), text("cards", "B"), diagram("C"), text("closing", "End")];
    expect(separateDiagrams(deck, deck)).toEqual(deck);
  });
});

describe("fit repair doesn't leave the same layout twice in a row (Sprint 22)", () => {
  it("moves one of two neighbouring card slides to another layout that fits", () => {
    const slides = [text("title", "Cover"), text("cards", "First"), text("cards", "Second"), text("bullets", "Third"), text("closing", "End")].map((p) => ({ ...p, speakerNotes: "" }));
    const out = repairLayouts(slides).slides.map((p) => p.layoutId);
    for (let i = 2; i < out.length - 1; i++) expect(out[i]).not.toBe(out[i - 1]);
    expect(out.filter((l) => l === "cards").length).toBe(1);
  });
});
