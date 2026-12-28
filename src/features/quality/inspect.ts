/**
 * Inspect (v4 Sprint 19C): the "Render → Inspect → Repair → Validate" pass needs to
 * know, without a browser, whether a built slide's text fits. These estimates use the
 * same glyph model the layouts use to size text, so a slide the layouts filled
 * correctly passes and one that was squeezed below its floor is caught.
 * Pure and shared: the server repairs with it, the Check tab reports with it.
 */
import type { Slide, TextElement } from "@/slide-engine/schema";
import { BODY_MIN, estimateTextHeight, wordFitSize } from "@/slide-engine/layouts";

const isHeading = (el: TextElement) => el.style.fontFamilyToken === "heading";
const isList = (el: TextElement) => Boolean(el.style.listStyle && el.style.listStyle !== "none");

/** Estimated text height ÷ box height for every text box (1.2 = 20% taller than its box). */
export function estimateOverflow(slide: Slide): Map<string, number> {
  const out = new Map<string, number>();
  for (const el of slide.elements) {
    if (el.type !== "text" || !el.content.trim() || el.height <= 0) continue;
    const h = estimateTextHeight(el.content, el, el.style.fontSize, {
      lineHeight: el.style.lineHeight ?? (isHeading(el) ? 1.1 : 1.35),
      list: isList(el),
      glyph: isHeading(el) ? 0.56 : 0.5
    });
    out.set(el.id, h / el.height);
  }
  return out;
}

/** Text boxes where a single word is wider than the box at its size, so it breaks mid-word. */
export function brokenWordIds(slide: Slide): string[] {
  return slide.elements
    .filter((el): el is TextElement => el.type === "text" && !el.code && Boolean(el.content.trim()))
    .filter((el) => wordFitSize(el.content, el.width - (isList(el) ? 3 : 0), isHeading(el) ? 0.62 : 0.55) * 1.05 < el.style.fontSize)
    .map((el) => el.id);
}

/** Body text set below the readable floor (about 16 pt). */
export function smallBodyIds(slide: Slide): string[] {
  return slide.elements
    .filter((el): el is TextElement => el.type === "text" && !el.code && el.role === "body" && Boolean(el.content.trim()) && el.style.fontSize < BODY_MIN)
    .map((el) => el.id);
}

/** How far the estimate may exceed a box before it counts (the estimate is slightly cautious). */
export const OVERFLOW_TOLERANCE = 1.06;

export type FitReport = { overflow: string[]; broken: string[]; small: string[] };

/** What stops a slide from being delivered as it is. Empty lists = it fits. */
export function inspectFit(slide: Slide): FitReport {
  // Code is sized by its own lines (codeFontSize) and wraps rather than being cut: not estimated here.
  const code = new Set(slide.elements.filter((e) => e.type === "text" && e.code).map((e) => e.id));
  const overflow = [...estimateOverflow(slide)].filter(([id, r]) => r > OVERFLOW_TOLERANCE && !code.has(id)).map(([id]) => id);
  return { overflow, broken: brokenWordIds(slide), small: smallBodyIds(slide) };
}

export const fits = (r: FitReport) => !r.overflow.length && !r.broken.length && !r.small.length;
/** Lower is better: used to choose between layouts when none fits perfectly. */
export const fitScore = (r: FitReport) => r.overflow.length * 3 + r.broken.length * 2 + r.small.length;

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

/**
 * Speaker notes the presenter can actually use (v4 Sprint 19C): 40–120 words that
 * add to the slide. "repeat" = most of the notes' words are already on the slide.
 */
export function notesProblem(slide: Slide): "short" | "long" | "repeat" | null {
  const notes = slide.speakerNotes.trim();
  if (!notes) return null; // reported separately as missing
  const n = words(notes);
  const onSlide = new Set(slide.elements.flatMap((e) => (e.type === "text" ? e.content.toLowerCase().match(/\p{L}{4,}/gu) ?? [] : [])));
  const noteWords = notes.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
  if (noteWords.length >= 8 && noteWords.filter((w) => onSlide.has(w)).length / noteWords.length > 0.8) return "repeat";
  if (n < 40) return "short";
  if (n > 120) return "long";
  return null;
}

/** Layouts built around one big thing (cover, divider, number, quote, chart, table, ending): little text is right. */
const SPARSE_OK = new Set(["title", "cover-photo", "cover-split", "section", "stat", "quote", "chart", "table", "closing"]);
/** A content slide with fewer words than this, or fewer than 2 points, is thin (v4 Sprint 20A). */
export const THIN_WORDS = 15;

/** Words of a slide's content: body text, captions and diagram points (not its title or label). */
export function contentWords(slide: Slide): number {
  return slide.elements.reduce((n, e) => {
    if (e.type === "text" && e.role !== "title" && e.role !== "label") return n + words(e.content);
    if (e.type === "diagram") return n + e.nodes.reduce((k, node) => k + words(`${node.label} ${node.detail ?? ""}`), 0);
    if (e.type === "table") return n + words(e.rows.flat().join(" "));
    return n;
  }, 0);
}

/** Points on a slide: lines of body text, diagram points and table rows. */
export function contentPoints(slide: Slide): number {
  return slide.elements.reduce((n, e) => {
    if (e.type === "text" && (e.role === "body" || e.role === "caption")) return n + e.content.split("\n").filter((l) => l.trim()).length;
    if (e.type === "diagram") return n + e.nodes.length;
    if (e.type === "table") return n + Math.max(0, e.rows.length - 1);
    return n;
  }, 0);
}

/** A content slide with almost nothing on it (a rejected visual, a one-line slide, bare timeline labels). */
export function isThinSlide(slide: Slide): boolean {
  if (SPARSE_OK.has(slide.layoutId)) return false;
  return contentWords(slide) < THIN_WORDS || contentPoints(slide) < 2;
}
