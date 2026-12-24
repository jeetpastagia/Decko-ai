/**
 * Layout catalog. The AI (Sprint 2) never positions elements itself: it picks an
 * allowlisted layoutId and supplies SlideContent; the layout turns that into
 * positioned, theme-token-based elements. See docs/blueprint/05_AI_PIPELINE.md.
 */
import { z } from "zod";
import { chartTypes, diagramTypes, type ChartElement, type DiagramElement, type ImageElement, type Photo, type ShapeElement, type Slide, type SlideElement, type TableElement, type TextElement, type TextStyle } from "../schema";
import { chartMatrix } from "../charts/data";

export const layoutIds = ["title", "section", "bullets", "two-column", "photo", "quote", "stat", "chart", "diagram", "table", "closing"] as const;
export const LayoutId = z.enum(layoutIds);
export type LayoutId = z.infer<typeof LayoutId>;

/** Structured content a layout accepts. Limits keep text inside the canvas. */
export const SlideContent = z.object({
  eyebrow: z.string().trim().max(60).optional(),
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(240).optional(),
  bullets: z.array(z.string().trim().min(1).max(160)).max(6).optional(),
  leftHeading: z.string().trim().max(60).optional(),
  leftBullets: z.array(z.string().trim().min(1).max(120)).max(5).optional(),
  rightHeading: z.string().trim().max(60).optional(),
  rightBullets: z.array(z.string().trim().min(1).max(120)).max(5).optional(),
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
    items: z.array(z.object({ label: z.string().trim().min(1).max(80), detail: z.string().trim().max(160).optional() })).min(2).max(8)
  }).optional(),
  /** "table" layout: first row is the header. */
  table: z.array(z.array(z.string().trim().max(120)).min(2).max(5)).min(2).max(8).optional()
});
export type SlideContent = z.infer<typeof SlideContent>;

export type LayoutDefinition = {
  id: LayoutId;
  name: string;
  /** Guidance for the AI layout-selection step. */
  purpose: string;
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
  return text(makeId, content, box, role, { ...overrides, fontSize });
}

/** Shared top of the chart, diagram and table layouts. */
const visualHeader = (id: () => string, c: SlideContent): SlideElement[] => [
  ...eyebrow(id, c.eyebrow, 6),
  fitted(id, c.title, { x: 8, y: 11, width: 84, height: 13 }, "title", { ...heading, fontSize: 38, verticalAlign: "bottom" }, 26)
];
const visualBox = { x: 8, y: 28, width: 84, height: 64 };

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

function diagramFromContent(id: () => string, c: SlideContent): DiagramElement {
  const d = c.diagram ?? { type: "process" as const, items: [{ label: "Step 1" }, { label: "Step 2" }, { label: "Step 3" }] };
  const items = d.type === "swot" ? d.items.slice(0, 4) : d.items;
  const nodes = items.map((it) => ({ id: id(), label: it.label, ...(it.detail ? { detail: it.detail } : {}) }));
  const edges = d.type === "flowchart" ? nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }))
    : d.type === "org" ? nodes.slice(1).map((n) => ({ from: nodes[0].id, to: n.id })) : [];
  return { id: id(), type: "diagram", diagramType: d.type, ...visualBox, nodes, edges };
}

function tableFromContent(id: () => string, c: SlideContent): TableElement {
  const rows = c.table ?? [["Item", "Detail"], ["", ""], ["", ""]];
  const cols = Math.max(...rows.map((r) => r.length));
  return { id: id(), type: "table", ...visualBox, rows: rows.map((r) => [...r, ...Array(cols - r.length).fill("")]) };
}

export const layouts: Record<LayoutId, LayoutDefinition> = {
  title: {
    id: "title",
    name: "Title",
    purpose: "Opening slide: deck title and one-line promise.",
    build: (c, id) => [
      shape(id, "rectangle", { x: 8, y: 22, width: 6, height: 1.2 }, "accent"),
      ...eyebrow(id, c.eyebrow, 12),
      fitted(id, c.title, { x: 8, y: 27, width: 80, height: 32 }, "title", { ...heading, fontSize: 64, verticalAlign: "bottom" }, 40),
      ...(c.subtitle ? [fitted(id, c.subtitle, { x: 8, y: 63, width: 70, height: 20 }, "subtitle", { fontSize: 26, colorToken: "muted" }, 18)] : [])
    ]
  },
  section: {
    id: "section",
    name: "Section break",
    purpose: "Introduce a new part of the story.",
    build: (c, id) => [
      shape(id, "rectangle", { x: 0, y: 0, width: 38, height: 100 }, "surface"),
      text(id, c.eyebrow ?? "", { x: 6, y: 34, width: 28, height: 30 }, "label", { ...heading, fontSize: 96, colorToken: "accent" }),
      fitted(id, c.title, { x: 44, y: 30, width: 50, height: 26 }, "title", { ...heading, fontSize: 48, verticalAlign: "bottom" }, 32),
      ...(c.subtitle ? [fitted(id, c.subtitle, { x: 44, y: 59, width: 48, height: 24 }, "subtitle", { fontSize: 22, colorToken: "muted" }, 16)] : [])
    ]
  },
  bullets: {
    id: "bullets",
    name: "Title and bullets",
    purpose: "Explain one idea with 2–6 supporting points.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 9),
      fitted(id, c.title, { x: 8, y: 16, width: 84, height: 18 }, "title", { ...heading, fontSize: 44, verticalAlign: "bottom" }, 30),
      fitted(id, (c.bullets ?? []).join("\n"), { x: 8, y: 38, width: 82, height: 54 }, "body", { fontSize: 24, listStyle: "bullet", lineHeight: 1.45 }, 15)
    ]
  },
  "two-column": {
    id: "two-column",
    name: "Two columns",
    purpose: "Compare two options, before/after, or pros/cons.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 8),
      fitted(id, c.title, { x: 8, y: 14, width: 84, height: 15 }, "title", { ...heading, fontSize: 40, verticalAlign: "bottom" }, 28),
      shape(id, "roundedRectangle", { x: 8, y: 35, width: 40, height: 55 }, "surface"),
      shape(id, "roundedRectangle", { x: 52, y: 35, width: 40, height: 55 }, "surface"),
      text(id, c.leftHeading ?? "", { x: 11, y: 39, width: 34, height: 8 }, "subtitle", { ...heading, fontSize: 24, colorToken: "accent" }),
      fitted(id, (c.leftBullets ?? []).join("\n"), { x: 11, y: 49, width: 34, height: 38 }, "body", { fontSize: 20, listStyle: "bullet" }, 13),
      text(id, c.rightHeading ?? "", { x: 55, y: 39, width: 34, height: 8 }, "subtitle", { ...heading, fontSize: 24, colorToken: "accent2" }),
      fitted(id, (c.rightBullets ?? []).join("\n"), { x: 55, y: 49, width: 34, height: 38 }, "body", { fontSize: 20, listStyle: "bullet" }, 13)
    ]
  },
  photo: {
    id: "photo",
    name: "Text and photo",
    purpose: "One idea with 2–4 points beside a real-world photo that shows it (a place, object, animal, activity or scene). Needs imageQuery.",
    build: (c, id, media) => [
      ...eyebrow(id, c.eyebrow, 10),
      fitted(id, c.title, { x: 6, y: 16, width: 46, height: 22 }, "title", { ...heading, fontSize: 40, verticalAlign: "bottom" }, 26),
      fitted(id, (c.bullets ?? []).join("\n"), { x: 6, y: 42, width: 46, height: 50 }, "body", { fontSize: 21, listStyle: "bullet", lineHeight: 1.4 }, 13),
      image(id, { x: 57, y: 0, width: 43, height: 100 }, c.imageQuery ?? c.title, media?.photo)
    ]
  },
  quote: {
    id: "quote",
    name: "Quote / key message",
    purpose: "Emphasise a single memorable statement.",
    build: (c, id) => [
      text(id, "\u201C", { x: 8, y: 6, width: 12, height: 22 }, "label", { ...heading, fontSize: 140, colorToken: "accent" }),
      fitted(id, c.title, { x: 8, y: 28, width: 82, height: 38 }, "title", { ...heading, fontSize: 48, fontWeight: 700, verticalAlign: "middle" }, 28),
      ...(c.attribution ? [text(id, `\u2014 ${c.attribution}`, { x: 8, y: 72, width: 70, height: 8 }, "caption", { fontSize: 20, colorToken: "muted" })] : [])
    ]
  },
  stat: {
    id: "stat",
    name: "Big number",
    purpose: "Highlight one striking number with context.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 12),
      text(id, c.stat ?? "", { x: 8, y: 20, width: 46, height: 40 }, "title", { ...heading, fontSize: 130, colorToken: "accent", verticalAlign: "middle" }),
      fitted(id, c.title, { x: 56, y: 24, width: 36, height: 22 }, "subtitle", { ...heading, fontSize: 32, verticalAlign: "bottom" }, 22),
      ...(c.subtitle ? [fitted(id, c.subtitle, { x: 56, y: 50, width: 36, height: 38 }, "body", { fontSize: 20, colorToken: "muted" }, 14)] : [])
    ]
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
  return { id: makeId(), layoutId, elements: layouts[layoutId].build(parsed, makeId, media), ...extras };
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
  const texts = slide.elements.filter((e): e is TextElement => e.type === "text" && e.content.trim() !== "");
  const lines = (value: string) => value.split("\n").map((l) => l.trim()).filter(Boolean);
  const content: SlideContent = { title: "" };
  const bodies: TextElement[] = [];
  const subtitles: TextElement[] = [];

  for (const el of texts) {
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
      content.stat = content.title;
      content.title = subtitles[0]?.content.trim() || content.title;
      content.subtitle = bodies[0]?.content.trim();
      break;
    }
    default:
      content.subtitle = subtitles[0]?.content.trim();
      content.bullets = bodies.flatMap((b) => lines(b.content));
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
    subtitle: cut(content.subtitle, 240),
    bullets: list(content.bullets, 6, 160),
    leftHeading: cut(content.leftHeading, 60),
    leftBullets: list(content.leftBullets, 5, 120),
    rightHeading: cut(content.rightHeading, 60),
    rightBullets: list(content.rightBullets, 5, 120),
    stat: cut(content.stat, 16),
    attribution: cut(content.attribution, 120),
    imageQuery: cut(content.imageQuery, 100),
    ...visuals
  };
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
  const items = diagram?.nodes.filter((n) => n.label.trim()).slice(0, 8).map((n) => ({ label: n.label.trim().slice(0, 80), ...(n.detail?.trim() ? { detail: n.detail.trim().slice(0, 160) } : {}) }));
  if (diagram && items && items.length >= 2) out.diagram = { type: diagram.diagramType, items };
  const table = slide.elements.find((e): e is TableElement => e.type === "table");
  if (table && table.rows.length >= 2 && table.rows[0].length >= 2) out.table = table.rows.slice(0, 8).map((r) => r.slice(0, 5).map((c) => c.trim().slice(0, 120)));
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
