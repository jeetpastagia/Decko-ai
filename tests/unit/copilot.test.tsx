/** v3 Sprint 15 (part 1): AI Copilot — describe, clean, build, preview, apply as one undo step. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import type { PresentationDocument, TextElement } from "@/slide-engine/schema";
import { AICopilotPlan, cleanCopilotPlan, copilotInput, CopilotRequest, reflowFontSize, resolveCopilot, type CopilotPlan } from "@/features/copilot/plan";
import { applyOperation } from "@/features/editing/operations";
import { historyReducer, initHistory } from "@/features/editing/history";
import { planCopilot } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { Editor } from "@/components/editor/Editor";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const texts = (doc: PresentationDocument, i: number) => doc.slides[i].elements.filter((e): e is TextElement => e.type === "text");
const input = (doc: PresentationDocument, instruction: string, scope: "deck" | "slide" | "selection" = "deck", slideIndex = 0, selectedId: string | null = null) =>
  copilotInput(doc, instruction, { scope, slideIndex, selectedId, context: {} });
const aiPlan = (changes: unknown[], extra: Record<string, unknown> = {}) => AICopilotPlan.parse({ summary: "Done.", changes, ...extra });

/** The server pipeline with the mock AI (what /api/generations/copilot does). */
async function serverPlan(body: unknown, respond?: Parameters<typeof createMockProvider>[0]) {
  return planCopilot(createMockProvider(respond), CopilotRequest.parse(body), 1000);
}

describe("Copilot: describing the deck", () => {
  it("gives text boxes refs, describes visuals, and maps the selection", () => {
    const doc = createDemoDeck();
    const title = texts(doc, 0).find((t) => t.role === "title")!;
    const { body, refs } = input(doc, "Shorter please", "selection", 0, title.id);
    const ref = [...refs[0].ids].find(([, id]) => id === title.id)![0];
    expect(CopilotRequest.safeParse(body).success).toBe(true);
    expect(body.slides).toHaveLength(doc.slides.length);
    expect(body.slides[0].texts.find((t) => t.ref === ref)).toMatchObject({ role: "title", text: title.content });
    expect(body.scope).toBe("selection");
    expect(body.selection).toBe(ref);
    // No ids or positions go to the AI.
    expect(JSON.stringify(body)).not.toContain(title.id);
  });

  it("falls back to the slide when the selection isn't text", () => {
    const doc = createDemoDeck();
    const { body } = input(doc, "Better", "selection", 0, "nothing-selected");
    expect(body.scope).toBe("slide");
    expect(body.selection).toBeUndefined();
  });
});

describe("Copilot: cleaning the AI's plan", () => {
  const doc = createDemoDeck();

  it("drops unknown slides and refs, unchanged text, and a second change to one slide", () => {
    const { body } = input(doc, "x");
    const plan = cleanCopilotPlan(body, aiPlan([
      { action: "edit", slide: 2, texts: [{ ref: "t1", text: "New title" }, { ref: "t99", text: "nope" }, { ref: "t2", text: body.slides[1].texts[1]?.text ?? "" }] },
      { action: "edit", slide: 2, texts: [{ ref: "t1", text: "Again" }] },
      { action: "edit", slide: 42, texts: [{ ref: "t1", text: "No such slide" }] },
      { action: "rewrite", slide: 3 }
    ]));
    expect(plan.changes).toEqual([{ action: "edit", slide: 2, why: "", texts: [{ ref: "t1", text: "New title" }] }]);
  });

  it("'this slide' never touches other slides; 'selected text' only edits that box", () => {
    const slideScope = input(doc, "x", "slide", 1).body;
    const plan = cleanCopilotPlan(slideScope, aiPlan([
      { action: "edit", slide: 1, texts: [{ ref: "t1", text: "Other slide" }] },
      { action: "edit", slide: 2, texts: [{ ref: "t1", text: "This slide" }] },
      { action: "delete", slide: 2 },
      { action: "add", slide: 5, newSlide: { layoutId: "bullets", content: { title: "Far away" } } },
      { action: "add", slide: 2, newSlide: { layoutId: "bullets", content: { title: "Right after" } } }
    ], { world: "space", language: "Hindi" }));
    expect(plan.changes.map((c) => [c.action, c.slide])).toEqual([["edit", 2], ["add", 2]]);
    expect(plan.world).toBeUndefined();
    expect(plan.language).toBeUndefined();

    const title = texts(doc, 1)[0];
    const sel = input(doc, "x", "selection", 1, title.id).body;
    const only = cleanCopilotPlan(sel, aiPlan([
      { action: "edit", slide: 2, texts: [{ ref: "t1", text: "Selected" }, { ref: "t2", text: "Not selected" }], notes: "No notes either" },
      { action: "rewrite", slide: 2, newSlide: { layoutId: "bullets", content: { title: "No" } } }
    ]));
    expect(only.changes).toEqual([{ action: "edit", slide: 2, why: "", texts: [{ ref: "t1", text: "Selected" }] }]);
  });

  it("always leaves at least one slide and caps added slides", () => {
    const { body } = input(doc, "x");
    const deleteAll = cleanCopilotPlan(body, aiPlan(doc.slides.map((_, i) => ({ action: "delete", slide: i + 1 }))));
    expect(deleteAll.changes).toHaveLength(doc.slides.length - 1);
    const manyAdds = cleanCopilotPlan(body, aiPlan(Array.from({ length: 20 }, () => ({ action: "add", slide: 1, newSlide: { layoutId: "bullets", content: { title: "More" } } }))));
    expect(manyAdds.changes).toHaveLength(8);
    expect(cleanCopilotPlan(body, aiPlan([], { world: "keep" })).world).toBeUndefined();
  });
});

describe("Copilot: building and applying", () => {
  it("builds new, rewritten and 3D slides on the server, never with invented numbers", async () => {
    const doc = createDemoDeck();
    const { body } = input(doc, "Improve it");
    const plan = await serverPlan(body, () => ({
      summary: "Three changes.",
      changes: [
        { action: "rewrite", slide: 2, why: "As a chart.", newSlide: { layoutId: "chart", content: { title: "Made-up growth", chart: { type: "column", categories: ["A", "B"], series: [{ label: "S", values: [913, 977] }] } } } },
        { action: "model", slide: 3, why: "A globe.", model: "globe" },
        { action: "add", slide: 7, why: "Next.", newSlide: { layoutId: "bullets", content: { title: "Next steps", bullets: ["One", "Two"] }, speakerNotes: "Say this." } }
      ]
    }));
    expect(plan.changes.map((c) => c.action)).toEqual(["rewrite", "model", "add"]);
    // 913 and 977 aren't in the deck, so no chart.
    expect(plan.changes[0].newSlide!.layoutId).toBe("bullets");
    const model = plan.changes[1].newSlide!;
    expect(model.elements.some((e) => e.type === "model" && e.source.kind === "library" && e.source.model === "globe")).toBe(true);
    expect(model.elements.some((e) => e.type === "image")).toBe(false);
    expect(plan.changes[2].newSlide!.speakerNotes).toBe("Say this.");
  });

  it("edits text in place (same boxes, smaller font when longer), adds in order, deletes last: one undo step", async () => {
    const doc = createDemoDeck();
    const { body, refs } = input(doc, "Improve it");
    const before = texts(doc, 1);
    const longer = `${before[0].content} `.repeat(3).trim();
    const plan: CopilotPlan = await serverPlan(body, () => ({
      summary: "Several changes.",
      changes: [
        { action: "delete", slide: 3 },
        { action: "edit", slide: 2, texts: [{ ref: "t1", text: longer }], notes: "New notes." },
        { action: "add", slide: 2, newSlide: { layoutId: "bullets", content: { title: "First new", bullets: ["a", "b"] } } },
        { action: "add", slide: 2, newSlide: { layoutId: "bullets", content: { title: "Second new", bullets: ["a", "b"] } } }
      ]
    }));
    const all = new Set(plan.changes.map((_, i) => i));
    const preview = resolveCopilot(doc, refs, plan, all);
    expect(preview.applied).toHaveLength(4);

    const next = applyOperation(doc, { type: "batch", ops: preview.ops });
    const edited = next.slides[1].elements.find((e) => e.id === before[0].id) as TextElement;
    expect(edited.content).toBe(longer);
    expect(edited.x).toBe(before[0].x);
    expect(edited.style.fontSize).toBeLessThan(before[0].style.fontSize);
    expect(next.slides[1].speakerNotes).toBe("New notes.");
    expect(next.slides.map((s) => texts({ ...next, slides: [s] }, 0)[0]?.content).slice(2, 4)).toEqual(["First new", "Second new"]);
    expect(next.slides).toHaveLength(doc.slides.length + 1);
    expect(next.slides.some((s) => s.id === doc.slides[2].id)).toBe(false);

    // One undo brings everything back.
    let state = historyReducer(initHistory(doc), { type: "apply", op: { type: "batch", ops: preview.ops } });
    state = historyReducer(state, { type: "undo" });
    expect(state.doc).toBe(doc);

    // Only what's ticked is applied.
    const one = resolveCopilot(doc, refs, plan, new Set([0]));
    expect(one.applied).toEqual([0]);
  });

  it("skips a change whose slide was deleted meanwhile, and sets the language after a translation", () => {
    const doc = createDemoDeck();
    const { refs } = input(doc, "x");
    const plan: CopilotPlan = { summary: "Translated.", language: "Hindi", changes: [
      { action: "edit", slide: 2, why: "", texts: [{ ref: "t1", text: "नमस्ते" }] },
      { action: "edit", slide: 3, why: "", texts: [{ ref: "t1", text: "दुनिया" }] }
    ] };
    const changed = applyOperation(doc, { type: "delete_slide", slideId: doc.slides[2].id });
    const preview = resolveCopilot(changed, refs, plan, new Set([0, 1]));
    expect(preview.applied).toEqual([0]);
    expect(preview.doc.locale).toBe("Hindi");
    expect(texts(preview.doc, 1)[0].content).toBe("नमस्ते");
  });

  it("shrinks fonts only when text grows by more than 10%, never below 70%", () => {
    expect(reflowFontSize(40, "Hello world", "Hello world!")).toBe(40);
    expect(reflowFontSize(40, "abcd", "abcdabcdabcdabcdabcd")).toBe(28);
    expect(reflowFontSize(40, "abcdefghij", "abcdefghijklmnopq")).toBeLessThan(40);
  });
});

describe("Copilot: 3D scene keeps the slide's words", () => {
  it("keeps the subtitle and label when the AI sends only a title", async () => {
    const doc = createDemoDeck();
    const { body } = input(doc, "Turn this slide into a 3D scene", "slide", 0);
    const plan = await serverPlan(body, () => ({ summary: "3D.", changes: [{ action: "model", slide: 1, model: "globe", newSlide: { layoutId: "photo", content: { title: "Just a title" } } }] }));
    const slide = plan.changes[0].newSlide!;
    const words = slide.elements.filter((e): e is TextElement => e.type === "text").map((e) => e.content).join("\n");
    const subtitle = body.slides[0].texts.find((t) => t.role === "subtitle")?.text;
    expect(subtitle).toBeTruthy();
    expect(words).toContain("Just a title");
    expect(words).toContain(subtitle!.split("\n")[0].slice(0, 40));
  });
});

describe("Copilot panel", () => {
  function serveCopilot() {
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const plan = await serverPlan(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ plan }), { status: 200 });
    });
  }

  it("previews changes, applies only the ticked ones, and undoes them in one step", async () => {
    serveCopilot();
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "AI assist" }));
    fireEvent.click(screen.getByRole("button", { name: "Suggest the next slides" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask Copilot" }));

    const region = await screen.findByRole("region", { name: "Suggested changes" });
    const boxes = within(region).getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    expect(within(region).getAllByText("New slide after slide 1")).toHaveLength(2);
    fireEvent.click(boxes[1]);
    fireEvent.click(within(region).getByRole("button", { name: "Apply 1 change" }));

    const rail = screen.getByRole("navigation", { name: "Slides" });
    expect(within(rail).getAllByRole("button", { name: /^Slide \d+$/ })).toHaveLength(8);
    expect(screen.getByText("Applied 1 change.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(within(rail).getAllByRole("button", { name: /^Slide \d+$/ })).toHaveLength(7);
  });

  it("Refine with AI edits only the selected text, and Reject changes nothing", async () => {
    const fetchSpy = serveCopilot();
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.focus(screen.getByRole("button", { name: /Select title: The Future of Better Ideas/ }));
    fireEvent.click(screen.getByRole("button", { name: "Refine with AI" }));
    expect(screen.getByRole("radio", { name: "Selected text" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("button", { name: "Ask Copilot" }));
    const region = await screen.findByRole("region", { name: "Suggested changes" });
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).scope).toBe("selection");
    expect(within(region).getByText("Slide 1: text")).toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "Reject" }));
    expect(screen.queryByRole("region", { name: "Suggested changes" })).toBeNull();
    expect(screen.getAllByText("The Future of Better Ideas").length).toBeGreaterThan(0);
  });

  it("shows the server's message when the AI can't be used", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Please sign in to use AI features." } }), { status: 401 }));
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "AI assist" }));
    fireEvent.change(screen.getByLabelText("What should change?"), { target: { value: "Translate the whole deck into Hindi" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask Copilot" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Please sign in to use AI features."));
  });

  it("opens a large before → after preview over the canvas, synced with the panel", async () => {
    serveCopilot();
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "AI assist" }));
    fireEvent.change(screen.getByLabelText("What should change?"), { target: { value: "Translate the whole deck into Hindi" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask Copilot" }));

    const big = await screen.findByRole("dialog", { name: "Large preview of the suggested changes" });
    expect(within(big).getByText(/CHANGE 1 OF/)).toBeInTheDocument();
    expect(within(big).getByRole("group", { name: "Before" })).toBeInTheDocument();
    expect(within(big).getByRole("group", { name: "After" })).toHaveTextContent(/हिंदी/);
    fireEvent.keyDown(big, { key: "ArrowRight" });
    expect(within(big).getByText(/CHANGE 2 OF/)).toBeInTheDocument();

    // Untick here → unticked in the panel too.
    const region = screen.getByRole("region", { name: "Suggested changes" });
    fireEvent.click(within(big).getByLabelText("Include this change"));
    expect(within(region).getAllByRole("checkbox")[1]).not.toBeChecked();
    const total = within(region).getAllByRole("checkbox").length;

    fireEvent.keyDown(big, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /Large preview/ })).not.toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "Show change 3 large" }));
    const again = screen.getByRole("dialog", { name: /Large preview/ });
    expect(within(again).getByText(/CHANGE 3 OF/)).toBeInTheDocument();
    fireEvent.click(within(again).getByRole("button", { name: `Apply ${total - 1} changes` }));
    expect(screen.queryByRole("dialog", { name: /Large preview/ })).not.toBeInTheDocument();
    expect(screen.getByText(`Applied ${total - 1} changes.`)).toBeInTheDocument();
  });
});
