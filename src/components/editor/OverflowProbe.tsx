"use client";

import { useEffect, useRef } from "react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import type { Slide } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";

/** Ratios below this count as fitting (absorbs sub-pixel rounding). */
const TOLERANCE = 1.02;
const PROBE_WIDTH = 960;

/** Measure every text box in `root`: element id → content height / box height, for boxes that overflow. */
export function measureOverflow(root: ParentNode): Map<string, number> {
  const out = new Map<string, number>();
  root.querySelectorAll<HTMLElement>("[data-element-id]").forEach((wrapper) => {
    const content = wrapper.querySelector<HTMLElement>("[data-text-box]")?.firstElementChild as HTMLElement | null;
    const boxHeight = wrapper.clientHeight;
    if (!content || boxHeight <= 0) return;
    const ratio = content.offsetHeight / boxHeight;
    if (ratio > TOLERANCE) out.set(wrapper.dataset.elementId!, Math.round(ratio * 100) / 100);
  });
  return out;
}

function sameMap(a: Map<string, number>, b: Map<string, number>) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

type Props = {
  slides: Slide[];
  theme: Theme;
  onMeasure: (overflow: Map<string, number>) => void;
  /** Called after every measurement, changed or not (a repair waits for it, D06). */
  onSettled?: (overflow: Map<string, number>) => void;
};

/**
 * Renders every slide off-screen at a fixed size and reports text that is
 * taller than its box. Re-measures after edits and once web fonts load.
 */
export function OverflowProbe({ slides, theme, onMeasure, onSettled }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const lastRef = useRef<Map<string, number>>(new Map());
  const onMeasureRef = useRef(onMeasure);
  const onSettledRef = useRef(onSettled);
  useEffect(() => { onMeasureRef.current = onMeasure; onSettledRef.current = onSettled; });

  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (cancelled || !rootRef.current) return;
      const next = measureOverflow(rootRef.current);
      if (!sameMap(next, lastRef.current)) {
        lastRef.current = next;
        onMeasureRef.current(next);
      }
      onSettledRef.current?.(next);
    };
    const timer = window.setTimeout(run, 250);
    document.fonts?.ready.then(run).catch(() => undefined);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [slides, theme]);

  return (
    <div ref={rootRef} aria-hidden inert style={{ position: "fixed", left: -10000, top: 0, width: PROBE_WIDTH, visibility: "hidden", pointerEvents: "none" }}>
      <ModelMode mode="off">{slides.map((slide) => <SlideRenderer key={slide.id} slide={slide} theme={theme} />)}</ModelMode>
    </div>
  );
}
