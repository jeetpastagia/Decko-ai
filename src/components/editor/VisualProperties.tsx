"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, Plus, Upload, X } from "lucide-react";
import { chartTypes, diagramTypes, type ChartElement, type DiagramElement, type TableElement } from "@/slide-engine/schema";
import { chartFromGrid, gridFromChart, parseTable } from "@/slide-engine/charts/data";
import { NumberField } from "@/components/ui/NumberField";
import { diagramEdges, EXAMPLE_DATA_NOTE, type Operation } from "@/features/editing/operations";
import { newId } from "@/slide-engine/ids";

/** Property editors for charts, tables and diagrams (v3 Sprint 12, ADR-029). */

const field = "w-full rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const cell = "w-full min-w-[64px] border-0 bg-transparent px-1.5 py-1 text-[12px] text-[var(--ed-ink)] focus:bg-[var(--ed-accent-soft)] focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]";
const smallBtn = "inline-flex items-center gap-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--ed-ink)] hover:border-[var(--ed-focus)] disabled:opacity-40";
const iconBtn = "grid h-6 w-6 shrink-0 place-items-center rounded text-[var(--ed-muted)] hover:bg-[var(--ed-accent-soft)] hover:text-[var(--ed-accent)] disabled:opacity-30";

type Dispatch = (op: Operation) => void;

const chartLabels: Record<ChartElement["chartType"], string> = { column: "Column", bar: "Bar", line: "Line", area: "Area", pie: "Pie", donut: "Donut" };
const diagramLabels: Record<DiagramElement["diagramType"], string> = { process: "Process", flowchart: "Flowchart", timeline: "Timeline", comparison: "Comparison", swot: "SWOT", org: "Org chart", cycle: "Cycle" };

/** An editable grid: header row + body rows, with add/remove for rows and columns. */
function GridEditor({ grid, onChange, maxRows, maxCols, minCols = 1, cornerLabel, rowName, colName }: {
  grid: string[][];
  onChange: (grid: string[][]) => void;
  maxRows: number;
  maxCols: number;
  minCols?: number;
  /** Fixed text for the top-left cell (chart category column); undefined = editable. */
  cornerLabel?: string;
  rowName: string;
  colName: string;
}) {
  const cols = grid[0]?.length ?? 0;
  const set = (r: number, c: number, v: string) => onChange(grid.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)));
  const addRow = () => onChange([...grid, Array(cols).fill("")]);
  const addCol = () => onChange(grid.map((row) => [...row, ""]));
  const delRow = (r: number) => onChange(grid.filter((_, i) => i !== r));
  const delCol = (c: number) => onChange(grid.map((row) => row.filter((_, j) => j !== c)));
  return (
    <div className="space-y-1.5">
      <div className="max-h-[260px] overflow-auto rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)]">
        <table className="w-full border-collapse">
          <tbody>
            {grid.map((row, r) => (
              <tr key={r} className={r === 0 ? "bg-[var(--ed-subtle)] font-semibold" : "border-t border-[var(--ed-line-soft)]"}>
                {row.map((v, c) => (
                  <td key={c} className="border-l border-[var(--ed-line-soft)] first:border-l-0">
                    {r === 0 && c === 0 && cornerLabel !== undefined
                      ? <span className="block px-1.5 py-1 text-[11px] text-[var(--ed-muted)]">{cornerLabel}</span>
                      : <input className={cell} value={v} maxLength={r === 0 ? 100 : 200} aria-label={`Row ${r + 1}, column ${c + 1}`} onChange={(e) => set(r, c, e.target.value)} />}
                  </td>
                ))}
                <td className="w-6">
                  {r > 0 && <button type="button" className={iconBtn} aria-label={`Remove ${rowName} ${r}`} title={`Remove ${rowName}`} disabled={grid.length <= 2} onClick={() => delRow(r)}><X size={12} /></button>}
                </td>
              </tr>
            ))}
            <tr className="border-t border-[var(--ed-line-soft)]">
              {grid[0]?.map((_, c) => (
                <td key={c} className="text-center">
                  {(c > 0 || cornerLabel === undefined) && <button type="button" className={`${iconBtn} mx-auto`} aria-label={`Remove ${colName} ${c + 1}`} title={`Remove ${colName}`} disabled={cols <= minCols + (cornerLabel === undefined ? 0 : 1)} onClick={() => delCol(c)}><X size={12} /></button>}
                </td>
              ))}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={smallBtn} disabled={grid.length > maxRows} onClick={addRow}><Plus size={12} /> {rowName}</button>
        <button type="button" className={smallBtn} disabled={cols >= maxCols} onClick={addCol}><Plus size={12} /> {colName}</button>
      </div>
    </div>
  );
}

/** "Paste from Excel / Sheets" box plus a CSV file picker. Excel copies as tab-separated text. */
function DataImport({ onGrid }: { onGrid: (grid: string[][]) => string | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const apply = (value: string) => {
    const problem = onGrid(parseTable(value));
    setError(problem);
    if (!problem) { setOpen(false); setText(""); }
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) { setError("That file is too big. Use a CSV under 1 MB."); return; }
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) { setError("Use a .csv file. In Excel: File → Save as → CSV, or copy the cells and paste them here."); return; }
    apply(await file.text());
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={smallBtn} aria-expanded={open} onClick={() => setOpen((o) => !o)}><ClipboardPaste size={12} /> Paste from Excel or Sheets</button>
        <label className={`${smallBtn} cursor-pointer`}>
          <Upload size={12} /> Import CSV
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </div>
      {open && (
        <div className="space-y-1.5">
          <textarea className={`${field} min-h-[80px] font-mono text-[11px]`} value={text} placeholder={"Copy cells in Excel or Google Sheets and paste here.\nFirst row = headings."} onChange={(e) => setText(e.target.value)} aria-label="Pasted data" />
          <button type="button" className={smallBtn} disabled={!text.trim()} onClick={() => apply(text)}>Use this data</button>
        </div>
      )}
      {error && <p role="alert" className="m-0 text-[11px] text-[var(--ed-bad)]">{error}</p>}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[12px] text-[var(--ed-ink)]">
      <input type="checkbox" className="accent-[var(--ed-accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export function ChartProperties({ el, slideId, dispatch }: { el: ChartElement; slideId: string; dispatch: Dispatch }) {
  const patch = (p: Extract<Operation, { type: "update_chart" }>["patch"]) => dispatch({ type: "update_chart", slideId, elementId: el.id, patch: p });
  const round = el.chartType === "pie" || el.chartType === "donut";
  const grid = gridFromChart(el);
  const example = el.dataNote === EXAMPLE_DATA_NOTE;
  const onGrid = (g: string[][], live: boolean) => {
    const fields = chartFromGrid(g, { fillBlanks: !live });
    if (!fields) return "Add a heading row and at least one row of data (two columns or more).";
    // Pasted or imported data is the user's own: drop the "example" warning.
    patch(live ? fields : { ...fields, ...(example ? { dataNote: "" } : {}) });
    return null;
  };
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>CHART TYPE</span>
        <select className={field} value={el.chartType} onChange={(e) => patch({ chartType: e.target.value as ChartElement["chartType"] })}>
          {chartTypes.map((t) => <option key={t} value={t}>{chartLabels[t]}</option>)}
        </select>
      </label>
      <label className="block">
        <span className={labelCls}>TITLE</span>
        <input className={field} value={el.title} maxLength={200} placeholder="Optional" onChange={(e) => patch({ title: e.target.value })} />
      </label>
      <div>
        <span className={labelCls}>DATA</span>
        <GridEditor grid={grid} onChange={(g) => onGrid(g, true)} maxRows={200} maxCols={13} minCols={1} cornerLabel="Label" rowName="Row" colName="Series" />
        {round && el.series.length > 1 && <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">Pie and donut charts show the first series only.</p>}
      </div>
      <DataImport onGrid={(g) => onGrid(g, false)} />
      <label className="block">
        <span className={labelCls}>SOURCE NOTE</span>
        <input className={field} value={el.dataNote ?? ""} maxLength={200} placeholder="e.g. Source: company sales, 2026" onChange={(e) => patch({ dataNote: e.target.value })} />
        {example && <span className="mt-1 block text-[11px] text-[var(--ed-warn)]">These are example numbers. Replace them with yours, then change or clear this note.</span>}
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Toggle label="Values" checked={el.showValues !== false} onChange={(v) => patch({ showValues: v })} />
        <Toggle label="Legend" checked={el.showLegend !== false} onChange={(v) => patch({ showLegend: v })} />
      </div>
      <label className="block">
        <span className={labelCls}>AFTER EACH VALUE</span>
        <input className={field} value={el.valueSuffix ?? ""} maxLength={8} placeholder="e.g. %  or  k" onChange={(e) => patch({ valueSuffix: e.target.value })} />
      </label>
    </div>
  );
}

export function TableProperties({ el, slideId, dispatch }: { el: TableElement; slideId: string; dispatch: Dispatch }) {
  const patch = (p: Extract<Operation, { type: "update_table" }>["patch"]) => dispatch({ type: "update_table", slideId, elementId: el.id, patch: p });
  const onGrid = (g: string[][]) => {
    const rows = g.filter((r) => r.some((c) => c.trim())).slice(0, 15).map((r) => r.slice(0, 8).map((c) => c.slice(0, 300)));
    if (!rows.length) return "No cells found in that data.";
    const cols = Math.max(...rows.map((r) => r.length));
    patch({ rows: rows.map((r) => [...r, ...Array(cols - r.length).fill("")]) });
    return null;
  };
  return (
    <div className="space-y-3">
      <div>
        <span className={labelCls}>CELLS</span>
        <GridEditor grid={el.rows.length > 1 ? el.rows : [...el.rows, el.rows[0].map(() => "")]} onChange={(rows) => patch({ rows })} maxRows={14} maxCols={8} rowName="Row" colName="Column" />
      </div>
      <DataImport onGrid={onGrid} />
      <Toggle label="First row is a heading" checked={el.headerRow !== false} onChange={(v) => patch({ headerRow: v })} />
      <div className="grid grid-cols-2 items-end gap-2">
        <NumberField label="TEXT SIZE" value={el.fontSize ?? 16} min={8} max={60} step={1} stepper onChange={(fontSize) => patch({ fontSize })} />
        <button type="button" className={smallBtn} disabled={el.fontSize === undefined} onClick={() => patch({ fontSize: undefined })}>Fit automatically</button>
      </div>
    </div>
  );
}

const SWOT = ["Strengths", "Weaknesses", "Opportunities", "Threats"];
const linked = (t: DiagramElement["diagramType"]) => t === "flowchart" || t === "org";

export function DiagramProperties({ el, slideId, dispatch }: { el: DiagramElement; slideId: string; dispatch: Dispatch }) {
  const patch = (p: Extract<Operation, { type: "update_diagram" }>["patch"]) => dispatch({ type: "update_diagram", slideId, elementId: el.id, patch: p });
  const nodes = el.nodes;
  const setNode = (i: number, p: Partial<DiagramElement["nodes"][number]>) => patch({ nodes: nodes.map((n, j) => (j === i ? { ...n, ...p } : n)) });
  const move = (i: number, d: -1 | 1) => {
    const next = [...nodes];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    patch({ nodes: next, ...(el.diagramType === "flowchart" ? { edges: diagramEdges("flowchart", next) } : {}) });
  };
  const remove = (i: number) => {
    const gone = nodes[i].id;
    const next = nodes.filter((_, j) => j !== i);
    patch({ nodes: next, edges: el.diagramType === "flowchart" ? diagramEdges("flowchart", next) : el.edges.filter((e) => e.from !== gone && e.to !== gone) });
  };
  const add = () => {
    const node = { id: newId("nd"), label: `Step ${nodes.length + 1}` };
    const parent = el.diagramType === "flowchart" ? nodes.at(-1) : el.diagramType === "org" ? nodes[0] : undefined;
    patch({ nodes: [...nodes, node], edges: parent ? [...el.edges, { from: parent.id, to: node.id }] : el.edges });
  };
  /** Everyone under `id`, so "Reports to" can't make a loop. */
  const below = (id: string) => {
    const out = new Set<string>([id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const e of el.edges) if (out.has(e.from) && !out.has(e.to)) { out.add(e.to); grew = true; }
    }
    return out;
  };
  const parentOf = (id: string) => el.edges.find((e) => e.to === id)?.from ?? "";
  const setParent = (id: string, from: string) => patch({ edges: [...el.edges.filter((e) => e.to !== id), ...(from ? [{ from, to: id }] : [])] });
  const changeType = (t: DiagramElement["diagramType"]) => {
    if (t === "swot" && el.diagramType !== "swot") {
      // Four fixed quadrants; earlier items become their details so no text is lost.
      const quads = SWOT.map((label, i) => ({ id: nodes[i]?.id ?? newId("nd"), label, detail: [nodes[i]?.label, nodes[i]?.detail].filter(Boolean).join(": ").slice(0, 300) }));
      patch({ diagramType: t, nodes: quads, edges: [] });
      return;
    }
    patch({ diagramType: t, edges: linked(t) && (!linked(el.diagramType) || !el.edges.length) ? diagramEdges(t, nodes) : el.edges });
  };
  const showDetail = el.diagramType !== "process" && el.diagramType !== "cycle" && el.diagramType !== "flowchart";
  const fixedCount = el.diagramType === "swot";
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>DIAGRAM TYPE</span>
        <select className={field} value={el.diagramType} onChange={(e) => changeType(e.target.value as DiagramElement["diagramType"])}>
          {diagramTypes.map((t) => <option key={t} value={t}>{diagramLabels[t]}</option>)}
        </select>
      </label>
      <div className="space-y-2">
        <span className={labelCls}>{el.diagramType === "swot" ? "QUADRANTS" : el.diagramType === "org" ? "PEOPLE & TEAMS" : "STEPS"}</span>
        {nodes.map((n, i) => (
          <div key={n.id} className="space-y-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1.5">
            <div className="flex items-center gap-1">
              <input className={`${field} border-0 px-1 py-1`} value={n.label} maxLength={200} aria-label={`Item ${i + 1} label`} onChange={(e) => setNode(i, { label: e.target.value })} />
              {!fixedCount && <>
                <button type="button" className={iconBtn} aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
                <button type="button" className={iconBtn} aria-label="Move down" title="Move down" disabled={i === nodes.length - 1} onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
                <button type="button" className={iconBtn} aria-label={`Remove ${n.label || "item"}`} title="Remove" disabled={nodes.length <= 2} onClick={() => remove(i)}><X size={12} /></button>
              </>}
            </div>
            {showDetail && (
              <textarea className={`${field} min-h-[34px] resize-y border-0 px-1 py-1 text-[11px]`} value={n.detail ?? ""} maxLength={300}
                placeholder={el.diagramType === "timeline" ? "Date" : el.diagramType === "org" ? "Role" : "Details"} aria-label={`Item ${i + 1} details`}
                onChange={(e) => setNode(i, { detail: e.target.value })} />
            )}
            {el.diagramType === "org" && i > 0 && (
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--ed-muted)]">
                Reports to
                <select className={`${field} py-0.5`} value={parentOf(n.id)} onChange={(e) => setParent(n.id, e.target.value)}>
                  <option value="">Nobody (top)</option>
                  {nodes.filter((o) => !below(n.id).has(o.id)).map((o) => <option key={o.id} value={o.id}>{o.label || "Untitled"}</option>)}
                </select>
              </label>
            )}
          </div>
        ))}
        {!fixedCount && <button type="button" className={smallBtn} disabled={nodes.length >= (el.diagramType === "comparison" ? 4 : 12)} onClick={add}><Plus size={12} /> Add</button>}
      </div>
    </div>
  );
}
