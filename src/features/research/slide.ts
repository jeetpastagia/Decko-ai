/**
 * The Sources slide(s) at the end of a researched deck (v3 Sprint 16 part 2, ADR-037).
 * Each source is its own text box, so a web source can link to its page.
 */
import type { Slide, SourceReference, TextElement } from "@/slide-engine/schema";
import { sourceLine } from "./sources";

export const SOURCES_LAYOUT = "sources";
export const SOURCES_PER_SLIDE = 8;

/** True for a slide Decko built to list the deck's sources. */
export const isSourcesSlide = (slide: Pick<Slide, "layoutId">) => slide.layoutId === SOURCES_LAYOUT;

const box = (id: string, content: string, y: number, height: number, role: TextElement["role"], style: Partial<TextElement["style"]>, href?: string): TextElement => ({
  id,
  type: "text",
  content,
  role,
  x: 8,
  y,
  width: 84,
  height,
  style: { fontFamilyToken: "body", fontSize: 16, fontWeight: 400, colorToken: "text", align: "left", verticalAlign: "middle", lineHeight: 1.2, ...style },
  ...(href ? { href } : {})
});

/** Slides listing `sources` (numbered 1…), at most SOURCES_PER_SLIDE per slide. */
export function buildSourcesSlides(sources: SourceReference[], makeId: () => string, title = "Sources"): Slide[] {
  const slides: Slide[] = [];
  for (let start = 0; start < sources.length; start += SOURCES_PER_SLIDE) {
    const page = sources.slice(start, start + SOURCES_PER_SLIDE);
    const heading = sources.length > SOURCES_PER_SLIDE ? `${title} (${slides.length + 1}/${Math.ceil(sources.length / SOURCES_PER_SLIDE)})` : title;
    const elements: TextElement[] = [
      box(makeId(), heading, 9, 14, "title", { fontFamilyToken: "heading", fontSize: 40, fontWeight: 700, verticalAlign: "bottom" }),
      ...page.map((s, i) =>
        box(makeId(), sourceLine(s, start + i + 1).slice(0, 5000), 28 + i * 8.4, 7.4, "body", { fontSize: 15, ...(s.url ? { colorToken: "accent", underline: true } : { colorToken: "muted" }) }, s.url)
      )
    ];
    slides.push({ id: makeId(), layoutId: SOURCES_LAYOUT, elements, speakerNotes: "Where this presentation's facts come from. While presenting, click a source to open it.", sources: page });
  }
  return slides;
}
