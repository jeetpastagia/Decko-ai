"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, BarChart3, Box, ChevronDown, Circle, Diamond, Hexagon, History, ImageIcon, Keyboard, Minus, Monitor, Moon, MoreHorizontal, Pentagon, PlusCircle, Square, Star, Sun, Table2, Triangle, Type, Workflow } from "lucide-react";
import type { ChartElement, DiagramElement, ShapeElement } from "@/slide-engine/schema";
import type { Appearance } from "./appearance";

/** Closes a menu on outside click or Escape (focus goes back to its button). */
function useMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); } };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);
  return { open, setOpen, rootRef, buttonRef };
}

const panel = "absolute top-full z-40 mt-1 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1.5 shadow-xl";
const groupLabel = "px-2 pt-1.5 pb-1 text-[10px] font-bold tracking-wide text-[var(--ed-faint)]";
const itemCls = "flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[12px] text-[var(--ed-ink)] hover:bg-[var(--ed-hover)]";
const tileCls = "flex flex-col items-center gap-1 rounded-lg border-0 bg-transparent px-1 py-2 text-[10px] text-[var(--ed-ink2)] hover:bg-[var(--ed-hover)] hover:text-[var(--ed-accent)]";

type InsertProps = {
  onText: () => void;
  onPhoto: () => void;
  onModel: () => void;
  onShape: (shape: ShapeElement["shape"]) => void;
  onChart: (type: ChartElement["chartType"]) => void;
  onTable: () => void;
  onDiagram: (type: DiagramElement["diagramType"]) => void;
};

const shapes: [ShapeElement["shape"], string, typeof Square][] = [
  ["roundedRectangle", "Rectangle", Square], ["ellipse", "Ellipse", Circle], ["line", "Line", Minus], ["arrow", "Arrow", ArrowRight],
  ["triangle", "Triangle", Triangle], ["star", "Star", Star], ["diamond", "Diamond", Diamond], ["pentagon", "Pentagon", Pentagon], ["hexagon", "Hexagon", Hexagon]
];
const charts: [ChartElement["chartType"], string][] = [["column", "Column"], ["bar", "Bar"], ["line", "Line"], ["area", "Area"], ["pie", "Pie"], ["donut", "Donut"]];
const diagrams: [DiagramElement["diagramType"], string][] = [["process", "Process"], ["timeline", "Timeline"], ["flowchart", "Flowchart"], ["comparison", "Comparison"], ["swot", "SWOT"], ["org", "Org chart"], ["cycle", "Cycle"]];

/** Insert ▾: everything that can go on a slide, grouped (owner review page 5). */
export function InsertMenu(props: InsertProps) {
  const { open, setOpen, rootRef, buttonRef } = useMenu();
  const run = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div ref={rootRef} className="relative">
      <button ref={buttonRef} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 text-[12px] font-semibold text-[var(--ed-ink)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]">
        <PlusCircle size={15} /> Insert <ChevronDown size={13} />
      </button>
      {open && (
        <div role="menu" aria-label="Insert" className={`${panel} left-0 w-[300px]`}>
          <div className="grid grid-cols-3 gap-1">
            <button role="menuitem" type="button" className={tileCls} onClick={run(props.onText)}><Type size={18} /> Text</button>
            <button role="menuitem" type="button" className={tileCls} onClick={run(props.onPhoto)}><ImageIcon size={18} /> Photo</button>
            <button role="menuitem" type="button" className={tileCls} onClick={run(props.onModel)}><Box size={18} /> 3D model</button>
            <button role="menuitem" type="button" className={tileCls} onClick={run(() => props.onChart("column"))}><BarChart3 size={18} /> Chart</button>
            <button role="menuitem" type="button" className={tileCls} onClick={run(props.onTable)}><Table2 size={18} /> Table</button>
            <button role="menuitem" type="button" className={tileCls} onClick={run(() => props.onDiagram("process"))}><Workflow size={18} /> Diagram</button>
          </div>
          <div className={groupLabel}>SHAPES</div>
          <div className="grid grid-cols-5 gap-0.5">
            {shapes.map(([shape, label, Icon]) => (
              <button key={shape} role="menuitem" type="button" aria-label={`Add ${label.toLowerCase()}`} title={label} className={`${tileCls} py-1.5`} onClick={run(() => props.onShape(shape))}><Icon size={16} /></button>
            ))}
          </div>
          <div className={groupLabel}>CHARTS</div>
          <div className="flex flex-wrap gap-1 px-1 pb-1">
            {charts.map(([type, label]) => <button key={type} role="menuitem" type="button" className="rounded-md border border-[var(--ed-line)] bg-transparent px-2 py-0.5 text-[11px] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]" onClick={run(() => props.onChart(type))}>{label}</button>)}
          </div>
          <div className={groupLabel}>DIAGRAMS</div>
          <div className="flex flex-wrap gap-1 px-1 pb-1">
            {diagrams.map(([type, label]) => <button key={type} role="menuitem" type="button" className="rounded-md border border-[var(--ed-line)] bg-transparent px-2 py-0.5 text-[11px] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]" onClick={run(() => props.onDiagram(type))}>{label}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}

const appearances: [Appearance, string, typeof Sun][] = [["light", "Light", Sun], ["dark", "Dark", Moon], ["system", "System", Monitor]];

/** ⋯ menu: workspace appearance, version history, keyboard shortcuts. */
export function MoreMenu({ appearance, onAppearance, onShortcuts, onVersions }: { appearance: Appearance; onAppearance: (a: Appearance) => void; onShortcuts: () => void; onVersions?: () => void }) {
  const { open, setOpen, rootRef, buttonRef } = useMenu();
  return (
    <div ref={rootRef} className="relative">
      <button ref={buttonRef} type="button" aria-label="More options" title="More options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)] hover:text-[var(--ed-accent)]">
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div role="menu" aria-label="More options" className={`${panel} right-0 w-60`}>
          <div className={groupLabel}>APPEARANCE</div>
          <div role="group" aria-label="Appearance" className="mx-1 mb-1 grid grid-cols-3 gap-1 rounded-lg bg-[var(--ed-subtle)] p-1">
            {appearances.map(([value, label, Icon]) => (
              <button key={value} type="button" role="menuitemradio" aria-checked={appearance === value} onClick={() => onAppearance(value)}
                className={`flex items-center justify-center gap-1 rounded-md border-0 px-1 py-1 text-[11px] font-semibold ${appearance === value ? "bg-[var(--ed-surface)] text-[var(--ed-accent)] shadow-sm" : "bg-transparent text-[var(--ed-muted)]"}`}>
                <Icon size={12} /> {label}
              </button>
            ))}
          </div>
          <p className="m-0 px-2 pb-1.5 text-[10px] text-[var(--ed-faint)]">Changes the editor only, never your slides.</p>
          {onVersions && <Item icon={<History size={14} />} onClick={() => { setOpen(false); onVersions(); }}>Version history</Item>}
          <Item icon={<Keyboard size={14} />} onClick={() => { setOpen(false); onShortcuts(); }}>Keyboard shortcuts <kbd className="ml-auto text-[10px] text-[var(--ed-faint)]">?</kbd></Item>
        </div>
      )}
    </div>
  );
}

function Item({ icon, onClick, children }: { icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return <button role="menuitem" type="button" className={itemCls} onClick={onClick}>{icon}{children}</button>;
}
