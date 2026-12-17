/**
 * Snapping while dragging: pulls an element's edges or centre onto the slide's
 * edges and centre lines, and onto the edges and centres of other elements.
 * Works in slide percentages (0–100), the same units as element geometry.
 */

export type Box = { x: number; y: number; width: number; height: number };
export type Guide = { axis: "x" | "y"; position: number };

/** How close (in % of the slide) an edge must be before it snaps. */
export const SNAP_THRESHOLD = 1;

function targets(others: Box[], axis: "x" | "y"): number[] {
  const out = [0, 50, 100];
  for (const o of others) {
    const start = axis === "x" ? o.x : o.y;
    const size = axis === "x" ? o.width : o.height;
    out.push(start, start + size / 2, start + size);
  }
  return out;
}

/** Best offset that brings one of `points` onto a target, if any is within the threshold. */
function bestSnap(points: number[], candidates: number[], threshold: number): { delta: number; position: number } | null {
  let best: { delta: number; position: number } | null = null;
  for (const p of points) {
    for (const t of candidates) {
      const delta = t - p;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, position: t };
    }
  }
  return best;
}

/** Snap a moved box: tries its left/centre/right and top/middle/bottom. */
export function snapMove(box: Box, others: Box[], threshold = SNAP_THRESHOLD): { x: number; y: number; guides: Guide[] } {
  const guides: Guide[] = [];
  const sx = bestSnap([box.x, box.x + box.width / 2, box.x + box.width], targets(others, "x"), threshold);
  const sy = bestSnap([box.y, box.y + box.height / 2, box.y + box.height], targets(others, "y"), threshold);
  if (sx) guides.push({ axis: "x", position: sx.position });
  if (sy) guides.push({ axis: "y", position: sy.position });
  return { x: box.x + (sx?.delta ?? 0), y: box.y + (sy?.delta ?? 0), guides };
}

/** Snap a resized box: only its right and bottom edges move. */
export function snapResize(box: Box, others: Box[], threshold = SNAP_THRESHOLD): { width: number; height: number; guides: Guide[] } {
  const guides: Guide[] = [];
  const sx = bestSnap([box.x + box.width], targets(others, "x"), threshold);
  const sy = bestSnap([box.y + box.height], targets(others, "y"), threshold);
  if (sx) guides.push({ axis: "x", position: sx.position });
  if (sy) guides.push({ axis: "y", position: sy.position });
  return { width: box.width + (sx?.delta ?? 0), height: box.height + (sy?.delta ?? 0), guides };
}
