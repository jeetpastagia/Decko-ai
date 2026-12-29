/**
 * The steps of making an outline and a deck (v4 Sprint 21, ADR-050), shared by the
 * server (which sends them as they happen) and the Create page (which shows them).
 */
export type GenerationStage =
  | { stage: "research" }
  | { stage: "outline" }
  | { stage: "write"; done: number; total: number }
  | { stage: "photos" }
  | { stage: "check" };
export type StageListener = (stage: GenerationStage) => void;
export type StageName = GenerationStage["stage"];

/** The steps shown for each request, in order. */
export function stepsFor(kind: "outline" | "slides", options: { research?: boolean; photos?: boolean }): StageName[] {
  if (kind === "outline") return options.research ? ["research", "outline"] : ["outline"];
  return options.photos === false ? ["write", "check"] : ["write", "photos", "check"];
}

export function stageLabel(stage: GenerationStage | StageName): string {
  const s = typeof stage === "string" ? ({ stage } as GenerationStage) : stage;
  switch (s.stage) {
    case "research": return "Researching the web";
    case "outline": return "Planning your story";
    case "write": return "done" in s && s.total ? `Writing slides (${s.done} of ${s.total})` : "Writing slides";
    case "photos": return "Choosing photos";
    case "check": return "Checking every slide fits";
  }
}

/** Reads a stage event from the stream; anything else is ignored. */
export function parseStage(event: Record<string, unknown>): GenerationStage | null {
  switch (event.stage) {
    case "research": case "outline": case "photos": case "check":
      return { stage: event.stage };
    case "write": {
      const done = Number(event.done), total = Number(event.total);
      return Number.isFinite(done) && Number.isFinite(total) ? { stage: "write", done: Math.max(0, done), total: Math.max(0, total) } : { stage: "write", done: 0, total: 0 };
    }
    default:
      return null;
  }
}
