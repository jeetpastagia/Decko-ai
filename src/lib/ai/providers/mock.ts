import type { DeckoAIProvider, ResearchRequest, StructuredRequest } from "../types";
import type { GroundedAnswer } from "@/features/research/sources";

/**
 * Deterministic fake provider for tests and offline development
 * (AI_PROVIDER=mock). Its output is clearly marked as sample content.
 */
export function createMockProvider(
  respond: (input: StructuredRequest) => unknown = defaultResponder
): DeckoAIProvider {
  return {
    id: "mock",
    getCapabilities: () => ({ structuredOutput: true, vision: false, toolCalling: false }),
    async generateStructured(input) {
      return { data: respond(input), provider: "mock", model: "mock-1" };
    },
    async research(input) {
      return mockResearch(input);
    }
  };
}

function defaultResponder(input: StructuredRequest): unknown {
  const user = input.user as {
    topic?: string;
    slideCountRange?: { min: number; max: number };
    endWithThankYouSlide?: boolean;
    sources?: { n: number }[];
    writeSlides?: { slideNumber: number; isFirstSlide: boolean; isLastSlide: boolean; isThankYouSlide?: boolean; title: string; keyPoints: string[] }[];
  };
  if (input.task === "outline") {
    const count = user.slideCountRange?.max ?? 5;
    // "conflict" in the topic makes the mock ask a clarifying question (tests the outline step).
    const conflict = /\bconflict\b/i.test(user.topic ?? "") && !/Clarification:/i.test(user.topic ?? "");
    return {
      title: `Sample deck: ${user.topic ?? "Topic"}`,
      plan: {
        purpose: "Explain the topic clearly (mock provider).",
        audienceLevel: "beginner",
        deckType: "educational",
        assumptions: ["The audience is new to the topic (mock)."],
        ...(conflict ? { conflict: { question: "Short overview or detailed deep dive?", options: ["Short overview", "Detailed deep dive"] } } : {})
      },
      slides: Array.from({ length: count }, (_, i) =>
        user.endWithThankYouSlide && i === count - 1
          ? { title: "Thank you", purpose: "Thank the audience and invite questions.", keyPoints: ["Questions?"] }
          : {
              title: i === 0 ? `About ${user.topic ?? "the topic"}` : `Sample point ${i}`,
              purpose: "Sample content from the offline mock provider.",
              keyPoints: ["First sample point", "Second sample point"]
            }
      )
    };
  }
  if (input.task === "motion_plan") {
    const m = input.user as { instruction?: string; currentWorld?: string; slides: { elements: { ref: string; kind: string; side: string; lines?: number }[] }[] };
    const world = /\b3d\b|world|fly/i.test(m.instruction ?? "") ? "orbit" : (m.currentWorld ?? "off");
    return {
      summary: `Cinematic style with an aurora background${world !== "off" ? " in a 3D world" : ""}; lists build point by point (mock provider).`,
      style: "cinematic",
      ambient: "aurora",
      world,
      slides: m.slides.map((slide, i) => ({
        slide: i + 1,
        transition: i === 0 ? "zoom" : "auto",
        speed: "default",
        builds: slide.elements
          .filter((e) => e.kind === "list")
          .map((e, n) => ({ ref: e.ref, click: n + 1, effect: "rise", onePerLine: (e.lines ?? 0) >= 3 }))
      }))
    };
  }
  if (input.task === "copilot") return mockCopilot(input.user as MockCopilotInput);
  if (input.task === "critique") return mockCritique(input.user as MockCopilotInput);
  if (input.task === "redesign") return mockRedesign(input.user as MockRedesignInput);
  if (input.task === "slide_regenerate") {
    const r = input.user as { current: { title: string; bullets?: string[] }; instruction?: string };
    return {
      slide: {
        layoutId: "bullets",
        content: { title: `${r.current.title} (rewritten)`, bullets: r.current.bullets ?? ["Sample point"] },
        speakerNotes: `Mock rewrite. Instruction: ${r.instruction || "none"}.`
      }
    };
  }
  // Content layouts the mock cycles through (v4 Sprint 18: structured layouts too).
  const layouts = ["bullets", "cards", "two-column", "agenda", "stat", "quote"];
  return {
    slides: (user.writeSlides ?? []).map((slide) => slide.isThankYouSlide ? {
      layoutId: "closing",
      content: { title: "Thank you", subtitle: "Questions?" },
      speakerNotes: "Thank the audience and open the floor for questions."
    } : ({
      layoutId: slide.isFirstSlide ? "title" : slide.isLastSlide ? "closing" : layouts[(slide.slideNumber - 2) % layouts.length],
      content: {
        title: slide.title,
        subtitle: "Sample content (mock provider)",
        bullets: slide.keyPoints,
        leftHeading: "Option A",
        leftBullets: slide.keyPoints,
        rightHeading: "Option B",
        rightBullets: slide.keyPoints,
        items: slide.keyPoints.map((point, i) => ({ label: `Point ${i + 1}`, text: point })),
        stat: "42%", // only kept when "42" is in the topic/outline
        attribution: "Mock provider",
        // The cover: a label and words for a cover photo (v4 Sprint 19B).
        ...(slide.isFirstSlide ? { eyebrow: "Sample deck", imageQuery: "sample cover photo" } : {})
      },
      speakerNotes: `Sample notes for "${slide.title}".`,
      // A researched deck: each content slide cites one sample source.
      ...(user.sources?.length ? { sources: [user.sources[(slide.slideNumber - 1) % user.sources.length].n] } : {})
    }))
  };
}

type MockCopilotInput = {
  instruction: string;
  scope: "deck" | "slide" | "selection";
  currentSlide: number;
  selection?: string;
  slides: { texts: { ref: string; role: string; text: string }[]; notes: string }[];
};

/** Copilot answers keyed on words in the instruction (v3 Sprint 15). */
function mockCopilot(c: MockCopilotInput): unknown {
  const say = c.instruction.toLowerCase();
  const n = c.currentSlide;
  const half = (text: string) => text.split("\n").map((line) => line.split(" ").slice(0, Math.max(2, Math.ceil(line.split(" ").length / 2))).join(" ")).join("\n");
  if (c.scope === "selection") {
    const t = c.slides[n - 1].texts.find((x) => x.ref === c.selection);
    return { summary: "Rewrote the selected text (mock provider).", changes: t ? [{ action: "edit", slide: n, why: "Made the selected text shorter.", texts: [{ ref: t.ref, text: `${half(t.text)} (refined)` }] }] : [] };
  }
  if (/translat|hindi/.test(say)) {
    return {
      summary: "Translated the deck into Hindi (mock provider).",
      language: "Hindi",
      changes: c.slides.map((s, i) => ({ action: "edit", slide: i + 1, why: "Translated the text.", texts: s.texts.map((t) => ({ ref: t.ref, text: `हिंदी ${t.text}` })) }))
    };
  }
  if (/suggest|next/.test(say)) {
    return {
      summary: "Two slides that could come next (mock provider).",
      changes: ["Next steps", "Risks and how we handle them"].map((title) => ({
        action: "add", slide: n, why: `A "${title}" slide follows on from here.`,
        newSlide: { layoutId: "bullets", content: { title, bullets: ["First sample point", "Second sample point"] }, speakerNotes: "Mock notes." }
      }))
    };
  }
  if (/3d|globe/.test(say)) {
    return { summary: "Added a 3D globe (mock provider).", world: "keep", changes: [{ action: "model", slide: n, why: "The globe shows the global reach.", model: "globe" }] };
  }
  if (/fewer|compress/.test(say) && c.slides.length > 2) {
    return { summary: "Removed one slide (mock provider).", changes: [{ action: "delete", slide: c.slides.length - 1, why: "Its points repeat other slides." }] };
  }
  if (/bold claim/.test(say)) {
    const t = c.slides[n - 1].texts[0];
    return { summary: "Added a bold claim (mock provider).", changes: t ? [{ action: "edit", slide: n, why: "Made the title bolder.", texts: [{ ref: t.ref, text: `${t.text}: 73% faster` }] }] : [] };
  }
  if (/notes/.test(say)) {
    return { summary: "Wrote speaker notes (mock provider).", changes: c.slides.map((_, i) => ({ action: "edit", slide: i + 1, why: "New speaker notes.", notes: `Mock speaker notes for slide ${i + 1}.` })) };
  }
  const s = c.slides[n - 1];
  return {
    summary: "Made the slide shorter and more professional (mock provider).",
    changes: [{ action: "edit", slide: n, why: "Cut the text by half.", texts: s.texts.map((t) => ({ ref: t.ref, text: t.role === "title" ? `${t.text} (edited)` : half(t.text) })) }]
  };
}

/** Critic (v3 Sprint 15 part 2): a fixed-shape review built from the deck, marked as mock. */
function mockCritique(c: Pick<MockCopilotInput, "slides">): unknown {
  const words = (s: MockCopilotInput["slides"][number]) => s.texts.reduce((n, t) => n + t.text.split(/\s+/).filter(Boolean).length, 0);
  const wordiest = c.slides.reduce((best, s, i) => (words(s) > words(c.slides[best]) ? i : best), 0);
  const numbered = c.slides.findIndex((s) => s.texts.some((t) => /\d/.test(t.text)) && !(s as { sources?: number }).sources);
  const findings: unknown[] = [
    { slide: wordiest + 1, category: "dense", severity: "high", problem: `Slide ${wordiest + 1} has the most text in the deck (mock review).`, suggestion: "Keep 3–4 short points and move the detail into the speaker notes.", fix: "Cut this slide to 4 short bullets and move the details into the speaker notes" },
    { slide: 0, category: "story", severity: "medium", problem: "The deck doesn't end with a clear next step (mock review).", suggestion: "Close with what you want the audience to do.", fix: "Suggest the next slides that end the deck with a clear call to action" },
    { slide: 1, category: "clarity", severity: "low", problem: "The title could say the main point (mock review).", suggestion: "Rewrite the title as one clear claim.", fix: "Rewrite the title so it states the main point" }
  ];
  if (numbered >= 0) findings.push({ slide: numbered + 1, category: "claim", severity: "medium", problem: `Slide ${numbered + 1} states figures without a source (mock review).`, suggestion: "Add where the numbers come from in the notes or as a source." });
  return { score: 68, summary: "Mock review: a clear start, but some slides are dense and the ending is weak.", strengths: ["Clear topic from the first slide", "Consistent design"], findings };
}

type MockRedesignInput = { redesignSlides: { isFirstSlide: boolean; title: string; blocks: { text: string }[]; hasChart: boolean; hasTable: boolean; hasPicture: boolean }[] };

/** Redesign (v3 Sprint 16 part 1): the slide's own words, layouts from the hints; at most 6 bullets (the rest is left for code to move into notes). */
function mockRedesign(r: MockRedesignInput): unknown {
  return {
    slides: r.redesignSlides.map((s) => {
      const lines = s.blocks.flatMap((b) => b.text.split("\n")).map((l) => l.replace(/^–\s*/, "").trim()).filter(Boolean);
      const title = s.title || lines[0] || "Slide";
      if (s.isFirstSlide) return { layoutId: "title", content: { title, subtitle: lines[0] }, speakerNotes: "" };
      if (s.hasChart) return { layoutId: "chart", content: { title }, speakerNotes: "" };
      if (s.hasTable) return { layoutId: "table", content: { title }, speakerNotes: "" };
      if (s.hasPicture) return { layoutId: "photo", content: { title, bullets: lines.slice(0, 4), imageQuery: "team at work" }, speakerNotes: "" };
      return { layoutId: "bullets", content: { title, bullets: lines.slice(0, 6) }, speakerNotes: "" };
    })
  };
}

/**
 * Sample web research (AI_PROVIDER=mock): two fixed pages on example.org, so tests
 * and offline runs never touch the web. The topic text never appears in the links.
 */
function mockResearch(input: ResearchRequest): GroundedAnswer {
  const topic = /Topic for a presentation: (.*)/.exec(input.prompt)?.[1]?.trim() || "the topic";
  const first = `Sample finding one about ${topic.slice(0, 80)} (mock provider).`;
  const second = "Sample finding two, from a second sample source.";
  return {
    text: `${first}\n${second}`,
    chunks: [
      { uri: "https://example.org/research/overview", title: "Sample overview — example.org" },
      { uri: "https://example.org/research/report", title: "Sample report" }
    ],
    supports: [
      { text: first, chunks: [0] },
      { text: second, chunks: [1] }
    ],
    queries: [`${topic.slice(0, 80)} facts`],
    suggestionsHtml: '<div style="font:13px sans-serif;color:#5f6368">Google Search suggestions (mock): <a href="https://www.google.com/search?q=sample" style="color:#1a73e8">sample search</a></div>'
  };
}
