/**
 * AI Presentation Critic (v3 Sprint 15 part 2, ADR-035): reads the whole deck like
 * a demanding reviewer and points out weak storytelling, dense slides, unsupported
 * claims, missing information and unclear wording, each with a specific suggestion.
 *  1. the browser describes the deck (same plain-text description as the Copilot);
 *  2. the AI answers with a lenient review (`AICritique`);
 *  3. `cleanCritique` (server) keeps findings that point at real slides, clips and sorts them.
 * Nothing in the deck changes: a finding's "fix" is a Copilot instruction the user
 * can open in the Copilot, which previews the edit before applying it.
 */
import { z } from "zod";
import { DeckContext, DeckSlide, copilotInput, MAX_COPILOT_SLIDES, type CopilotOptions } from "@/features/copilot/plan";
import type { PresentationDocument } from "@/slide-engine/schema";

export const MAX_FINDINGS = 20;
export const criticCategories = ["story", "dense", "claim", "missing", "clarity"] as const;
export type CriticCategory = (typeof criticCategories)[number];
export const criticSeverities = ["high", "medium", "low"] as const;
export type CriticSeverity = (typeof criticSeverities)[number];

export const categoryLabels: Record<CriticCategory, string> = {
  story: "Storytelling",
  dense: "Too dense",
  claim: "Unsupported claim",
  missing: "Missing information",
  clarity: "Clarity"
};

/** Body of POST /api/generations/critique. */
export const CritiqueRequest = z.object({
  /** What the deck is for, in the user's words (optional: "win a seed round"). */
  goal: z.string().trim().max(300).default(""),
  context: DeckContext,
  deckTitle: z.string().trim().max(200).default(""),
  slides: z.array(DeckSlide).min(1).max(MAX_COPILOT_SLIDES)
});
export type CritiqueRequest = z.infer<typeof CritiqueRequest>;

/** What the model answers. Lenient; `cleanCritique` decides what is kept. */
export const AICritique = z.object({
  score: z.number().optional(),
  summary: z.string().optional(),
  strengths: z.array(z.string()).optional(),
  findings: z.array(
    z.object({
      /** 1-based slide; 0 = the deck as a whole. */
      slide: z.number(),
      category: z.string(),
      severity: z.string().optional(),
      problem: z.string(),
      suggestion: z.string(),
      /** A Copilot instruction that would make the suggested edit. */
      fix: z.string().optional()
    })
  )
});
export type AICritique = z.infer<typeof AICritique>;

export const CritiqueFinding = z.object({
  slide: z.number().int().min(0).max(MAX_COPILOT_SLIDES),
  category: z.enum(criticCategories),
  severity: z.enum(criticSeverities),
  problem: z.string().min(1).max(300),
  suggestion: z.string().min(1).max(400),
  fix: z.string().min(2).max(500).optional()
});
export type CritiqueFinding = z.infer<typeof CritiqueFinding>;

/** What the server sends the editor. */
export const Critique = z.object({
  score: z.number().int().min(0).max(100),
  summary: z.string().max(300),
  strengths: z.array(z.string().min(1).max(200)).max(3),
  findings: z.array(CritiqueFinding).max(MAX_FINDINGS)
});
export type Critique = z.infer<typeof Critique>;

const rank: Record<CriticSeverity, number> = { high: 0, medium: 1, low: 2 };
const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`;
};
const categoryOf = (c: string): CriticCategory => {
  const k = c.trim().toLowerCase();
  if ((criticCategories as readonly string[]).includes(k)) return k as CriticCategory;
  if (/story|flow|narrat|structure|order/.test(k)) return "story";
  if (/dens|text|word|crowd|busy/.test(k)) return "dense";
  if (/claim|source|evidence|number|data|stat/.test(k)) return "claim";
  if (/miss|gap|absent/.test(k)) return "missing";
  return "clarity";
};
const severityOf = (s: string | undefined): CriticSeverity => {
  const k = (s ?? "").trim().toLowerCase();
  if (k === "high" || k === "critical" || k === "major") return "high";
  if (k === "low" || k === "minor") return "low";
  return "medium";
};

/** A score from the findings, when the AI gives none (or nonsense). */
export const scoreFrom = (findings: { severity: CriticSeverity }[]) =>
  Math.max(20, 100 - findings.reduce((n, f) => n + (f.severity === "high" ? 12 : f.severity === "medium" ? 6 : 2), 0));

/** Keeps findings about real slides, one of each problem, worst first; clips every text. */
export function cleanCritique(input: CritiqueRequest, raw: AICritique): Critique {
  const total = input.slides.length;
  const seen = new Set<string>();
  const findings: CritiqueFinding[] = [];
  for (const f of raw.findings) {
    const slide = Math.round(f.slide);
    if (!Number.isFinite(slide) || slide < 0 || slide > total) continue;
    const problem = clip(f.problem, 300);
    const suggestion = clip(f.suggestion, 400);
    if (!problem || !suggestion) continue;
    const key = `${slide}:${problem.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fix = f.fix ? clip(f.fix, 500) : "";
    findings.push({ slide, category: categoryOf(f.category), severity: severityOf(f.severity), problem, suggestion, ...(fix.length >= 2 ? { fix } : {}) });
  }
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.slide - b.slide);
  const kept = findings.slice(0, MAX_FINDINGS);
  const score = raw.score !== undefined && Number.isFinite(raw.score) ? Math.round(Math.min(100, Math.max(0, raw.score))) : scoreFrom(kept);
  const strengths = (raw.strengths ?? []).map((s) => clip(s, 200)).filter(Boolean).slice(0, 3);
  const summary = clip(raw.summary ?? "", 300) || (kept.length ? `${kept.length} things to improve.` : "No major problems found.");
  return { score, summary, strengths, findings: kept };
}

/** The request body for the editor's deck (same description the Copilot sends). */
export function critiqueInput(doc: PresentationDocument, context: CopilotOptions["context"], goal = ""): CritiqueRequest {
  const { body } = copilotInput(doc, "Review the deck", { scope: "deck", slideIndex: 0, selectedId: null, context });
  return { goal: goal.trim().slice(0, 300), context: body.context, deckTitle: body.deckTitle, slides: body.slides };
}
