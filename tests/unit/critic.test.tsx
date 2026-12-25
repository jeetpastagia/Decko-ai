import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { AICritique, cleanCritique, Critique, critiqueInput, CritiqueRequest, MAX_FINDINGS, scoreFrom } from "@/features/critic/review";
import { critiqueDeck } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { criticSystemPrompt } from "@/lib/ai/prompts";
import { scoreBand } from "@/components/editor/CriticPanel";
import { Editor } from "@/components/editor/Editor";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const body = () => critiqueInput(createDemoDeck(), {}, "Win a seed round");
const ai = (findings: unknown[], extra: Record<string, unknown> = {}) => AICritique.parse({ summary: "Ok.", findings, ...extra });

describe("Critic: request", () => {
  it("describes the deck like the Copilot (refs, no ids), with the goal and source counts", () => {
    const doc = createDemoDeck();
    doc.slides[1].sources = [{ title: "Report" }] as typeof doc.slides[1]["sources"];
    const req = critiqueInput(doc, {}, "  Win a seed round ");
    expect(CritiqueRequest.safeParse(req).success).toBe(true);
    expect(req.goal).toBe("Win a seed round");
    expect(req.slides).toHaveLength(doc.slides.length);
    expect(req.slides[1].sources).toBe(1);
    expect(req.slides[0].sources).toBe(0);
    expect(JSON.stringify(req)).not.toContain(doc.slides[0].id);
  });

  it("asks for each kind of problem and fixable Copilot instructions", () => {
    for (const word of ["story", "claim", "missing", "dense", "clarity", "fix", "Never invent"]) expect(criticSystemPrompt).toContain(word);
  });
});

describe("Critic: cleaning the AI's review", () => {
  it("drops slides that don't exist and repeats, maps loose categories and severities, sorts worst first", () => {
    const req = body();
    const n = req.slides.length;
    const out = cleanCritique(req, ai([
      { slide: 2, category: "Text density", severity: "minor", problem: "Too many words", suggestion: "Cut it." },
      { slide: 2, category: "dense", severity: "low", problem: "too many words", suggestion: "Again." },
      { slide: n + 3, category: "story", problem: "Nowhere", suggestion: "x" },
      { slide: -1, category: "story", problem: "Negative", suggestion: "x" },
      { slide: 0, category: "Narrative flow", severity: "critical", problem: "No ending", suggestion: "Add a call to action.", fix: "Add a closing slide" },
      { slide: 3, category: "evidence", problem: "40% with no source", suggestion: "Cite it.", fix: "x" },
      { slide: 1, category: "weird", problem: "  ", suggestion: "Empty problem" }
    ], { score: 140 }));
    expect(Critique.safeParse(out).success).toBe(true);
    expect(out.score).toBe(100);
    expect(out.findings.map((f) => [f.slide, f.category, f.severity])).toEqual([[0, "story", "high"], [3, "claim", "medium"], [2, "dense", "low"]]);
    expect(out.findings[0].fix).toBe("Add a closing slide");
    expect(out.findings[1].fix).toBeUndefined(); // too short to be an instruction
  });

  it("caps the list, clips long text and scores from the findings when the AI gives no score", () => {
    const req = body();
    const many = Array.from({ length: 30 }, (_, i) => ({ slide: 1, category: "clarity", severity: i < 2 ? "high" : "low", problem: `Problem ${i} ${"x".repeat(400)}`, suggestion: "Fix" }));
    const out = cleanCritique(req, ai(many, { strengths: ["a", "b", "c", "d"], summary: "" }));
    expect(out.findings).toHaveLength(MAX_FINDINGS);
    expect(out.findings[0].problem.length).toBeLessThanOrEqual(300);
    expect(out.strengths).toHaveLength(3);
    expect(out.score).toBe(scoreFrom(out.findings));
    expect(out.summary).toMatch(/20 things/);
    expect(scoreFrom([])).toBe(100);
    expect(scoreFrom(Array(20).fill({ severity: "high" }))).toBe(20);
  });

  it("runs the server pipeline with the mock AI", async () => {
    const out = await critiqueDeck(createMockProvider(), CritiqueRequest.parse(body()), 1000);
    expect(out.score).toBe(68);
    expect(out.findings.some((f) => f.category === "dense" && f.fix)).toBe(true);
    expect(out.findings.some((f) => f.slide === 0 && f.category === "story")).toBe(true);
  });

  it("names score bands", () => {
    expect(scoreBand(95)).toBe("Ready to present");
    expect(scoreBand(75)).toMatch(/Good/);
    expect(scoreBand(55)).toBe("Needs work");
    expect(scoreBand(10)).toBe("Major problems");
  });
});

describe("Critic panel", () => {
  function serveCritic() {
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const req = JSON.parse(String(init?.body));
      if (String(url).includes("critique")) return new Response(JSON.stringify({ critique: await critiqueDeck(createMockProvider(), CritiqueRequest.parse(req), 1000) }), { status: 200 });
      return new Response("{}", { status: 404 });
    });
  }

  it("reviews the deck, filters findings, jumps to a slide and opens a fix in the Copilot", async () => {
    const fetchSpy = serveCritic();
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("tab", { name: /Check/ }));
    fireEvent.change(screen.getByLabelText("What is this deck for? (optional)"), { target: { value: "Win a seed round" } });
    fireEvent.click(screen.getByRole("button", { name: "Review my deck" }));

    const list = await screen.findByRole("list", { name: "Suggestions" });
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).goal).toBe("Win a seed round");
    expect(screen.getByLabelText("Score 68 out of 100")).toBeInTheDocument();
    expect(screen.getByText("Needs work")).toBeInTheDocument();
    expect(screen.getByText("Clear topic from the first slide")).toBeInTheDocument();
    const all = within(list).getAllByRole("listitem").length;
    fireEvent.click(screen.getByRole("button", { name: /^Too dense/ }));
    expect(within(screen.getByRole("list", { name: "Suggestions" })).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `All ${all}` }));

    // The review survives switching tabs.
    fireEvent.click(screen.getByRole("tab", { name: /Design/ }));
    fireEvent.click(screen.getByRole("tab", { name: /Check/ }));
    const dense = within(screen.getByRole("list", { name: "Suggestions" })).getAllByRole("listitem").find((li) => li.textContent?.includes("TOO DENSE"))!;
    fireEvent.click(within(dense).getByRole("button", { name: "Fix with Copilot" }));
    expect(screen.getByLabelText("What should change?")).toHaveValue("Cut this slide to 4 short bullets and move the details into the speaker notes");
    expect(screen.getByRole("radio", { name: /^Slide \d+$/ })).toHaveAttribute("aria-checked", "true");

    // A whole-deck fix opens the Copilot for the whole deck.
    fireEvent.click(screen.getByRole("tab", { name: /Check/ }));
    const story = within(screen.getByRole("list", { name: "Suggestions" })).getAllByRole("listitem").find((li) => li.textContent?.includes("WHOLE DECK"))!;
    expect(within(story).queryByRole("button", { name: /Go to slide/ })).not.toBeInTheDocument();
    fireEvent.click(within(story).getByRole("button", { name: "Fix with Copilot" }));
    expect(screen.getByRole("radio", { name: "Whole deck" })).toHaveAttribute("aria-checked", "true");
  });

  it("says when the deck changed since the review, and shows errors", async () => {
    serveCritic();
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("tab", { name: /Check/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review my deck" }));
    await screen.findByRole("list", { name: "Suggestions" });
    expect(screen.queryByText(/edited the deck since/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review again" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Speaker notes/i), { target: { value: "New notes" } });
    expect(await screen.findByText(/edited the deck since/)).toBeInTheDocument();

    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Please sign in to use AI features." } }), { status: 401 }));
    fireEvent.click(screen.getByRole("button", { name: "Review again" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Please sign in to use AI features."));
  });
});
