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

/** Which edges a resize handle moves: -1 = left/top edge, 1 = right/bottom edge, 0 = neither. */
export type Handle = { h: -1 | 0 | 1; v: -1 | 0 | 1 };

/** The eight handles round a selected box, as in PowerPoint: four corners and four side midpoints. */
export const HANDLES: { name: string; handle: Handle; cursor: string }[] = [
  { name: "top-left", handle: { h: -1, v: -1 }, cursor: "nwse-resize" },
  { name: "top", handle: { h: 0, v: -1 }, cursor: "ns-resize" },
  { name: "top-right", handle: { h: 1, v: -1 }, cursor: "nesw-resize" },
  { name: "right", handle: { h: 1, v: 0 }, cursor: "ew-resize" },
  { name: "bottom-right", handle: { h: 1, v: 1 }, cursor: "nwse-resize" },
  { name: "bottom", handle: { h: 0, v: 1 }, cursor: "ns-resize" },
  { name: "bottom-left", handle: { h: -1, v: 1 }, cursor: "nesw-resize" },
  { name: "left", handle: { h: -1, v: 0 }, cursor: "ew-resize" }
];

/** Smallest size a box can be dragged to, in % of the slide. */
export const MIN_SIZE = 2;

/**
 * A box resized by dragging `handle` by (dx, dy): only the handle's edges move, the
 * opposite edges stay put, the moving edges snap, and a box can't flip or shrink
 * below MIN_SIZE. `keepRatio` (Shift on a corner) keeps the box's proportions.
 */
export function resizeFrom(orig: Box, handle: Handle, dx: number, dy: number, others: Box[], threshold = SNAP_THRESHOLD, keepRatio = false): Box & { guides: Guide[] } {
  const guides: Guide[] = [];
  let left = orig.x, right = orig.x + orig.width, top = orig.y, bottom = orig.y + orig.height;
  if (handle.h === 1) right += dx; else if (handle.h === -1) left += dx;
  if (handle.v === 1) bottom += dy; else if (handle.v === -1) top += dy;
  if (threshold > 0) {
    if (handle.h) {
      const edge = handle.h === 1 ? right : left;
      const s = bestSnap([edge], targets(others, "x"), threshold);
      if (s) { guides.push({ axis: "x", position: s.position }); if (handle.h === 1) right += s.delta; else left += s.delta; }
    }
    if (handle.v) {
      const edge = handle.v === 1 ? bottom : top;
      const s = bestSnap([edge], targets(others, "y"), threshold);
      if (s) { guides.push({ axis: "y", position: s.position }); if (handle.v === 1) bottom += s.delta; else top += s.delta; }
    }
  }
  // No flipping: the moving edge stops MIN_SIZE short of the fixed one.
  if (handle.h === 1) right = Math.max(right, left + MIN_SIZE); else if (handle.h === -1) left = Math.min(left, right - MIN_SIZE);
  if (handle.v === 1) bottom = Math.max(bottom, top + MIN_SIZE); else if (handle.v === -1) top = Math.min(top, bottom - MIN_SIZE);
  let width = right - left, height = bottom - top;
  if (keepRatio && handle.h && handle.v && orig.width > 0 && orig.height > 0) {
    // The bigger change decides; the other side follows, anchored at the opposite corner.
    const scale = Math.max(width / orig.width, height / orig.height);
    width = Math.max(MIN_SIZE, orig.width * scale);
    height = Math.max(MIN_SIZE, orig.height * scale);
    if (handle.h === -1) left = right - width;
    if (handle.v === -1) top = bottom - height;
    guides.length = 0;
  }
  return { x: left, y: top, width, height, guides };
}
