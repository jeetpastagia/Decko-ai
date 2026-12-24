import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { chartFromGrid, chartMatrix, formatValue, gridFromChart, niceScale, parseTable } from "@/slide-engine/charts/data";
import { readableOn, seriesColors } from "@/slide-engine/charts/palette";
import { ChartView } from "@/slide-engine/charts/ChartView";
import { DiagramView, graphLevels } from "@/slide-engine/charts/DiagramView";
import { TableView, tableFontSize } from "@/slide-engine/charts/TableView";
import { applyOperation, diagramEdges, EXAMPLE_DATA_NOTE, newChartElement, newDiagramElement, newTableElement, OperationError } from "@/features/editing/operations";
import { buildSlide, layoutIds, slideToContent } from "@/slide-engine/layouts";
import { diagramTypes, parsePresentation, type ChartElement, type DiagramElement, type PresentationDocument, type TableElement } from "@/slide-engine/schema";
import { sequentialIds } from "@/slide-engine/ids";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { getTheme } from "@/slide-engine/themes";
import { fitContent, fitLayout, isGroundedChart, isGroundedTable } from "@/lib/ai/fit-content";
import { planChart, planDiagram, planTable } from "@/features/export/pptx-visuals";
import { slideSearchText } from "@/features/presentations/search";

const theme = getTheme("aurora");
const box = { x: 1, y: 1, w: 8, h: 4 };

function deckWith(...elements: PresentationDocument["slides"][number]["elements"]): PresentationDocument {
  const deck = createDemoDeck();
  return { ...deck, slides: [{ ...deck.slides[1], elements: [...deck.slides[1].elements, ...elements] }, ...deck.slides.slice(2)] };
}

describe("chart data", () => {
  it("reads numbers, including text like '1,200' and '12%'", () => {
    const m = chartMatrix({ categoryKey: "label", series: [{ key: "a", label: "A" }], data: [{ label: "x", a: "1,200" }, { label: "y", a: "12%" }, { label: "z", a: "n/a" }] });
    expect(m.categories).toEqual(["x", "y", "z"]);
    expect(m.series[0].values).toEqual([1200, 12, 0]);
    expect(m.max).toBe(1200);
  });

  it("makes a nice axis from zero", () => {
    expect(niceScale(0, 87).ticks).toEqual([0, 20, 40, 60, 80, 100]);
    const neg = niceScale(-12, 30);
    expect(neg.lo).toBeLessThan(0);
    expect(neg.ticks).toContain(0);
  });

  it("shortens big values", () => {
    expect(formatValue(1_234_567)).toBe("1.23M");
    expect(formatValue(12_345_678)).toBe("12.3M");
    expect(formatValue(12_500, "")).toBe("12.5k");
    expect(formatValue(42, "%")).toBe("42%");
  });

  it("parses CSV (with quotes) and tab-separated text from Excel", () => {
    expect(parseTable('Name,Sales\n"Smith, J",10\r\n\nLee,20')).toEqual([["Name", "Sales"], ["Smith, J", "10"], ["Lee", "20"]]);
    expect(parseTable("Q\tA\tB\nQ1\t1\t2")).toEqual([["Q", "A", "B"], ["Q1", "1", "2"]]);
  });

  it("turns a grid into chart fields and back, keeping half-typed text", () => {
    const fields = chartFromGrid([["", "Sales", ""], ["Q1", "10", "1."], ["Q2", "-", "3.5"]], { fillBlanks: false })!;
    expect(fields.series.map((s) => s.label)).toEqual(["Sales", ""]);
    expect(fields.data[0]).toEqual({ label: "Q1", s1: 10, s2: "1." });
    expect(fields.data[1]).toEqual({ label: "Q2", s1: "-", s2: 3.5 });
    expect(gridFromChart(fields)).toEqual([["", "Sales", ""], ["Q1", "10", "1."], ["Q2", "-", "3.5"]]);
    expect(chartFromGrid([["", "A"], ["x", "1"]])!.series[0].label).toBe("A");
    expect(chartFromGrid([["", ""], ["x", "1"]])!.series[0].label).toBe("Series 1");
    expect(chartFromGrid([["only"]])).toBeNull();
  });

  it("gives each series a distinct colour and readable text on it", () => {
    const colors = seriesColors(theme, 6);
    expect(new Set(colors).size).toBe(6);
    expect(readableOn("#ffffff")).not.toBe(readableOn("#000000"));
  });
});

describe("views", () => {
  it("draws a chart with an accessible summary", () => {
    render(<ChartView element={newChartElement()} theme={theme} />);
    const chart = screen.getByRole("img");
    expect(chart.getAttribute("aria-label")).toMatch(/column chart/i);
    expect(chart.querySelectorAll("rect.deck-bar-v").length).toBe(4);
    expect(screen.getByText(EXAMPLE_DATA_NOTE)).toBeTruthy();
  });

  it("draws pie and line charts, and an empty state", () => {
    const { container, rerender } = render(<ChartView element={{ ...newChartElement(), chartType: "pie" }} theme={theme} />);
    expect(container.querySelectorAll("path.deck-slice").length).toBe(4);
    rerender(<ChartView element={{ ...newChartElement(), chartType: "line" }} theme={theme} />);
    expect(container.querySelector("path.deck-line")).toBeTruthy();
    rerender(<ChartView element={{ ...newChartElement(), data: [] }} theme={theme} />);
    expect(screen.getByText("Add data to this chart")).toBeTruthy();
  });

  it("animates only when asked", () => {
    const { container, rerender } = render(<ChartView element={newChartElement()} theme={theme} />);
    expect(container.querySelector(".deck-chart-animate")).toBeNull();
    rerender(<ChartView element={newChartElement()} theme={theme} animate />);
    expect(container.querySelector(".deck-chart-animate")).toBeTruthy();
  });

  it.each(diagramTypes)("draws a %s diagram with every item", (type) => {
    const el = newDiagramElement(type);
    const { container } = render(<DiagramView element={el} theme={theme} />);
    for (const n of el.nodes) expect(container.textContent).toContain(n.label);
  });

  it("places org and flow nodes in levels, even with a loop", () => {
    const org = newDiagramElement("org");
    expect(graphLevels(org)).toEqual([[org.nodes[0].id], [org.nodes[1].id, org.nodes[2].id]]);
    const flow = newDiagramElement("flowchart");
    const loop = { ...flow, edges: [...flow.edges, { from: flow.nodes[2].id, to: flow.nodes[0].id }] };
    expect(graphLevels(loop).flat().sort()).toEqual(flow.nodes.map((n) => n.id).sort());
  });

  it("draws a table with a header row and shrinks text for big tables", () => {
    const el: TableElement = { ...newTableElement(), rows: [["Plan", "Price"], ["Free", "0"], ["Pro", "9"]] };
    render(<TableView element={el} theme={theme} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Plan", "Price"]);
    expect(screen.getByRole("cell", { name: "Pro" })).toBeTruthy();
    const big = { ...el, rows: Array.from({ length: 15 }, () => Array(8).fill("Some longer text")) };
    expect(tableFontSize(big)).toBeLessThan(tableFontSize(el));
  });
});

describe("editing operations", () => {
  const chart = newChartElement();
  const table = newTableElement();
  const diagram = newDiagramElement("flowchart");
  const doc = deckWith(chart, table, diagram);
  const slideId = doc.slides[0].id;
  const find = <T,>(d: PresentationDocument, id: string) => d.slides[0].elements.find((e) => e.id === id) as T;

  it("new elements are schema-valid", () => {
    expect(parsePresentation(doc).success).toBe(true);
    expect(chart.dataNote).toBe(EXAMPLE_DATA_NOTE);
  });

  it("updates a chart and stores defaults compactly", () => {
    const next = applyOperation(doc, { type: "update_chart", slideId, elementId: chart.id, patch: { chartType: "line", showValues: true, showLegend: false, dataNote: "" } });
    const el = find<ChartElement>(next, chart.id);
    expect(el.chartType).toBe("line");
    expect(el).not.toHaveProperty("showValues");
    expect(el.showLegend).toBe(false);
    expect(el).not.toHaveProperty("dataNote");
    expect(parsePresentation(next).success).toBe(true);
  });

  it("rejects chart data the schema doesn't allow", () => {
    const tooMany = Array.from({ length: 13 }, (_, i) => ({ key: `s${i}`, label: "x" }));
    expect(() => applyOperation(doc, { type: "update_chart", slideId, elementId: chart.id, patch: { series: tooMany } })).toThrow(OperationError);
    expect(() => applyOperation(doc, { type: "update_chart", slideId, elementId: table.id, patch: { title: "x" } })).toThrow(OperationError);
  });

  it("updates tables within limits", () => {
    const next = applyOperation(doc, { type: "update_table", slideId, elementId: table.id, patch: { rows: [["a", "b"], ["c", "d"]], headerRow: false } });
    expect(find<TableElement>(next, table.id).rows).toEqual([["a", "b"], ["c", "d"]]);
    expect(find<TableElement>(next, table.id).headerRow).toBe(false);
    expect(() => applyOperation(doc, { type: "update_table", slideId, elementId: table.id, patch: { rows: [Array(9).fill("x")] } })).toThrow(OperationError);
  });

  it("drops diagram links to removed nodes", () => {
    const nodes = diagram.nodes.slice(1);
    const next = applyOperation(doc, { type: "update_diagram", slideId, elementId: diagram.id, patch: { nodes } });
    const el = find<DiagramElement>(next, diagram.id);
    expect(el.edges.every((e) => nodes.some((n) => n.id === e.from) && nodes.some((n) => n.id === e.to))).toBe(true);
    expect(el.edges).toHaveLength(1);
  });

  it("builds default links per diagram type", () => {
    const nodes = newDiagramElement("process").nodes;
    expect(diagramEdges("flowchart", nodes)).toHaveLength(2);
    expect(diagramEdges("org", nodes).every((e) => e.from === nodes[0].id)).toBe(true);
    expect(diagramEdges("timeline", nodes)).toEqual([]);
  });

  it("keeps a chart (with all its data) when the slide layout changes", () => {
    const id = sequentialIds("c");
    const slide = buildSlide("chart", { title: "Sales", chart: { type: "column", categories: ["Q1", "Q2"], series: [{ label: "Sales", values: [3, 5] }] } }, id);
    const own: ChartElement = { ...(slide.elements.find((e) => e.type === "chart") as ChartElement), title: "Mine", valueSuffix: "%" };
    const base = { ...doc, slides: [{ ...slide, elements: slide.elements.map((e) => (e.id === own.id ? own : e)) }] };
    const toBullets = applyOperation(base, { type: "change_layout", slideId: slide.id, layoutId: "bullets" });
    expect(toBullets.slides[0].elements.find((e) => e.id === own.id)).toEqual(own);
    const back = applyOperation(toBullets, { type: "change_layout", slideId: slide.id, layoutId: "chart" });
    const charts = back.slides[0].elements.filter((e) => e.type === "chart") as ChartElement[];
    expect(charts).toHaveLength(1);
    expect(charts[0].title).toBe("Mine");
  });
});

describe("layouts and AI content", () => {
  const id = () => sequentialIds("l");

  it.each(["chart", "diagram", "table"] as const)("%s layout builds from content and reads back", (layoutId) => {
    expect(layoutIds).toContain(layoutId);
    const content = {
      title: "Results",
      chart: { type: "bar" as const, categories: ["A", "B"], series: [{ label: "Score", values: [1, 2] }], note: "Source: your files" },
      diagram: { type: "timeline" as const, items: [{ label: "Start", detail: "Q1" }, { label: "Launch", detail: "Q3" }] },
      table: [["Plan", "Price"], ["Pro", "9"]]
    };
    const slide = buildSlide(layoutId, content, id());
    expect(slide.elements.some((e) => e.type === layoutId)).toBe(true);
    const back = slideToContent(slide);
    if (layoutId === "chart") expect(back.chart).toMatchObject({ type: "bar", categories: ["A", "B"], note: "Source: your files" });
    if (layoutId === "diagram") expect(back.diagram?.items[1]).toEqual({ label: "Launch", detail: "Q3" });
    if (layoutId === "table") expect(back.table).toEqual([["Plan", "Price"], ["Pro", "9"]]);
  });

  it("accepts chart numbers only when the user supplied them", () => {
    const chart = { type: "column" as const, categories: ["2024", "2025"], series: [{ label: "Users", values: [1200, 3400] }] };
    expect(isGroundedChart(chart, "We grew from 1,200 users to 3,400 users.")).toBe(true);
    expect(isGroundedChart(chart, "We grew from 1,200 users.")).toBe(false);
    expect(isGroundedTable([["Plan", "Price"], ["Pro", "$9"]], "Pro costs $9")).toBe(true);
    expect(isGroundedTable([["Plan", "Price"], ["Pro", "$9"]], "Pro is our paid plan")).toBe(false);
    expect(isGroundedTable([["Phase", "Goal"], ["Phase 1", "Build"]], "")).toBe(true);
  });

  it("turns an invented chart into bullets", () => {
    const raw = { title: "Growth", bullets: ["We grew fast"], chart: { type: "line" as const, categories: ["A", "B"], series: [{ label: "x", values: [7, 99] }] } };
    const fitted = fitLayout("chart", fitContent(raw), 2, "Growth story");
    expect(fitted.layoutId).toBe("bullets");
    expect(fitted.content.chart).toBeUndefined();
    expect(fitted.content.bullets).toEqual(["We grew fast"]);
    const ok = fitLayout("chart", fitContent(raw), 2, "Values 7 and 99");
    expect(ok.layoutId).toBe("chart");
  });

  it("drops thin or mismatched AI visuals", () => {
    const c = fitContent({ title: "x", chart: { type: "pie", categories: ["a", "b"], series: [{ label: "s", values: [1] }] }, diagram: { type: "process", items: [{ label: "only" }] }, table: [["a"]] });
    expect(c.chart).toBeUndefined();
    expect(c.diagram).toBeUndefined();
    expect(c.table).toBeUndefined();
    expect(fitLayout("diagram", c, 1).layoutId).toBe("bullets");
  });
});

describe("PowerPoint plans", () => {
  it("maps chart types to native PowerPoint charts", () => {
    expect(planChart(newChartElement("column"), box, theme)).toMatchObject({ chartType: "bar", barDir: "col" });
    expect(planChart(newChartElement("donut"), box, theme).chartType).toBe("doughnut");
    const plan = planChart(newChartElement(), box, theme);
    expect(plan.series[0].values).toEqual([12, 18, 15, 24]);
    expect(plan.note?.text).toBe(EXAMPLE_DATA_NOTE);
    expect(plan.h).toBeLessThan(box.h);
  });

  it("plans a native table with a bold header", () => {
    const plan = planTable({ ...newTableElement(), rows: [["A", "B"], ["1", "2"]] }, box, theme);
    expect(plan.rows[0].every((c) => c.bold)).toBe(true);
    expect(plan.rows[1][0].text).toBe("1");
    expect(plan.colW.reduce((a, b) => a + b, 0)).toBeCloseTo(box.w, 2);
  });

  it.each(diagramTypes)("plans %s diagrams as shapes inside the box", (type) => {
    const plan = planDiagram(newDiagramElement(type), box, theme);
    expect(plan.boxes.length).toBeGreaterThan(0);
    for (const b of plan.boxes) {
      expect(b.x).toBeGreaterThanOrEqual(box.x - 0.01);
      expect(b.x + b.w).toBeLessThanOrEqual(box.x + box.w + 0.01);
    }
  });
});

it("search finds text inside tables, charts and diagrams", () => {
  const table: TableElement = { ...newTableElement(), rows: [["Region", "Lead"], ["Nordics", "Ana"]] };
  const text = JSON.stringify(slideSearchText({ elements: [table, newDiagramElement("swot"), { ...newChartElement(), title: "Revenue" }] }));
  expect(text).toMatch(/Nordics/);
  expect(text).toMatch(/Strengths/);
  expect(text).toMatch(/Revenue/);
});
