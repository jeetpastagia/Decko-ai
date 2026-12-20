/**
 * Converts lenient model output into content that fits layout budgets.
 * Trims rather than rejects, and falls back to a safer layout when the chosen
 * one lacks the fields it needs.
 */
import type { LayoutId, SlideContent } from "@/slide-engine/layouts";
import type { AISlide } from "@/features/generation/schemas";

/** Shorten at a word boundary and add an ellipsis. */
export function clip(value: string | undefined, max: number): string | undefined {
  if (value === undefined) return undefined;
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

function clipList(values: string[] | undefined, maxItems: number, maxLength: number): string[] | undefined {
  const list = (values ?? []).map((v) => clip(v, maxLength)).filter((v): v is string => Boolean(v)).slice(0, maxItems);
  return list.length ? list : undefined;
}

export function fitContent(raw: AISlide["content"]): SlideContent {
  return {
    eyebrow: clip(raw.eyebrow, 60),
    title: clip(raw.title, 120) ?? "Untitled",
    subtitle: clip(raw.subtitle, 240),
    bullets: clipList(raw.bullets, 6, 160),
    leftHeading: clip(raw.leftHeading, 60),
    leftBullets: clipList(raw.leftBullets, 5, 120),
    rightHeading: clip(raw.rightHeading, 60),
    rightBullets: clipList(raw.rightBullets, 5, 120),
    stat: clip(raw.stat, 16),
    attribution: clip(raw.attribution, 120),
    imageQuery: clip(raw.imageQuery, 100)
  };
}

/** Digits in a stat like "40%", "3×" or "1,200" → "40", "3", "1200". */
const statDigits = (stat: string) => stat.replace(/[^0-9.]/g, "").replace(/^\.+|\.+$/g, "");

/**
 * A big-number slide is allowed only when the number already appears in text the
 * user supplied or approved (topic + outline). Stops the AI inventing statistics.
 */
export function isGroundedStat(stat: string | undefined, sourceText: string): boolean {
  const digits = stat ? statDigits(stat) : "";
  if (!digits) return false;
  const escaped = digits.replace(/\./g, "\\.");
  return new RegExp(`(^|[^0-9.])${escaped}(?![0-9])`).test(sourceText.replace(/(\d),(?=\d{3})/g, "$1"));
}

/**
 * Bookend layouts belong to fixed positions: "title" only opens the deck and
 * "closing" only ends it. Elsewhere they are swapped for neutral layouts.
 */
export function fitPosition(layoutId: LayoutId, content: SlideContent, index: number, total: number): { layoutId: LayoutId; content: SlideContent } {
  const isFirst = index === 0;
  const isLast = index === total - 1;
  if (isFirst && layoutId !== "title") {
    return { layoutId: "title", content: { ...content, subtitle: content.subtitle ?? content.bullets?.[0] } };
  }
  if (!isFirst && layoutId === "title") return { layoutId: "section", content };
  if (!isLast && layoutId === "closing") {
    return { layoutId: "bullets", content: { ...content, bullets: content.bullets ?? (content.subtitle ? [content.subtitle] : undefined), subtitle: undefined } };
  }
  return { layoutId, content };
}

/** Section numbers ("02") belong only on section slides; elsewhere the label is dropped. */
export function tidyEyebrow(layoutId: LayoutId, content: SlideContent): SlideContent {
  return layoutId !== "section" && content.eyebrow && /^[\d\s.#-]+$/.test(content.eyebrow) ? { ...content, eyebrow: undefined } : content;
}

/** Pick a layout that can actually show the content. */
export function fitLayout(layoutId: LayoutId, content: SlideContent, index: number, sourceText = ""): { layoutId: LayoutId; content: SlideContent } {
  switch (layoutId) {
    case "stat":
      return isGroundedStat(content.stat, sourceText)
        ? { layoutId, content }
        : { layoutId: "bullets", content: { ...content, stat: undefined, subtitle: undefined, bullets: content.bullets ?? (content.subtitle ? [content.subtitle] : undefined) } };
    case "two-column":
      return content.leftBullets && content.rightBullets ? { layoutId, content } : { layoutId: "bullets", content: { ...content, bullets: content.bullets ?? [...(content.leftBullets ?? []), ...(content.rightBullets ?? [])] } };
    case "photo":
      // Needs words to search for and something to say beside the photo.
      return content.imageQuery && content.bullets?.length
        ? { layoutId, content: { ...content, bullets: content.bullets.slice(0, 4) } }
        : { layoutId: "bullets", content };
    case "section":
      return { layoutId, content: { ...content, eyebrow: clip(content.eyebrow, 4) ?? String(index + 1).padStart(2, "0") } };
    default:
      return { layoutId, content };
  }
}
