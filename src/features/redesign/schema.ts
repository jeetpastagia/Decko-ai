/**
 * AI Redesign (v3 Sprint 16 part 1, ADR-036): an existing PowerPoint, read in the
 * browser, becomes a Decko deck with better structure and design, plus motion and 3D,
 * without losing content:
 *  - the AI only picks layouts and arranges the slide's own words (same slides, same order);
 *  - charts and tables are copied from the file by code (numbers are never retyped by the AI);
 *  - the original speaker notes are kept word for word, and any line that didn't make it
 *    onto the new slide is added to the notes (`keepEverything` on the server);
 *  - pictures become the user's own photos (uploaded first, when signed in).
 */
import { z } from "zod";
import { chartTypes, MotionStyle, UploadedPhoto, WorldKind } from "@/slide-engine/schema";

export type ChartType = (typeof chartTypes)[number];

export const MAX_REDESIGN_SLIDES = 40;
/** A picture smaller than this share of the slide (%) is decoration (logos, icons, bullets). */
export const MIN_PICTURE_SHARE = 6;

export const wordingModes = ["keep", "tighten"] as const;

const ImportedSlideBody = z.object({
  title: z.string().trim().max(300).default(""),
  blocks: z.array(z.object({ text: z.string().max(3000), list: z.boolean().default(false) })).max(16).default([]),
  notes: z.string().max(6000).default(""),
  table: z.array(z.array(z.string().max(300)).min(1).max(8)).min(1).max(15).optional(),
  chart: z.object({
    type: z.enum(chartTypes),
    title: z.string().max(200).default(""),
    categories: z.array(z.string().max(64)).min(1).max(200),
    series: z.array(z.object({ label: z.string().max(100), values: z.array(z.number().finite()).max(200) })).min(1).max(12)
  }).optional(),
  /** The slide's main picture, already uploaded to your photos. */
  photo: UploadedPhoto.optional(),
  /** Pictures on the original slide that are content (not decoration), uploaded or not. */
  pictures: z.number().int().min(0).max(50).default(0)
});
export type ImportedSlideBody = z.infer<typeof ImportedSlideBody>;

/** Body of POST /api/generations/redesign. */
export const RedesignRequest = z.object({
  deckTitle: z.string().trim().min(1).max(200),
  themeId: z.string().max(64).optional(),
  motion: MotionStyle.default("smooth"),
  world: WorldKind.default("off"),
  audience: z.string().trim().max(100).default(""),
  /** "keep" = your wording, only restructured; "tighten" = shorter, clearer wording (same facts). */
  wording: z.enum(wordingModes).default("keep"),
  slides: z.array(ImportedSlideBody).min(1).max(MAX_REDESIGN_SLIDES)
});
export type RedesignRequest = z.infer<typeof RedesignRequest>;

/** What the browser shows after the redesign: what was kept and where. */
export const RedesignReport = z.object({
  slides: z.number().int(),
  charts: z.number().int(),
  tables: z.number().int(),
  photos: z.number().int(),
  /** Lines that didn't fit on the new slide and went into its speaker notes. */
  movedToNotes: z.number().int()
});
export type RedesignReport = z.infer<typeof RedesignReport>;

/** Pictures worth keeping on a slide: big enough to be content, largest first. */
export const contentPictures = <T extends { share: number }>(pictures: T[]) => pictures.filter((p) => p.share >= MIN_PICTURE_SHARE);

type Imported = {
  title: string;
  slides: { title: string; blocks: { text: string; list: boolean }[]; notes: string; table?: string[][]; chart?: { type: ChartType; title: string; categories: string[]; series: { label: string; values: number[] }[] }; pictures: { share: number }[] }[];
};

/** The request for an imported deck (first MAX_REDESIGN_SLIDES slides), clipped to the limits. */
export function redesignBody(
  deck: Imported,
  options: { deckTitle?: string; themeId?: string; motion: RedesignRequest["motion"]; world: RedesignRequest["world"]; audience?: string; wording: RedesignRequest["wording"] },
  photos: ReadonlyMap<number, z.infer<typeof UploadedPhoto>> = new Map()
): RedesignRequest {
  return {
    deckTitle: (options.deckTitle?.trim() || deck.title || "Imported presentation").slice(0, 200),
    ...(options.themeId ? { themeId: options.themeId } : {}),
    motion: options.motion,
    world: options.world,
    audience: (options.audience ?? "").trim().slice(0, 100),
    wording: options.wording,
    slides: deck.slides.slice(0, MAX_REDESIGN_SLIDES).map((s, i) => {
      const table = s.table?.slice(0, 15).map((r) => (r.length ? r : [""]).slice(0, 8).map((c) => c.slice(0, 300)));
      const chart = s.chart && s.chart.categories.length ? {
        type: s.chart.type, title: s.chart.title.slice(0, 200),
        categories: s.chart.categories.slice(0, 200).map((c) => c.slice(0, 64)),
        series: s.chart.series.slice(0, 12).map((x) => ({ label: x.label.slice(0, 100), values: x.values.slice(0, 200) }))
      } : undefined;
      const photo = photos.get(i);
      return {
        title: s.title.slice(0, 300),
        blocks: s.blocks.slice(0, 16).map((b) => ({ text: b.text.slice(0, 3000), list: b.list })),
        notes: s.notes.slice(0, 6000),
        ...(table?.length ? { table } : {}),
        ...(chart ? { chart } : {}),
        ...(photo ? { photo } : {}),
        pictures: Math.min(50, contentPictures(s.pictures).length)
      };
    })
  };
}
