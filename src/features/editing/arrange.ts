/**
 * Align and distribute (v3 Sprint 13, owner review page 5). Pure helpers that
 * turn a selection into `move_elements` moves. Units are slide percentages.
 */
import type { SlideElement } from "@/slide-engine/schema";

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "bottom";
type Move = { elementId: string; x: number; y: number };
type Box = Pick<SlideElement, "id" | "x" | "y" | "width" | "height">;

const r = (v: number) => Math.round(v * 100) / 100;

/** The box around all elements. */
export function boundsOf(els: Box[]) {
  const x = Math.min(...els.map((e) => e.x));
  const y = Math.min(...els.map((e) => e.y));
  return { x, y, width: Math.max(...els.map((e) => e.x + e.width)) - x, height: Math.max(...els.map((e) => e.y + e.height)) - y };
}

/**
 * Align to the selection's box, or to the slide when only one element is
 * selected (e.g. centre a title on the slide).
 */
export function alignMoves(els: Box[], edge: AlignEdge): Move[] {
  if (!els.length) return [];
  const b = els.length === 1 ? { x: 0, y: 0, width: 100, height: 100 } : boundsOf(els);
  return els.map((e) => {
    let { x, y } = e;
    if (edge === "left") x = b.x;
    if (edge === "center") x = b.x + (b.width - e.width) / 2;
    if (edge === "right") x = b.x + b.width - e.width;
    if (edge === "top") y = b.y;
    if (edge === "middle") y = b.y + (b.height - e.height) / 2;
    if (edge === "bottom") y = b.y + b.height - e.height;
    return { elementId: e.id, x: r(x), y: r(y) };
  });
}

/** Equal gaps between 3+ elements, keeping the first and last where they are. */
export function distributeMoves(els: Box[], axis: "horizontal" | "vertical"): Move[] {
  if (els.length < 3) return [];
  const pos = axis === "horizontal" ? "x" : "y";
  const size = axis === "horizontal" ? "width" : "height";
  const sorted = [...els].sort((a, b) => a[pos] - b[pos]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = last[pos] + last[size] - first[pos];
  const total = sorted.reduce((s, e) => s + e[size], 0);
  const gap = (span - total) / (sorted.length - 1);
  let at = first[pos];
  return sorted.map((e) => {
    const move = { elementId: e.id, x: e.x, y: e.y };
    move[pos] = r(at);
    at += e[size] + gap;
    return move;
  });
}

/** Everything that belongs with `id`: its whole group, or just itself. */
export function withGroup(elements: SlideElement[], id: string): string[] {
  const el = elements.find((e) => e.id === id);
  if (!el?.groupId) return el ? [id] : [];
  return elements.filter((e) => e.groupId === el.groupId).map((e) => e.id);
}

/**
 * What a click on an element selects. A see-through shape laid over a photo (a cover's
 * dark wash) belongs to the background: clicking it selects the photo underneath, so
 * the photo can be changed. Anything else selects itself.
 */
export function clickTarget(elements: SlideElement[], el: SlideElement): SlideElement {
  if (el.type !== "shape" || el.opacity === undefined || el.opacity >= 1) return el;
  const z = (e: SlideElement) => e.zIndex ?? elements.indexOf(e);
  const covers = (e: SlideElement) => e.x <= el.x + 0.5 && e.y <= el.y + 0.5 && e.x + e.width >= el.x + el.width - 0.5 && e.y + e.height >= el.y + el.height - 0.5;
  const photo = elements.filter((e) => e.type === "image" && z(e) < z(el) && covers(e)).sort((a, b) => z(b) - z(a))[0];
  return photo ?? el;
}

/**
 * Elements caught by a box dragged on the slide's background (in % of the slide):
 * every unlocked element the box touches, except full-slide backgrounds (photos and
 * washes that fill the slide), with groups selected whole.
 */
export function elementsInBox(elements: SlideElement[], box: { x: number; y: number; width: number; height: number }): string[] {
  const background = (e: SlideElement) => e.width >= 99 && e.height >= 99;
  const touches = (e: SlideElement) => e.x < box.x + box.width && e.x + e.width > box.x && e.y < box.y + box.height && e.y + e.height > box.y;
  const hit = elements.filter((e) => !e.locked && !background(e) && touches(e));
  return [...new Set(hit.flatMap((e) => withGroup(elements, e.id)))];
}
