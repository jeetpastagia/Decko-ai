/**
 * PowerPoint export. Two steps:
 *  1. `planDeck` — pure mapping from the canonical deck to a plain "plan"
 *     (positions in inches, sizes in points). Unit-tested.
 *  2. `buildPptx` — feeds the plan to pptxgenjs (loaded only when exporting).
 *
 * Units: slides are 13.333 × 7.5 in (16:9, PowerPoint "Widescreen"), i.e. 960 pt
 * wide. Element geometry is in % of the slide; font size is in 1/1000 of the
 * slide width, so points = fontSize × 0.96.
 */
import type { ModelSource, PresentationDocument, ShapeElement, Slide, SlideElement, TextElement } from "@/slide-engine/schema";
import { modelName, modelPalette, type ModelPalette } from "@/features/models/catalog";
import { deckTheme, type Theme } from "@/slide-engine/themes";
import { fonts } from "@/slide-engine/fonts";
import { bulletChars, isListStyle, isNumbered, type ListStyle } from "@/slide-engine/lists";
import { authorLink, photoCredit, photoSrc } from "@/slide-engine/photos";
import { sourceLineBox, sourceLineText } from "@/slide-engine/source-line";
import { CODE_COLORS, highlight } from "@/slide-engine/code";
import { iconSvg } from "@/slide-engine/icons";
import { planChart, planDiagram, planTable, type PlannedChart, type PlannedDiagram, type PlannedTable } from "./pptx-visuals";

export const SLIDE_W_IN = 13.333;
export const SLIDE_H_IN = 7.5;
const PT_PER_UNIT = 0.96; // 960 pt slide width / 1000
/** CSS line-height is a multiple of the font size; PowerPoint's "single" spacing is ~1.2×. */
const PPT_SINGLE_LINE = 1.2;
/**
 * PowerPoint's "single" line is the font's own height (ascent + descent), not a fixed 1.2×.
 * With the fixed value, DM Sans lines came out about 8% taller than on screen and long card
 * text ran past the card (v4 Sprint 19C). Values from each font's metrics.
 */
const PPT_LINE: Record<string, number> = {
  "DM Sans": 1.302, Manrope: 1.366, Inter: 1.21, Poppins: 1.5, Montserrat: 1.219, "Space Grotesk": 1.276,
  Georgia: 1.136, "Playfair Display": 1.333, Lora: 1.28, Merriweather: 1.257, Consolas: 1.17, Calibri: 1.22
};
export const pptSingleLine = (fontFace: string) => PPT_LINE[fontFace] ?? PPT_SINGLE_LINE;

/** rotate: degrees clockwise, as in the editor (v3 Sprint 13). Charts, tables and diagrams export straight. */
type Box = { x: number; y: number; w: number; h: number; rotate?: number };

export type PlannedRun = {
  text: string;
  bullet?: { characterCode: string; indent: number } | { type: "number"; numberType: NumberType; indent: number };
  /** Code (v4 Sprint 20C): a coloured token; `breakLine` ends its line. */
  color?: string;
  italic?: boolean;
  breakLine?: boolean;
};

type NumberType = "arabicPeriod" | "arabicParenR" | "alphaLcPeriod" | "alphaUcPeriod" | "romanLcPeriod";

export type PlannedText = Box & {
  kind: "text";
  runs: PlannedRun[];
  fontFace: string;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  lineSpacingMultiple: number;
  charSpacing?: number;
  paraSpaceAfter?: number;
  /** The box links to this page (e.g. a source on the Sources slide). */
  href?: string;
};

export type PlannedShape = Box & {
  kind: "shape";
  /** v4 Sprint 20C: an icon on the shape, as an SVG picture (inches). */
  icon?: { data: string; x: number; y: number; w: number; h: number; name: string };
  shape: "rect" | "roundRect" | "ellipse" | "triangle" | "diamond" | "pentagon" | "hexagon" | "star5";
  fill: string;
  /** 0–100, PowerPoint's fill transparency (v4 Sprint 19B). */
  transparency?: number;
  line?: { color: string; width: number };
  rectRadius?: number;
};

export type PlannedLine = Box & { kind: "line"; color: string; width: number; arrow: boolean };
export type PlannedPlaceholder = Box & { kind: "placeholder"; label: string; color: string };
/** A photo, pre-cropped by the CDN to the frame's exact shape (PowerPoint can't "cover"-crop). */
export type PlannedImage = Box & { kind: "image"; url: string; altText: string; credit?: { text: string; url: string }; fallback: PlannedPlaceholder;
  /** Your own photo (v3 Sprint 14): fetched from storage, cropped to cover by PowerPoint. */
  upload?: { path: string; width: number; height: number; fit: "cover" | "contain" } };
/** A 3D model, exported as a still picture of it (PowerPoint has no live 3D we can rely on). */
export type PlannedModel = Box & { kind: "model"; source: ModelSource; palette: ModelPalette; px: { width: number; height: number }; altText: string; fallback: PlannedPlaceholder };
export type PlannedItem = PlannedText | PlannedShape | PlannedLine | PlannedPlaceholder | PlannedImage | PlannedModel | PlannedChart | PlannedTable | PlannedDiagram;

/** Brand Kit marks (v3 Sprint 14): footer text bottom left, logo bottom right, on every slide. */
export type PlannedBrand = { footer?: { text: string; color: string; fontFace: string }; logo?: { data: string; x: number; y: number; w: number; h: number } };
/** v4 Sprint 20B: the slide's "Source: …" line, bottom right (inches). */
export type PlannedSourceLine = { text: string; x: number; y: number; w: number; h: number; color: string; fontFace: string };
export type PlannedSlide = { background: string; items: PlannedItem[]; notes: string; brand?: PlannedBrand; sourceLine?: PlannedSourceLine };
export type DeckPlan = { title: string; headingFont: string; bodyFont: string; slides: PlannedSlide[] };

const hex = (color: string) => color.replace("#", "").toUpperCase();
const round = (n: number, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits;

function box(el: SlideElement): Box {
  const b: Box = { x: round((el.x / 100) * SLIDE_W_IN), y: round((el.y / 100) * SLIDE_H_IN), w: round((el.width / 100) * SLIDE_W_IN), h: round((el.height / 100) * SLIDE_H_IN) };
  if (el.rotation) b.rotate = ((el.rotation % 360) + 360) % 360;
  return b;
}

const numberTypes: Record<string, NumberType> = {
  number: "arabicPeriod", "number-paren": "arabicParenR", letter: "alphaLcPeriod", "letter-upper": "alphaUcPeriod", roman: "romanLcPeriod"
};

/** Same result as CSS text-transform, so PowerPoint shows what the editor showed. */
export function applyTextCase(text: string, textCase: TextElement["style"]["textCase"]): string {
  switch (textCase) {
    case "uppercase": return text.toUpperCase();
    case "lowercase": return text.toLowerCase();
    case "capitalize": return text.replace(/(^|\s)(\S)/g, (_, space: string, ch: string) => space + ch.toUpperCase());
    default: return text;
  }
}

function planText(el: TextElement, theme: Theme): PlannedText {
  const s = el.style;
  const fontSize = round(s.fontSize * PT_PER_UNIT, 1);
  const listStyle = s.listStyle as ListStyle | undefined;
  const content = applyTextCase(el.content, s.textCase);
  let runs: PlannedRun[];
  if (el.code) {
    // One run per coloured token; empty lines keep their place.
    const lines = highlight(el.content, el.code.language);
    runs = lines.flatMap((row, i) => {
      const last = i === lines.length - 1;
      const tokens: PlannedRun[] = row.length ? row.map((t) => ({ text: t.text, color: hex(CODE_COLORS[t.kind]), ...(t.kind === "comment" ? { italic: true } : {}) })) : [{ text: " " }];
      tokens[tokens.length - 1] = { ...tokens[tokens.length - 1], breakLine: !last };
      return tokens.map((t, j) => (j < tokens.length - 1 ? { ...t, breakLine: false } : t));
    });
  } else if (isListStyle(listStyle)) {
    const indent = round(fontSize * (isNumbered(listStyle) ? 1.75 : 1.25), 1);
    const bullet: PlannedRun["bullet"] = isNumbered(listStyle)
      ? { type: "number", numberType: numberTypes[listStyle], indent }
      : { characterCode: bulletChars[listStyle as keyof typeof bulletChars].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"), indent };
    runs = content.split("\n").filter((line) => line.trim()).map((text) => ({ text, bullet }));
  } else {
    runs = content.split("\n").map((text) => ({ text }));
  }
  const fontFace = s.customFont ? fonts[s.customFont].pptx : theme.fonts[s.fontFamilyToken].pptx;
  return {
    kind: "text",
    ...box(el),
    runs,
    fontFace,
    fontSize,
    color: el.code ? hex(CODE_COLORS.plain) : hex(s.customColor ?? theme.colors[s.colorToken]),
    bold: s.fontWeight >= 600,
    italic: Boolean(s.italic),
    underline: Boolean(s.underline),
    align: s.align,
    valign: s.verticalAlign,
    // At least 0.9: if PowerPoint swaps in another font (deck font not installed), tighter spacing overlaps lines.
    lineSpacingMultiple: Math.max(0.9, round((s.lineHeight ?? 1.3) / pptSingleLine(fontFace), 2)),
    charSpacing: s.letterSpacing ? round(s.letterSpacing * fontSize, 1) : undefined,
    paraSpaceAfter: isListStyle(listStyle) ? round(fontSize * 0.35, 1) : undefined,
    ...(el.href ? { href: el.href } : {})
  };
}

const shapeMap: Record<Exclude<ShapeElement["shape"], "line" | "arrow">, PlannedShape["shape"]> = {
  rectangle: "rect", roundedRectangle: "roundRect", ellipse: "ellipse", triangle: "triangle", diamond: "diamond", pentagon: "pentagon", hexagon: "hexagon", star: "star5"
};

function planShape(el: ShapeElement, theme: Theme): PlannedShape | PlannedLine {
  if (el.shape === "line" || el.shape === "arrow") {
    const color = el.customStroke ?? el.customFill ?? theme.colors[el.strokeToken ?? el.fillToken ?? "accent"];
    const b = box(el);
    // The renderer draws lines horizontally through the middle of their box.
    return { kind: "line", x: b.x, y: round(b.y + b.h / 2), w: b.w, h: 0, color: hex(color), width: round(Math.max(0.75, (el.strokeWidth ?? 2) * 0.75), 2), arrow: el.shape === "arrow" };
  }
  const strokeColor = el.customStroke ?? (el.strokeToken ? theme.colors[el.strokeToken] : undefined);
  return {
    kind: "shape",
    ...box(el),
    shape: shapeMap[el.shape],
    fill: hex(el.customFill ?? theme.colors[el.fillToken ?? "accent"]),
    ...(el.opacity !== undefined && el.opacity < 1 ? { transparency: Math.round((1 - el.opacity) * 100) } : {}),
    line: strokeColor ? { color: hex(strokeColor), width: round((el.strokeWidth ?? 1) * PT_PER_UNIT, 2) } : undefined,
    // Renderer: 1.6% of slide width.
    rectRadius: el.shape === "roundedRectangle" ? round(0.016 * SLIDE_W_IN) : undefined,
    ...(el.icon ? { icon: planIcon(el, theme) } : {})
  };
}

/** The shape's icon as an SVG picture, 58% of the shape, centred (same as the renderer). */
function planIcon(el: ShapeElement, theme: Theme): NonNullable<PlannedShape["icon"]> {
  const b = box(el);
  const side = Math.min(b.w, b.h) * 0.58;
  const svg = iconSvg(el.icon!, theme.colors[el.iconToken ?? "onAccent"]);
  const base64 = typeof btoa === "function" ? btoa(svg) : Buffer.from(svg).toString("base64");
  return { data: `data:image/svg+xml;base64,${base64}`, x: round(b.x + (b.w - side) / 2), y: round(b.y + (b.h - side) / 2), w: round(side), h: round(side), name: el.icon! };
}

function planElement(el: SlideElement, theme: Theme): PlannedItem {
  switch (el.type) {
    case "text": return planText(el, theme);
    case "shape": return planShape(el, theme);
    case "image": {
      const fallback: PlannedPlaceholder = { kind: "placeholder", ...box(el), label: `Photo: ${el.altText || "no description"}`, color: hex(theme.colors.muted) };
      if (el.upload) return { kind: "image", ...box(el), url: `upload:${el.upload.path}`, altText: el.altText, fallback, upload: { ...el.upload, fit: el.fit } };
      if (!el.photo) return fallback;
      // 1600 px across the full slide width; at least 400 px for small frames.
      const pxW = Math.max(400, Math.round(16 * el.width));
      const pxH = Math.round((pxW * (el.height * 9)) / (el.width * 16));
      return { kind: "image", ...box(el), url: photoSrc(el.photo, pxW, el.fit === "cover" ? pxH : undefined), altText: el.altText, credit: { text: photoCredit(el.photo), url: authorLink(el.photo) }, fallback };
    }
    case "chart": return planChart(el, box(el), theme);
    case "table": return planTable(el, box(el), theme);
    case "diagram": return planDiagram(el, box(el), theme);
    case "model": {
      // Twice the on-screen size of a 1600 px slide, so it stays sharp when projected.
      const long = Math.min(2048, Math.max(400, Math.round(32 * Math.max(el.width, (el.height * 9) / 16))));
      const aspect = (el.width * 16) / (el.height * 9);
      const px = aspect >= 1 ? { width: long, height: Math.round(long / aspect) } : { width: Math.round(long * aspect), height: long };
      const fallback: PlannedPlaceholder = { kind: "placeholder", ...box(el), label: `3D model: ${modelName(el.source)}`, color: hex(theme.colors.muted) };
      return { kind: "model", ...box(el), source: el.source, palette: modelPalette(theme.colors, el.colorToken), px, altText: el.altText || modelName(el.source), fallback };
    }
  }
}

export function planSlide(slide: Slide, theme: Theme): PlannedSlide {
  const ordered = slide.elements.map((el, i) => ({ el, z: el.zIndex ?? i, i })).sort((a, b) => a.z - b.z || a.i - b.i);
  const brand = planBrand(theme);
  const text = sourceLineText(slide);
  const box = sourceLineBox(Boolean(theme.brand?.logo));
  const sourceLine = text
    ? { text, x: SLIDE_W_IN * (1 - (box.right + box.width) / 100), y: SLIDE_H_IN * (1 - (box.bottom + box.height) / 100), w: SLIDE_W_IN * (box.width / 100), h: SLIDE_H_IN * (box.height / 100), color: hex(theme.colors.muted), fontFace: theme.fonts.body.pptx }
    : undefined;
  return { background: hex(theme.colors.background), items: ordered.map(({ el }) => planElement(el, theme)), notes: slide.speakerNotes, ...(brand ? { brand } : {}), ...(sourceLine ? { sourceLine } : {}) };
}

/** Same places as on screen: footer at 4% / 2.4% from the bottom, logo 5% high at 3% / 2%. */
function planBrand(theme: Theme): PlannedBrand | undefined {
  if (!theme.brand) return undefined;
  const out: PlannedBrand = {};
  if (theme.brand.footer) out.footer = { text: theme.brand.footer, color: hex(theme.colors.muted), fontFace: theme.fonts.body.pptx };
  if (theme.brand.logo) {
    const h = SLIDE_H_IN * 0.05;
    const w = Math.min(SLIDE_W_IN * 0.16, h * (theme.brand.logoAspect ?? 3));
    out.logo = { data: theme.brand.logo, x: SLIDE_W_IN * 0.97 - w, y: SLIDE_H_IN * 0.98 - h, w, h };
  }
  return out.footer || out.logo ? out : undefined;
}

export function planDeck(doc: PresentationDocument): DeckPlan {
  const theme = deckTheme(doc);
  return { title: doc.title, headingFont: theme.fonts.heading.pptx, bodyFont: theme.fonts.body.pptx, slides: doc.slides.map((s) => planSlide(s, theme)) };
}

/** Safe file name from the deck title. */
export function exportFileName(title: string, ext: "pptx" | "pdf" | "png" | "jpg" | "zip"): string {
  const base = title.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "presentation";
  return `${base}.${ext}`;
}

/** Download a photo as a data URL so it's embedded in the file (works offline). Null on failure. */
async function fetchDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Your own photo, read from storage (owner or shared-deck viewer). Null on failure. */
async function uploadedDataUrl(path: string): Promise<string | null> {
  try {
    const { photoDataUrl } = await import("@/features/photos/uploads");
    return await photoDataUrl(path);
  } catch {
    return null;
  }
}

/** Build the PowerPoint file with pptxgenjs (dynamically imported — it's ~400 KB). */
export async function buildPptx(doc: PresentationDocument) {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const plan = planDeck(doc);
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = plan.title;
  pptx.company = "Made with Decko AI";
  pptx.theme = { headFontFace: plan.headingFont, bodyFontFace: plan.bodyFont };

  // Fetch every photo once, in parallel, before building slides.
  const urls = [...new Set(plan.slides.flatMap((s) => s.items.flatMap((i) => (i.kind === "image" ? [i.url] : []))))];
  const images = new Map(await Promise.all(urls.map(async (u) => [u, u.startsWith("upload:") ? await uploadedDataUrl(u.slice(7)) : await fetchDataUrl(u)] as const)));
  // 3D models become still pictures, drawn in this browser (three.js loads only if the deck has one).
  const models = plan.slides.flatMap((s) => s.items.filter((i): i is PlannedModel => i.kind === "model"));
  const stage = models.length ? await import("@/features/models/stage").catch(() => null) : null;
  const pictures = new Map<PlannedModel, string | null>();
  for (const m of models) pictures.set(m, stage ? await stage.posterUrl(m.source, m.palette, m.px.width, m.px.height).catch(() => null) : null);

  for (const planned of plan.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: planned.background };
    for (const item of planned.items) {
      if (item.kind === "diagram") {
        for (const c of item.connectors) {
          slide.addShape("line", { x: Math.min(c.x1, c.x2), y: Math.min(c.y1, c.y2), w: Math.max(0.01, Math.abs(c.x2 - c.x1)), h: Math.abs(c.y2 - c.y1), flipH: c.x2 < c.x1, flipV: c.y2 < c.y1, line: { color: c.color, width: 1.5, endArrowType: c.arrow ? "triangle" : undefined } });
        }
        for (const bx of item.boxes) {
          slide.addText(
            [{ text: bx.label, options: { bold: true, breakLine: Boolean(bx.detail) } }, ...(bx.detail ? [{ text: bx.detail, options: { fontSize: Math.max(8, item.fontSize - 2) } }] : [])],
            { x: bx.x, y: bx.y, w: bx.w, h: bx.h, shape: bx.shape, fill: { color: bx.fill }, color: bx.color, fontFace: item.fontFace, fontSize: item.fontSize, align: "center", valign: "middle", margin: 4, fit: "shrink", rectRadius: bx.shape === "roundRect" ? 0.12 : undefined }
          );
        }
        for (const cap of item.captions) {
          if (cap.text) slide.addText(cap.text, { x: cap.x, y: cap.y, w: cap.w, h: cap.h, color: item.captionColor, fontFace: item.fontFace, fontSize: item.captionSize, align: "left", valign: "top", margin: 0, lineSpacingMultiple: round(1.35 / pptSingleLine(item.fontFace), 2) });
        }
        continue;
      }
      const pos = { x: item.x, y: item.y, w: item.w, h: item.h, ...("rotate" in item && item.rotate ? { rotate: item.rotate } : {}) };
      if (item.kind === "chart") {
        const type = item.chartType; // pptxgenjs chart names: "bar" | "line" | "area" | "pie" | "doughnut"
        slide.addChart(type, item.series, {
          ...pos,
          barDir: item.barDir,
          chartColors: item.colors,
          showLegend: item.showLegend,
          legendPos: "t",
          legendColor: item.mutedColor,
          legendFontFace: item.fontFace,
          showValue: item.showValues && item.chartType !== "pie" && item.chartType !== "doughnut",
          showPercent: item.showValues && (item.chartType === "pie" || item.chartType === "doughnut"),
          dataLabelColor: item.textColor,
          showTitle: Boolean(item.title),
          title: item.title,
          titleColor: item.textColor,
          titleFontFace: item.fontFace,
          catAxisLabelColor: item.textColor,
          valAxisLabelColor: item.mutedColor,
          catAxisLabelFontFace: item.fontFace,
          valAxisLabelFontFace: item.fontFace,
          valGridLine: { color: item.mutedColor, style: "solid", size: 0.5 },
          holeSize: item.chartType === "doughnut" ? 55 : undefined,
          lineDataSymbol: "circle",
          lineSize: 2
        });
        if (item.note) slide.addText(item.note.text, { ...item.note.box, margin: 0, fontSize: 9, italic: true, color: item.mutedColor, fontFace: item.fontFace, valign: "bottom" });
        continue;
      }
      if (item.kind === "table") {
        slide.addTable(item.rows.map((row) => row.map((c) => ({ text: c.text, options: { bold: c.bold, fill: { color: c.fill }, color: c.color } }))), {
          x: item.x, y: item.y, w: item.w, colW: item.colW, fontSize: item.fontSize, fontFace: item.fontFace, border: { type: "solid", pt: 0.5, color: item.borderColor }, margin: 0.06, valign: "middle"
        });
        continue;
      }
      if (item.kind === "text") {
        slide.addText(
          item.runs.map((run, i) => ({ text: run.text, options: { breakLine: run.breakLine ?? i < item.runs.length - 1, ...(run.bullet ? { bullet: run.bullet } : {}), ...(run.color ? { color: run.color } : {}), ...(run.italic ? { italic: true } : {}), ...(item.href ? { hyperlink: { url: item.href } } : {}) } })),
          {
            ...pos,
            margin: 0,
            fontFace: item.fontFace,
            fontSize: item.fontSize,
            color: item.color,
            bold: item.bold,
            italic: item.italic,
            underline: item.underline ? { style: "sng" } : undefined,
            align: item.align,
            valign: item.valign,
            lineSpacingMultiple: item.lineSpacingMultiple,
            charSpacing: item.charSpacing,
            paraSpaceAfter: item.paraSpaceAfter,
            fit: "none"
          }
        );
      } else if (item.kind === "shape") {
        slide.addShape(item.shape, {
          ...pos,
          fill: { color: item.fill, ...(item.transparency !== undefined ? { transparency: item.transparency } : {}) },
          line: item.line ? { color: item.line.color, width: item.line.width } : { type: "none" },
          rectRadius: item.rectRadius
        });
        if (item.icon) slide.addImage({ data: item.icon.data, x: item.icon.x, y: item.icon.y, w: item.icon.w, h: item.icon.h, altText: `${item.icon.name} icon` });
      } else if (item.kind === "image") {
        const data = images.get(item.url);
        if (data && item.upload) {
          // PowerPoint scales the picture to cover (or fit in) the frame, like on screen.
          const ratio = item.upload.width / item.upload.height;
          const fits = item.upload.fit === "contain" ? ratio > item.w / item.h : ratio < item.w / item.h;
          const w = fits ? item.w : item.h * ratio;
          const h = fits ? item.w / ratio : item.h;
          if (item.upload.fit === "contain") slide.addImage({ ...pos, data, altText: item.altText, x: item.x + (item.w - w) / 2, y: item.y + (item.h - h) / 2, w, h });
          else slide.addImage({ ...pos, data, altText: item.altText, w, h, sizing: { type: "cover", w: item.w, h: item.h } });
        } else if (data) {
          slide.addImage({ ...pos, data, altText: item.altText });
          // Photographer credit (Unsplash guideline), small in the frame's corner.
          const cw = Math.min(item.w - 0.1, 3.2);
          if (item.credit) slide.addText([{ text: item.credit.text, options: { hyperlink: { url: item.credit.url } } }], {
            x: item.x + item.w - cw - 0.08, y: item.y + item.h - 0.3, w: cw, h: 0.22, margin: [0, 4, 0, 4],
            fontSize: 7, color: "FFFFFF", align: "right", valign: "middle", fill: { color: "000000", transparency: 50 }, fit: "shrink"
          });
        } else {
          const f = item.fallback;
          slide.addText(f.label, { ...pos, margin: 6, fontSize: 12, color: f.color, align: "center", valign: "middle", line: { color: f.color, width: 1, dashType: "dash" } });
        }
      } else if (item.kind === "model") {
        const data = pictures.get(item);
        const f = item.fallback;
        if (data) slide.addImage({ ...pos, data, altText: item.altText });
        else slide.addText(f.label, { ...pos, margin: 6, fontSize: 12, color: f.color, align: "center", valign: "middle", line: { color: f.color, width: 1, dashType: "dash" } });
      } else if (item.kind === "line") {
        slide.addShape("line", { ...pos, line: { color: item.color, width: item.width, endArrowType: item.arrow ? "triangle" : undefined } });
      } else {
        slide.addText(item.label, { ...pos, margin: 6, fontSize: 12, color: item.color, align: "center", valign: "middle", line: { color: item.color, width: 1, dashType: "dash" } });
      }
    }
    if (planned.brand?.footer) {
      const f = planned.brand.footer;
      slide.addText(f.text, { x: SLIDE_W_IN * 0.04, y: SLIDE_H_IN * 0.93, w: SLIDE_W_IN * 0.6, h: SLIDE_H_IN * 0.05, margin: 0, fontSize: 10, color: f.color, fontFace: f.fontFace, valign: "bottom", fit: "shrink" });
    }
    if (planned.brand?.logo) slide.addImage({ ...planned.brand.logo, altText: "Logo" });
    if (planned.sourceLine) {
      const l = planned.sourceLine;
      slide.addText(l.text, { x: l.x, y: l.y, w: l.w, h: l.h, margin: 0, fontSize: 9, color: l.color, fontFace: l.fontFace, align: "right", valign: "bottom", fit: "shrink" });
    }
    if (planned.notes.trim()) slide.addNotes(planned.notes);
  }
  return pptx;
}

/** Build and download the .pptx in the browser. */
/** Which slides (0-based) and whether speaker notes go into the file (Share & export dialog). */
export type PptxOptions = { indexes?: number[]; notes?: boolean };

/** The deck as it should be exported: chosen slides only, notes removed if not wanted. */
export function deckForExport(doc: PresentationDocument, { indexes, notes = true }: PptxOptions = {}): PresentationDocument {
  const slides = (indexes ? indexes.map((i) => doc.slides[i]).filter(Boolean) : doc.slides).map((s) => (notes ? s : { ...s, speakerNotes: "" }));
  return { ...doc, slides };
}

export async function downloadPptx(doc: PresentationDocument, options: PptxOptions = {}) {
  const pptx = await buildPptx(deckForExport(doc, options));
  await pptx.writeFile({ fileName: exportFileName(doc.title, "pptx") });
}
