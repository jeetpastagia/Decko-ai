/**
 * Render → Inspect → Repair → Validate (v4 Sprint 19C, ADR-045). Before a deck is
 * delivered every slide is built ("rendered") and inspected with the layouts' own
 * text estimate. A slide that does not fit is repaired in code first — a roomier
 * layout for the same content — and the slides that still fail go to one bounded
 * AI call that shortens them (orchestrator). What still does not fit after that
 * moves, item by item, into the speaker notes: nothing is cut silently.
 * General rules only: nothing here knows about a topic, template or deck.
 */
import { buildSlide, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import type { Photo } from "@/slide-engine/schema";
import { fits, fitScore, inspectFit, type FitReport } from "@/features/quality/inspect";

export type RepairSlide = { layoutId: LayoutId; content: SlideContent; speakerNotes: string };

/**
 * Roomier layouts for the same content, best first. Item layouts share `items`;
 * "bullets" turns items into "label: text" points. Photo layouts stay photo layouts.
 */
export const ROOMIER: Partial<Record<LayoutId, LayoutId[]>> = {
  cards: ["agenda", "columns", "bullets"],
  columns: ["agenda", "cards", "bullets"],
  terms: ["agenda", "cards", "bullets"],
  agenda: ["cards", "bullets"],
  "photo-background": ["photo", "photo-left", "photo-banner"],
  "photo-banner": ["photo", "photo-left"],
  photo: ["photo-banner"],
  "photo-left": ["photo-banner"],
  "cover-split": ["cover-photo"]
};

export function inspectPlanned(p: RepairSlide, photo?: Photo): FitReport {
  return inspectFit(buildSlide(p.layoutId, p.content, sequentialIds("i"), undefined, photo ? { photo } : undefined));
}

export type LayoutRepair = { slides: RepairSlide[]; switched: number[]; failing: number[] };

/** Repair in code: each slide that does not fit takes the first roomier layout that does. */
export function repairLayouts(slides: RepairSlide[], photos: (Photo | undefined)[] = []): LayoutRepair {
  const out = [...slides];
  const switched: number[] = [];
  const failing: number[] = [];
  out.forEach((p, i) => {
    const report = inspectPlanned(p, photos[i]);
    if (fits(report)) return;
    const neighbours = new Set([out[i - 1]?.layoutId, out[i + 1]?.layoutId]);
    const options = (ROOMIER[p.layoutId] ?? []).map((layoutId) => ({ layoutId, report: inspectPlanned({ ...p, layoutId }, photos[i]) }));
    const best = options.find((o) => fits(o.report) && !neighbours.has(o.layoutId)) ?? options.find((o) => fits(o.report));
    if (best) {
      out[i] = { ...p, layoutId: best.layoutId };
      switched.push(i);
      return;
    }
    // None fits: keep the layout that comes closest, for the AI repair.
    const closest = options.filter((o) => fitScore(o.report) < fitScore(report)).sort((a, b) => fitScore(a.report) - fitScore(b.report))[0];
    if (closest) out[i] = { ...p, layoutId: closest.layoutId };
    failing.push(i);
  });
  return { slides: out, switched, failing };
}

const itemLine = (it: { label?: string; text?: string }) => [it.label, it.text].filter(Boolean).join(" — ");

/**
 * Last resort: move the last points into the speaker notes until the slide fits,
 * keeping at least two on the slide. Returns how many points moved.
 */
export function moveExtraToNotes(p: RepairSlide, photo?: Photo): { slide: RepairSlide; moved: number } {
  let slide = p;
  let moved = 0;
  const lists: ("bullets" | "items" | "leftBullets" | "rightBullets")[] = ["items", "bullets", "leftBullets", "rightBullets"];
  for (let guard = 0; guard < 12 && !fits(inspectPlanned(slide, photo)); guard++) {
    const key = lists.find((k) => (slide.content[k]?.length ?? 0) > 2);
    if (!key) break;
    const list = slide.content[key]!;
    const last = list[list.length - 1];
    const line = typeof last === "string" ? last : itemLine(last);
    slide = { ...slide, content: { ...slide.content, [key]: list.slice(0, -1) }, speakerNotes: `${slide.speakerNotes.trim()}${slide.speakerNotes.trim() ? "\n" : ""}Also: ${line}`.trim() };
    moved++;
  }
  return { slide, moved };
}

/** Text fields an AI repair may change; everything else (charts, numbers, photos) stays. */
export const REPAIRABLE = ["eyebrow", "title", "subtitle", "bullets", "leftHeading", "leftBullets", "rightHeading", "rightBullets", "items"] as const;

/** Word budget per point for a layout, so the AI knows how short "short" is. */
export function wordBudget(layoutId: LayoutId, points: number): number {
  if (layoutId === "cards" || layoutId === "columns") return points <= 3 ? 16 : 12;
  if (layoutId.startsWith("photo")) return 12;
  return points <= 3 ? 18 : 14;
}

export type RepairReport = { checked: number; switched: number; shortened: number; movedToNotes: number; remaining: number };
