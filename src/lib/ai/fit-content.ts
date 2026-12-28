/**
 * Converts lenient model output into content that fits layout budgets.
 * Trims rather than rejects, and falls back to a safer layout when the chosen
 * one lacks the fields it needs.
 */
import { bulletsToItems, isCoverLayout, isItemLayout, TEXT_MAX, type LayoutId, type SlideContent, type SlideItem } from "@/slide-engine/layouts";
import { backgroundFits } from "./structure";
import type { AISlide } from "@/features/generation/schemas";

/** Shorten at a word boundary and add an ellipsis. */
export function clip(value: string | undefined, max: number): string | undefined {
  if (value === undefined) return undefined;
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  if (clean.length <= max) return clean;
  // Whole sentences when they fill at least half the room (no "…" mid-sentence; v4 Sprint 19C).
  const sentences = clean.slice(0, max).match(/^.*[.!?।](?=\s)/u)?.[0];
  if (sentences && sentences.length >= max * 0.5) return sentences;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

function clipList(values: string[] | undefined, maxItems: number, maxLength: number): string[] | undefined {
  const list = (values ?? []).map((v) => clip(v, maxLength)).filter((v): v is string => Boolean(v)).slice(0, maxItems);
  return list.length ? list : undefined;
}

/**
 * 7–8 bullets don't fit a bullet list (6 at most): they become a numbered agenda list that
 * keeps every point (owner's full-content rule, Sprint 20B). Other slides are unchanged.
 */
export function manyPoints<T extends { layoutId: string; content: AISlide["content"] }>(slide: T): T {
  const bullets = slide.content.bullets ?? [];
  if (bullets.length <= 6 || slide.content.items?.length || slide.content.diagram || slide.content.chart || slide.content.table) return slide;
  return { ...slide, layoutId: "agenda", content: { ...slide.content, bullets: undefined, items: bulletsToItems(bullets.slice(0, 8)) } };
}

export function fitContent(raw: AISlide["content"]): SlideContent {
  return {
    eyebrow: clip(raw.eyebrow, 60),
    title: clip(raw.title, 120) ?? "Untitled",
    subtitle: clip(raw.subtitle, 400),
    bullets: clipList(raw.bullets, 6, TEXT_MAX.bullet),
    leftHeading: clip(raw.leftHeading, 60),
    leftBullets: clipList(raw.leftBullets, 5, TEXT_MAX.side),
    rightHeading: clip(raw.rightHeading, 60),
    rightBullets: clipList(raw.rightBullets, 5, TEXT_MAX.side),
    stat: clip(raw.stat, 16),
    attribution: clip(raw.attribution, 120),
    imageQuery: clip(raw.imageQuery, 100),
    ...fitItems(raw.items),
    ...fitVisuals(raw)
  };
}

function fitItems(raw: AISlide["content"]["items"]): Pick<SlideContent, "items"> {
  const items = (raw ?? []).map((it) => ({ label: clip(it.label, 60), text: clip(it.text, TEXT_MAX.item), value: clip(it.value, 16) }))
    .filter((it) => it.label || it.text).slice(0, 8)
    .map((it) => Object.fromEntries(Object.entries(it).filter(([, v]) => v)) as SlideItem);
  return items.length >= 2 ? { items } : {};
}

/** Chart, diagram and table content clipped to the layout budgets; dropped when too thin to show. */
function fitVisuals(raw: AISlide["content"]): Pick<SlideContent, "chart" | "diagram" | "table"> {
  const out: Pick<SlideContent, "chart" | "diagram" | "table"> = {};
  if (raw.chart) {
    const categories = raw.chart.categories.slice(0, 12).map((c) => clip(c, 40) ?? "");
    const series = raw.chart.series.slice(0, 4)
      .map((s) => ({ label: clip(s.label, 60) ?? "", values: s.values.slice(0, categories.length).filter(Number.isFinite) }))
      .filter((s) => s.values.length === categories.length);
    if (categories.length >= 2 && series.length) {
      out.chart = { type: raw.chart.type, categories, series, ...(clip(raw.chart.valueSuffix, 8) ? { valueSuffix: clip(raw.chart.valueSuffix, 8) } : {}), ...(clip(raw.chart.note, 200) ? { note: clip(raw.chart.note, 200) } : {}) };
    }
  }
  if (raw.diagram) {
    const items = raw.diagram.items.map((it) => ({ label: clip(it.label, 80), detail: clip(it.detail, TEXT_MAX.diagramDetail) }))
      .filter((it): it is { label: string; detail: string | undefined } => Boolean(it.label)).slice(0, 8)
      .map((it) => (it.detail ? { label: it.label, detail: it.detail } : { label: it.label }));
    if (items.length >= 2) out.diagram = { type: raw.diagram.type, items };
  }
  if (raw.table) {
    const rows = raw.table.slice(0, 8).map((r) => r.slice(0, 5).map((c) => clip(c, 300) ?? "")).filter((r) => r.length >= 2);
    if (rows.length >= 2) out.table = rows;
  }
  return out;
}

/** A table cell that is just a figure ("42%", "$1,200", "3×"). */
const isFigure = (cell: string) => /\d/.test(cell) && /^[\s$€£₹+\-~≈<>]*[\d.,]+\s*(%|×|x|k|m|bn|b)?$/i.test(cell);

/**
 * Every number on a chart, and every figure in a table, must appear in text the
 * user supplied (topic, outline, their files). Otherwise the slide is not a
 * chart: Decko never shows invented data (owner review, page 6).
 */
export function isGroundedChart(chart: SlideContent["chart"], sourceText: string): boolean {
  return Boolean(chart) && chart!.series.every((s) => s.values.every((v) => isGroundedStat(String(v), sourceText)));
}

export function isGroundedTable(table: SlideContent["table"], sourceText: string): boolean {
  return Boolean(table) && table!.every((row) => row.every((cell) => !isFigure(cell) || isGroundedStat(cell, sourceText)));
}

/** Bullets for a visual slide that can't be shown as planned. */
/** The points a rejected visual leaves behind: its own words first; the subtitle only as a last resort. */
const fallbackBullets = (c: SlideContent): string[] | undefined =>
  c.bullets ?? c.items?.map((it) => [it.label, it.text].filter(Boolean).join(": ")).slice(0, 6)
    ?? c.diagram?.items.map((it) => (it.detail ? `${it.label}: ${it.detail}` : it.label)).slice(0, 6)
    ?? c.table?.slice(1).map((r) => r.filter((x) => !isFigure(x)).join(" · ")).filter(Boolean).slice(0, 6)
    ?? (c.subtitle ? [c.subtitle] : undefined);

/** Layouts built around one big thing: little text is right there. */
const SPARSE_LAYOUTS = new Set<LayoutId>(["title", "cover-photo", "cover-split", "section", "stat", "quote", "chart", "table", "diagram", "closing"]);
/** A point that is really an instruction to the writer ("Explain the technology…"), not content. */
const INSTRUCTION = /^(?:explain|describe|discuss|introduce|show|cover|outline|present|highlight|summari[sz]e|define|list|walk through)\b/i;
const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;

/**
 * A content slide left nearly empty — a rejected chart, a one-line slide, an instruction
 * written as a point — is refilled from the approved outline's key points for that slide
 * (v4 Sprint 20A). Never removes anything the slide already says.
 */
export function fillThin(p: { layoutId: LayoutId; content: SlideContent }, keyPoints: string[] = [], minWords = 15): { layoutId: LayoutId; content: SlideContent } {
  if (SPARSE_LAYOUTS.has(p.layoutId) || isCoverLayout(p.layoutId)) return p;
  const c = p.content;
  const lines = [...(c.bullets ?? []), ...(c.items ?? []).map((it) => [it.label, it.text].filter(Boolean).join(" ")), ...(c.leftBullets ?? []), ...(c.rightBullets ?? [])];
  const real = lines.filter((l) => !INSTRUCTION.test(l.trim()));
  if (real.length >= 2 && wordCount(real.join(" ")) >= minWords) return p;
  const seen = new Set(real.map((l) => l.trim().toLowerCase()));
  const extra = keyPoints.map((k) => k.trim()).filter((k) => k && !INSTRUCTION.test(k) && !seen.has(k.toLowerCase()));
  if (!extra.length) return p;
  if (isItemLayout(p.layoutId) && c.items?.length) {
    const kept = c.items.filter((it) => !INSTRUCTION.test([it.label, it.text].filter(Boolean).join(" ")));
    return { layoutId: p.layoutId, content: { ...c, items: [...kept, ...bulletsToItems(extra)].slice(0, 8) } };
  }
  if (c.leftBullets?.length || c.rightBullets?.length) return p;
  return { layoutId: p.layoutId, content: { ...c, items: undefined, bullets: [...real, ...extra].slice(0, 6).map((b) => b.slice(0, TEXT_MAX.bullet)) } };
}
const asBullets = (c: SlideContent): { layoutId: LayoutId; content: SlideContent } =>
  ({ layoutId: "bullets", content: { ...c, bullets: fallbackBullets(c), chart: undefined, table: undefined, diagram: undefined, subtitle: undefined } });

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
  if (isFirst && !isCoverLayout(layoutId)) {
    return { layoutId: "title", content: { ...content, subtitle: content.subtitle ?? content.bullets?.[0] } };
  }
  if (!isFirst && isCoverLayout(layoutId)) return { layoutId: "section", content };
  if (!isLast && layoutId === "closing") {
    return { layoutId: "bullets", content: { ...content, bullets: content.bullets ?? (content.subtitle ? [content.subtitle] : undefined), subtitle: undefined } };
  }
  return { layoutId, content };
}

/** Section numbers ("02") belong only on section slides; elsewhere the label is dropped. */
export function tidyEyebrow(layoutId: LayoutId, content: SlideContent): SlideContent {
  return layoutId !== "section" && content.eyebrow && /^[\d\s.#-]+$/.test(content.eyebrow) ? { ...content, eyebrow: undefined } : content;
}

/** The slide's items, or its bullets as items. */
const itemsFrom = (c: SlideContent): SlideItem[] => (c.items?.length ? c.items : bulletsToItems(c.bullets));
const plain = (c: SlideContent): SlideContent => ({ ...c, chart: undefined, diagram: undefined, table: undefined });
const withItems = (layoutId: LayoutId, c: SlideContent, items: SlideItem[]) => ({ layoutId, content: { ...plain(c), items } });

/** Pick a layout that can actually show the content. */
export function fitLayout(layoutId: LayoutId, content: SlideContent, index: number, sourceText = ""): { layoutId: LayoutId; content: SlideContent } {
  switch (layoutId) {
    case "cards": {
      // More points than cards hold: the numbered list holds up to 8 (never cut, v4 Sprint 20A).
      const items = itemsFrom(content);
      if (items.length > 6) return fitLayout("agenda", content, index, sourceText);
      return items.length >= 2 ? withItems("cards", content, items) : { layoutId: "bullets", content };
    }
    case "agenda": {
      const items = itemsFrom(content).slice(0, 8);
      return items.length >= 2 ? withItems("agenda", content, items) : { layoutId: "bullets", content };
    }
    case "columns": {
      const items = itemsFrom(content);
      // Each column needs a header and something under it; otherwise cards show it better.
      return items.length >= 2 && items.length <= 4 && items.every((it) => it.label && it.text) ? withItems("columns", content, items) : fitLayout("cards", content, index, sourceText);
    }
    case "terms": {
      const items = itemsFrom(content);
      return items.length >= 2 && items.length <= 6 && items.every((it) => it.label && it.text) ? withItems("terms", content, items) : fitLayout("agenda", content, index, sourceText);
    }
    case "numbers": {
      // Key numbers only when every figure is the user's own (same rule as stat slides).
      const items = itemsFrom(content).slice(0, 4);
      return items.length >= 2 && items.every((it) => isGroundedStat(it.value, sourceText))
        ? withItems("numbers", content, items)
        : fitLayout("cards", { ...content, items: items.map((it) => (it.label ? { label: it.label, ...(it.text ? { text: it.text } : {}) } : { text: it.text })) }, index, sourceText);
    }
    case "stat":
      return isGroundedStat(content.stat, sourceText)
        ? { layoutId, content }
        : { layoutId: "bullets", content: { ...content, stat: undefined, subtitle: undefined, bullets: content.bullets ?? (content.subtitle ? [content.subtitle] : undefined) } };
    case "two-column":
      return content.leftBullets && content.rightBullets ? { layoutId, content } : { layoutId: "bullets", content: { ...content, bullets: content.bullets ?? [...(content.leftBullets ?? []), ...(content.rightBullets ?? [])] } };
    case "photo-background":
      if (!content.bullets?.length && content.items?.length) content = { ...content, bullets: content.items.map((it) => it.text ?? it.label ?? "").filter(Boolean) };
      return content.imageQuery && backgroundFits(content) ? { layoutId, content } : fitLayout("photo", content, index, sourceText);
    case "photo":
    case "photo-left":
    case "photo-banner":
      // Needs words to search for and something to say beside the photo.
      if (!content.bullets?.length && content.items?.length) content = { ...content, bullets: content.items.map((it) => it.text ?? it.label ?? "").filter(Boolean) };
      return content.imageQuery && content.bullets?.length
        ? { layoutId, content: { ...content, bullets: content.bullets.slice(0, layoutId === "photo-banner" ? 6 : 4) } }
        : { layoutId: "bullets", content };
    case "chart":
      return isGroundedChart(content.chart, sourceText)
        ? { layoutId, content: { ...content, chart: content.chart && { ...content.chart, note: groundedNote(content.chart.note, sourceText) }, diagram: undefined, table: undefined } }
        : asBullets(content);
    case "table":
      return isGroundedTable(content.table, sourceText) ? { layoutId, content: { ...content, chart: undefined, diagram: undefined } } : asBullets(content);
    case "diagram":
      return content.diagram ? { layoutId, content: { ...content, chart: undefined, table: undefined } } : asBullets(content);
    case "section":
      return { layoutId, content: { ...content, eyebrow: clip(content.eyebrow, 4) ?? String(index + 1).padStart(2, "0") } };
    default:
      return { layoutId, content };
  }
}

/**
 * A chart's source note may only name a source the user or the deck gave (v4 Sprint 19C).
 * The numbers are already grounded in that text, so a note naming an unknown survey,
 * study or organisation ("Source: College AI Survey") becomes "Source: your prompt".
 */
export function groundedNote(note: string | undefined, sourceText: string): string | undefined {
  if (!note?.trim()) return note;
  const named = note.replace(/^\s*(source|sources|data|via)\s*:?\s*/i, "").match(/\p{Lu}[\p{L}\p{N}&.'-]{2,}/gu) ?? [];
  const known = sourceText.toLowerCase();
  const invented = named.filter((w) => !/^(Source|Sources|Data|Your|Prompt|The)$/i.test(w)).some((w) => !known.includes(w.toLowerCase()));
  return invented ? "Source: your prompt" : note;
}

/**
 * Points the content limits will shorten (v4 Sprint 19C): their full text, so generation
 * can keep it in the speaker notes instead of losing it.
 */
export function overLimitText(raw: { bullets?: string[]; leftBullets?: string[]; rightBullets?: string[]; items?: { label?: string; text?: string }[] }): string[] {
  const long = (t: string | undefined, max: number) => (t && t.replace(/\s+/g, " ").trim().length > max ? [t.trim()] : []);
  // Too long, or past the number of points a list keeps.
  const list = (l: string[] | undefined, keep: number, max: number) => (l ?? []).flatMap((b, i) => (i >= keep ? [b.trim()] : long(b, max)));
  return [
    ...list(raw.bullets, 6, TEXT_MAX.bullet), ...list(raw.leftBullets, 5, TEXT_MAX.side), ...list(raw.rightBullets, 5, TEXT_MAX.side),
    ...(raw.items ?? []).flatMap((it, i) => (i >= 8 ? [[it.label, it.text].filter(Boolean).join(": ")] : long(it.text, TEXT_MAX.item).map((t) => (it.label ? `${it.label}: ${t}` : t))))
  ].filter(Boolean);
}
