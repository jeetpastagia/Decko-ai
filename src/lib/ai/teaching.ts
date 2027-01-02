/**
 * Teaching decks (v4 Sprint 22, after the blind comparison: Decko 8.1 vs another tool 9.2
 * on a class 10 chemistry lesson). The other deck showed real equations, numbered its
 * sections and asked the class questions; Decko's described equations in words, had
 * no section numbers or questions, and lost user numbers on one slide. General rules
 * only, for every teaching subject and language:
 *  - a formula on a list slide is shown as a worked example (never dropped);
 *  - audience prompts at most on one content slide in three, and only in teaching decks;
 *  - teaching decks number their sections ("01 · Observe");
 *  - a number the user typed that no slide shows comes back from the outline's point.
 * Nothing is cut: content only moves to a layout that shows it, or is added back.
 */
import type { DeckPlan, Outline } from "@/features/generation/schemas";
import type { Slide } from "@/slide-engine/schema";
import { bulletsToItems, isItemLayout, PROMPT_MAX, TEXT_MAX, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { isAgendaSlide } from "./visuals";
import { splitFormula } from "./fit-content";
import { balanceEquations, formatChemicalWords, formatEquationLines } from "@/slide-engine/formula";
import { mapStrings } from "@/features/quality/content-checks";

type Planned = { layoutId: LayoutId; content: SlideContent; speakerNotes?: string };

export const isTeachingDeck = (plan: Pick<DeckPlan, "deckType"> | undefined) => Boolean(plan && ["educational", "training", "academic"].includes(plan.deckType));

/** List layouts whose points read well as the steps under a worked example. */
const TO_EXAMPLE = new Set<LayoutId>(["bullets", "cards", "agenda", "terms", "columns"]);

/** A slide with a formula shows it: a list slide becomes a worked example with the same points. */
export function routeFormula<T extends Planned>(p: T): T {
  const c = p.content;
  if (!c.formula || p.layoutId === "example") return p;
  if (!TO_EXAMPLE.has(p.layoutId)) return p;
  const parts = splitFormula(c.formula);
  const points = [...parts.said, ...(c.bullets ?? (c.items ?? []).map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? "")).filter(Boolean))];
  if (points.length > 6) return p;
  return { ...p, layoutId: "example", content: { ...c, formula: parts.formula, items: undefined, imageQuery: undefined, bullets: points.length ? points.map((b) => b.slice(0, TEXT_MAX.bullet)) : undefined } };
}

/**
 * Chemical formulas inside sentences get subscripts in teaching decks ("CuSO4" → "CuSO₄"),
 * and equation lines are formatted again: points added back from the outline came after
 * the first formatting ("CaO + H2O -> Ca(OH)2" in a real deck).
 */
export function withChemistry<T extends Planned>(p: T): T & { balanced?: number } {
  const { code, imageQuery, chart, ...rest } = p.content;
  // A slide that teaches balancing shows the unbalanced start on purpose; elsewhere an
  // equation that doesn't balance is a mistake and gets the smallest right coefficients.
  const teachesBalancing = TEACHES_BALANCING.test(JSON.stringify(rest));
  let balanced = 0;
  const fix = (t: string) => {
    const text = formatChemicalWords(formatEquationLines(t));
    if (teachesBalancing) return text;
    const out = balanceEquations(text);
    balanced += out.fixed;
    return out.text;
  };
  const content = { ...mapStrings(rest, fix), ...(code ? { code } : {}), ...(imageQuery ? { imageQuery } : {}), ...(chart ? { chart } : {}) };
  return { ...p, content, ...(balanced ? { balanced } : {}) };
}

const TEACHES_BALANCING = /skeletal|unbalanced|not (?:yet )?balanced|balanc(?:e|es|ing)\b|conservation of mass/i;

/**
 * Audience prompts only in teaching decks and never on the first or last slide. Every other
 * prompt stays for now: once the slides are built, `capPromptStrips` keeps the ones that
 * found room (at most one content slide in three).
 */
export function limitPrompts<T extends Planned>(planned: T[], teaching: boolean): T[] {
  return planned.map((p, i) => {
    const prompt = p.content.prompt?.trim();
    if (!prompt) return p;
    const edge = i === 0 || i === planned.length - 1;
    if (teaching && !edge) return { ...p, content: { ...p.content, prompt: prompt.slice(0, PROMPT_MAX) } };
    return { ...p, content: { ...p.content, prompt: undefined } };
  });
}

/**
 * At most one content slide in three shows a "Think about it" strip, spread out (never two
 * slides in a row). A strip that isn't kept becomes a question in the speaker notes, so
 * nothing the AI wrote is lost. Changes the slides in place; returns how many are shown.
 */
export function capPromptStrips(slides: Slide[]): number {
  const max = Math.max(1, Math.round(Math.max(0, slides.length - 2) / 3));
  let kept = 0;
  let last = -9;
  slides.forEach((slide, i) => {
    const strip = slide.elements.find((e) => e.type === "text" && e.morphKey === "prompt");
    if (!strip || strip.type !== "text") return;
    if (kept < max && i - last >= 2) {
      kept++;
      last = i;
      return;
    }
    slide.elements = slide.elements.filter((e) => e.morphKey !== "prompt" && e.morphKey !== "prompt-rule");
    // Text boxes made shorter to leave the strip room get that room back.
    const room = strip.y + strip.height;
    const below = (e: (typeof slide.elements)[number]) => slide.elements.some((o) => o !== e && o.y >= e.y + e.height - 0.5 && o.y < strip.y && o.x < e.x + e.width && o.x + o.width > e.x);
    for (const e of slide.elements) if (e.type === "text" && e.role !== "title" && e.y < strip.y && e.y + e.height <= strip.y + 0.5 && !below(e)) e.height = Math.max(e.height, room - e.y);
    slide.speakerNotes = [slide.speakerNotes, `Ask the audience: ${strip.content}`].filter(Boolean).join("\n").slice(0, 4000);
  });
  return kept;
}

/** Already numbered: "02 · Basics", "2. Basics", "Part 2". */
const NUMBERED = /^(?:\d{1,2}\s*[·.:\-–—]|part\s+\d)/i;
const SKIP = new Set<LayoutId>(["section", "closing", "title", "cover-photo", "cover-split"]);

/**
 * Teaching decks number their sections in the small label above the title: "01 · Observe".
 * Consecutive slides with the same label share a number; slides without a label, the
 * agenda, section breaks, the cover and the closing slide are left alone.
 */
const RECAP_LABEL = /^(summary|recap|conclusion|key takeaways?|takeaways|wrap[- ]?up|review)\b/i;

export function numberSections<T extends Planned>(planned: T[]): T[] {
  let n = 0;
  let previous = "";
  return planned.map((p, i) => {
    // "Summary" over a slide that teaches something new (not the recap) misleads: the
    // section number alone is shown (real deck, Sprint 22).
    const own = p.content.eyebrow?.trim();
    const wrongRecap = Boolean(own && RECAP_LABEL.test(own) && !RECAP_LABEL.test(p.content.title ?? "") && i < planned.length - 2);
    const label = wrongRecap ? "" : own;
    if (wrongRecap && i > 0 && i < planned.length - 1 && !SKIP.has(p.layoutId)) {
      n++;
      previous = "";
      return { ...p, content: { ...p.content, eyebrow: String(n).padStart(2, "0") } };
    }
    if (!label || i === 0 || i === planned.length - 1 || SKIP.has(p.layoutId) || isAgendaSlide(p) || NUMBERED.test(label)) return p;
    const key = label.toLowerCase();
    if (key !== previous) n++;
    previous = key;
    return { ...p, content: { ...p.content, eyebrow: `${String(n).padStart(2, "0")} · ${label}`.slice(0, 60) } };
  });
}

/** Numbers in a text, normalised ("1,200" → "1200", "4.20" → "4.2"). */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<![\p{L}\d.])\d[\d,]*(?:\.\d+)?/gu)) {
    const n = Number(m[0].replace(/,(?=\d{3}\b)/g, ""));
    if (Number.isFinite(n)) out.add(String(n));
  }
  return out;
}

/** Everything a slide shows, for finding its numbers. */
export function visibleText(c: SlideContent): string {
  return [
    c.eyebrow, c.title, c.subtitle, c.stat, c.formula, c.prompt, c.leftHeading, c.rightHeading,
    ...(c.bullets ?? []), ...(c.leftBullets ?? []), ...(c.rightBullets ?? []),
    ...(c.items ?? []).flatMap((it) => [it.label, it.text, it.value]),
    ...(c.diagram?.items ?? []).flatMap((it) => [it.label, it.detail]),
    ...(c.table ?? []).flat(),
    ...(c.chart ? [...c.chart.categories, ...c.chart.series.flatMap((s) => s.values.map(String))] : []),
    c.code?.text
  ].filter(Boolean).join("\n");
}

const ITEM_MAX: Partial<Record<LayoutId, number>> = { cards: 6, agenda: 8, columns: 4, terms: 6, numbers: 4 };

/** Adds one outline point to a slide in the place its layout shows it; undefined when it can't. */
function addPoint(p: Planned, point: string, number: string): SlideContent | undefined {
  const c = p.content;
  const text = point.replace(/\s*\[\d+(?:,\s*\d+)*\]/g, "").trim();
  if (isItemLayout(p.layoutId)) {
    const items = c.items?.length ? c.items : bulletsToItems(c.bullets);
    if (items.length >= (ITEM_MAX[p.layoutId] ?? 6)) return undefined;
    const item = p.layoutId === "numbers" ? { value: number, text: text.slice(0, TEXT_MAX.item) } : { text: text.slice(0, TEXT_MAX.item) };
    return { ...c, bullets: undefined, items: [...items, item] };
  }
  if (["stat", "quote", "section"].includes(p.layoutId)) {
    return { ...c, subtitle: [c.subtitle, text].filter(Boolean).join(" ").slice(0, 400) };
  }
  if (["bullets", "photo", "photo-left", "photo-banner", "example", "code"].includes(p.layoutId)) {
    const bullets = c.bullets ?? [];
    if (bullets.length >= 6) return undefined;
    return { ...c, bullets: [...bullets, text.slice(0, TEXT_MAX.bullet)] };
  }
  return undefined;
}

/**
 * Every number the user typed in the prompt stays in the deck (v4 release gate). When the
 * slide writer dropped one ("bug count fell from 31 to 12" written as just "12"), the
 * approved outline's point that has it is added back to that slide. Returns how many.
 */
export function restoreNumbers<T extends Planned>(planned: T[], outline: Pick<Outline, "slides">, prompt: string): { slides: T[]; restored: number } {
  const wanted = numbersIn(prompt);
  if (!wanted.size) return { slides: planned, restored: 0 };
  const out = [...planned];
  const shown = () => numbersIn(out.map((p) => visibleText(p.content)).join("\n"));
  let restored = 0;
  for (const n of wanted) {
    if (shown().has(n)) continue;
    for (let i = 1; i < out.length - 1; i++) {
      const point = outline.slides[i]?.keyPoints.find((k) => numbersIn(k).has(n));
      if (!point) continue;
      const next = addPoint(out[i], point, n);
      if (!next) continue;
      out[i] = { ...out[i], content: next };
      restored++;
      break;
    }
  }
  return { slides: out, restored };
}
