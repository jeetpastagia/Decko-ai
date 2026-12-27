/**
 * PowerPoint plans for charts, tables and diagrams (v3 Sprint 12, ADR-029).
 * Charts and tables become native, editable PowerPoint objects; diagrams
 * become ordinary shapes and connectors, so every word stays editable too.
 * Pure: positions in inches, unit-tested like the rest of planDeck.
 */
import type { ChartElement, DiagramElement, TableElement } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import { chartMatrix } from "@/slide-engine/charts/data";
import { mix, readableOn, seriesColors } from "@/slide-engine/charts/palette";
import { tableFontSize } from "@/slide-engine/charts/TableView";
import { graphLevels, timelineParts } from "@/slide-engine/charts/DiagramView";

type Box = { x: number; y: number; w: number; h: number };
const hex = (c: string) => c.replace("#", "").toUpperCase();
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export type PlannedChart = Box & {
  kind: "chart";
  chartType: "bar" | "line" | "area" | "pie" | "doughnut";
  barDir?: "bar" | "col";
  series: { name: string; labels: string[]; values: number[] }[];
  colors: string[];
  title?: string;
  showValues: boolean;
  showLegend: boolean;
  textColor: string;
  mutedColor: string;
  fontFace: string;
  note?: { text: string; box: Box };
};

export function planChart(el: ChartElement, b: Box, theme: Theme): PlannedChart {
  const m = chartMatrix(el);
  const circular = el.chartType === "pie" || el.chartType === "donut";
  const colors = seriesColors(theme, circular ? m.categories.length : m.series.length).map(hex);
  const noteH = el.dataNote ? Math.min(0.32, b.h * 0.12) : 0;
  const chartType = el.chartType === "column" ? "bar" : el.chartType === "donut" ? "doughnut" : el.chartType;
  return {
    kind: "chart",
    x: b.x, y: b.y, w: b.w, h: r3(b.h - noteH),
    chartType,
    barDir: el.chartType === "bar" ? "bar" : el.chartType === "column" ? "col" : undefined,
    series: (circular ? m.series.slice(0, 1) : m.series).map((s) => ({ name: s.label, labels: m.categories, values: s.values })),
    colors,
    title: el.title || undefined,
    showValues: el.showValues !== false,
    showLegend: el.showLegend !== false && (circular ? m.categories.length : m.series.length) > 1,
    textColor: hex(theme.colors.text),
    mutedColor: hex(theme.colors.muted),
    fontFace: theme.fonts.body.pptx,
    note: el.dataNote ? { text: el.dataNote, box: { x: b.x, y: r3(b.y + b.h - noteH), w: b.w, h: r3(noteH) } } : undefined
  };
}

export type PlannedTable = Box & {
  kind: "table";
  rows: { text: string; bold: boolean; fill: string; color: string }[][];
  colW: number[];
  fontSize: number;
  fontFace: string;
  borderColor: string;
};

export function planTable(el: TableElement, b: Box, theme: Theme): PlannedTable {
  const cols = Math.max(...el.rows.map((r) => r.length));
  const header = el.headerRow !== false;
  const stripe = mix(theme.colors.surface, theme.colors.background, 0.5);
  const head = theme.colors.accent;
  return {
    kind: "table",
    ...b,
    rows: el.rows.map((row, r) => {
      const isHead = header && r === 0;
      const fill = isHead ? head : (header ? r - 1 : r) % 2 ? stripe : theme.colors.surface;
      return Array.from({ length: cols }, (_, c) => ({ text: row[c] ?? "", bold: isHead || c === 0, fill: hex(fill), color: hex(isHead ? readableOn(head) : theme.colors.text) }));
    }),
    colW: Array(cols).fill(r3(b.w / cols)),
    fontSize: Math.round(tableFontSize(el) * 0.96 * 10) / 10,
    fontFace: theme.fonts.body.pptx,
    borderColor: hex(mix(theme.colors.muted, theme.colors.surface, 0.6))
  };
}

export type PlannedDiagram = {
  kind: "diagram";
  boxes: (Box & { label: string; detail?: string; fill: string; color: string; shape: "roundRect" | "ellipse" | "chevron" | "homePlate" })[];
  connectors: { x1: number; y1: number; x2: number; y2: number; arrow: boolean; color: string }[];
  /** Plain text under shapes (a process step's sentence), so sentences never squeeze into a chevron. */
  captions: (Box & { text: string })[];
  captionColor: string;
  captionSize: number;
  fontFace: string;
  fontSize: number;
};

/** Diagram → shapes. Simpler than the on-screen drawing, but the same structure and text. */
export function planDiagram(el: DiagramElement, b: Box, theme: Theme): PlannedDiagram {
  const nodes = el.nodes;
  const colors = seriesColors(theme, Math.max(4, nodes.length));
  const muted = hex(theme.colors.muted);
  const boxes: PlannedDiagram["boxes"] = [];
  const connectors: PlannedDiagram["connectors"] = [];
  const captions: PlannedDiagram["captions"] = [];
  let captionSize = 14;
  const put = (i: number, fx: number, fy: number, fw: number, fh: number, fill: string, shape: PlannedDiagram["boxes"][number]["shape"] = "roundRect", detail = nodes[i]?.detail) => {
    if (!nodes[i]) return;
    boxes.push({ x: r3(b.x + fx * b.w), y: r3(b.y + fy * b.h), w: r3(fw * b.w), h: r3(fh * b.h), label: nodes[i].label, detail: detail || undefined, fill: hex(fill), color: hex(readableOn(fill)), shape });
  };
  const n = nodes.length;
  switch (el.diagramType) {
    case "swot":
      ["Strengths", "Weaknesses", "Opportunities", "Threats"].forEach((_, i) => put(i, (i % 2) * 0.505, Math.floor(i / 2) * 0.505, 0.495, 0.495, colors[i]));
      break;
    case "comparison": {
      const k = Math.min(4, n);
      for (let i = 0; i < k; i++) put(i, i / k + 0.005, 0, 1 / k - 0.01, 1, colors[i]);
      break;
    }
    case "process": {
      const k = Math.min(8, n);
      const fill = (i: number) => mix(colors[0], colors[1], k > 1 ? i / (k - 1) : 0);
      const shape = (i: number): "homePlate" | "chevron" => (i === 0 ? "homePlate" : "chevron");
      if (nodes.slice(0, k).some((x) => x.detail)) {
        // Same as on screen: the step's name in a chevron, its sentence below as text.
        const band = Math.min(0.4, ((k <= 4 ? 0.07 : 0.06) * 13.333) / b.h);
        captionSize = k <= 4 ? 14 : k <= 6 ? 12 : 11;
        const capH = Math.min(1 - band - 0.06, ((captionSize / 72) * 1.35 * 6) / b.h);
        const top = Math.max(0, (1 - band - 0.06 - capH) / 2);
        for (let i = 0; i < k; i++) {
          put(i, i / k, top, 1 / k - 0.005, band, fill(i), shape(i), "");
          captions.push({ x: r3(b.x + (i / k) * b.w + 0.06), y: r3(b.y + (top + band + 0.06) * b.h), w: r3((1 / k - 0.005) * b.w - 0.12), h: r3(capH * b.h), text: nodes[i].detail ?? "" });
        }
        break;
      }
      // Same cap as on screen: chevrons at most 15% of the slide width tall (13.333 in wide).
      const fh = Math.min(0.8, (0.15 * 13.333) / b.h);
      for (let i = 0; i < k; i++) put(i, i / n, (1 - fh) / 2, 1 / n - 0.005, fh, fill(i), shape(i));
      break;
    }
    case "timeline": {
      connectors.push({ x1: r3(b.x + b.w / (2 * n)), y1: r3(b.y + b.h / 2), x2: r3(b.x + b.w - b.w / (2 * n)), y2: r3(b.y + b.h / 2), arrow: false, color: muted });
      for (let i = 0; i < Math.min(10, n); i++) {
        const w = Math.min(0.28, 1 / n + 0.06);
        // Same as on screen: the date, the name, then the point's caption (v4 Sprint 20A).
        const { date, caption } = timelineParts(nodes[i].detail);
        put(i, Math.max(0, Math.min(1 - w, (i + 0.5) / n - w / 2)), i % 2 ? 0.54 : 0.04, w, 0.42, colors[i % 2 ? 1 : 0], "roundRect", [date, caption].filter(Boolean).join(" — "));
      }
      break;
    }
    case "cycle": {
      const R = 0.34;
      for (let i = 0; i < Math.min(8, n); i++) {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        const cx = 0.5 + Math.cos(a) * R * Math.min(1, (b.h / b.w) * 1.2);
        const cy = 0.5 + Math.sin(a) * R;
        put(i, cx - 0.12, cy - 0.11, 0.24, 0.22, colors[i]);
      }
      break;
    }
    case "org":
    case "flowchart": {
      const across = el.diagramType === "flowchart";
      const levels = graphLevels(el);
      const L = levels.length;
      const where = new Map<string, { cx: number; cy: number; w: number; h: number }>();
      levels.forEach((ids, li) => ids.forEach((id, k) => {
        const p = across
          ? { cx: (li + 0.5) / L, cy: (k + 0.5) / ids.length, w: Math.min(0.22, 0.7 / L), h: Math.min(0.3, 0.7 / ids.length) }
          : { cx: (k + 0.5) / ids.length, cy: (li + 0.5) / L, w: Math.min(0.24, 0.82 / ids.length), h: Math.min(0.24, 0.62 / L) };
        where.set(id, p);
      }));
      nodes.forEach((node, i) => {
        const p = where.get(node.id)!;
        const li = levels.findIndex((l) => l.includes(node.id));
        put(i, p.cx - p.w / 2, p.cy - p.h / 2, p.w, p.h, mix(colors[0], colors[1], L > 1 ? li / (L - 1) : 0));
      });
      for (const e of el.edges) {
        const a = where.get(e.from), c = where.get(e.to);
        if (!a || !c || e.from === e.to) continue;
        const [x1, y1, x2, y2] = across ? [a.cx + a.w / 2, a.cy, c.cx - c.w / 2, c.cy] : [a.cx, a.cy + a.h / 2, c.cx, c.cy - c.h / 2];
        connectors.push({ x1: r3(b.x + x1 * b.w), y1: r3(b.y + y1 * b.h), x2: r3(b.x + x2 * b.w), y2: r3(b.y + y2 * b.h), arrow: across, color: muted });
      }
      break;
    }
  }
  return { kind: "diagram", boxes, connectors, captions, captionColor: hex(theme.colors.text), captionSize, fontFace: theme.fonts.body.pptx, fontSize: Math.max(9, Math.min(16, 15 - Math.max(0, n - 4))) };
}
