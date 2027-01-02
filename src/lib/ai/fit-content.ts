/**
 * Converts lenient model output into content that fits layout budgets.
 * Trims rather than rejects, and falls back to a safer layout when the chosen
 * one lacks the fields it needs.
 */
import { bulletsToItems, CODE_MAX, FORMULA_MAX, isCoverLayout, isItemLayout, PROMPT_MAX, TEXT_MAX, type LayoutId, type SlideContent, type SlideItem } from "@/slide-engine/layouts";
import { formatEquationLines, formatFormula } from "@/slide-engine/formula";
import { mapStrings } from "@/features/quality/content-checks";
import { toLanguage } from "@/slide-engine/code";
import { iconsFor, isIconName } from "@/slide-engine/icons";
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
  return withEquations({
    eyebrow: clip(raw.eyebrow, 60),
    title: clip(raw.title, 120) ?? "Untitled",
    subtitle: clip(raw.subtitle, 400),
    bullets: clipList(pairLabels(raw.bullets)?.map(formatEquationLines), 6, TEXT_MAX.bullet),
    leftHeading: clip(raw.leftHeading, 60),
    leftBullets: clipList(raw.leftBullets, 5, TEXT_MAX.side),
    rightHeading: clip(raw.rightHeading, 60),
    rightBullets: clipList(raw.rightBullets, 5, TEXT_MAX.side),
    stat: clip(raw.stat, 16),
    attribution: clip(raw.attribution, 120),
    imageQuery: clip(raw.imageQuery, 100),
    ...fitItems(raw.items),
    ...fitVisuals(raw),
    ...fitCode(raw.code),
    ...fitFormula(raw.formula),
    prompt: clip(raw.prompt, PROMPT_MAX)
  });
}

/**
 * Equations written in any text (a diagram step, a card, a table cell) look like equations:
 * "CaO + H2O -> Ca(OH)2" → "CaO + H₂O → Ca(OH)₂" (v4 Sprint 22). Code, photo search words
 * and chart numbers are left exactly as written.
 */
/**
 * A word fragment glued after a sentence's full stop ("…the oxygen atoms.ing.", a real deck)
 * is a model slip, not content: it is removed. Web addresses and "e.g." are left alone.
 */
export function dropGluedFragment(text: string): string {
  return text
    .replace(/(\p{L}{3,}[.!?])(\p{Ll}{1,4})\.(?=\s|$)/gu, (whole: string, end: string, frag: string) => (/^(?:com|org|net|edu|gov|io|in|ai|co|uk|me|app|dev)$/.test(frag) ? whole : end))
    // "( electrolytic)" → "(electrolytic)".
    .replace(/\(\s+(?=\p{L})/gu, "(")
    .replace(/(?<=\p{L}|[.])\s+\)/gu, ")");
}

function withEquations(c: SlideContent): SlideContent {
  const { code, imageQuery, chart, ...rest } = c;
  return { ...mapStrings(rest, (t) => formatEquationLines(dropGluedFragment(t))), ...(code ? { code } : {}), ...(imageQuery ? { imageQuery } : {}), ...(chart ? { chart } : {}) };
}

/** "Worked example: 2Mg + O₂ → 2MgO." and "2Mg + O₂ → 2MgO" are the same line. */
const sameLine = (t: string) => t.replace(/^worked example\s*[:\-–—]\s*/i, "").replace(/[\s.;,]+$/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** A real formula has a number, an operator or a symbol, not just words (v4 Sprint 22). */
/**
 * The formula box shows the equations; a plain sentence written inside it ("Copper oxide loses
 * oxygen") is a point, shown first under the box in normal text (v4 Sprint 22, real deck).
 */
export function splitFormula(formula: string | undefined): { formula: string; said: string[] } {
  const lines = (formula ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const maths = lines.filter((l) => isRealFormula(l));
  if (!maths.length || maths.length === lines.length) return { formula: lines.join("\n"), said: [] };
  return { formula: maths.join("\n"), said: lines.filter((l) => !isRealFormula(l)) };
}

export const isRealFormula = (f: string | undefined) => Boolean(f && /[0-9=+×÷→⇌^<>∑√∫πλΔ%]|->/.test(f) && !/^(?:type|add|write|insert)\b/i.test(f.trim()));

/** The formula's lines as written (at most 4), arrows and subscripts tidied (v4 Sprint 22). */
function fitFormula(raw: string | undefined): Pick<SlideContent, "formula"> {
  const lines = (raw ?? "").replace(/^```\w*\n?|```$/g, "").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 4);
  const text = formatFormula(lines.join("\n")).slice(0, FORMULA_MAX);
  return isRealFormula(text) ? { formula: text } : {};
}

/**
 * A code snippet as written (Sprint 20C): Markdown fences and trailing spaces removed, tabs as
 * 4 spaces, the language normalised. Only an extreme snippet is shortened, at a line break.
 */
/**
 * Real code, not a stand-in (real-deck check, Sprint 20C): at least two lines that are not
 * comments or blank, and no placeholder words or "..." lines.
 */
export function isRealCode(code: SlideContent["code"]): boolean {
  if (!code) return false;
  const lines = code.text.split("\n").map((l) => l.trim()).filter((l) => l && !/^(#|\/\/|--|\/\*|\*|<!--)/.test(l));
  return lines.length >= 2 && !/\b(placeholder|todo|your code here|lorem ipsum)\b/i.test(code.text) && !lines.some((l) => /^\.{3}$|^…$/.test(l));
}

/**
 * Points the model wrote as labels first, then their sentences ("Speed", "Safety", "It is fast.",
 * "It is safe.") are paired back into "Label: sentence" (real-deck check, Sprint 20C).
 */
export function pairLabels(points: string[] | undefined): string[] | undefined {
  if (!points || points.length < 3) return points;
  const isLabel = (p: string) => p.split(/\s+/).length <= 5 && !/[.!?:]$/.test(p.trim());
  // The leading run of short headings, then the sentences (v4 Sprint 22: the model also
  // writes fewer sentences than headings, "A", "B", "C", "D" then "a…", "b…").
  const k = points.findIndex((p) => !isLabel(p));
  if (k < 2) return joinHeadings(points, isLabel);
  const [labels, sentences] = [points.slice(0, k), points.slice(k)];
  if (sentences.some(isLabel) || !runsPair(labels, sentences)) return points;
  return labels.map((l, i) => (sentences[i] ? `${l.trim()}: ${sentences[i].trim()}` : l));
}

/**
 * A heading written as its own point among full points ("Preservation Methods", then
 * "Antioxidants and airtight containers…") joins the point after it, in Title Case only,
 * so ordinary short points stay as they are (reviewer, Sprint 22).
 */
function joinHeadings(points: string[], isLabel: (p: string) => boolean): string[] {
  const titled = (p: string) => (p.match(/\p{L}{4,}/gu) ?? []).every((w) => /^\p{Lu}/u.test(w)) && /^\p{Lu}/u.test(p.trim());
  const out: string[] = [];
  let joined = 0;
  for (let i = 0; i < points.length; i++) {
    const next = points[i + 1];
    if (isLabel(points[i]) && titled(points[i]) && next && !isLabel(next)) {
      out.push(`${points[i].trim()}: ${next.trim()}`);
      joined++;
      i++;
    } else out.push(points[i]);
  }
  return joined ? out : points;
}

/**
 * Whether headings and the sentences after them belong together: as many sentences as
 * headings, or fewer where each sentence is about its heading (shares a word stem).
 */
function runsPair(labels: string[], sentences: string[]): boolean {
  if (labels.length < 2 || !sentences.length || sentences.length > labels.length) return false;
  if (sentences.length === labels.length) return true;
  const stems = (t: string) => new Set((t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((w) => w.slice(0, 5)));
  return sentences.every((s, i) => [...stems(labels[i])].some((w) => stems(s).has(w)));
}

export function fitCode(raw: { language?: string; text?: string } | undefined): Pick<SlideContent, "code"> {
  let text = (raw?.text ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
  const fence = /^\s*```([\w+#-]*)\s*\n([\s\S]*?)\n?```\s*$/.exec(text);
  const language = toLanguage(raw?.language || fence?.[1]);
  if (fence) text = fence[2];
  text = text.split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").replace(/^\n+|\n+$/g, "");
  if (!text.trim()) return {};
  if (text.length > CODE_MAX) text = text.slice(0, text.lastIndexOf("\n", CODE_MAX) > 0 ? text.lastIndexOf("\n", CODE_MAX) : CODE_MAX);
  return { code: { language, text } };
}

/**
 * Items the model split into headings and texts — "A", "B", "C" then "a…", "b…", "c…", or
 * alternating — are paired back into whole items (real-deck check, Sprint 20C part 2: cards
 * showed a heading with an empty box under it, next to cards with text and no heading).
 */
const headingLike = (p: string) => p.trim().split(/\s+/).length <= 5 && !/[.!?:,;]$/.test(p.trim());

export function pairItems<T extends { label?: string; text?: string; value?: string; icon?: string }>(items: T[]): T[] {
  const labelOnly = (it: T) => Boolean(it.label?.trim()) && !it.text?.trim();
  const textOnly = (it: T) => Boolean(it.text?.trim()) && !it.label?.trim();
  const n = items.length;
  // Headings first, then their texts (as many, or fewer, v4 Sprint 22).
  const k = items.findIndex((it) => !labelOnly(it));
  if (k >= 2 && items.slice(k).every(textOnly) && runsPair(items.slice(0, k).map((it) => it.label!), items.slice(k).map((it) => it.text!)))
    return items.slice(0, k).map((it, i) => (items[k + i] ? { ...it, text: items[k + i].text, icon: it.icon ?? items[k + i].icon } : it));
  // Every item written as a bare text, headings first: the same pairing on their words.
  if (n >= 3 && items.every(textOnly)) {
    const texts = items.map((it) => it.text!.trim());
    const paired = pairLabels(texts)!;
    if (paired !== texts) return paired.map((p, i) => {
      const cut = p.indexOf(": ");
      return cut > 0 && !texts.includes(p) ? ({ ...items[i], label: p.slice(0, cut), text: p.slice(cut + 2) }) : ({ ...items[i], text: undefined, label: p });
    });
  }
  // Alternating, or a few split items among whole ones: a heading followed by a text joins it.
  const out: T[] = [];
  for (let i = 0; i < n; i++) {
    const it = items[i];
    const next = items[i + 1];
    if (labelOnly(it) && next && textOnly(next)) {
      out.push({ ...it, text: next.text, icon: it.icon ?? next.icon });
      i++;
    } else if (textOnly(it) && headingLike(it.text!) && next && textOnly(next) && !headingLike(next.text!)) {
      // A short bare text then a sentence: a heading the model wrote as text (real deck).
      out.push({ ...it, label: it.text!.trim(), text: next.text, icon: it.icon ?? next.icon });
      i++;
    } else out.push(it);
  }
  return out;
}

/**
 * The same item written twice or more (the model repeated "Reactants and Products" four times
 * in a real deck) is shown once: repeating it adds no content (v4 Sprint 22).
 */
function onceEach<T extends { label?: string; text?: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((it) => {
    const key = `${it.label ?? ""}|${it.text ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
    if (key === "|" || !seen.has(key)) return seen.add(key), true;
    return false;
  });
}

function fitItems(raw: AISlide["content"]["items"]): Pick<SlideContent, "items"> {
  const items = pairItems(onceEach(raw ?? [])).map((it) => ({ label: clip(it.label, 60), text: clip(it.text, TEXT_MAX.item), value: clip(it.value, 16), icon: isIconName(it.icon?.trim().toLowerCase()) ? it.icon!.trim().toLowerCase() : undefined }))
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
const stemsOf = (t: string) => new Set((t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((w) => w.slice(0, 5)));

/** Each point joins the heading-only item it shares the most words with; the others stay points. */
export function underHeadings(items: SlideItem[], points: string[]): { items: SlideItem[]; rest: string[] } {
  const out = items.map((it) => ({ ...it }));
  const rest: string[] = [];
  for (const point of points) {
    const words = stemsOf(point);
    let best = -1;
    let score = 0;
    out.forEach((it, i) => {
      if (!it.label || it.text) return;
      const shared = [...stemsOf(it.label)].filter((w) => words.has(w)).length;
      if (shared > score) [best, score] = [i, shared];
    });
    if (best >= 0) out[best] = { ...out[best], text: point.slice(0, TEXT_MAX.item) };
    else rest.push(point);
  }
  return { items: out, rest };
}

export function fillThin(p: { layoutId: LayoutId; content: SlideContent }, keyPoints: string[] = [], minWords = 15): { layoutId: LayoutId; content: SlideContent } {
  // A diagram of bare step names (empty space under every step) gets the outline's points as
  // its explanations, when there is one point per step (Sprint 20C part 2).
  const d = p.content.diagram;
  const points = keyPoints.map((k) => k.replace(/\s*\[\d+(?:,\s*\d+)*\]/g, "").trim()).filter((k) => k && !INSTRUCTION.test(k));
  if (p.layoutId === "diagram" && d && ["process", "timeline", "flowchart", "cycle", "comparison"].includes(d.type) && d.items.every((it) => !it.detail) && points.length === d.items.length) {
    return { layoutId: p.layoutId, content: { ...p.content, diagram: { ...d, items: d.items.map((it, i) => ({ ...it, detail: points[i].slice(0, TEXT_MAX.diagramDetail) })) } } };
  }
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
    // A point about a heading-only card goes under that heading, not into a card of its own
    // (reviewer, Sprint 22: "Change in State" with an empty box, its sentence two cards later).
    const { items, rest } = underHeadings(kept, extra);
    const all = [...items, ...bulletsToItems(rest)].slice(0, 8);
    // Headings next to texts would still leave empty boxes: a numbered list shows both.
    const mixed = all.some((it) => it.label && !it.text) && all.some((it) => it.text);
    return { layoutId: mixed && p.layoutId === "cards" ? "agenda" : p.layoutId, content: { ...c, items: all } };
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
      // A card with a heading and nothing under it would be a blank box: the numbered list shows
      // short headings as rows instead (Sprint 20C part 2).
      if (items.length >= 2 && items.some((it) => it.label && !it.text) && items.some((it) => it.text)) return fitLayout("agenda", content, index, sourceText);
      // Every card gets an icon (the model's, or one its words suggest), or all keep numbers (Sprint 20C).
      const icons = iconsFor(items);
      const shown = items.map((it, i) => ({ ...it, icon: icons?.[i] }));
      return items.length >= 2 ? withItems("cards", content, shown) : { layoutId: "bullets", content };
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
      // 5–6 points don't fit beside a photo: the banner photo holds 6 (never cut, Sprint 20C).
      if (content.imageQuery && (content.bullets?.length ?? 0) > 4 && layoutId !== "photo-banner") return fitLayout("photo-banner", content, index, sourceText);
      return content.imageQuery && content.bullets?.length
        ? { layoutId, content: { ...content, bullets: content.bullets.slice(0, 6) } }
        : { layoutId: "bullets", content };
    case "example": {
      // A worked example needs a real formula; without one the points stay a list (v4 Sprint 22).
      const points = content.bullets ?? (content.items?.length ? content.items.map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? "")).slice(0, 6) : undefined);
      if (!isRealFormula(content.formula)) return fitLayout(content.items?.length ? "cards" : "bullets", { ...content, formula: undefined }, index, sourceText);
      // A point that only repeats the formula is the formula itself, already shown large; a point
      // that starts "Worked example:" and says more keeps its words without the label.
      const parts = splitFormula(content.formula);
      const shown = new Set(parts.formula.split("\n").map(sameLine));
      const own = [...parts.said, ...(points ?? [])].filter((b) => !shown.has(sameLine(b))).map((b) => b.replace(/^worked example\s*[:\-–—]\s*/i, "")).filter(Boolean);
      return { layoutId, content: { ...plain(content), formula: parts.formula, imageQuery: undefined, code: undefined, bullets: own.length ? own.slice(0, 6) : undefined, items: undefined } };
    }
    case "code":
      // A code slide needs real code; its points may come as items.
      if (!isRealCode(content.code)) return fitLayout(content.items?.length ? "cards" : "bullets", { ...content, code: undefined }, index, sourceText);
      {
        const points = content.bullets ?? (content.items?.length ? content.items.map((it) => (it.label && it.text ? `${it.label}: ${it.text}` : it.label ?? it.text ?? "")).slice(0, 6) : undefined);
        // A point that only repeats the code ("Code example: try: with open(...)") is the code itself, already shown.
        const own = points?.filter((b) => !/^code example\s*:/i.test(b.trim()));
        return { layoutId, content: { ...content, chart: undefined, diagram: undefined, table: undefined, imageQuery: undefined, bullets: own?.length ? own : undefined, items: undefined } };
      }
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

/**
 * A closing slide ("Thank you", "Questions?") the model wrote where the outline has a lesson
 * or content slide: that topic would be lost (v4 Sprint 22, real deck: "Combination and
 * Decomposition" came back as "Thank you").
 */
export function strayClosing(title: string | undefined, plan: { kind?: string; title: string }, index: number, total: number): boolean {
  const closing = /^\s*(thank\s*you|thanks|questions?\b|any questions|q\s*&\s*a)/i;
  return index > 0 && index < total - 1 && plan.kind !== "thank-you" && closing.test(title ?? "") && !closing.test(plan.title);
}
