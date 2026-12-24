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
