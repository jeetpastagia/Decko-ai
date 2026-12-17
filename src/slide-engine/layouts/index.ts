/**
 * Layout catalog. The AI (Sprint 2) never positions elements itself: it picks an
 * allowlisted layoutId and supplies SlideContent; the layout turns that into
 * positioned, theme-token-based elements. See docs/blueprint/05_AI_PIPELINE.md.
 */
import { z } from "zod";
import type { ShapeElement, Slide, SlideElement, TextElement, TextStyle } from "../schema";

export const layoutIds = ["title", "section", "bullets", "two-column", "quote", "stat", "closing"] as const;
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
  attribution: z.string().trim().max(120).optional()
});
export type SlideContent = z.infer<typeof SlideContent>;

export type LayoutDefinition = {
  id: LayoutId;
  name: string;
  /** Guidance for the AI layout-selection step. */
  purpose: string;
  build: (content: SlideContent, makeId: () => string) => SlideElement[];
};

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

const eyebrow = (makeId: () => string, value: string | undefined, y: number): TextElement[] =>
  value
    ? [text(makeId, value.toUpperCase(), { x: 8, y, width: 70, height: 6 }, "label", { fontSize: 14, fontWeight: 700, colorToken: "accent" })]
    : [];

const heading = { fontFamilyToken: "heading", fontWeight: 800, lineHeight: 1.1 } as const;

export const layouts: Record<LayoutId, LayoutDefinition> = {
  title: {
    id: "title",
    name: "Title",
    purpose: "Opening slide: deck title and one-line promise.",
    build: (c, id) => [
      shape(id, "rectangle", { x: 8, y: 22, width: 6, height: 1.2 }, "accent"),
      ...eyebrow(id, c.eyebrow, 12),
      text(id, c.title, { x: 8, y: 27, width: 80, height: 32 }, "title", { ...heading, fontSize: 64, verticalAlign: "bottom" }),
      ...(c.subtitle ? [text(id, c.subtitle, { x: 8, y: 63, width: 70, height: 16 }, "subtitle", { fontSize: 26, colorToken: "muted" })] : [])
    ]
  },
  section: {
    id: "section",
    name: "Section break",
    purpose: "Introduce a new part of the story.",
    build: (c, id) => [
      shape(id, "rectangle", { x: 0, y: 0, width: 38, height: 100 }, "surface"),
      text(id, c.eyebrow ?? "", { x: 6, y: 34, width: 28, height: 30 }, "label", { ...heading, fontSize: 96, colorToken: "accent" }),
      text(id, c.title, { x: 44, y: 30, width: 50, height: 26 }, "title", { ...heading, fontSize: 48, verticalAlign: "bottom" }),
      ...(c.subtitle ? [text(id, c.subtitle, { x: 44, y: 59, width: 48, height: 18 }, "subtitle", { fontSize: 22, colorToken: "muted" })] : [])
    ]
  },
  bullets: {
    id: "bullets",
    name: "Title and bullets",
    purpose: "Explain one idea with 2–6 short supporting points.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 9),
      text(id, c.title, { x: 8, y: 16, width: 84, height: 18 }, "title", { ...heading, fontSize: 44, verticalAlign: "bottom" }),
      text(id, (c.bullets ?? []).join("\n"), { x: 8, y: 40, width: 80, height: 50 }, "body", { fontSize: 24, listStyle: "bullet", lineHeight: 1.5 })
    ]
  },
  "two-column": {
    id: "two-column",
    name: "Two columns",
    purpose: "Compare two options, before/after, or pros/cons.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 8),
      text(id, c.title, { x: 8, y: 14, width: 84, height: 15 }, "title", { ...heading, fontSize: 40, verticalAlign: "bottom" }),
      shape(id, "roundedRectangle", { x: 8, y: 35, width: 40, height: 55 }, "surface"),
      shape(id, "roundedRectangle", { x: 52, y: 35, width: 40, height: 55 }, "surface"),
      text(id, c.leftHeading ?? "", { x: 11, y: 39, width: 34, height: 8 }, "subtitle", { ...heading, fontSize: 24, colorToken: "accent" }),
      text(id, (c.leftBullets ?? []).join("\n"), { x: 11, y: 49, width: 34, height: 38 }, "body", { fontSize: 20, listStyle: "bullet" }),
      text(id, c.rightHeading ?? "", { x: 55, y: 39, width: 34, height: 8 }, "subtitle", { ...heading, fontSize: 24, colorToken: "accent2" }),
      text(id, (c.rightBullets ?? []).join("\n"), { x: 55, y: 49, width: 34, height: 38 }, "body", { fontSize: 20, listStyle: "bullet" })
    ]
  },
  quote: {
    id: "quote",
    name: "Quote / key message",
    purpose: "Emphasise a single memorable statement.",
    build: (c, id) => [
      text(id, "\u201C", { x: 8, y: 6, width: 12, height: 22 }, "label", { ...heading, fontSize: 140, colorToken: "accent" }),
      text(id, c.title, { x: 8, y: 28, width: 82, height: 38 }, "title", { ...heading, fontSize: 48, fontWeight: 700, verticalAlign: "middle" }),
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
      text(id, c.title, { x: 56, y: 24, width: 36, height: 22 }, "subtitle", { ...heading, fontSize: 32, verticalAlign: "bottom" }),
      ...(c.subtitle ? [text(id, c.subtitle, { x: 56, y: 50, width: 36, height: 30 }, "body", { fontSize: 20, colorToken: "muted" })] : [])
    ]
  },
  closing: {
    id: "closing",
    name: "Closing",
    purpose: "End with a call to action or summary.",
    build: (c, id) => [
      ...eyebrow(id, c.eyebrow, 20),
      text(id, c.title, { x: 8, y: 28, width: 84, height: 30 }, "title", { ...heading, fontSize: 60, align: "left", verticalAlign: "middle" }),
      ...(c.subtitle ? [text(id, c.subtitle, { x: 8, y: 62, width: 76, height: 10 }, "subtitle", { fontSize: 24, colorToken: "muted" })] : []),
      shape(id, "rectangle", { x: 8, y: 78, width: 84, height: 0.4 }, "accent")
    ]
  }
};

/** Build a slide from validated content. Throws if content is invalid. */
export function buildSlide(
  layoutId: LayoutId,
  content: SlideContent,
  makeId: () => string,
  extras: Pick<Slide, "speakerNotes" | "sources"> = { speakerNotes: "", sources: [] }
): Slide {
  const parsed = SlideContent.parse(content);
  return { id: makeId(), layoutId, elements: layouts[layoutId].build(parsed, makeId), ...extras };
}
