/** v4 Sprint 21 fix (owner's GreenBox test): slide-by-slide plans, Copilot content checks, "Fix with Copilot" in the Check tab. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readPromptRules, readSlidePlan } from "@/features/generation/prompt-rules";
import { orderBySlidePlan } from "@/lib/ai/prompt-plan";
import { checkContentKept } from "@/features/copilot/safety";
import { copilotInput, CopilotRequest } from "@/features/copilot/plan";
import { planCopilot } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { buildSlide } from "@/slide-engine/layouts";
import { newId } from "@/slide-engine/ids";
import { copilotFixFor } from "@/features/quality/copilot-fixes";
import type { Issue } from "@/features/quality/health-check";
import { HealthPanel } from "@/components/editor/HealthPanel";
import type { OutlineSlide } from "@/features/generation/schemas";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const GREENBOX = "Create exactly 6 slides for GreenBox, a fictional packaging startup. Slide 1 is title, slide 2 is problem, slide 3 solution, slide 4 is a revenue column chart ($000: Q1 120, Q2 180, Q3 240, Q4 320), slide 5 is business model, slide 6 is next steps. Use simple English and no thank-you slide. Do not invent financial data.";

describe("Slide-by-slide plans in the prompt", () => {
  it("reads what each numbered slide covers", () => {
    expect(readSlidePlan(GREENBOX)).toEqual([
      { position: 0, topic: "title" },
      { position: 1, topic: "problem" },
      { position: 2, topic: "solution" },
      { position: 3, topic: "revenue column chart" },
      { position: 4, topic: "business model" },
      { position: 5, topic: "next steps" }
    ]);
    // One "on slide 4" is not a plan.
    expect(readSlidePlan("Put a pie chart on slide 4 please")).toBeUndefined();
  });

  it("puts the chart on the slide named right before it, not the first slide in the sentence", () => {
    expect(readPromptRules(GREENBOX).charts?.[0]).toMatchObject({ type: "column", position: 3, values: [120, 180, 240, 320] });
  });

  it("moves planned slides to their numbers when the model swapped them (the owner's test deck)", () => {
    const s = (title: string, purpose = ""): OutlineSlide => ({ title, purpose, keyPoints: [] });
    const swapped = [s("GreenBox: Sustainable Packaging"), s("The Problem: Plastic Waste in Shipping"), s("Revenue Growth Over the Last Year", "Quarterly revenue"), s("Our Solution: Biodegradable Materials"), s("Business Model and Revenue Streams"), s("Next Steps for Expansion")];
    const { slides, moved } = orderBySlidePlan(swapped, readSlidePlan(GREENBOX)!);
    expect(slides.map((x) => x.title.split(/[: ]/)[0] === "Our" ? "Solution" : x.title.split(" ")[0])).toEqual(["GreenBox:", "The", "Solution", "Revenue", "Business", "Next"]);
    expect(moved).toBe(2);
    // Already in order: nothing moves.
    expect(orderBySlidePlan(slides, readSlidePlan(GREENBOX)!).moved).toBe(0);
  });
});

describe("Copilot: a rewrite must keep the slide's own content", () => {
  it("flags a rewrite that keeps few of the slide's key words", () => {
    const before = "Our Solution: Biodegradable Materials\nFully compostable shipping boxes made from agricultural byproducts\nMaintains structural strength and water resistance\nDecomposes naturally within weeks";
    expect(checkContentKept(before, "Rapid Revenue Growth Demonstrates Strong Market Fit\nQ1 Q2 Q3 Q4", "Rewrite this slide to be more persuasive").review).toBe(true);
    expect(checkContentKept(before, `${before}\nProven by pilot customers`, "Rewrite this slide to be more persuasive").review).toBe(false);
    // The user asked for a different slide: their call.
    expect(checkContentKept(before, "Revenue", "Replace this slide with the revenue chart").review).toBe(false);
  });

  it("the owner's case: slide 4 rewritten into a copy of slide 3's chart starts unticked", async () => {
    const doc = createDemoDeck();
    const chart = buildSlide("chart", { title: "Revenue Growth Over the Last Year", chart: { type: "column", categories: ["Q1", "Q2", "Q3", "Q4"], series: [{ label: "Revenue ($000)", values: [120, 180, 240, 320] }] } }, () => newId("el"));
    const solution = buildSlide("bullets", { title: "Our Solution: Biodegradable Materials", bullets: ["Fully compostable shipping boxes made directly from agricultural byproducts without harmful chemical additives.", "Maintains structural strength and water resistance fully comparable to standard corrugated cardboard.", "Decomposes naturally within weeks in standard composting conditions without leaving toxic residue behind."] }, () => newId("el"));
    doc.slides[2] = chart;
    doc.slides[3] = solution;
    const { body } = copilotInput(doc, "Rewrite this slide to be more persuasive for investors", { scope: "slide", slideIndex: 3, context: {} });
    const ai = () => ({ summary: "Rewrote slide 4.", changes: [{ action: "rewrite", slide: 4, why: "Chart layout.", newSlide: { layoutId: "chart", content: { title: "Rapid Revenue Growth Demonstrates Strong Market Fit", chart: { type: "column", categories: ["Q1", "Q2", "Q3", "Q4"], series: [{ label: "Revenue", values: [120, 180, 240, 320] }] } }, speakerNotes: "Revenue grew every quarter." } }] });
    const plan = await planCopilot(createMockProvider(ai), CopilotRequest.parse(body), 1000);
    expect(plan.changes[0].review).toBe(true);
    expect(plan.changes[0].warnings?.join(" ")).toMatch(/Most of this slide's own content is gone/);
    expect(plan.changes[0].warnings?.join(" ")).toMatch(/same chart as slide 3/);
  });
});

const issue = (over: Partial<Issue>): Issue => ({ id: "i1", kind: "notes_repeat", severity: "tip", slideId: "s2", slideIndex: 1, message: "Speaker notes mostly repeat the slide. Add what you'll say beyond it: an example, a reason, a story.", ...over });

describe("Check tab: Fix with Copilot", () => {
  it("turns wording tips and warnings into a request for that slide, keeping every point", () => {
    expect(copilotFixFor(issue({}))).toMatch(/speaker notes/i);
    expect(copilotFixFor(issue({ kind: "too_many_words", severity: "warning", message: "102 words on one slide" }))).toMatch(/Keep every point, fact and number/);
    expect(copilotFixFor(issue({ kind: "repeated_sentence", message: "Says nearly the same thing as slide 2. Cut one, or make this slide add something new." }))).toMatch(/^Says nearly the same thing as slide 2\. Rewrite this slide so it adds something new/);
    expect(copilotFixFor(issue({ kind: "unverified_fact", message: "\"Algorithmic Design\" wasn't found in your outline or prompt. Check it before presenting, and add a source if you have one." }))).toMatch(/^"Algorithmic Design" couldn't be checked.*Never invent a source/);
    // Only code or the user can fix these.
    expect(copilotFixFor(issue({ kind: "contrast" }))).toBeNull();
    expect(copilotFixFor(issue({ kind: "overlap" }))).toBeNull();
    expect(copilotFixFor(issue({ kind: "unsourced_claim", message: "This chart doesn't say where its numbers come from." }))).toBeNull();
  });

  it("shows the button on tips and warnings and hands over the slide and request", () => {
    const onCopilot = vi.fn();
    const onGo = vi.fn();
    render(<HealthPanel issues={[issue({ severity: "warning", kind: "too_many_words", message: "102 words on one slide" }), issue({ id: "i2", kind: "contrast", severity: "warning", message: "Hard to read" })]} activeSlideId="s1" onGo={onGo} onFix={() => {}} onCopilot={onCopilot} />);
    const buttons = screen.getAllByRole("button", { name: /Fix with Copilot/ });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onCopilot).toHaveBeenCalledWith(expect.objectContaining({ slideIndex: 1 }), expect.stringMatching(/under 90 words/));
    fireEvent.click(screen.getAllByTitle("Show it on slide 2")[0]);
    expect(onGo).toHaveBeenCalled();
  });
});
