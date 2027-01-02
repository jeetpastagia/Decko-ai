/**
 * Layout catalog. The AI (Sprint 2) never positions elements itself: it picks an
 * allowlisted layoutId and supplies SlideContent; the layout turns that into
 * positioned, theme-token-based elements. See docs/blueprint/05_AI_PIPELINE.md.
 */
import { z } from "zod";
import { chartTypes, diagramTypes, type ChartElement, type DiagramElement, type ImageElement, type Photo, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement, type TextStyle } from "../schema";
import { chartMatrix } from "../charts/data";
import { codeFontSize, codeHeight, CODE_COLORS, codeLanguages } from "../code";
import { iconNames, type IconName } from "../icons";
import { formatEquationLines, formatFormula } from "../formula";

export const layoutIds = ["title", "cover-photo", "cover-split", "section", "bullets", "cards", "agenda", "columns", "two-column", "terms", "numbers", "photo", "photo-left", "photo-banner", "photo-background", "quote", "stat", "chart", "diagram", "table", "code", "example", "closing"] as const;
/** Opening-slide designs (v4 Sprint 19B): typographic, full photo, split photo. */
export const coverLayouts = ["title", "cover-photo", "cover-split"] as const;
export const isCoverLayout = (id: string) => (coverLayouts as readonly string[]).includes(id);
/** Layouts with a photo frame. */
export const photoLayouts = ["cover-photo", "cover-split", "photo", "photo-left", "photo-banner", "photo-background"] as const;
export const isPhotoLayout = (id: string) => (photoLayouts as readonly string[]).includes(id);
export const LayoutId = z.enum(layoutIds);
export type LayoutId = z.infer<typeof LayoutId>;

/**
 * One point on a structured slide (v4 Sprint 18): a short label and a full sentence,
 * drawn as a card, a numbered row, a column or a term. `value` is a key number
 * ("numbers" layout), only ever taken from the user's own input.
 */
/**
 * Longest text a point may hold (v4 Sprint 20A): generous on purpose — content is never
 * cut to fit a box; the layout makes room (or the user adjusts it).
 */
/** Longest code snippet a code slide holds (about 30 lines). */
export const CODE_MAX = 2000;
export const TEXT_MAX = { bullet: 500, side: 400, item: 500, diagramDetail: 450 } as const;

export const SlideItem = z.object({
  label: z.string().trim().max(60).optional(),
  text: z.string().trim().max(TEXT_MAX.item).optional(),
  value: z.string().trim().max(16).optional(),
  /** v4 Sprint 20C: the card's icon (cards show icons only when every card has one). */
  icon: z.enum(iconNames as [IconName, ...IconName[]]).optional()
}).refine((it) => Boolean(it.label || it.text), "An item needs a label or text.");
export type SlideItem = z.infer<typeof SlideItem>;

/** Layouts that draw `items`, one container card per item (reading order = build order). */
export const itemLayouts = ["cards", "agenda", "columns", "terms", "numbers"] as const;
export const isItemLayout = (id: string): id is (typeof itemLayouts)[number] => (itemLayouts as readonly string[]).includes(id);

/** Structured content a layout accepts. Limits keep text inside the canvas. */
/** Longest equation or formula (v4 Sprint 22). */
export const FORMULA_MAX = 240;
/** Longest audience prompt line (v4 Sprint 22). */
export const PROMPT_MAX = 160;

export const SlideContent = z.object({
  eyebrow: z.string().trim().max(60).optional(),
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(400).optional(),
  bullets: z.array(z.string().trim().min(1).max(TEXT_MAX.bullet)).max(6).optional(),
  leftHeading: z.string().trim().max(60).optional(),
  leftBullets: z.array(z.string().trim().min(1).max(TEXT_MAX.side)).max(5).optional(),
  rightHeading: z.string().trim().max(60).optional(),
  rightBullets: z.array(z.string().trim().min(1).max(TEXT_MAX.side)).max(5).optional(),
  stat: z.string().trim().max(16).optional(),
  attribution: z.string().trim().max(120).optional(),
  /** "photo" layout: what the photo should show, in a few English words (used to search stock photos). */
  imageQuery: z.string().trim().max(100).optional(),
  /** "chart" layout (v3 Sprint 12): numbers only from the user's own input. */
  chart: z.object({
    type: z.enum(chartTypes),
    categories: z.array(z.string().trim().max(40)).min(2).max(12),
    series: z.array(z.object({ label: z.string().trim().max(60), values: z.array(z.number().finite()).max(12) })).min(1).max(4),
    valueSuffix: z.string().trim().max(8).optional(),
    /** Where the numbers come from, shown under the chart. */
    note: z.string().trim().max(200).optional()
  }).optional(),
  /** "diagram" layout: steps, phases, quadrants or people. Org charts: item 1 leads, the rest report to it. */
  diagram: z.object({
    type: z.enum(diagramTypes),
    items: z.array(z.object({ label: z.string().trim().min(1).max(80), detail: z.string().trim().max(TEXT_MAX.diagramDetail).optional() })).min(2).max(8)
  }).optional(),
  /** "table" layout: first row is the header. */
  table: z.array(z.array(z.string().trim().max(300)).min(2).max(5)).min(2).max(8).optional(),
  /** Item layouts (cards, agenda, columns, terms, numbers). */
  items: z.array(SlideItem).min(2).max(8).optional(),
  /** "code" layout (v4 Sprint 20C): a short, real snippet, shown exactly as written. */
  code: z.object({ language: z.enum(codeLanguages), text: z.string().min(1).max(CODE_MAX) }).optional(),
  /** "example" layout (v4 Sprint 22): an equation, formula or worked calculation, 1–4 short lines. */
  formula: z.string().trim().max(FORMULA_MAX).optional(),
  /** A question or clue for the audience ("Think about it: …"), shown in a strip at the foot of the slide (v4 Sprint 22). */
  prompt: z.string().trim().max(PROMPT_MAX).optional()
});
export type SlideContent = z.infer<typeof SlideContent>;

export type LayoutDefinition = {
  id: LayoutId;
  name: string;
  /** Guidance for the AI layout-selection step. */
  purpose: string;
  /** false = only Decko's structure planner uses it (not offered to the AI). */
  aiChoice?: boolean;
  build: (content: SlideContent, makeId: () => string, media?: LayoutMedia) => SlideElement[];
};

/** Pictures a layout can place. Found by the server (or picked in the editor), never by the model. */
export type LayoutMedia = { photo?: Photo };

const style = (overrides: Partial<TextStyle>): TextStyle => ({
  fontFamilyToken: "body",
  fontSize: 22,
  fontWeight: 400,
  colorToken: "text",
  align: "left",
  verticalAlign: "top",
  lineHeight: 1.35,
  ...overrides
});

function text(
  makeId: () => string,
  content: string,
  box: { x: number; y: number; width: number; height: number },
  role: TextElement["role"],
  overrides: Partial<TextStyle>
): TextElement {
  return { id: makeId(), type: "text", content, role, ...box, style: style(overrides) };
}

function shape(
  makeId: () => string,
  kind: ShapeElement["shape"],
  box: { x: number; y: number; width: number; height: number },
  fillToken: ShapeElement["fillToken"]
): ShapeElement {
  return { id: makeId(), type: "shape", shape: kind, ...box, fillToken };
}

function image(makeId: () => string, box: { x: number; y: number; width: number; height: number }, altText: string, photo: Photo | undefined): ImageElement {
  return { id: makeId(), type: "image", ...box, assetId: photo?.id ?? "pending", altText: altText.slice(0, 500), fit: "cover", ...(photo ? { photo } : {}) };
}

const eyebrow = (makeId: () => string, value: string | undefined, y: number): TextElement[] =>
  value
    ? [text(makeId, value.toUpperCase(), { x: 8, y, width: 70, height: 6 }, "label", { fontSize: 14, fontWeight: 700, colorToken: "accent" })]
    : [];

const heading = { fontFamilyToken: "heading", fontWeight: 800, lineHeight: 1.1 } as const;

/**
 * Largest font size (1/1000 of slide width, stepping down from `base` to `min`)
 * at which `content` fits its box. A cheap estimate of the text's wrapped height
 * (average glyph ≈ `glyph` × size), so detailed content shrinks instead of
 * spilling off the slide. Lists include the marker indent and item spacing.
 */
export function fitFontSize(
  content: string,
  box: { width: number; height: number },
  opts: { base: number; min: number; lineHeight: number; list?: boolean; glyph?: number }
): number {
  const glyph = opts.glyph ?? 0.5;
  const widthUnits = box.width * 10; // 100 % of width = 1000 units
  const heightUnits = box.height * 5.625 * 0.96; // 16:9 → 100 % of height = 562.5 units; small safety margin
  const parts = opts.list ? content.split("\n").filter((l) => l.trim()) : content.split("\n");
  for (let size = opts.base; size > opts.min; size -= 1) {
    const usable = widthUnits - (opts.list ? size * 1.25 : 0);
    const lines = parts.reduce((sum, part) => sum + Math.max(1, Math.ceil((part.length * glyph * size) / usable)), 0);
    const height = lines * size * opts.lineHeight + (opts.list ? parts.length * size * 0.35 : 0);
    if (height <= heightUnits) return size;
  }
  return opts.min;
}

/** Smallest body text a layout may shrink to (about 16 pt in PowerPoint; v4 Sprint 19C). */
export const BODY_MIN = 16;
/** Smallest size for a short bold label or heading inside a card. */
export const LABEL_MIN = 15;

/**
 * Estimated height (in slide-height %) of text at a size, the same estimate the
 * layouts use to fit text. The quality check (Inspect) uses it on built slides.
 */
export function estimateTextHeight(content: string, box: { width: number }, size: number, opts: { lineHeight: number; list?: boolean; glyph?: number }): number {
  const glyph = opts.glyph ?? 0.5;
  const parts = opts.list ? content.split("\n").filter((l) => l.trim()) : content.split("\n");
  const usable = box.width * 10 - (opts.list ? size * 1.25 : 0);
  const lines = parts.reduce((sum, part) => sum + Math.max(1, Math.ceil((part.length * glyph * size) / usable)), 0);
  return (lines * size * opts.lineHeight + (opts.list ? parts.length * size * 0.35 : 0)) / 5.625;
}

/** Largest size at which the longest word still fits the box's width (so no word breaks in the middle). */
export function wordFitSize(content: string, width: number, glyph: number): number {
  const longest = Math.max(1, ...content.split(/\s+/).map((w) => w.length));
  return Math.floor((width * 10 * 0.95) / (longest * glyph));
}

/** A text element whose font size shrinks (down to `min`) to fit its box. */
function fitted(
  makeId: () => string,
  content: string,
  box: { x: number; y: number; width: number; height: number },
  role: TextElement["role"],
  overrides: Partial<TextStyle> & { fontSize: number },
  min: number
): TextElement {
  const isHeading = overrides.fontFamilyToken === "heading";
  const fontSize = fitFontSize(content, box, {
    base: overrides.fontSize,
    min,
    lineHeight: overrides.lineHeight ?? (isHeading ? 1.1 : 1.35),
    list: Boolean(overrides.listStyle && overrides.listStyle !== "none"),
    glyph: isHeading ? 0.56 : 0.5
  });
  // Never so large that a long word breaks mid-word ("technolo / gy").
  const wordCap = wordFitSize(content, box.width - (overrides.listStyle && overrides.listStyle !== "none" ? 3 : 0), isHeading ? 0.62 : 0.55);
  return text(makeId, content, box, role, { ...overrides, fontSize: Math.max(Math.min(fontSize, wordCap), Math.min(min, overrides.fontSize)) });
}

/**
 * Shared top of content slides (v4 Sprint 18): a small label and the title at the
 * top left, so the body gets most of the slide (owner's reference deck).
 */
const pageHeader = (id: () => string, c: SlideContent): SlideElement[] => [
  ...(c.eyebrow ? [text(id, c.eyebrow.toUpperCase(), { x: 6, y: 5.5, width: 70, height: 5 }, "label", { fontSize: 14, fontWeight: 700, colorToken: "accent", letterSpacing: 0.12 })] : []),
  fitted(id, c.title, { x: 6, y: c.eyebrow ? 10 : 7, width: 88, height: c.eyebrow ? 12 : 14 }, "title", { ...heading, fontSize: 36, verticalAlign: "top" }, 24)
];
/** Top of the body area under `pageHeader`. */
const BODY_TOP = 26;
const visualHeader = pageHeader;
const visualBox = { x: 6, y: BODY_TOP + 1, width: 88, height: 65 };

/** Words → items: "Label: text" (or "Label – text") is split; anything else is text only. */
export function bulletsToItems(bullets: string[] | undefined): SlideItem[] {
  return (bullets ?? []).map((b) => {
    const m = /^(.{2,60}?)\s*(?::|\s[–—-])\s+(.{3,})$/.exec(b.trim());
    return m ? { label: m[1].trim(), text: m[2].trim().slice(0, TEXT_MAX.item) } : { text: b.trim().slice(0, TEXT_MAX.item) };
  }).filter((it) => it.label || it.text);
}

/** A layout's items: its own, or the bullets turned into items (layout switches keep the text). */
const itemsOf = (c: SlideContent, max: number): SlideItem[] => (c.items?.length ? c.items : bulletsToItems(c.bullets)).slice(0, max);
/**
 * For boxes with a heading area and a text area (cards, columns): an item with only a heading
 * would leave its text area empty, so its words move into the text area (Sprint 20C part 2).
 */
const boxed = (items: SlideItem[]): SlideItem[] => items.map((it) => (it.label && !it.text ? { ...it, label: undefined, text: it.label } : it));

/** A circle (16:9: height = width × 16/9) with a number in it. */
function badge(id: () => string, n: string, x: number, y: number, w: number, icon?: IconName): SlideElement[] {
  const h = w * 16 / 9;
  // An icon badge (Sprint 20C): the icon replaces the number.
  if (icon) return [{ ...shape(id, "ellipse", { x, y, width: w, height: h }, "accent"), icon }];
  return [
    shape(id, "ellipse", { x, y, width: w, height: h }, "accent"),
    // No role: a badge is decoration, not content (slideToContent skips it).
    text(id, n, { x, y, width: w, height: h }, undefined, { ...heading, fontSize: Math.max(15, Math.round(w * 4.6)), fontWeight: 800, colorToken: "onAccent", align: "center", verticalAlign: "middle", lineHeight: 1 })
  ];
}

/** The container behind one item: its reading order is the build order (motion director). */
const card = (id: () => string, box: { x: number; y: number; width: number; height: number }) => shape(id, "roundedRectangle", box, "surface");

/** Rough height (% of slide) of `chars` characters at `size` in a box `width`% wide. */
const textHeight = (chars: number, size: number, width: number, lineHeight = 1.4) =>
  Math.max(1, Math.ceil((chars * 0.5 * size) / (width * 10))) * size * lineHeight / 5.4;

/**
 * Same size for the same kind of text on one slide: every label as small as the
 * longest needs, every sentence likewise, so a grid looks even.
 */
function uniform(elements: SlideElement[]): SlideElement[] {
  const smallest = new Map<string, number>();
  for (const el of elements) if (el.type === "text" && el.role) smallest.set(el.role, Math.min(smallest.get(el.role) ?? Infinity, el.style.fontSize));
  return elements.map((el) => (el.type === "text" && el.role ? { ...el, style: { ...el.style, fontSize: smallest.get(el.role)! } } : el));
}

/** Cards in a grid: 2–3 in a row, 4 as 2×2, 5–6 as 3×2. A number badge, a label and a sentence each. */
function cardGrid(id: () => string, items: SlideItem[]): SlideElement[] {
  const n = Math.max(1, items.length);
  // Icons only when every card has one; otherwise all cards are numbered (never a mix).
  const withIcons = items.every((it) => it.icon);
  const cols = n <= 3 ? n : n === 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const gapX = 2.2, gapY = 3.6;
  const w = (88 - gapX * (cols - 1)) / cols;
  const tall = rows === 1;
  // One row: as tall as the longest card needs (no big empty boxes), between 34% and 65%.
  const longest = Math.max(0, ...items.map((it) => it.text?.length ?? 0));
  // (+4: room so the last line never touches the card edge, also in PowerPoint.)
  const h = tall ? Math.min(65, Math.max(34, 30 + textHeight(longest, 19, w - 4))) : (65 - gapY * (rows - 1)) / rows;
  return items.flatMap((it, i) => {
    const x = 6 + (i % cols) * (w + gapX);
    const y = BODY_TOP + 1 + Math.floor(i / cols) * (h + gapY);
    const bw = tall ? 4.2 : 3.2;
    const bh = bw * 16 / 9;
    // One row of tall cards: badge above the label. Two rows: badge beside the label, so the text gets the room.
    const labelBox = tall
      ? { x: x + 2, y: y + 2.8 + bh + 2, width: w - 4, height: it.label ? 10 : 0 }
      : { x: x + 2 + bw + 1.4, y: y + 2.2, width: w - 5.4 - bw, height: it.label ? Math.max(bh, 8.4) : 0 };
    // Two-row grids: a long label may wrap to two lines beside the badge.
    const textTop = tall ? labelBox.y + labelBox.height + (it.label ? 0.8 : 0) : y + 2.2 + Math.max(bh, 8.4) + 1.2;
    return [
      card(id, { x, y, width: w, height: h }),
      ...badge(id, String(i + 1), x + 2, tall ? y + 2.8 : y + 2.2 + (Math.max(bh, 8.4) - bh) / 2, bw, withIcons ? it.icon : undefined),
      ...(it.label ? [fitted(id, it.label, labelBox, "subtitle", { ...heading, fontSize: tall ? 22 : 19, fontWeight: 700, verticalAlign: tall ? "top" : "middle" }, LABEL_MIN)] : []),
      ...(it.text ? [fitted(id, it.text, { x: x + 2, y: textTop, width: w - 4, height: Math.max(4, y + h - 2.2 - textTop) }, "body", { fontSize: tall ? 19 : 17, colorToken: "muted", lineHeight: 1.4 }, BODY_MIN)] : [])
    ];
  });
}

/** Numbered rows (1 column up to 4 items, 2 columns for 5–8): agenda, steps, objectives. */
function numberedRows(id: () => string, items: SlideItem[]): SlideElement[] {
  const n = Math.max(1, items.length);
  const cols = n <= 4 ? 1 : 2;
  const perCol = Math.ceil(n / cols);
  const gap = 2.2;
  const colW = cols === 1 ? 88 : 43;
  const rowH = Math.min(18, (65 - gap * (perCol - 1)) / perCol);
  return items.flatMap((it, i) => {
    const col = Math.floor(i / perCol), row = i % perCol;
    const x = 6 + col * (colW + 2);
    const y = BODY_TOP + 1 + row * (rowH + gap);
    const bh = Math.min(rowH - 3, 9);
    const bw = bh * 9 / 16;
    const tx = x + 2 + bw + 2.2, tw = colW - (tx - x) - 2;
    const both = Boolean(it.label && it.text);
    return [
      card(id, { x, y, width: colW, height: rowH }),
      ...badge(id, String(i + 1), x + 2, y + (rowH - bh) / 2, bw),
      ...(it.label ? [fitted(id, it.label, { x: tx, y: y + (both ? 1.2 : 1), width: tw, height: both ? rowH * 0.4 : rowH - 2 }, "subtitle", { ...heading, fontSize: 19, fontWeight: 700, verticalAlign: both ? "bottom" : "middle" }, LABEL_MIN)] : []),
      ...(it.text ? [fitted(id, it.text, { x: tx, y: both ? y + 1.2 + rowH * 0.4 + 0.4 : y + 1, width: tw, height: both ? rowH * 0.6 - 2.6 : rowH - 2 }, "body", { fontSize: 17, colorToken: both ? "muted" : "text", verticalAlign: both ? "top" : "middle", lineHeight: 1.3 }, BODY_MIN)] : [])
    ];
  });
}

/** 2–4 tall columns, each with a coloured header bar (roles, pillars, phases). */
function headerColumns(id: () => string, items: SlideItem[]): SlideElement[] {
  const n = Math.max(1, items.length);
  const gap = 2.2;
  const w = (88 - gap * (n - 1)) / n;
  const longest = Math.max(0, ...items.map((it) => it.text?.length ?? 0));
  const h = Math.min(65, Math.max(36, 19 + textHeight(longest, n <= 2 ? 21 : 18, w - 4, 1.45)));
  return items.flatMap((it, i) => {
    const x = 6 + i * (w + gap);
    const y = BODY_TOP + 1;
    const fill = i % 2 === 0 ? "accent" : "accent2";
    return [
      card(id, { x, y, width: w, height: h }),
      shape(id, "rectangle", { x, y, width: w, height: 11 }, fill),
      fitted(id, it.label ?? String(i + 1), { x: x + 1.5, y: y + 0.8, width: w - 3, height: 9.4 }, "subtitle", { ...heading, fontSize: 21, fontWeight: 800, colorToken: "onAccent", align: "center", verticalAlign: "middle" }, LABEL_MIN),
      ...(it.text ? [fitted(id, it.text, { x: x + 2, y: y + 14, width: w - 4, height: h - 17 }, "body", { fontSize: n <= 2 ? 21 : 18, lineHeight: 1.4 }, BODY_MIN)] : [])
    ];
  });
}

/** Key terms: the term on the left, its meaning on the right, one row each. */
function termRows(id: () => string, items: SlideItem[]): SlideElement[] {
  const n = Math.max(1, items.length);
  const gap = 1.8;
  const rowH = Math.min(16, (65 - gap * (n - 1)) / n);
  return items.flatMap((it, i) => {
    const y = BODY_TOP + 1 + i * (rowH + gap);
    return [
      card(id, { x: 6, y, width: 88, height: rowH }),
      shape(id, "rectangle", { x: 6, y, width: 0.7, height: rowH }, "accent"),
      // A row with only a term or only a meaning uses the whole row, no empty half (Sprint 20C part 2).
      ...(it.label && it.text ? [
        fitted(id, it.label, { x: 8.5, y: y + 1, width: 24, height: rowH - 2 }, "subtitle", { ...heading, fontSize: 19, fontWeight: 800, colorToken: "accent", verticalAlign: "middle" }, LABEL_MIN),
        fitted(id, it.text, { x: 34, y: y + 1, width: 58, height: rowH - 2 }, "body", { fontSize: 17, verticalAlign: "middle", lineHeight: 1.3 }, BODY_MIN)
      ] : [fitted(id, it.text ?? it.label ?? "", { x: 8.5, y: y + 1, width: 83.5, height: rowH - 2 }, "body", { fontSize: 17, verticalAlign: "middle", lineHeight: 1.3 }, BODY_MIN)])
    ];
  });
}

/** 2–4 key numbers in cards: the number, what it is, one line of context. */
function numberCards(id: () => string, items: SlideItem[]): SlideElement[] {
  const n = Math.max(1, items.length);
  const gap = 2.4;
  const w = (88 - gap * (n - 1)) / n;
  return items.flatMap((it, i) => {
    const x = 6 + i * (w + gap);
    const y = BODY_TOP + 5;
    return [
      card(id, { x, y, width: w, height: 58 }),
      fitted(id, it.value ?? "", { x: x + 2, y: y + 5, width: w - 4, height: 20 }, "label", { ...heading, fontSize: n <= 2 ? 80 : 64, fontWeight: 800, colorToken: "accent", align: "center", verticalAlign: "middle", lineHeight: 1 }, 30),
      ...(it.label ? [fitted(id, it.label, { x: x + 2, y: y + 27, width: w - 4, height: 9 }, "subtitle", { ...heading, fontSize: 20, fontWeight: 700, align: "center" }, LABEL_MIN)] : []),
      ...(it.text ? [fitted(id, it.text, { x: x + 2.5, y: y + 37, width: w - 5, height: 18 }, "body", { fontSize: 17, colorToken: "muted", align: "center", lineHeight: 1.35 }, BODY_MIN)] : [])
    ];
  });
}

function chartFromContent(id: () => string, c: SlideContent): ChartElement {
  const chart = c.chart ?? { type: "column" as const, categories: [], series: [] };
  const series = chart.series.map((s, i) => ({ key: `s${i + 1}`, label: s.label }));
  const data = chart.categories.map((label, r) => {
    const row: Record<string, string | number> = { label };
    chart.series.forEach((s, i) => { row[`s${i + 1}`] = s.values[r] ?? 0; });
    return row;
  });
  return {
    id: id(), type: "chart", chartType: chart.type, title: "", ...visualBox, categoryKey: "label", series, data,
    ...(chart.note ? { dataNote: chart.note } : {}), ...(chart.valueSuffix ? { valueSuffix: chart.valueSuffix } : {})
  };
}

/** The slide's own points as diagram steps (a layout switch from a list, Sprint 20C part 2). */
function diagramFromPoints(c: SlideContent): NonNullable<SlideContent["diagram"]> | undefined {
  const items = itemsOf(c, 8).filter((it) => it.label || it.text);
  if (items.length < 2) return undefined;
  const short = (t: string) => (t.length <= 80 ? t : `${t.slice(0, 79).replace(/\s+\S*$/, "")}…`);
  // A point without a heading: its first words name the step, the whole point explains it.
  return { type: "process", items: items.map((it) => (it.label ? { label: it.label.slice(0, 80), ...(it.text ? { detail: it.text.slice(0, TEXT_MAX.diagramDetail) } : {}) } : { label: short(it.text!.split(/[.:;,—–]/)[0].trim().split(/\s+/).slice(0, 5).join(" ")), detail: it.text!.slice(0, TEXT_MAX.diagramDetail) })) };
}

function diagramFromContent(id: () => string, c: SlideContent): DiagramElement {
  const d = c.diagram ?? diagramFromPoints(c) ?? { type: "process" as const, items: [{ label: "Step 1" }, { label: "Step 2" }, { label: "Step 3" }] };
  const items = d.type === "swot" ? d.items.slice(0, 4) : d.items;
  const nodes = items.map((it) => ({ id: id(), label: it.label, ...(it.detail ? { detail: it.detail } : {}) }));
  const edges = d.type === "flowchart" ? nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }))
    : d.type === "org" ? nodes.slice(1).map((n) => ({ from: nodes[0].id, to: n.id })) : [];
  return { id: id(), type: "diagram", diagramType: d.type, ...visualBox, nodes, edges };
}

function tableFromContent(id: () => string, c: SlideContent): TableElement {
  // Without a table: the slide's own points as rows (heading | text), never an empty grid (Sprint 20C part 2).
  const points = itemsOf(c, 7).filter((it) => it.label || it.text);
  const fromPoints = points.length >= 1
    ? points.some((it) => it.label)
      ? [["Point", "Details"], ...points.map((it) => [(it.label ?? "").slice(0, 300), (it.text ?? "").slice(0, 300)])]
      : [["#", "Point"], ...points.map((it, i) => [String(i + 1), (it.text ?? "").slice(0, 300)])]
    : undefined;
  const rows = c.table ?? fromPoints ?? [["Item", "Detail"], ["", ""], ["", ""]];
  const cols = Math.max(...rows.map((r) => r.length));
  return { id: id(), type: "table", ...visualBox, rows: rows.map((r) => [...r, ...Array(cols - r.length).fill("")]) };
}


/** A dark wash over a photo so white text reads on any picture (v4 Sprint 19B). */
const WASH = "#0B0A14";
const wash = (id: () => string, box: { x: number; y: number; width: number; height: number }, opacity: number): ShapeElement =>
  ({ ...shape(id, "rectangle", box, "text"), customFill: WASH, opacity });
const ON_PHOTO = { customColor: "#FFFFFF" } as const;
const ON_PHOTO_SOFT = { customColor: "#E9E7F2" } as const;

/**
 * Cover text stacked up from `bottom`: label, accent bar, title, promise line. Each
 * sits right on the next whatever the title's length (no gaps, no misaligned subtitle).
 */
function coverStack(id: () => string, c: SlideContent, area: { x: number; width: number; top: number; bottom: number; base: number }, onPhoto: boolean): SlideElement[] {
  const sub = c.subtitle ?? "";
  const subSize = sub ? sizeToFit(sub, area.width, 15, 24, 16, 1.35, 0.5) : 0;
  const subH = sub ? wrappedHeight(sub, subSize, area.width, 1.35, 0.5) + 1 : 0;
  const subY = area.bottom - subH;
  const gap = sub ? 2.5 : 0;
  const titleRoom = subY - gap - (area.top + 11);
  // Never so large that a long word breaks mid-word.
  const titleSize = Math.min(sizeToFit(c.title, area.width, titleRoom, area.base, 34, 1.1, 0.6), Math.max(28, wordFitSize(c.title, area.width, 0.62)));
  const titleH = Math.min(titleRoom, wrappedHeight(c.title, titleSize, area.width, 1.1, 0.6) + 1);
  const titleY = subY - gap - titleH;
  const barY = titleY - 3.4;
  return [
    ...(c.eyebrow ? [text(id, c.eyebrow.toUpperCase(), { x: area.x, y: barY - 6.5, width: area.width, height: 5 }, "label", { fontSize: 15, fontWeight: 700, letterSpacing: 0.14, colorToken: "accent", ...(onPhoto ? ON_PHOTO : {}) })] : []),
    shape(id, "rectangle", { x: area.x, y: barY, width: 7, height: 1.2 }, "accent"),
    text(id, c.title, { x: area.x, y: titleY, width: area.width, height: titleH }, "title", { ...heading, fontSize: titleSize, verticalAlign: "bottom", ...(onPhoto ? ON_PHOTO : {}) }),
    ...(sub ? [text(id, sub, { x: area.x, y: subY, width: area.width, height: subH }, "subtitle", { fontSize: subSize, colorToken: "muted", lineHeight: 1.35, ...(onPhoto ? ON_PHOTO_SOFT : {}) })] : [])
  ];
}

/** Lines `content` wraps to, word by word (letters ≈ `glyph` × size wide), in a box `width`% wide. */
function wrappedLines(content: string, size: number, width: number, glyph: number): number {
  const max = width * 10;
  let lines = 0;
  for (const paragraph of content.split("\n")) {
    let used = 0;
    lines++;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const w = word.length * glyph * size;
      if (used === 0) used = w;
      else if (used + glyph * size + w <= max) used += glyph * size + w;
      else { lines++; used = w; }
    }
  }
  return lines;
}
/** Height (% of slide) of wrapped text. */
const wrappedHeight = (content: string, size: number, width: number, lineHeight: number, glyph: number) => (wrappedLines(content, size, width, glyph) * size * lineHeight) / 5.4;
/** Largest size from `base` down to `min` at which the wrapped text fits `height`. */
function sizeToFit(content: string, width: number, height: number, base: number, min: number, lineHeight: number, glyph: number): number {
  for (let size = base; size > min; size -= 1) if (wrappedHeight(content, size, width, lineHeight, glyph) <= height) return size;
  return min;
}

/**
 * Size for a big capitalised word or two in a narrow box (a section break's label):
 * as large as 96, but small enough that the longest word never breaks mid-word
 * ("ORIGI / NS") and every line fits the box's height.
 */
/** The smallest readable size (the health check flags anything below it). */
const MIN_TEXT = 14;

export function bigWordSize(content: string, width: number, height: number): number {
  const glyph = 0.78; // wide capitals at weight 800
  const longest = Math.max(1, ...content.split(/\s+/).map((w) => w.length));
  const byWord = Math.floor((width * 10) / (longest * glyph));
  return Math.max(MIN_TEXT, Math.min(byWord, sizeToFit(content, width, height, 96, MIN_TEXT, 1.1, glyph)));
}

/** Bullets in one column, or two side by side from 4 points (so text stays large). */
function bulletColumns(id: () => string, bullets: string[], box: { x: number; y: number; width: number; height: number }, overrides: Partial<TextStyle> = {}): SlideElement[] {
  const style = { fontSize: 21, listStyle: "bullet" as const, lineHeight: 1.4, ...overrides };
  if (bullets.length < 4) return bullets.length ? [fitted(id, bullets.join("\n"), box, "body", style, BODY_MIN)] : [];
  const half = Math.ceil(bullets.length / 2);
  const w = (box.width - 4) / 2;
  return uniform([
    fitted(id, bullets.slice(0, half).join("\n"), { ...box, width: w }, "body", { ...style, fontSize: 19 }, BODY_MIN),
    fitted(id, bullets.slice(half).join("\n"), { ...box, x: box.x + w + 4, width: w }, "body", { ...style, fontSize: 19 }, BODY_MIN)
  ]);
}

export const layouts: Record<LayoutId, LayoutDefinition> = {
  title: {
    id: "title",
    name: "Title",
    purpose: "Opening slide: deck title and one-line promise.",
    // Bold type: two soft accent circles on the right, the text stacked on the left.
    build: (c, id) => [
      { ...shape(id, "ellipse", { x: 70, y: 10, width: 26, height: 26 * 16 / 9 }, "accent"), opacity: 0.12 },
      { ...shape(id, "ellipse", { x: 80, y: 46, width: 15, height: 15 * 16 / 9 }, "accent2"), opacity: 0.22 },
      ...coverStack(id, c, { x: 8, width: 64, top: 8, bottom: 84, base: 64 }, false)
    ]
  },
  "cover-photo": {
    id: "cover-photo",
    name: "Cover: full photo",
    purpose: "Opening slide on a full-bleed photo with a dark wash.",
    aiChoice: false,
    build: (c, id, media) => [
      image(id, { x: 0, y: 0, width: 100, height: 100 }, c.imageQuery ?? c.title, media?.photo),
      // One even wash: white text stays readable (4.5:1) even on a white photo.
      wash(id, { x: 0, y: 0, width: 100, height: 100 }, 0.62),
      ...coverStack(id, c, { x: 8, width: 64, top: 8, bottom: 86, base: 64 }, true)
    ]
  },
  "cover-split": {
    id: "cover-split",
    name: "Cover: photo beside title",
    purpose: "Opening slide with the title on the left and a photo filling the right half.",
    aiChoice: false,
    build: (c, id, media) => [
      image(id, { x: 52, y: 0, width: 48, height: 100 }, c.imageQuery ?? c.title, media?.photo),
      ...coverStack(id, c, { x: 7, width: 40, top: 8, bottom: 84, base: 54 }, false)
    ]
  },
  section: {
    id: "section",
    name: "Section break",
    purpose: "Introduce a new part of the story.",
    build: (c, id) => [
      shape(id, "rectangle", { x: 0, y: 0, width: 38, height: 100 }, "surface"),
      text(id, c.eyebrow ?? "", { x: 6, y: 34, width: 28, height: 30 }, "label", { ...heading, fontSize: bigWordSize(c.eyebrow ?? "", 28, 30), colorToken: "accent" }),
      fitted(id, c.title, { x: 44, y: 20, width: 50, height: 36 }, "title", { ...heading, fontSize: 48, verticalAlign: "bottom" }, 32),
      ...(c.subtitle ? [fitted(id, c.subtitle, { x: 44, y: 59, width: 48, height: 24 }, "subtitle", { fontSize: 22, colorToken: "muted" }, 16)] : [])
    ]
  },
  bullets: {
    id: "bullets",
    name: "Title and bullets",
    purpose: "Explain one idea with 2–6 supporting points.",
    build: (c, id) => [
      ...pageHeader(id, c),
      fitted(id, (c.bullets ?? itemsOf(c, 6).map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? ""))).join("\n"), { x: 6, y: BODY_TOP + 2, width: 86, height: 64 }, "body", { fontSize: 23, listStyle: "bullet", lineHeight: 1.45 }, BODY_MIN)
    ]
  },
  cards: {
    id: "cards",
    name: "Cards",
    purpose: "3–6 parallel points (features, components, reasons, tips) as cards with icons. Needs \"items\": each a label (2–5 words), text (one full sentence) and an \"icon\" from the icon list that pictures the point.",
    build: (c, id) => [...pageHeader(id, c), ...uniform(cardGrid(id, boxed(itemsOf(c, 6))))]
  },
  agenda: {
    id: "agenda",
    name: "Numbered list",
    purpose: "An agenda, ordered steps, objectives or a ranked list, 2–8 numbered rows. Needs \"items\": label (the point) and optional text (a short explanation).",
    build: (c, id) => [...pageHeader(id, c), ...uniform(numberedRows(id, itemsOf(c, 8)))]
  },
  columns: {
    id: "columns",
    name: "Columns",
    purpose: "2–4 groups side by side with a coloured header each (user roles, pillars, phases, departments). Needs \"items\": label (the header) and text (2–3 sentences).",
    build: (c, id) => [...pageHeader(id, c), ...uniform(headerColumns(id, boxed(itemsOf(c, 4))))]
  },
  "two-column": {
    id: "two-column",
    name: "Two panels",
    purpose: "Compare two sides: pros and cons, before and after, problem and solution, two options. Needs leftHeading/leftBullets and rightHeading/rightBullets.",
    build: (c, id) => {
      // Panels as tall as the longer list needs (34–65% of the slide), so short lists don't float in empty boxes.
      // From a plain list (a layout switch): the points split over the two panels (Sprint 20C part 2).
      const all = c.bullets ?? itemsOf(c, 10).map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? ""));
      const half = Math.ceil(all.length / 2);
      const left = c.leftBullets ?? (c.rightBullets ? undefined : all.slice(0, half));
      const right = c.rightBullets ?? (c.leftBullets ? undefined : all.slice(half));
      const listHeight = (list: string[] | undefined) => (list ?? []).reduce((hh, line) => hh + textHeight(line.length + 3, 19, 36, 1.45) + 1.2, 0);
      const headed = Boolean(c.leftHeading?.trim() || c.rightHeading?.trim());
      const h = Math.min(65, Math.max(34, (headed ? 18 : 8) + Math.max(listHeight(left), listHeight(right))));
      // No headings: no empty heading bars; the points start at the top of the panel.
      const side = (x: number, fill: "accent" | "accent2", headingText: string | undefined, list: string[] | undefined): SlideElement[] => [
        card(id, { x, y: BODY_TOP + 1, width: 43, height: h }),
        ...(headed ? [
          shape(id, "rectangle", { x, y: BODY_TOP + 1, width: 43, height: 10 }, fill),
          fitted(id, headingText ?? "", { x: x + 2.5, y: BODY_TOP + 1.8, width: 38, height: 8.4 }, "subtitle", { ...heading, fontSize: 22, fontWeight: 800, colorToken: "onAccent", verticalAlign: "middle" }, LABEL_MIN)
        ] : []),
        fitted(id, (list ?? []).join("\n"), { x: x + 2.5, y: BODY_TOP + (headed ? 14 : 4), width: 38, height: h - (headed ? 16 : 6) }, "body", { fontSize: 19, listStyle: "bullet", lineHeight: 1.45 }, BODY_MIN)
      ];
      return [...pageHeader(id, c), ...uniform([...side(6, "accent", c.leftHeading, left), ...side(51, "accent2", c.rightHeading, right)])];
    }
  },
  terms: {
    id: "terms",
    name: "Key terms",
    purpose: "Definitions for learners: 2–6 terms, each with its meaning in one clear sentence. Needs \"items\": label (the term) and text (the meaning).",
    build: (c, id) => [...pageHeader(id, c), ...uniform(termRows(id, itemsOf(c, 6)))]
  },
  numbers: {
    id: "numbers",
    name: "Key numbers",
    purpose: "2–4 key figures side by side. ONLY when every figure is given in the topic, outline or source files. Needs \"items\": value (the figure, e.g. \"62%\"), label and text.",
    build: (c, id) => [...pageHeader(id, c), ...uniform(numberCards(id, itemsOf(c, 4)))]
  },
  photo: {
    id: "photo",
    name: "Text and photo",
    purpose: "One idea with 2–4 points beside a real-world photo that shows it (a place, object, animal, activity or scene). Needs imageQuery.",
    build: (c, id, media) => [
      ...eyebrow(id, c.eyebrow, 10),
      fitted(id, c.title, { x: 6, y: 16, width: 46, height: 22 }, "title", { ...heading, fontSize: 40, verticalAlign: "bottom" }, 26),
      fitted(id, (c.bullets ?? []).join("\n"), { x: 6, y: 42, width: 46, height: 50 }, "body", { fontSize: 21, listStyle: "bullet", lineHeight: 1.4 }, BODY_MIN),
      image(id, { x: 57, y: 0, width: 43, height: 100 }, c.imageQuery ?? c.title, media?.photo)
    ]
  },
  "photo-left": {
    id: "photo-left",
    name: "Photo and text",
    purpose: "Like the photo layout, with the photo on the left.",
    aiChoice: false,
    build: (c, id, media) => [
      image(id, { x: 0, y: 0, width: 43, height: 100 }, c.imageQuery ?? c.title, media?.photo),
      ...(c.eyebrow ? [text(id, c.eyebrow.toUpperCase(), { x: 48, y: 10, width: 46, height: 6 }, "label", { fontSize: 14, fontWeight: 700, colorToken: "accent" })] : []),
      fitted(id, c.title, { x: 48, y: 16, width: 46, height: 22 }, "title", { ...heading, fontSize: 40, verticalAlign: "bottom" }, 26),
      fitted(id, (c.bullets ?? []).join("\n"), { x: 48, y: 42, width: 46, height: 50 }, "body", { fontSize: 21, listStyle: "bullet", lineHeight: 1.4 }, BODY_MIN)
    ]
  },
  "photo-banner": {
    id: "photo-banner",
    name: "Photo banner",
    purpose: "A wide photo across the top, the title and 2–6 points below.",
    aiChoice: false,
    build: (c, id, media) => [
      image(id, { x: 0, y: 0, width: 100, height: 36 }, c.imageQuery ?? c.title, media?.photo),
      ...(c.eyebrow ? [text(id, c.eyebrow.toUpperCase(), { x: 6, y: 40, width: 70, height: 5 }, "label", { fontSize: 14, fontWeight: 700, colorToken: "accent", letterSpacing: 0.12 })] : []),
      fitted(id, c.title, { x: 6, y: c.eyebrow ? 44.5 : 41, width: 88, height: 11 }, "title", { ...heading, fontSize: 36, verticalAlign: "top" }, 24),
      ...bulletColumns(id, c.bullets ?? [], { x: 6, y: 58, width: 88, height: 36 })
    ]
  },
  "photo-background": {
    id: "photo-background",
    name: "Photo background",
    purpose: "Text over a full-slide photo with a dark wash: a strong moment with 1–3 points.",
    aiChoice: false,
    build: (c, id, media) => [
      image(id, { x: 0, y: 0, width: 100, height: 100 }, c.imageQuery ?? c.title, media?.photo),
      wash(id, { x: 0, y: 0, width: 100, height: 100 }, 0.55),
      ...(c.eyebrow ? [text(id, c.eyebrow.toUpperCase(), { x: 8, y: 14, width: 70, height: 5 }, "label", { fontSize: 15, fontWeight: 700, letterSpacing: 0.14, ...ON_PHOTO })] : []),
      fitted(id, c.title, { x: 8, y: 19, width: 76, height: 22 }, "title", { ...heading, fontSize: 48, verticalAlign: "top", ...ON_PHOTO }, 30),
      ...(c.bullets?.length ? [fitted(id, c.bullets.join("\n"), { x: 8, y: 46, width: 70, height: 44 }, "body", { fontSize: 23, listStyle: "bullet", lineHeight: 1.45, ...ON_PHOTO_SOFT }, 16)] : [])
    ]
  },
  quote: {
    id: "quote",
    name: "Quote / key message",
    purpose: "Emphasise a single memorable statement.",
    build: (c, id) => [
      // The mark is sized to fit its box (Sprint 20C part 2, D05: at 140 it was flagged as cut off).
      text(id, "\u201C", { x: 8, y: 5, width: 12, height: 23 }, "label", { ...heading, fontSize: 128, lineHeight: 1, verticalAlign: "top", colorToken: "accent" }),
      fitted(id, c.title, { x: 8, y: 28, width: 82, height: 38 }, "title", { ...heading, fontSize: 48, fontWeight: 700, verticalAlign: "middle" }, 28),
      ...(c.attribution ? [text(id, `\u2014 ${c.attribution}`, { x: 8, y: 72, width: 70, height: 8 }, "caption", { fontSize: 20, colorToken: "muted" })] : [])
    ]
  },
  stat: {
    id: "stat",
    name: "Big number",
    purpose: "Highlight one striking number with context.",
    build: (c, id) => {
      // Switched here from a slide without a stat (Sprint 20C part 2): the first figure in its own
      // text, and its points as the context — never an empty number area or hidden points.
      const points = c.subtitle ?? (c.bullets?.length ? c.bullets.join("\n") : undefined);
      const figure = c.stat ?? /[$€£₹¥]?\d[\d,.]*\s?(?:%|[kKmMbB]n?\b|x\b)?/.exec([c.subtitle, ...(c.bullets ?? [])].filter(Boolean).join(" "))?.[0]?.trim().slice(0, 16);
      return [
        ...eyebrow(id, c.eyebrow, 12),
        text(id, figure || "—", { x: 8, y: 20, width: 46, height: 40 }, "title", { ...heading, fontSize: 130, colorToken: "accent", verticalAlign: "middle" }),
        fitted(id, c.title, { x: 56, y: 24, width: 36, height: 22 }, "subtitle", { ...heading, fontSize: 32, verticalAlign: "bottom" }, 22),
        ...(points ? [fitted(id, points, { x: 56, y: 50, width: 36, height: 38 }, "body", { fontSize: 20, colorToken: "muted" }, BODY_MIN)] : [])
      ];
    }
  },
  chart: {
    id: "chart",
    name: "Chart",
    purpose: "Show numbers as a chart (column, bar, line, area, pie, donut). ONLY when every number is given in the topic, outline or source files; never invent or estimate numbers. Needs \"chart\".",
    build: (c, id) => [...visualHeader(id, c), chartFromContent(id, c)]
  },
  diagram: {
    id: "diagram",
    name: "Diagram",
    purpose: "Show structure: a process, flowchart, timeline, comparison, SWOT, org chart or cycle, with 2–8 short items. Needs \"diagram\".",
    build: (c, id) => [...visualHeader(id, c), diagramFromContent(id, c)]
  },
  table: {
    id: "table",
    name: "Table",
    purpose: "Compare items across a few attributes in rows and columns (2–8 rows incl. header, 2–5 columns). Needs \"table\".",
    build: (c, id) => [...visualHeader(id, c), tableFromContent(id, c)]
  },
  code: {
    id: "code",
    name: "Code",
    purpose: "Teach with a short, real code example (3–20 lines) and 2–4 points explaining what it does. Needs \"code\" (language and text) and \"bullets\".",
    build: (c, id) => {
      // No code yet (a layout switch): a hint to fill in, not an empty panel (Sprint 20C part 2).
      const snippet = c.code ?? { language: "plain" as const, text: "Type or paste your code here" };
      const points = c.bullets ?? itemsOf(c, 4).map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? ""));
      // Code on the left (wider when it has long lines), the explanation on the right; full width without points.
      const longest = Math.max(...snippet.text.split("\n").map((l) => l.length));
      const codeW = points.length ? (longest > 52 ? 60 : 54) : 88;
      // The panel is as tall as the code needs (30–64% of the slide), so short code doesn't float in a dark block.
      const size = codeFontSize(snippet.text, codeW - 4, 58);
      const panelH = Math.min(64, Math.max(30, codeHeight(snippet.text.split("\n").length, size) + 8));
      const panel: ShapeElement = { ...shape(id, "roundedRectangle", { x: 6, y: BODY_TOP + 1, width: codeW, height: panelH }, "surface"), customFill: CODE_COLORS.background };
      const box = { x: 8, y: BODY_TOP + 4, width: codeW - 4, height: panelH - 6 };
      const codeText: TextElement = {
        ...text(id, snippet.text, box, "body", { fontSize: size, lineHeight: 1.4, customFont: "jetbrains-mono" }),
        code: { language: snippet.language }
      };
      return [
        ...pageHeader(id, c),
        panel,
        codeText,
        ...(points.length ? [fitted(id, points.join("\n"), { x: codeW + 10, y: BODY_TOP + 2, width: 84 - codeW, height: 62 }, "body", { fontSize: 19, listStyle: "bullet", lineHeight: 1.4 }, BODY_MIN)] : [])
      ];
    }
  },
  example: {
    id: "example",
    name: "Worked example",
    purpose: "Teach with a real worked example: an equation, formula, reaction or calculation shown large, with 2–4 points explaining it step by step. Needs \"formula\" (1–4 short lines, e.g. \"2Mg + O2 -> 2MgO\") and \"bullets\".",
    build: (c, id) => {
      // No formula yet (a layout switch): a hint to fill in, not an empty panel.
      const formula = formatFormula(c.formula?.trim() || "Type the equation or formula here");
      const lines = formula.split("\n").slice(0, 4);
      const points = (c.bullets ?? itemsOf(c, 4).map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? ""))).map(formatEquationLines);
      const longest = Math.max(...lines.map((l) => l.length));
      // As large as fits one line per row of the panel: 40 for a short reaction, down to 22.
      // …and small enough that all lines fit the tallest panel (31% of the slide at 1.35 line height).
      const size = Math.max(22, Math.min(40, Math.floor(1400 / Math.max(20, longest)), Math.floor(129 / lines.length)));
      // Tall enough for every line at 1.35 line height (two 40-pt lines ran 6% past a real deck's box, Sprint 22).
      const panelH = Math.min(34, Math.max(16, lines.length * size * 0.25 + 6));
      const top = BODY_TOP + 1;
      return [
        ...pageHeader(id, c),
        card(id, { x: 6, y: top, width: 88, height: panelH }),
        shape(id, "rectangle", { x: 6, y: top, width: 0.9, height: panelH }, "accent"),
        { ...text(id, lines.join("\n"), { x: 10, y: top + 1.5, width: 80, height: panelH - 3 }, "body", { fontSize: size, fontWeight: 600, align: "center", verticalAlign: "middle", lineHeight: 1.35 }), morphKey: "formula" },
        ...(points.length ? [fitted(id, points.join("\n"), { x: 6, y: top + panelH + 4, width: 88, height: 92 - (top + panelH + 4) }, "body", { fontSize: 21, listStyle: "number", lineHeight: 1.4 }, BODY_MIN)] : [])
      ];
    }
  },
  closing: {
    id: "closing",
    name: "Closing",
    purpose: "End with a call to action or summary.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 20),
      fitted(id, c.title, { x: 8, y: 28, width: 84, height: 30 }, "title", { ...heading, fontSize: 60, align: "left", verticalAlign: "middle" }, 36),
      ...(c.subtitle ? [fitted(id, c.subtitle, { x: 8, y: 61, width: 76, height: 14 }, "subtitle", { fontSize: 24, colorToken: "muted" }, 16)] : []),
      shape(id, "rectangle", { x: 8, y: 78, width: 84, height: 0.4 }, "accent")
    ]
  }
};

/** Build a slide from validated content. Throws if content is invalid. */
export function buildSlide(
  layoutId: LayoutId,
  content: SlideContent,
  makeId: () => string,
  extras: Pick<Slide, "speakerNotes" | "sources"> = { speakerNotes: "", sources: [] },
  media?: LayoutMedia
): Slide {
  const parsed = SlideContent.parse(content);
  const elements = layouts[layoutId].build(parsed, makeId, media);
  const prompt = parsed.prompt?.trim();
  if (!prompt) return { id: makeId(), layoutId, elements, ...extras };
  const strip = promptStrip(layoutId, elements, prompt, makeId);
  if (strip) return { id: makeId(), layoutId, elements: [...elements, ...strip], ...extras };
  // No room on the slide: the question goes to the presenter, never lost (v4 Sprint 22).
  const notes = [extras.speakerNotes, `Ask the audience: ${prompt}`].filter(Boolean).join("\n");
  return { id: makeId(), layoutId, elements, ...extras, speakerNotes: notes.slice(0, 4000) };
}

/** Layouts with a full-width body that can take a prompt strip under it. */
const PROMPT_LAYOUTS = new Set<LayoutId>(["bullets", "cards", "agenda", "columns", "two-column", "terms", "numbers", "diagram", "table", "chart", "code", "example"]);

/**
 * "Think about it: …" under the slide's content (v4 Sprint 22): a thin accent rule and
 * one line, when the content leaves room above the bottom edge; otherwise undefined.
 */
function promptStrip(layoutId: LayoutId, elements: SlideElement[], prompt: string, id: () => string): SlideElement[] | undefined {
  if (!PROMPT_LAYOUTS.has(layoutId)) return undefined;
  // A top-aligned text box is often taller than its text: count only the lines it really uses.
  const used = (e: SlideElement) => {
    if (e.type !== "text" || e.style.verticalAlign !== "top" || e.role === "title") return e.height;
    const list = Boolean(e.style.listStyle && e.style.listStyle !== "none");
    // 10% spare: the estimate can be a little short on wrapped numbered points (Sprint 22).
    return Math.min(e.height, estimateTextHeight(e.content, { width: e.width }, e.style.fontSize, { lineHeight: e.style.lineHeight ?? 1.35, list }) * 1.1 + 2);
  };
  const bottom = Math.max(0, ...elements.filter((e) => e.type !== "image").map((e) => e.y + used(e)));
  const h = textHeight(prompt.length, 18, 84, 1.35) + 1.5;
  const y = bottom + 3;
  if (y + h > 95) return undefined;
  // Text boxes end where their text ends, so the strip never sits on top of one.
  for (const e of elements) if (e.type === "text" && e.y + e.height > y - 1) e.height = Math.max(4, used(e));
  return [
    { ...shape(id, "rectangle", { x: 6, y, width: 0.6, height: h }, "accent"), morphKey: "prompt-rule" },
    { ...text(id, prompt, { x: 8, y, width: 86, height: h }, "caption", { fontSize: 18, fontWeight: 600, colorToken: "accent", verticalAlign: "middle", lineHeight: 1.35 }), morphKey: "prompt" }
  ];
}

/** The first photo on a slide, so a layout change or rewrite can keep it. */
export function slidePhoto(slide: Slide): Photo | undefined {
  for (const el of slide.elements) if (el.type === "image" && el.photo) return el.photo;
  return undefined;
}

/**
 * Best-effort inverse of `build`: recover structured content from a slide's text
 * elements so a slide can switch layouts or be regenerated without losing text.
 * Elements are read in their layout order; user-added extra text boxes are kept
 * as extra bullets so nothing silently disappears.
 */
export function slideToContent(slide: Slide): SlideContent {
  const read = isItemLayout(slide.layoutId) ? readItems(slide) : undefined;
  const texts = slide.elements.filter((e): e is TextElement => e.type === "text" && e.content.trim() !== "" && !read?.used.has(e.id));
  const lines = (value: string) => value.split("\n").map((l) => l.trim()).filter(Boolean);
  const content: SlideContent = { title: "" };
  const bodies: TextElement[] = [];
  const subtitles: TextElement[] = [];

  for (const el of texts) {
    // Code stays code, exactly as written (v4 Sprint 20C).
    if (el.code) {
      if (!content.code) content.code = { language: el.code.language, text: el.content.replace(/\s+$/, "").slice(0, CODE_MAX) };
      continue;
    }
    // The worked example's formula and the audience prompt keep their own fields (v4 Sprint 22).
    if (el.morphKey === "formula") {
      if (!content.formula && el.content.trim() !== "Type the equation or formula here") content.formula = el.content.trim().slice(0, FORMULA_MAX);
      continue;
    }
    if (el.morphKey === "prompt") {
      if (!content.prompt) content.prompt = el.content.trim().slice(0, PROMPT_MAX);
      continue;
    }
    if (el.role === "title" && !content.title) content.title = el.content.trim();
    else if (el.role === "label" && !content.eyebrow && el.content.trim().length <= 60 && el.content.trim() !== "\u201C") content.eyebrow = el.content.trim();
    else if (el.role === "subtitle") subtitles.push(el);
    else if (el.role === "body") bodies.push(el);
    else if (el.role === "caption") content.attribution = el.content.replace(/^\u2014\s*/, "").trim();
  }

  switch (slide.layoutId) {
    case "two-column":
      content.leftHeading = subtitles[0]?.content.trim();
      content.rightHeading = subtitles[1]?.content.trim();
      content.leftBullets = bodies[0] ? lines(bodies[0].content) : undefined;
      content.rightBullets = bodies[1] ? lines(bodies[1].content) : undefined;
      content.bullets = [...(content.leftBullets ?? []), ...(content.rightBullets ?? [])];
      break;
    case "stat": {
      // stat layout: big number is the "title" role, headline is a subtitle
      content.stat = content.title === "—" ? undefined : content.title;
      content.title = subtitles[0]?.content.trim() || content.title;
      content.subtitle = bodies[0]?.content.trim();
      // Several lines of context are the slide's points: they come back as points (Sprint 20C part 2).
      if (bodies[0] && lines(bodies[0].content).length > 1) content.bullets = lines(bodies[0].content);
      break;
    }
    default:
      content.subtitle = subtitles[0]?.content.trim();
      content.bullets = bodies.flatMap((b) => lines(b.content));
  }

  if (read?.items.length) {
    content.items = read.items;
    // Bullets too, so a switch to a bullet or photo layout keeps every point.
    content.bullets = read.items.map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? ""));
  }
  const visuals = visualContent(slide);
  const picture = slide.elements.find((e): e is ImageElement => e.type === "image");
  if (picture?.altText.trim()) content.imageQuery = picture.altText.trim();
  if (!content.title) content.title = content.subtitle ?? content.bullets?.[0] ?? "Untitled slide";
  // Respect content budgets so the result always passes SlideContent validation.
  const cut = (v: string | undefined, max: number) => (v === undefined ? undefined : v.slice(0, max).trim() || undefined);
  const list = (v: string[] | undefined, items: number, max: number) => {
    const out = (v ?? []).map((x) => x.slice(0, max).trim()).filter(Boolean).slice(0, items);
    return out.length ? out : undefined;
  };
  return {
    eyebrow: cut(content.eyebrow, 60),
    title: cut(content.title, 120) ?? "Untitled slide",
    subtitle: cut(content.subtitle, 400),
    // Full text on a layout switch (owner's rule, Sprint 20A/B): only the content limits apply.
    bullets: list(content.bullets, 6, TEXT_MAX.bullet),
    leftHeading: cut(content.leftHeading, 60),
    leftBullets: list(content.leftBullets, 5, TEXT_MAX.side),
    rightHeading: cut(content.rightHeading, 60),
    rightBullets: list(content.rightBullets, 5, TEXT_MAX.side),
    stat: cut(content.stat, 16),
    attribution: cut(content.attribution, 120),
    imageQuery: cut(content.imageQuery, 100),
    ...(content.items && content.items.length >= 2 ? { items: content.items.slice(0, 8) } : {}),
    ...(content.code ? { code: content.code } : {}),
    ...(content.formula ? { formula: content.formula } : {}),
    ...(content.prompt ? { prompt: content.prompt } : {}),
    ...visuals
  };
}

const centerIn = (el: SlideElement, box: SlideElement) => {
  const cx = el.x + el.width / 2, cy = el.y + el.height / 2;
  return cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height;
};

/**
 * The item containers of a slide (rounded cards) in reading order: rows for grids,
 * columns first for a two-column numbered list. Shared with the motion director.
 */
export function itemContainers(slide: Pick<Slide, "elements" | "layoutId">): ShapeElement[] {
  const cards = slide.elements.filter((e): e is ShapeElement => e.type === "shape" && e.shape === "roundedRectangle" && e.width < 95);
  const byColumn = slide.layoutId === "agenda";
  return [...cards].sort((a, b) => (byColumn ? a.x - b.x || a.y - b.y : Math.round(a.y) - Math.round(b.y) || a.x - b.x));
}

/** The elements that sit on a container (their centre is inside it). */
export const elementsOn = (slide: Pick<Slide, "elements">, box: SlideElement) => slide.elements.filter((e) => e.id !== box.id && centerIn(e, box));

/** Items back from an item layout: label (subtitle), text (body), value (label role) per card. */
function readItems(slide: Slide): { items: SlideItem[]; used: Set<string> } {
  const used = new Set<string>();
  const items: SlideItem[] = [];
  for (const box of itemContainers(slide)) {
    const it: SlideItem = {};
    for (const el of elementsOn(slide, box)) {
      // A card's icon badge keeps its icon on a layout switch (Sprint 20C).
      if (el.type === "shape" && el.icon && !it.icon) it.icon = el.icon;
      if (el.type !== "text") continue;
      used.add(el.id);
      const value = el.content.trim();
      if (!value) continue;
      if (el.role === "subtitle" && !it.label) it.label = value.slice(0, 60);
      // Full text (owner's rule): only the content limit applies.
      else if (el.role === "body" && !it.text) it.text = value.slice(0, TEXT_MAX.item);
      else if (el.role === "label" && !it.value) it.value = value.slice(0, 16);
    }
    if (it.label || it.text) items.push(it);
  }
  return { items, used };
}

/** The slide's first chart, diagram and table as layout content (clipped to the content budgets). */
function visualContent(slide: Slide): Pick<SlideContent, "chart" | "diagram" | "table"> {
  const out: Pick<SlideContent, "chart" | "diagram" | "table"> = {};
  const chart = slide.elements.find((e): e is ChartElement => e.type === "chart");
  if (chart) {
    const m = chartMatrix(chart);
    if (m.categories.length >= 2 && m.series.length) {
      out.chart = {
        type: chart.chartType,
        categories: m.categories.slice(0, 12).map((c) => c.slice(0, 40)),
        series: m.series.slice(0, 4).map((s) => ({ label: s.label.slice(0, 60), values: s.values.slice(0, 12) })),
        ...(chart.valueSuffix ? { valueSuffix: chart.valueSuffix } : {}),
        ...(chart.dataNote ? { note: chart.dataNote } : {})
      };
    }
  }
  const diagram = slide.elements.find((e): e is DiagramElement => e.type === "diagram");
  const items = diagram?.nodes.filter((n) => n.label.trim()).slice(0, 8).map((n) => ({ label: n.label.trim().slice(0, 80), ...(n.detail?.trim() ? { detail: n.detail.trim().slice(0, TEXT_MAX.diagramDetail) } : {}) }));
  if (diagram && items && items.length >= 2) out.diagram = { type: diagram.diagramType, items };
  const table = slide.elements.find((e): e is TableElement => e.type === "table");
  if (table && table.rows.length >= 2 && table.rows[0].length >= 2) out.table = table.rows.slice(0, 8).map((r) => r.slice(0, 5).map((c) => c.trim().slice(0, 300)));
  return out;
}

/**
 * After a layout change: charts, diagrams, tables and 3D models are never lost.
 * If the new layout places one of the same type, the original (with all its
 * data and styling) takes the new spot; otherwise it is kept where it was.
 */
export function carryVisuals(from: Slide, rebuilt: SlideElement[]): SlideElement[] {
  const out = [...rebuilt];
  const taken = new Set<number>();
  for (const el of from.elements) {
    if (el.type !== "chart" && el.type !== "diagram" && el.type !== "table" && el.type !== "model") continue;
    const spot = out.findIndex((e, i) => i < rebuilt.length && !taken.has(i) && e.type === el.type);
    if (spot === -1) { out.push(el); continue; }
    taken.add(spot);
    const { x, y, width, height } = out[spot];
    out[spot] = { ...el, x, y, width, height };
  }
  return out;
}
