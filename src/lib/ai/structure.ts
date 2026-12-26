/**
 * Deck structure planner (v4 Sprint 18, ADR-042). The free model tends to repeat
 * plain bullet slides and the same layout, so code shapes the deck's rhythm after
 * the AI has written it — content is never changed, only how it is drawn:
 *  - at most one plain bullet slide in four content slides (the rest become cards
 *    or a numbered list);
 *  - never the same layout on two slides in a row (slides 2 and 3 always differ);
 *  - photos alternate sides.
 * Pure and deterministic. The first and last slides are left alone.
 */
import { bulletsToItems, type LayoutId, type SlideContent, type SlideItem } from "@/slide-engine/layouts";

type Planned = { layoutId: LayoutId; content: SlideContent };

const itemsOf = (c: SlideContent): SlideItem[] => (c.items?.length ? c.items : bulletsToItems(c.bullets));
const labelled = (items: SlideItem[]) => items.every((it) => it.label && it.text);

/** Other layouts that can show the same content, best first. */
function alternatives(p: Planned): LayoutId[] {
  const items = itemsOf(p.content);
  const n = items.length;
  // Numbered cards also work with text only (no label); labelled points look best.
  const canCards = n >= 2 && n <= 6;
  const canAgenda = n >= 2 && n <= 8;
  const canColumns = n >= 2 && n <= 4 && labelled(items);
  switch (p.layoutId) {
    case "bullets": return labelled(items) ? [...(canCards ? ["cards" as const] : []), ...(canAgenda ? ["agenda" as const] : [])] : [...(canAgenda ? ["agenda" as const] : []), ...(canCards ? ["cards" as const] : [])];
    case "cards": return [...(canAgenda ? ["agenda" as const] : []), ...(canColumns ? ["columns" as const] : [])];
    case "agenda": return [...(canCards ? ["cards" as const] : []), ...(canColumns ? ["columns" as const] : [])];
    case "columns": return [...(canCards ? ["cards" as const] : []), ...(canAgenda ? ["agenda" as const] : [])];
    case "terms": return canAgenda ? ["agenda"] : [];
    case "photo": return ["photo-left"];
    case "photo-left": return ["photo"];
    default: return [];
  }
}

function convert<T extends Planned>(p: T, layoutId: LayoutId): T {
  if (layoutId === "photo" || layoutId === "photo-left") return { ...p, layoutId };
  return { ...p, layoutId, content: { ...p.content, items: itemsOf(p.content).slice(0, layoutId === "agenda" ? 8 : layoutId === "columns" ? 4 : 6) } };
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

  // 3. Photos alternate sides, starting on the right.
  let photos = 0;
  for (const i of content) {
    if (out[i].layoutId !== "photo" && out[i].layoutId !== "photo-left") continue;
    out[i] = { ...out[i], layoutId: photos++ % 2 === 0 ? "photo" : "photo-left" };
  }
  return out;
}
