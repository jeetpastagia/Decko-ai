/**
 * Code that holds the deck to what the prompt fixed (v4 Sprint 19A, ADR-043): the
 * headings the user listed and the charts they gave numbers for. The model is told
 * about both; these functions make sure the result keeps them even when it doesn't.
 * Generic rules only, nothing topic-specific.
 */
import type { ChartRequest } from "@/features/generation/prompt-rules";
import { audienceLevels, DeckPlan, deckTypes, MAX_OUTLINE_SLIDES, type AIOutline, type OutlineSlide } from "@/features/generation/schemas";
import type { LayoutId, SlideContent } from "@/slide-engine/layouts";
import type { z } from "zod";
import { clip } from "./fit-content";

const COVER = /^(?:the\s+)?(?:title|cover|title\s+slide|cover\s+slide|title\s+page|cover\s+page)$/iu;
const CLOSING = /^(?:questions?|any\s+questions\??|q\s*&\s*a|questions?\s+(?:and|&)\s+answers?|thank\s*you|thanks|thank\s+you\s*(?:&|and)\s*questions?)$/iu;

export const isCoverHeading = (h: string) => COVER.test(h.trim());
export const isClosingHeading = (h: string) => CLOSING.test(h.trim());

const STOP = new Set(["a", "an", "the", "of", "and", "or", "to", "in", "on", "for", "with", "how", "what", "why", "is", "are", "its", "your", "our", "&"]);
const tokens = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t && !STOP.has(t)));

/** Share of the shorter title's words found in the other (0–1). */
export function titleOverlap(a: string, b: string): number {
  const [x, y] = [tokens(a), tokens(b)];
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const t of x) if (y.has(t)) common++;
  return common / Math.min(x.size, y.size);
}

/** Slides the deck needs to hold the headings: the cover, each heading, and a closing slide if any. */
export function slidesForHeadings(headings: string[], thankYouSlide: boolean | undefined): number {
  const body = headings.filter((h) => !isCoverHeading(h) && !isClosingHeading(h)).length;
  const closing = thankYouSlide || headings.some(isClosingHeading) ? 1 : 0;
  return Math.min(MAX_OUTLINE_SLIDES, 1 + body + closing);
}

/**
 * Makes the outline's titles the user's headings, in their order. A heading goes to the
 * first remaining slide whose title matches it closely; when none does, it renames the
 * next slide. "Title"/"Cover" stays on slide 1 and "Questions"/"Thank you" on the last.
 */
export function lockHeadings(slides: OutlineSlide[], headings: string[]): OutlineSlide[] {
  const out = slides.map((s) => ({ ...s }));
  const last = out.length - 1;
  const rename = (i: number, heading: string) => { out[i] = { ...out[i], title: heading.slice(0, 120) }; };
  const body = headings.filter((h) => !isCoverHeading(h) && !isClosingHeading(h));
  const closing = headings.find(isClosingHeading);
  if (closing && last > 0) rename(last, closing);
  // The cover keeps the deck title unless the headings need every slide.
  const reserved = new Set([0, ...(closing || out[last]?.kind === "thank-you" ? [last] : [])]);
  let slots = out.map((_, i) => i).filter((i) => !reserved.has(i));
  if (body.length > slots.length) slots = out.map((_, i) => i).filter((i) => !(closing && i === last));
  let at = 0;
  body.forEach((heading, k) => {
    if (at >= slots.length) return;
    const left = body.length - k; // headings still to place, this one included
    let pick = at;
    for (let j = at; j <= slots.length - left; j++) {
      if (titleOverlap(out[slots[j]].title, heading) >= 0.5) { pick = j; break; }
    }
    rename(slots[pick], heading);
    at = pick + 1;
  });
  return out;
}

type Planned = { layoutId: LayoutId; content: SlideContent };

/** Every word and number a slide shows, for finding where the user's numbers are discussed. */
function slideText(c: SlideContent): string {
  return [c.title, c.subtitle, c.stat, ...(c.bullets ?? []), ...(c.leftBullets ?? []), ...(c.rightBullets ?? []), ...(c.items ?? []).flatMap((i) => [i.label, i.text, i.value])].filter(Boolean).join(" ");
}

const mentions = (text: string, value: number) => new RegExp(`(?<![\\d.])${String(value).replace(".", "\\.")}(?![\\d])`).test(text);

/**
 * Charts the user asked for get exactly the user's numbers. A chart slide already showing
 * most of them is corrected in place; otherwise the slide at the position they named, or
 * the one that talks about those numbers most, or a middle slide becomes the chart.
 * Never the first or last slide.
 */
export function applyChartRequests<T extends Planned>(planned: T[], charts: ChartRequest[] | undefined): T[] {
  if (!charts?.length || planned.length < 3) return planned;
  const out = [...planned];
  const used = new Set<number>();
  const inner = out.map((_, i) => i).filter((i) => i > 0 && i < out.length - 1);
  for (const want of charts) {
    const free = inner.filter((i) => !used.has(i));
    if (!free.length) break;
    const hits = (i: number) => {
      const c = out[i].content;
      const shown = c.chart ? c.chart.series.flatMap((s) => s.values).join(" ") : slideText(c);
      return want.values.filter((v) => mentions(shown, v)).length;
    };
    const existing = free.find((i) => out[i].layoutId === "chart" && hits(i) * 2 >= want.values.length);
    const named = want.position !== undefined && free.includes(want.position) ? want.position : undefined;
    const talked = [...free].sort((a, b) => hits(b) - hits(a)).find((i) => hits(i) > 0);
    const middle = [...free].sort((a, b) => Math.abs(a - (out.length - 1) / 2) - Math.abs(b - (out.length - 1) / 2))[0];
    const target = existing ?? named ?? talked ?? middle;
    const c = out[target].content;
    out[target] = {
      ...out[target],
      layoutId: "chart",
      content: {
        ...(c.eyebrow ? { eyebrow: c.eyebrow } : {}),
        title: c.title,
        ...(c.subtitle ? { subtitle: c.subtitle } : {}),
        chart: {
          type: want.type,
          categories: want.categories.map((l) => l.slice(0, 40)),
          series: [{ label: c.chart?.series[0]?.label ?? "Value", values: want.values }],
          ...(want.valueSuffix ? { valueSuffix: want.valueSuffix } : {}),
          note: "Source: your prompt"
        }
      }
    };
    used.add(target);
  }
  return out;
}

/** The model's "what I understood" block, cleaned; undefined when it is missing or empty. */
export function cleanPlan(raw: z.infer<typeof AIOutline>["plan"]): DeckPlan | undefined {
  const purpose = clip(raw?.purpose, 240);
  if (!raw || !purpose) return undefined;
  const pick = <T extends readonly string[]>(list: T, value: string | undefined, fallback: T[number]): T[number] =>
    (list as readonly string[]).includes((value ?? "").toLowerCase().trim()) ? ((value ?? "").toLowerCase().trim() as T[number]) : fallback;
  const options = (raw.conflict?.options ?? []).map((o) => clip(o, 80)).filter((o): o is string => Boolean(o)).slice(0, 4);
  const question = clip(raw.conflict?.question, 200);
  const plan = DeckPlan.safeParse({
    purpose,
    audienceLevel: pick(audienceLevels, raw.audienceLevel, "mixed"),
    deckType: pick(deckTypes, raw.deckType, "other"),
    assumptions: (raw.assumptions ?? []).map((a) => clip(a, 160)).filter(Boolean).slice(0, 4),
    ...(question && options.length >= 2 ? { conflict: { question, options } } : {})
  });
  return plan.success ? plan.data : undefined;
}

/** "revenue", "revenues" → "revenue": a crude stem so "steps"/"step" match. */
const stem = (t: string) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t);
const CHART_WORDS = new Set(["chart", "graph", "column", "bar", "line", "pie", "area", "slide"]);
const planTokens = (s: string) => new Set([...tokens(s)].filter((t) => !CHART_WORDS.has(t)).map(stem));

/**
 * Puts the slides the user numbered where they said (v4 Sprint 21: "slide 3 solution,
 * slide 4 is a revenue chart"). Each planned topic takes the outline slide whose title (and
 * purpose) shares the most words with it; those slides move to their numbered positions
 * and the rest keep their order around them. The cover and a thank-you slide stay put, and
 * "title"/"cover" topics are already the cover. Nothing is renamed or dropped.
 */
export function orderBySlidePlan(slides: OutlineSlide[], plan: { position: number; topic: string }[]): { slides: OutlineSlide[]; moved: number } {
  const n = slides.length;
  const last = slides[n - 1]?.kind === "thank-you" ? n - 1 : n;
  const movable = (j: number) => j > 0 && j < last;
  const entries = plan.filter((e) => movable(e.position) && !isCoverHeading(e.topic) && !isClosingHeading(e.topic));
  const score = (topic: string, s: OutlineSlide) => {
    const want = planTokens(topic);
    const title = planTokens(s.title);
    const rest = planTokens(`${s.purpose} ${s.keyPoints.join(" ")}`);
    let points = 0;
    for (const t of want) points += title.has(t) ? 2 : rest.has(t) ? 1 : 0;
    return points;
  };
  // Best pairs first, each slide and each position used once.
  const pairs = entries.flatMap((e) => slides.map((s, j) => ({ e, j, points: movable(j) ? score(e.topic, s) : 0 }))).filter((p) => p.points >= 2);
  pairs.sort((a, b) => b.points - a.points || Math.abs(a.j - a.e.position) - Math.abs(b.j - b.e.position));
  const placed = new Map<number, number>(); // position → slide index
  const taken = new Set<number>();
  for (const p of pairs) {
    if (placed.has(p.e.position) || taken.has(p.j)) continue;
    placed.set(p.e.position, p.j);
    taken.add(p.j);
  }
  if (![...placed].some(([pos, j]) => pos !== j)) return { slides, moved: 0 };
  const rest = slides.map((_, j) => j).filter((j) => movable(j) && !taken.has(j));
  const order = slides.map((_, pos) => (!movable(pos) ? pos : placed.get(pos) ?? rest.shift()!));
  return { slides: order.map((j) => slides[j]), moved: [...placed].filter(([pos, j]) => pos !== j).length };
}

/** A title's topic words: no brackets, punctuation or small words ("Oxidation and Reduction (Redox)" → oxidation reduction). */
const topicWords = (title: string) => new Set(title.toLowerCase().replace(/\([^)]*\)/g, " ").match(/\p{L}{3,}/gu)?.filter((w) => !["and", "the", "for", "with", "from", "into", "its", "their"].includes(w)) ?? []);
const sameTopic = (a: string, b: string) => {
  const [x, y] = [topicWords(a), topicWords(b)];
  return x.size > 0 && x.size === y.size && [...x].every((w) => y.has(w));
};

/**
 * Two outline slides on the same topic ("Oxidation and Reduction", then "Oxidation and
 * Reduction (Redox)") repeat each other (reviewer, Sprint 22: "duplicate content"). They
 * become one slide with both slides' points, when those fit one slide (6 points) and the
 * deck keeps at least `min` slides; otherwise both stay, nothing is cut.
 */
export function mergeRepeatedTopics(slides: OutlineSlide[], min: number): { slides: OutlineSlide[]; merged: number } {
  const out: OutlineSlide[] = [];
  let merged = 0;
  for (const slide of slides) {
    const twin = slide.kind ? -1 : out.findIndex((s) => !s.kind && sameTopic(s.title, slide.title));
    const points = twin >= 0 ? [...new Map([...out[twin].keyPoints, ...slide.keyPoints].map((k) => [k.toLowerCase().trim(), k])).values()] : [];
    if (twin >= 0 && points.length <= 6 && slides.length - merged - 1 >= min) {
      out[twin] = { ...out[twin], keyPoints: points };
      merged++;
    } else out.push(slide);
  }
  return { slides: out, merged };
}
