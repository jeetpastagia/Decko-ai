/**
 * Deck structure planner (v4 Sprint 18, ADR-042). The free model tends to repeat
 * plain bullet slides and the same layout, so code shapes the deck's rhythm after
 * the AI has written it — content is never changed, only how it is drawn:
 *  - at most one plain bullet slide in four content slides (the rest become cards
 *    or a numbered list);
 *  - never the same layout on two slides in a row (slides 2 and 3 always differ);
 *  - photos alternate sides.
 *  - (v4 Sprint 19B) numbered cards at most twice (three times from 13 slides), and
 *    photo slides rotate through right, banner, left and background placements.
 * Pure and deterministic. The first and last slides are left alone.
 */
import { iconsFor } from "@/slide-engine/icons";
import { bulletsToItems, isPhotoLayout, type LayoutId, type SlideContent, type SlideItem } from "@/slide-engine/layouts";

type Planned = { layoutId: LayoutId; content: SlideContent };

const itemsOf = (c: SlideContent): SlideItem[] => (c.items?.length ? c.items : bulletsToItems(c.bullets));
const labelled = (items: SlideItem[]) => items.every((it) => it.label && it.text);

/** Other layouts that can show the same content, best first. */
function alternatives(p: Planned): LayoutId[] {
  const items = itemsOf(p.content);
  const n = items.length;
  // Numbered cards also work with text only (no label); labelled points look best.
  // Headings without text next to text without a heading would be empty cards (Sprint 22).
  const mixed = items.some((it) => it.label && !it.text) && items.some((it) => it.text);
  const canCards = n >= 2 && n <= 6 && !mixed;
  const canAgenda = n >= 2 && n <= 8;
  const canColumns = n >= 2 && n <= 4 && labelled(items);
  switch (p.layoutId) {
    case "bullets": return labelled(items) ? [...(canCards ? ["cards" as const] : []), ...(canAgenda ? ["agenda" as const] : [])] : [...(canAgenda ? ["agenda" as const] : []), ...(canCards ? ["cards" as const] : [])];
    case "cards": return [...(canAgenda ? ["agenda" as const] : []), ...(canColumns ? ["columns" as const] : [])];
    case "agenda": return [...(canCards ? ["cards" as const] : []), ...(canColumns ? ["columns" as const] : [])];
    case "columns": return [...(canCards ? ["cards" as const] : []), ...(canAgenda ? ["agenda" as const] : [])];
    case "terms": return canAgenda ? ["agenda"] : [];
    case "photo": return ["photo-left", "photo-banner"];
    case "photo-left": return ["photo", "photo-banner"];
    case "photo-banner": return ["photo", "photo-left"];
    case "photo-background": return ["photo", "photo-left"];
    default: return [];
  }
}

function convert<T extends Planned>(p: T, layoutId: LayoutId): T {
  if (isPhotoLayout(layoutId)) return { ...p, layoutId };
  const items = itemsOf(p.content).slice(0, layoutId === "agenda" ? 8 : layoutId === "columns" ? 4 : 6);
  // Cards get icons (all or none, Sprint 20C); other layouts don't show them.
  const icons = layoutId === "cards" ? iconsFor(items) : undefined;
  return { ...p, layoutId, content: { ...p.content, items: items.map((it, i) => ({ ...it, icon: icons?.[i] })) } };
}

export function planStructure<T extends Planned>(planned: T[]): T[] {
  const out = [...planned];
  const last = out.length - 1;
  const content = Array.from({ length: Math.max(0, out.length - 2) }, (_, k) => k + 1);
  const neighbours = (i: number) => [out[i - 1]?.layoutId, out[i + 1]?.layoutId];
  const pick = (i: number) => alternatives(out[i]).find((l) => !neighbours(i).includes(l));

  // 1. Few plain bullet slides: keep the first, turn the extra ones into cards or a numbered list.
  const maxBullets = Math.max(1, Math.floor(content.length / 4));
  let bullets = 0;
  for (const i of content) {
    if (out[i].layoutId !== "bullets") continue;
    if (++bullets <= maxBullets) continue;
    const next = pick(i);
    if (next) out[i] = convert(out[i], next);
  }

  // 2. Never the same layout twice in a row.
  for (const i of content) {
    if (i === last || out[i].layoutId !== out[i - 1].layoutId) continue;
    const next = pick(i);
    if (next) out[i] = convert(out[i], next);
  }

  // 3. The same card design at most twice (three times in long decks): the rest become a list or columns.
  const maxCards = content.length > 12 ? 3 : 2;
  let cards = 0;
  for (const i of content) {
    if (out[i].layoutId !== "cards" || ++cards <= maxCards) continue;
    const next = pick(i);
    if (next) out[i] = convert(out[i], next);
  }

  // 4. Photo slides rotate placements: right, banner, left, background (background only for 1–3 short points).
  const cycle: LayoutId[] = ["photo", "photo-banner", "photo-left", "photo-background"];
  let photos = 0;
  for (const i of content) {
    if (!["photo", "photo-left", "photo-banner", "photo-background"].includes(out[i].layoutId)) continue;
    const fits = (l: LayoutId) => l !== "photo-background" || backgroundFits(out[i].content);
    let placed: LayoutId = "photo";
    for (let k = 0; k < cycle.length; k++) {
      const l = cycle[(photos + k) % cycle.length];
      if (fits(l) && l !== out[i - 1]?.layoutId) { placed = l; break; }
    }
    photos++;
    out[i] = { ...out[i], layoutId: placed };
  }
  return out;
}

/** Text over a full photo must be short: 1–3 points of at most 16 words. */
export const backgroundFits = (c: SlideContent) => {
  const points = c.bullets ?? [];
  return points.length >= 1 && points.length <= 3 && points.every((b) => b.split(/\s+/).length <= 16);
};
