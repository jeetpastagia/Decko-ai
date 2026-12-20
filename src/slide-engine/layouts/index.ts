/**
 * Layout catalog. The AI (Sprint 2) never positions elements itself: it picks an
 * allowlisted layoutId and supplies SlideContent; the layout turns that into
 * positioned, theme-token-based elements. See docs/blueprint/05_AI_PIPELINE.md.
 */
import { z } from "zod";
import type { ImageElement, Photo, ShapeElement, Slide, SlideElement, TextElement, TextStyle } from "../schema";

export const layoutIds = ["title", "section", "bullets", "two-column", "photo", "quote", "stat", "closing"] as const;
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
  imageQuery: z.string().trim().max(100).optional()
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
    imageQuery: cut(content.imageQuery, 100)
  };
}
