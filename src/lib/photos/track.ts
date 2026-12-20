import "server-only";
import type { Slide } from "@/slide-engine/schema";
import { trackDownload } from "./unsplash";

/** Report every photo placed on these slides to Unsplash (API guideline). */
export function trackSlidePhotos(slides: Slide[]): void {
  const ids = new Set<string>();
  for (const slide of slides) for (const el of slide.elements) if (el.type === "image" && el.photo) ids.add(el.photo.id);
  for (const id of ids) trackDownload(id);
}
