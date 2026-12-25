/**
 * Research with sources (v3 Sprint 16 part 2, ADR-037). Before the outline, Decko can
 * search the web (Gemini with Google Search) and/or use the user's attached files.
 * Every source gets a number; the slide writer cites those numbers per slide, code
 * turns them into the slide's `sources`, and the deck ends with a clickable Sources
 * slide. Web sources and the user's own documents are kept apart ("kind").
 */
import { z } from "zod";

export const MAX_SOURCES = 20;
export const sourceKinds = ["web", "document"] as const;
export type SourceKind = (typeof sourceKinds)[number];

const httpsUrl = z.url({ protocol: /^https?$/ }).max(2000);

/** One numbered source the AI may cite. */
export const ResearchSource = z.object({
  n: z.number().int().min(1).max(99),
  kind: z.enum(sourceKinds),
  title: z.string().trim().min(1).max(300),
  url: httpsUrl.optional(),
  publisher: z.string().trim().max(200).optional()
});
export type ResearchSource = z.infer<typeof ResearchSource>;

/** What the research step found (kept in the outline and sent back with it). */
export const Research = z.object({
  /** Findings in plain text with citation markers like [1] or [2, 3]. */
  brief: z.string().trim().max(8000),
  /** What was searched (shown to the user). */
  queries: z.array(z.string().trim().max(200)).max(10).default([]),
  /**
   * Google's "Search suggestions" (HTML) that must be shown next to grounded results
   * (Gemini API terms). Rendered only inside a sandboxed iframe.
   */
  suggestionsHtml: z.string().max(30000).optional()
});
export type Research = z.infer<typeof Research>;

/** A grounded answer from a provider's web search. */
export type GroundedAnswer = {
  text: string;
  /** Web pages the answer used, in the provider's order. */
  chunks: { uri: string; title: string }[];
  /** Which parts of the text each page supports (indices into `chunks`). */
  supports: { text: string; chunks: number[] }[];
  queries: string[];
  suggestionsHtml?: string;
};

/**
 * Adds citation markers to the answer: after each supported passage, "[n]" for the
 * pages behind it (n = 1-based number of the page among the kept sources).
 */
export function citeText(answer: GroundedAnswer, numberOf: (chunk: number) => number | undefined): string {
  let text = answer.text;
  const done = new Set<string>();
  for (const s of answer.supports) {
    const passage = s.text.trim();
    const numbers = [...new Set(s.chunks.map(numberOf).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
    if (!passage || !numbers.length || done.has(passage)) continue;
    const at = text.indexOf(passage);
    if (at < 0) continue;
    done.add(passage);
    const end = at + passage.length;
    text = `${text.slice(0, end)} [${numbers.join(", ")}]${text.slice(end)}`;
  }
  return text;
}

/** A readable name for a web page: its site, without "www.". */
export function siteName(url: string | undefined, fallback: string): string {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : fallback;
  } catch {
    return fallback;
  }
}

/** The user's attached files as sources, numbered after the web sources. */
export function documentSources(names: string[], startAt: number): ResearchSource[] {
  return names.slice(0, MAX_SOURCES).map((name, i) => ({ n: startAt + i, kind: "document" as const, title: name.slice(0, 300) || `File ${i + 1}` }));
}

/** How a source is listed on the Sources slide: "1. Title — site · Web". */
export function sourceLine(s: { title: string; url?: string; publisher?: string; kind?: SourceKind }, n: number): string {
  const site = s.publisher || (s.url ? siteName(s.url, "") : "");
  const where = s.kind === "document" ? "Your file" : "Web";
  const named = site && !s.title.toLowerCase().includes(site.toLowerCase());
  return `${n}. ${s.title}${named ? ` — ${site}` : ""} · ${where}`;
}
