/**
 * The small source line at the bottom of a slide (v4 Sprint 20B, ADR-047), drawn by the
 * renderer and the PowerPoint export from the slide's own sources — so it follows the
 * Sources panel, layout switches and rewrites without being a text box of its own.
 */
import type { Slide, SourceReference } from "./schema";

/** Layouts where the line would sit on a photo or isn't needed. */
const NO_LINE = new Set(["title", "cover-photo", "photo-background", "section", "closing", "sources"]);

const site = (url: string | undefined) => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

/** "britannica.com", or the file's or page's title when there is no address. */
export function sourceName(s: Pick<SourceReference, "title" | "url" | "publisher">): string {
  const name = s.publisher?.trim() || site(s.url) || s.title.trim();
  return name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name;
}

/** "Source: britannica.com" / "Sources: nasa.gov, esa.int +2", or null when the slide shows none. */
export function sourceLineText(slide: Pick<Slide, "layoutId" | "sources" | "showSources">): string | null {
  if (!slide.showSources || !slide.sources.length || NO_LINE.has(slide.layoutId)) return null;
  const names = [...new Set(slide.sources.map(sourceName).filter(Boolean))];
  if (!names.length) return null;
  const shown = names.slice(0, 3).join(", ");
  return `${names.length > 1 ? "Sources" : "Source"}: ${shown}${names.length > 3 ? ` +${names.length - 3}` : ""}`;
}

/** Where the line sits, in % of the slide: bottom right; left of a Brand Kit logo when there is one. */
export function sourceLineBox(hasLogo: boolean): { right: number; bottom: number; width: number; height: number } {
  return hasLogo ? { right: 21, bottom: 2.4, width: 32, height: 3.4 } : { right: 3, bottom: 2.4, width: 40, height: 3.4 };
}
