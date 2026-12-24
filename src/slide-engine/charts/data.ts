import type { ChartElement } from "../schema";

/** A chart's data as plain numbers: categories × series (missing or non-numeric cells are 0). */
export type ChartMatrix = {
  categories: string[];
  series: { key: string; label: string; values: number[] }[];
  min: number;
  max: number;
};

export function chartMatrix(el: Pick<ChartElement, "data" | "categoryKey" | "series">): ChartMatrix {
  const categories = el.data.map((row) => String(row[el.categoryKey] ?? ""));
  const series = el.series.map((s) => ({
    key: s.key,
    label: s.label,
    values: el.data.map((row) => {
      const v = row[s.key];
      const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[, %]/g, "")) : NaN;
      return Number.isFinite(n) ? n : 0;
    })
  }));
  const all = series.flatMap((s) => s.values);
  return { categories, series, min: all.length ? Math.min(...all) : 0, max: all.length ? Math.max(...all) : 0 };
}

/** "Nice" axis from 0 (or below, for negatives) to above the max: 0, 25, 50, 75, 100. */
export function niceScale(min: number, max: number, maxTicks = 5): { lo: number; hi: number; step: number; ticks: number[] } {
  const lo0 = Math.min(0, min);
  const hi0 = Math.max(0, max);
  const span = hi0 - lo0 || 1;
  const raw = span / maxTicks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(lo0 / step) * step;
  const hi = Math.ceil(hi0 / step) * step || step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Number(v.toFixed(10)));
  return { lo, hi, step, ticks };
}

/** 1234567 → "1.2M", 12500 → "12.5k", 0.25 → "0.25". */
export function formatValue(v: number, suffix = ""): string {
  const a = Math.abs(v);
  const short = a >= 1e9 ? `${trim(v / 1e9)}B` : a >= 1e6 ? `${trim(v / 1e6)}M` : a >= 1e4 ? `${trim(v / 1e3)}k` : trim(v);
  return `${short}${suffix}`;
}

function trim(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(Math.abs(n) < 10 ? 2 : 1)));
}

/**
 * Reads pasted spreadsheet data (CSV, or tab-separated as copied from Excel or
 * Google Sheets). First row = series names, first column = categories.
 */
export function parseTable(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim() !== "");
  if (!lines.length) return [];
  const tab = lines[0].includes("\t");
  return lines.slice(0, 200).map((line) => (tab ? line.split("\t") : splitCsv(line)).map((c) => c.trim()).slice(0, 13));
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * A grid (header row + rows) → the chart fields. Series keys are s1, s2, …;
 * the category key is "label". Clean numbers are stored as numbers; anything
 * else ("1,200", "12%", a half-typed "1.") is kept as text so the data editor
 * never eats keystrokes (chartMatrix reads it as a number when it can).
 * `fillBlanks` names unnamed series ("Series 2"); the live editor turns it off.
 */
export function chartFromGrid(grid: string[][], { fillBlanks = true } = {}): Pick<ChartElement, "data" | "categoryKey" | "series"> | null {
  if (grid.length < 2 || grid[0].length < 2) return null;
  const [head, ...rows] = grid;
  const series = head.slice(1, 13).map((label, i) => ({ key: `s${i + 1}`, label: label.slice(0, 100) || (fillBlanks ? `Series ${i + 1}` : "") }));
  const data = rows.slice(0, 200).map((r) => {
    const row: Record<string, string | number> = { label: (r[0] ?? "").slice(0, 200) };
    series.forEach((s, i) => {
      const raw = String(r[i + 1] ?? "").trim();
      row[s.key] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw.slice(0, 200);
    });
    return row;
  });
  return { data, categoryKey: "label", series };
}

/** The chart fields → a grid, for the data editor. */
export function gridFromChart(el: Pick<ChartElement, "data" | "categoryKey" | "series">): string[][] {
  return [["", ...el.series.map((s) => s.label)], ...el.data.map((row) => [String(row[el.categoryKey] ?? ""), ...el.series.map((s) => String(row[s.key] ?? ""))])];
}
