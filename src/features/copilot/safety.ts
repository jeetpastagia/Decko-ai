/**
 * Copilot safety (v4 Sprint 21, ADR-050). The release gate: a scoped Copilot edit never
 * touches other slides and never changes the user's numbers by accident.
 *  - Numbers: every change is compared with the slide it replaces. Numbers that appear
 *    nowhere in the deck or the instruction are flagged and the change starts unticked
 *    ("check before you apply"); numbers a change drops are named in a warning.
 *  - Data: a rewritten slide keeps the chart or table data it had, unless the instruction
 *    is about that data ("turn the chart into a table", "update Q3 to 260").
 *  - Scope: the browser checks the plan again before anything is shown or applied, so a
 *    server or model mistake can never edit a slide outside "this slide" or "selection".
 * General rules only; nothing here knows about a topic or deck.
 */
import type { CopilotChange, CopilotPlan, CopilotRequest } from "./plan";
import type { Slide } from "@/slide-engine/schema";

/** Zero code points of the decimal digit sets users write in (Indic, Arabic, full-width). */
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0e50, 0xff10];

/** Native digits → 0-9, so a translation that writes १२० still counts as 120. */
export function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (ch) => {
    const cp = ch.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => cp >= z && cp <= z + 9);
    return zero === undefined ? ch : String(cp - zero);
  });
}

/** The numbers in a text, as plain strings ("1,200" → "1200", "3.50" → "3.5"). */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of asciiDigits(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const raw = m[0].replace(/,(?=\d{3}\b)/g, "").replace(/,+$/, "");
    const n = raw.includes(".") ? raw.replace(/\.?0+$/, "") : raw.replace(/^0+(?=\d)/, "");
    if (n) out.add(n);
  }
  return out;
}

/** The instruction asks to change numbers or data ("update Q3 to 260", "fix the figures"). */
export function asksForNumbers(instruction: string): boolean {
  return /\d/.test(asciiDigits(instruction)) || /\b(numbers?|figures?|data|stat(istic)?s?|values?|percent(age)?s?|prices?|amounts?|totals?|revenue|budget|dates?|years?)\b/i.test(instruction);
}

/** The instruction is about the slide's chart or table itself (its type, rows or values). */
export function asksForData(instruction: string): boolean {
  return asksForNumbers(instruction) || /\b(chart|graph|table|grid|rows?|columns?|bars?|pie|axis|legend|series)\b/i.test(instruction);
}

/** All the text of a built slide (texts, chart, table, diagram). */
export function builtSlideText(slide: Slide): string {
  return slide.elements.flatMap((e) => {
    switch (e.type) {
      case "text": return [e.content];
      case "chart": return [e.title ?? "", ...e.data.flatMap((row) => Object.values(row).map(String))];
      case "table": return e.rows.flat();
      case "diagram": return e.nodes.flatMap((n) => [n.label, n.detail ?? ""]);
      default: return [];
    }
  }).join("\n");
}

/** Everything the user wrote or approved: the only place a number may come from. */
export function deckNumberText(input: CopilotRequest): string {
  return [input.instruction, input.deckTitle, input.context.topic,
    ...input.slides.flatMap((s) => [...s.texts.map((t) => t.text), s.notes,
      ...(s.data?.chart ? [...s.data.chart.categories, ...s.data.chart.series.flatMap((x) => [x.label, ...x.values.map(String)])] : []),
      ...(s.data?.table?.flat() ?? []),
      ...(s.data?.diagram?.items.flatMap((i) => [i.label, i.detail ?? ""]) ?? [])])].join("\n");
}

const list = (xs: string[]) => (xs.length > 4 ? `${xs.slice(0, 4).join(", ")} +${xs.length - 4}` : xs.join(", "));

export type ChangeCheck = { warnings: string[]; review: boolean };

/**
 * Warnings for one change. `before` is the slide's text as the AI saw it, `after` the new
 * text; `known` is every number in the deck and the instruction. A change with new numbers
 * needs review (starts unticked) unless the instruction asked for numbers.
 */
export function checkNumbers(before: string, after: string, known: Set<string>, instruction: string): ChangeCheck {
  if (asksForNumbers(instruction)) return { warnings: [], review: false };
  const old = numbersIn(before);
  const now = numbersIn(after);
  // New = not on the slide before and nowhere else in the deck or the instruction.
  const invented = [...now].filter((n) => !known.has(n) && !old.has(n));
  const dropped = [...old].filter((n) => !now.has(n));
  const warnings: string[] = [];
  if (invented.length) warnings.push(`New numbers not in your deck: ${list(invented)}. Check them before you apply.`);
  if (dropped.length) warnings.push(`Removes ${dropped.length === 1 ? "the number" : "numbers"} ${list(dropped)} from the slide.`);
  return { warnings, review: invented.length > 0 };
}

/**
 * What the audience sees on the slide before a change (texts and data), as the AI saw it.
 * Speaker notes are left out: they are the presenter's own words, and the gate is about
 * the values shown on the slide.
 */
export function describedText(slide: CopilotRequest["slides"][number] | undefined): string {
  if (!slide) return "";
  const data = [...(slide.data?.chart?.series.flatMap((x) => x.values.map(String)) ?? []), ...(slide.data?.table?.flat() ?? [])];
  return [...slide.texts.map((t) => t.text), ...data].join("\n");
}

/** What the slide shows after the change (for the number check). */
function afterText(change: CopilotChange, slide: CopilotRequest["slides"][number] | undefined): string {
  if (change.newSlide) return builtSlideText(change.newSlide);
  const edited = new Map((change.texts ?? []).map((t) => [t.ref, t.text]));
  return (slide?.texts ?? []).map((t) => edited.get(t.ref) ?? t.text).join("\n");
}

const STOP = new Set(["that", "this", "with", "from", "into", "your", "their", "they", "them", "have", "will", "more", "most", "than", "then", "also", "each", "what", "when", "where", "which", "while", "about", "over", "only", "very", "such", "make", "made", "using", "used", "every", "other", "these", "those", "there", "been", "being", "were", "does", "just", "like", "both", "after", "before"]);

/** The slide's own key words (4+ letters, any script), for the "content kept" check. */
export function keyWords(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !STOP.has(w)));
}

/** The instruction asks for a different slide, not a better version of this one. */
export function asksToReplace(instruction: string): boolean {
  return /\b(replace|instead of|new topic|different (topic|slide|content)|start over|from scratch|remove|delete|translat\w*)\b/i.test(instruction);
}

/**
 * A rewrite that keeps less than this share of the slide's own key words has probably lost
 * its content (the reviewed case: "rewrite slide 4" turned a Solution slide into a copy of
 * another slide's revenue chart). It starts unticked so the user decides.
 */
export const MIN_KEPT_SHARE = 0.35;

export function checkContentKept(before: string, after: string, instruction: string): ChangeCheck {
  const old = keyWords(before);
  if (old.size < 8 || asksToReplace(instruction)) return { warnings: [], review: false };
  const now = keyWords(after);
  const kept = [...old].filter((w) => now.has(w)).length;
  if (kept / old.size >= MIN_KEPT_SHARE) return { warnings: [], review: false };
  return { warnings: [`Most of this slide's own content is gone (${kept} of ${old.size} key words kept). Check nothing important is lost.`], review: true };
}

/** A new slide's chart that is the same as another slide's chart (same values): a copy, not a rewrite. */
export function copiedChart(input: CopilotRequest, change: CopilotChange): number | null {
  const chart = change.newSlide?.elements.find((e) => e.type === "chart");
  if (!chart || chart.type !== "chart") return null;
  const key = chart.series[0]?.key;
  const values = key ? chart.data.map((row) => Number(row[key])).join(",") : "";
  if (!values) return null;
  const at = input.slides.findIndex((s, i) => i !== change.slide - 1 && s.data?.chart && s.data.chart.series[0]?.values.join(",") === values);
  return at >= 0 ? at + 1 : null;
}

/** Adds warnings and the review flag to every change of a built plan (server side). */
export function withSafetyChecks(input: CopilotRequest, plan: CopilotPlan): CopilotPlan {
  const known = numbersIn(deckNumberText(input));
  const changes = plan.changes.map((c) => {
    if (c.action === "delete") return c;
    const slide = c.action === "add" ? undefined : input.slides[c.slide - 1];
    const checks = [checkNumbers(describedText(slide), afterText(c, slide), known, input.instruction)];
    if ((c.action === "rewrite" || c.action === "model") && slide && !plan.language) {
      checks.push(checkContentKept(slide.texts.map((t) => t.text).join("\n"), afterText(c, slide), input.instruction));
      const copy = asksForData(input.instruction) ? null : copiedChart(input, c);
      if (copy) checks.push({ warnings: [`Shows the same chart as slide ${copy}, instead of this slide's own content.`], review: true });
    }
    const warnings = checks.flatMap((x) => x.warnings);
    const review = checks.some((x) => x.review);
    return warnings.length ? { ...c, warnings: warnings.slice(0, 4), ...(review ? { review: true } : {}) } : c;
  });
  const flagged = changes.filter((c) => c.review).length;
  // Counts only, never the numbers or text.
  if (flagged || changes.some((c) => c.warnings?.length)) console.info(`[ai] task=copilot_safety changes=${changes.length} review=${flagged}`);
  return { ...plan, changes };
}

export type ScopeTarget = Pick<CopilotRequest, "scope" | "currentSlide" | "selection">;

/** True when a change stays inside the scope the user picked (checked again in the browser). */
export function inScope(change: CopilotChange, target: ScopeTarget): boolean {
  if (target.scope === "deck") return true;
  if (target.scope === "slide") return change.slide === target.currentSlide && change.action !== "delete";
  // Selection: only an in-place edit of the selected text box; no notes, no other boxes.
  return change.action === "edit" && change.slide === target.currentSlide && change.notes === undefined
    && Boolean(change.texts?.length) && change.texts!.every((t) => t.ref === target.selection);
}

/** The plan with out-of-scope changes removed (and a deck-wide world or language only for the deck). */
export function keepInScope(plan: CopilotPlan, target: ScopeTarget): { plan: CopilotPlan; removed: number } {
  const changes = plan.changes.filter((c) => inScope(c, target));
  const deck = target.scope === "deck";
  return {
    plan: { summary: plan.summary, changes, ...(deck && plan.world ? { world: plan.world } : {}), ...(deck && plan.language ? { language: plan.language } : {}) },
    removed: plan.changes.length - changes.length
  };
}
