import type { DeckoAIProvider, StructuredRequest } from "../types";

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
    }
  };
}

function defaultResponder(input: StructuredRequest): unknown {
  const user = input.user as {
    topic?: string;
    slideCountRange?: { min: number; max: number };
    endWithThankYouSlide?: boolean;
    writeSlides?: { slideNumber: number; isFirstSlide: boolean; isLastSlide: boolean; isThankYouSlide?: boolean; title: string; keyPoints: string[] }[];
  };
  if (input.task === "outline") {
    const count = user.slideCountRange?.max ?? 5;
    return {
      title: `Sample deck: ${user.topic ?? "Topic"}`,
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
  const layouts = ["title", "bullets", "two-column", "stat", "quote", "closing"];
  return {
    slides: (user.writeSlides ?? []).map((slide) => slide.isThankYouSlide ? {
      layoutId: "closing",
      content: { title: "Thank you", subtitle: "Questions?" },
      speakerNotes: "Thank the audience and open the floor for questions."
    } : ({
      layoutId: slide.isFirstSlide ? "title" : slide.isLastSlide ? "closing" : layouts[1 + ((slide.slideNumber - 2) % 4)],
      content: {
        title: slide.title,
        subtitle: "Sample content (mock provider)",
        bullets: slide.keyPoints,
        leftHeading: "Option A",
        leftBullets: slide.keyPoints,
        rightHeading: "Option B",
        rightBullets: slide.keyPoints,
        stat: "42%", // only kept when "42" is in the topic/outline
        attribution: "Mock provider"
      },
      speakerNotes: `Sample notes for "${slide.title}".`
    }))
  };
}
