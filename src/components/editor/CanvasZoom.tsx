"use client";

import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { FIT_ZOOM, ZOOM_STEPS, stepZoom } from "./panel-prefs";

const btn = "grid h-7 w-7 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)] disabled:opacity-40";

/** Zoom out / zoom level / zoom in / fit, under the canvas (v4 Sprint 21 part 2, D12). */
export function CanvasZoom({ zoom, onZoom }: { zoom: number; onZoom: (zoom: number) => void }) {
  const steps = ZOOM_STEPS as readonly number[];
  return (
    <div role="group" aria-label="Zoom" className="flex items-center gap-1 text-[11px]">
      <button type="button" className={btn} aria-label="Zoom out" title="Zoom out" disabled={zoom === steps[0]} onClick={() => onZoom(stepZoom(zoom, -1))}><ZoomOut size={14} /></button>
      <select aria-label="Zoom level" title="Zoom level" value={zoom} onChange={(e) => onZoom(Number(e.target.value))}
        className="h-7 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-1 text-[11px] text-[var(--ed-ink)]">
        {steps.map((z) => <option key={z} value={z}>{z === FIT_ZOOM ? "Fit" : `${z}%`}</option>)}
      </select>
      <button type="button" className={btn} aria-label="Zoom in" title="Zoom in" disabled={zoom === steps[steps.length - 1]} onClick={() => onZoom(stepZoom(zoom, 1))}><ZoomIn size={14} /></button>
      <button type="button" className={btn} aria-label="Fit to window" title="Fit the slide to the window" disabled={zoom === FIT_ZOOM} onClick={() => onZoom(FIT_ZOOM)}><Maximize2 size={13} /></button>
    </div>
  );
}
