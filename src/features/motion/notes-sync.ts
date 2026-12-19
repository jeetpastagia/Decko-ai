/**
 * Builds that follow the speaker notes (v2, Sprint 8). If the notes talk about
 * the right column before the left one, the right column builds first, so each
 * click reveals what the presenter is about to say. Pure and deterministic;
 * a slide is only changed when the notes clearly decide the order.
 */
import type { Slide, SlideElement } from "@/slide-engine/schema";
import { listLines } from "./engine";

const STOP = new Set(
  ("about above after again also because been before being below between both could does doing down during each from further have having here " +
    "into itself just more most other over same should some such than that their them then there these they this those through under until very " +
    "what when where which while will with would your yours ours slide slides talk show shows let lets look next first second").split(" ")
);

/** Meaningful words (4+ letters, any language's letters), lightly normalised. */
export function keywords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (raw.length < 4 || STOP.has(raw)) continue;
    out.add(raw.length > 4 && raw.endsWith("s") ? raw.slice(0, -1) : raw);
  }
  return out;
}

const textOf = (els: SlideElement[]) => els.map((e) => (e.type === "text" ? e.content : "")).join(" ");
const span = (el: SlideElement) => (el.build?.byItem ? Math.max(1, listLines(el).length) : 1);

/**
 * Re-orders build groups (elements sharing a click) to match the order the
 * notes first mention them. Returns the same slide object when nothing changes.
 */
export function syncBuildsToNotes(slide: Slide): Slide {
  const built = slide.elements.filter((e) => e.build);
  const steps = [...new Set(built.map((e) => e.build!.step))].sort((a, b) => a - b);
  if (steps.length < 2 || !slide.speakerNotes.trim()) return slide;

  const groups = steps.map((step) => {
    const els = built.filter((e) => e.build!.step === step);
    return { step, els, words: keywords(textOf(els)), first: Infinity };
  });
  const sentences = slide.speakerNotes.split(/[.!?;\n]+/).map(keywords).filter((w) => w.size);

  sentences.forEach((sentence, i) => {
    const scores = groups.map((g) => [...g.words].filter((w) => sentence.has(w)).length);
    const best = Math.max(...scores);
    if (best === 0 || scores.filter((s) => s === best).length > 1) return; // no clear winner
    const g = groups[scores.indexOf(best)];
    if (g.first === Infinity) g.first = i;
  });

  const matched = groups.filter((g) => g.first !== Infinity).sort((a, b) => a.first - b.first);
  if (matched.length < 2) return slide;
  const order = [...matched, ...groups.filter((g) => g.first === Infinity)];
  if (order.every((g, i) => g === groups[i])) return slide;

  // New consecutive steps, leaving room for one-line-per-click lists.
  const newStep = new Map<string, number>();
  let cursor = 1;
  for (const g of order) {
    for (const el of g.els) newStep.set(el.id, cursor);
    cursor += Math.max(...g.els.map(span));
  }
  return {
    ...slide,
    elements: slide.elements.map((el) => (el.build && newStep.has(el.id) ? { ...el, build: { ...el.build, step: Math.min(30, newStep.get(el.id)!) } } : el))
  };
}
