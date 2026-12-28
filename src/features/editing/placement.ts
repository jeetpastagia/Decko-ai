/**
 * Where a newly inserted object goes (Sprint 20C part 2, D07): into the largest free
 * area of the slide, so a new chart never lands on the title or the points. If the
 * slide has no room for it at a usable size, the caller puts it on a new slide.
 */
import type { SlideElement, TextElement } from "@/slide-engine/schema";
import { inkBox } from "@/features/quality/health-check";

type Box = { x: number; y: number; width: number; height: number };

/** Slide margin and the gap kept from other things, in % of the slide. */
const MARGIN = 4;
const GAP = 3;
/** Smaller than this share of its normal size, the new object is too cramped to use. */
const MIN_SCALE = 0.6;

/** Things on the slide a new object must not cover (not backdrops, washes or decoration). */
function isObstacle(el: SlideElement): boolean {
  if (el.width * el.height >= 6000) return false; // a full-slide photo or wash
  if (el.type === "text") return Boolean(el.content.trim());
  return el.type !== "shape";
}

function roomy(el: TextElement): Box {
  const ink = inkBox(el);
  const width = Math.min(el.width, ink.width * 1.2);
  const x = el.style.align === "left" ? ink.x : el.style.align === "right" ? ink.x + ink.width - width : ink.x - (width - ink.width) / 2;
  return { ...ink, x: Math.max(el.x, x), width };
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * `el` moved (and if needed scaled down, keeping its shape) into the largest free area,
 * or null when no free area holds it at a usable size.
 */
export function placeInFreeSpace<T extends SlideElement>(elements: SlideElement[], el: T): T | null {
  // Text counts where its letters are (a short list leaves its box's lower part free),
  // the same measure the overlap check uses, so a placed object is never flagged.
  // The letter-width estimate runs a little short, so text gets 20% more room (within its box).
  const blocks = elements.filter(isObstacle).map((e) => (e.type === "text" ? roomy(e) : e))
    .map((b) => ({ x: b.x - GAP, y: b.y - GAP, width: b.width + 2 * GAP, height: b.height + 2 * GAP }));
  if (!blocks.some((b) => overlaps(b, el))) return el;
  const xs = [MARGIN, 100 - MARGIN, ...blocks.flatMap((b) => [b.x, b.x + b.width])].filter((v) => v >= MARGIN && v <= 100 - MARGIN);
  const ys = [MARGIN, 100 - MARGIN, ...blocks.flatMap((b) => [b.y, b.y + b.height])].filter((v) => v >= MARGIN && v <= 100 - MARGIN);
  const ux = [...new Set(xs)].sort((a, b) => a - b);
  const uy = [...new Set(ys)].sort((a, b) => a - b);
  let best: { box: Box; scale: number } | null = null;
  for (let i = 0; i < ux.length; i++) for (let j = i + 1; j < ux.length; j++) {
    for (let k = 0; k < uy.length; k++) for (let l = k + 1; l < uy.length; l++) {
      const area = { x: ux[i], y: uy[k], width: ux[j] - ux[i], height: uy[l] - uy[k] };
      if (blocks.some((b) => overlaps(b, area))) continue;
      const scale = Math.min(1, area.width / el.width, area.height / el.height);
      // The biggest fit wins; on a tie, the one higher up and further left (reading order).
      if (!best || scale > best.scale + 1e-6 || (Math.abs(scale - best.scale) <= 1e-6 && area.width * area.height > best.box.width * best.box.height)) best = { box: area, scale };
    }
  }
  if (!best || best.scale < MIN_SCALE) return null;
  const width = Math.round(el.width * best.scale * 10) / 10;
  const height = Math.round(el.height * best.scale * 10) / 10;
  const x = Math.round((best.box.x + (best.box.width - width) / 2) * 10) / 10;
  const y = Math.round((best.box.y + (best.box.height - height) / 2) * 10) / 10;
  return { ...el, x, y, width, height };
}
