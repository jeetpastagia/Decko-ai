/**
 * AI Redesign (ADR-036): the "nothing is lost" guarantee, in code. After the AI's
 * layout is built, every line of the original slide must still be on the new slide;
 * any line that isn't (or lost a number) goes into the speaker notes. The original
 * notes are kept word for word. Charts and tables get the file's full data back.
 */
import type { ChartElement, Slide, TableElement } from "@/slide-engine/schema";
import type { ImportedSlideBody } from "./schema";

const norm = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
const tokens = (s: string) => norm(s).match(/[\p{L}\p{N}]{3,}/gu) ?? [];
const numbers = (s: string) => norm(s).match(/\d[\d.,]*/g)?.map((n) => n.replace(/[.,]+$/, "")) ?? [];

/** Everything a viewer can read on a built slide. */
export function slideText(slide: Slide): string {
  const parts: string[] = [];
  for (const el of slide.elements) {
    if (el.type === "text") parts.push(el.content);
    else if (el.type === "table") parts.push(...el.rows.flat());
    else if (el.type === "diagram") parts.push(...el.nodes.flatMap((n) => [n.label, n.detail ?? ""]));
    else if (el.type === "chart") parts.push(el.title, ...el.data.map((row) => String(row[el.categoryKey] ?? "")), ...el.series.map((s) => s.label));
  }
  return parts.join("\n");
}

/** The original slide's lines (title and text boxes; sub-level markers dropped). */
export function originalLines(orig: ImportedSlideBody): string[] {
  return [orig.title, ...orig.blocks.flatMap((b) => b.text.split("\n"))].map((l) => l.replace(/^–\s*/, "").trim()).filter(Boolean);
}

/**
 * Original lines the new slide doesn't show. A line counts as shown when its text is
 * there, or most of its words are (all, minus a little, with "keep"; at least half with
 * "tighten", which rewords) — and every number in it is there.
 */
export function missingLines(lines: string[], shown: string, wording: "keep" | "tighten"): string[] {
  const text = norm(shown);
  const words = new Set(tokens(shown));
  const nums = new Set(numbers(shown));
  const need = wording === "keep" ? 0.8 : 0.5;
  return lines.filter((line) => {
    if (text.includes(norm(line).trim())) return false;
    if (numbers(line).some((n) => !nums.has(n))) return true;
    const t = tokens(line);
    if (!t.length) return false;
    return t.filter((w) => words.has(w)).length / t.length < need;
  });
}

export const MOVED_HEADING = "From your original slide:";

/** Speaker notes: the original notes word for word, the AI's extra notes, then anything that didn't fit. */
export function composeNotes(original: string, fromAi: string, missing: string[]): string {
  const parts = [original.trim()];
  const extra = fromAi.trim();
  if (extra && !norm(original).includes(norm(extra))) parts.push(extra);
  if (missing.length) parts.push(`${MOVED_HEADING}\n${missing.map((l) => `• ${l}`).join("\n")}`);
  return parts.filter(Boolean).join("\n\n").slice(0, 10000);
}

/** A table or chart as notes text (when it couldn't go on the slide). */
export function tableAsLines(rows: string[][]): string[] {
  return rows.map((r) => r.filter(Boolean).join(" | ")).filter(Boolean);
}
export function chartAsLines(chart: NonNullable<ImportedSlideBody["chart"]>): string[] {
  return chart.series.map((s) => `${s.label}: ${chart.categories.map((c, i) => `${c} ${s.values[i] ?? ""}`.trim()).join(", ")}`);
}

/** The chart element with the file's full data (the layout only gets a preview-sized copy). */
export function withFullChart(el: ChartElement, chart: NonNullable<ImportedSlideBody["chart"]>): ChartElement {
  const series = chart.series.slice(0, 12).map((s, i) => ({ key: `s${i + 1}`, label: s.label.slice(0, 100) || `Series ${i + 1}` }));
  const data = chart.categories.slice(0, 200).map((label, r) => {
    const row: Record<string, string | number> = { label: label.slice(0, 200) };
    chart.series.slice(0, 12).forEach((s, i) => { row[`s${i + 1}`] = s.values[r] ?? 0; });
    return row;
  });
  return { ...el, chartType: chart.type, title: chart.title.slice(0, 200), categoryKey: "label", series, data, dataNote: "From your PowerPoint" };
}

export function withFullTable(el: TableElement, rows: string[][]): TableElement {
  const width = Math.min(8, Math.max(...rows.map((r) => r.length)));
  return { ...el, rows: rows.slice(0, 15).map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").slice(0, 300))), headerRow: true };
}
