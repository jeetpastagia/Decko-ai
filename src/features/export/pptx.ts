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
import type { PresentationDocument, ShapeElement, Slide, SlideElement, TextElement } from "@/slide-engine/schema";
import { getTheme, type Theme } from "@/slide-engine/themes";
import { fonts } from "@/slide-engine/fonts";
import { bulletChars, isListStyle, isNumbered, type ListStyle } from "@/slide-engine/lists";

export const SLIDE_W_IN = 13.333;
export const SLIDE_H_IN = 7.5;
const PT_PER_UNIT = 0.96; // 960 pt slide width / 1000
/** CSS line-height is a multiple of the font size; PowerPoint's "single" spacing is ~1.2×. */
const PPT_SINGLE_LINE = 1.2;

type Box = { x: number; y: number; w: number; h: number };

export type PlannedRun = {
  text: string;
  bullet?: { characterCode: string; indent: number } | { type: "number"; numberType: NumberType; indent: number };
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
};

export type PlannedShape = Box & {
  kind: "shape";
  shape: "rect" | "roundRect" | "ellipse" | "triangle" | "diamond" | "pentagon" | "hexagon" | "star5";
  fill: string;
  line?: { color: string; width: number };
  rectRadius?: number;
};

export type PlannedLine = Box & { kind: "line"; color: string; width: number; arrow: boolean };
export type PlannedPlaceholder = Box & { kind: "placeholder"; label: string; color: string };
export type PlannedItem = PlannedText | PlannedShape | PlannedLine | PlannedPlaceholder;

export type PlannedSlide = { background: string; items: PlannedItem[]; notes: string };
export type DeckPlan = { title: string; headingFont: string; bodyFont: string; slides: PlannedSlide[] };

const hex = (color: string) => color.replace("#", "").toUpperCase();
const round = (n: number, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits;

function box(el: SlideElement): Box {
  return { x: round((el.x / 100) * SLIDE_W_IN), y: round((el.y / 100) * SLIDE_H_IN), w: round((el.width / 100) * SLIDE_W_IN), h: round((el.height / 100) * SLIDE_H_IN) };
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
  if (isListStyle(listStyle)) {
    const indent = round(fontSize * (isNumbered(listStyle) ? 1.75 : 1.25), 1);
    const bullet: PlannedRun["bullet"] = isNumbered(listStyle)
      ? { type: "number", numberType: numberTypes[listStyle], indent }
      : { characterCode: bulletChars[listStyle as keyof typeof bulletChars].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0"), indent };
    runs = content.split("\n").filter((line) => line.trim()).map((text) => ({ text, bullet }));
  } else {
    runs = content.split("\n").map((text) => ({ text }));
  }
  return {
    kind: "text",
    ...box(el),
    runs,
    fontFace: s.customFont ? fonts[s.customFont].pptx : theme.fonts[s.fontFamilyToken].pptx,
    fontSize,
    color: hex(s.customColor ?? theme.colors[s.colorToken]),
    bold: s.fontWeight >= 600,
    italic: Boolean(s.italic),
    underline: Boolean(s.underline),
    align: s.align,
    valign: s.verticalAlign,
    lineSpacingMultiple: round((s.lineHeight ?? 1.3) / PPT_SINGLE_LINE, 2),
    charSpacing: s.letterSpacing ? round(s.letterSpacing * fontSize, 1) : undefined,
    paraSpaceAfter: isListStyle(listStyle) ? round(fontSize * 0.35, 1) : undefined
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
    line: strokeColor ? { color: hex(strokeColor), width: round((el.strokeWidth ?? 1) * PT_PER_UNIT, 2) } : undefined,
    // Renderer: 1.6% of slide width.
    rectRadius: el.shape === "roundedRectangle" ? round(0.016 * SLIDE_W_IN) : undefined
  };
}

function planElement(el: SlideElement, theme: Theme): PlannedItem {
  switch (el.type) {
    case "text": return planText(el, theme);
    case "shape": return planShape(el, theme);
    case "image": return { kind: "placeholder", ...box(el), label: `Image: ${el.altText || "no description"}`, color: hex(theme.colors.muted) };
    case "chart": return { kind: "placeholder", ...box(el), label: `Chart: ${el.title}`, color: hex(theme.colors.muted) };
    case "diagram": return { kind: "placeholder", ...box(el), label: `Diagram (${el.diagramType})`, color: hex(theme.colors.muted) };
  }
}

export function planSlide(slide: Slide, theme: Theme): PlannedSlide {
  const ordered = slide.elements.map((el, i) => ({ el, z: el.zIndex ?? i, i })).sort((a, b) => a.z - b.z || a.i - b.i);
  return { background: hex(theme.colors.background), items: ordered.map(({ el }) => planElement(el, theme)), notes: slide.speakerNotes };
}

export function planDeck(doc: PresentationDocument): DeckPlan {
  const theme = getTheme(doc.themeId);
  return { title: doc.title, headingFont: theme.fonts.heading.pptx, bodyFont: theme.fonts.body.pptx, slides: doc.slides.map((s) => planSlide(s, theme)) };
}

/** Safe file name from the deck title. */
export function exportFileName(title: string, ext: "pptx" | "pdf"): string {
  const base = title.normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "presentation";
  return `${base}.${ext}`;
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

  for (const planned of plan.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: planned.background };
    for (const item of planned.items) {
      const pos = { x: item.x, y: item.y, w: item.w, h: item.h };
      if (item.kind === "text") {
        slide.addText(
          item.runs.map((run, i) => ({ text: run.text, options: { breakLine: i < item.runs.length - 1, ...(run.bullet ? { bullet: run.bullet } : {}) } })),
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
          fill: { color: item.fill },
          line: item.line ? { color: item.line.color, width: item.line.width } : { type: "none" },
          rectRadius: item.rectRadius
        });
      } else if (item.kind === "line") {
        slide.addShape("line", { ...pos, line: { color: item.color, width: item.width, endArrowType: item.arrow ? "triangle" : undefined } });
      } else {
        slide.addText(item.label, { ...pos, margin: 6, fontSize: 12, color: item.color, align: "center", valign: "middle", line: { color: item.color, width: 1, dashType: "dash" } });
      }
    }
    if (planned.notes.trim()) slide.addNotes(planned.notes);
  }
  return pptx;
}

/** Build and download the .pptx in the browser. */
export async function downloadPptx(doc: PresentationDocument) {
  const pptx = await buildPptx(doc);
  await pptx.writeFile({ fileName: exportFileName(doc.title, "pptx") });
}
