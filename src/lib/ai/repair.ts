/**
 * Render → Inspect → Repair → Validate (v4 Sprint 19C, ADR-045). Before a deck is
 * delivered every slide is built ("rendered") and inspected with the layouts' own
 * text estimate. A slide that does not fit takes a roomier layout for the same
 * content. Since v4 Sprint 20A (ADR-046) nothing is ever shortened, cut or moved to
 * the notes to fit a box: the content stays whole and the user adjusts if needed.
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
    // None fits: keep the layout that comes closest; the content stays whole (v4 Sprint 20A).
    const closest = options.filter((o) => fitScore(o.report) < fitScore(report)).sort((a, b) => fitScore(a.report) - fitScore(b.report))[0];
    if (closest) out[i] = { ...p, layoutId: closest.layoutId };
    failing.push(i);
  });
  // A switch can leave the same layout twice in a row (v4 Sprint 22): one of the two
  // takes another roomy layout that also fits and differs from both its neighbours.
  for (let i = 2; i < out.length - 1; i++) {
    if (out[i].layoutId !== out[i - 1].layoutId) continue;
    for (const j of [i, i - 1]) {
      const free = (l: LayoutId) => l !== out[j - 1]?.layoutId && l !== out[j + 1]?.layoutId;
      const next = (ROOMIER[out[j].layoutId] ?? []).find((l) => free(l) && fits(inspectPlanned({ ...out[j], layoutId: l }, photos[j])));
      if (next) {
        out[j] = { ...out[j], layoutId: next };
        if (!switched.includes(j)) switched.push(j);
        break;
      }
    }
  }
  return { slides: out, switched, failing };
}

export type RepairReport = { checked: number; switched: number; remaining: number };
