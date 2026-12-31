"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { layouts, type LayoutId } from "@/slide-engine/layouts";

/** Short, plain hints for people (the layouts' own "purpose" text is written for the AI). */
const layoutHints: Record<LayoutId, string> = {
  title: "Opening slide with a big title",
  "cover-photo": "Opening slide on a full photo",
  "cover-split": "Opening slide with a photo beside the title",
  section: "Start a new part of the story",
  bullets: "A title and a few points",
  cards: "Numbered cards for 3–6 points",
  agenda: "An agenda or ordered steps",
  columns: "Groups with coloured headers",
  "two-column": "Compare two sides in panels",
  terms: "Key terms and their meanings",
  numbers: "2–4 key figures",
  photo: "Points beside a photo",
  "photo-left": "A photo on the left, points on the right",
  "photo-banner": "A wide photo on top, points below",
  "photo-background": "Text over a full photo",
  quote: "One memorable statement",
  stat: "One big number with context",
  chart: "Numbers as a chart",
  diagram: "A process, timeline or structure",
  table: "Rows and columns",
  code: "A code example with its explanation",
  example: "An equation or formula, explained step by step",
  closing: "Summary or call to action"
};
import type { Slide } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import type { Operation } from "@/features/editing/operations";
import type { IssueSeverity } from "@/features/quality/health-check";

type Props = {
  slides: Slide[];
  activeIndex: number;
  theme: Theme;
  onActivate: (index: number) => void;
  dispatch: (op: Operation) => void;
  /** Worst health-check severity per slide id, shown as a dot. */
  flags?: ReadonlyMap<string, IssueSeverity>;
};

const iconButton = "grid h-6 w-6 place-items-center rounded border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)] hover:text-[var(--ed-accent)] disabled:opacity-30";

/** Left rail: thumbnails, drag or buttons to reorder, duplicate, delete, add. */
export function SlideRail({ slides, activeIndex, theme, onActivate, dispatch, flags }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  // Keep the current slide in view (e.g. opened at slide 14 from search, or via keyboard).
  useEffect(() => {
    const item = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  function insert(layoutId: LayoutId) {
    dispatch({ type: "insert_slide", index: activeIndex + 1, layoutId });
    onActivate(activeIndex + 1);
    setMenuOpen(false);
  }

  return (
    <nav aria-label="Slides" className="flex h-full flex-col">
      <ol ref={listRef} className="relative m-0 flex-1 list-none space-y-2 overflow-y-auto p-0 pr-1">
        {slides.map((slide, i) => (
          <li
            key={slide.id}
            draggable
            onDragStart={(e) => {
              setDragId(slide.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => dragId && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId && dragId !== slide.id) {
                dispatch({ type: "reorder_slide", slideId: dragId, targetIndex: i });
                onActivate(i);
              }
              setDragId(null);
            }}
            onDragEnd={() => setDragId(null)}
            className={`group rounded-lg ${dragId === slide.id ? "opacity-40" : ""}`}
          >
            <div className="flex gap-1.5">
              <span className="flex w-5 flex-col items-end gap-1 pt-1 text-[10px] font-bold text-[var(--ed-faint)]">
                <span className={i === activeIndex ? "grid h-4 min-w-4 place-items-center rounded bg-[var(--ed-accent)] px-0.5 text-[var(--ed-on-accent)]" : "pr-0.5"}>{i + 1}</span>
                {flags?.get(slide.id) && (
                  <span role="img" aria-label={flags.get(slide.id) === "error" ? "Has problems" : "Has warnings"} title={flags.get(slide.id) === "error" ? "Has problems — see the Check tab" : "Has warnings — see the Check tab"}
                    className={`h-2 w-2 rounded-full ${flags.get(slide.id) === "error" ? "bg-[#e0455f]" : "bg-[#f0a020]"}`} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onActivate(i)}
                  aria-label={`Slide ${i + 1}`}
                  aria-current={i === activeIndex ? "true" : undefined}
                  className={`block w-full rounded-lg border-2 bg-transparent p-0.5 ${i === activeIndex ? "border-[var(--ed-accent)] shadow-[0_4px_14px_rgba(98,70,220,0.25)]" : "border-[var(--ed-line)] hover:border-[var(--ed-accent-line)]"}`}
                >
                  <div className="pointer-events-none overflow-hidden rounded-md" aria-hidden>
                    <SlideRenderer slide={slide} theme={theme} />
                  </div>
                </button>
                <div className={`mt-1 flex justify-end gap-1 ${i === activeIndex ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>
                  <button type="button" className={iconButton} aria-label={`Move slide ${i + 1} up`} disabled={i === 0} onClick={() => { dispatch({ type: "reorder_slide", slideId: slide.id, targetIndex: i - 1 }); onActivate(i - 1); }}><ArrowUp size={12} /></button>
                  <button type="button" className={iconButton} aria-label={`Move slide ${i + 1} down`} disabled={i === slides.length - 1} onClick={() => { dispatch({ type: "reorder_slide", slideId: slide.id, targetIndex: i + 1 }); onActivate(i + 1); }}><ArrowDown size={12} /></button>
                  <button type="button" className={iconButton} aria-label={`Duplicate slide ${i + 1}`} onClick={() => { dispatch({ type: "duplicate_slide", slideId: slide.id }); onActivate(i + 1); }}><Copy size={12} /></button>
                  <button type="button" className={iconButton} aria-label={`Delete slide ${i + 1}`} disabled={slides.length <= 1} onClick={() => { dispatch({ type: "delete_slide", slideId: slide.id }); onActivate(Math.max(0, Math.min(i, slides.length - 2))); }}><Trash2 size={12} /></button>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className="relative mt-2">
        <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--ed-accent-line)] bg-[var(--ed-surface)] py-2 text-[12px] font-semibold text-[var(--ed-accent)]">
          <Plus size={14} /> Add slide
        </button>
        {menuOpen && (
          <ul role="menu" aria-label="Choose a layout" className="absolute bottom-full left-0 z-20 mb-1 max-h-[min(460px,calc(100vh-160px))] w-56 list-none overflow-y-auto overscroll-contain rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1 shadow-lg">
            {Object.values(layouts).map((layout) => (
              <li key={layout.id} role="none">
                <button role="menuitem" type="button" onClick={() => insert(layout.id)} className="w-full rounded-md border-0 bg-transparent px-2.5 py-1 text-left hover:bg-[var(--ed-accent-soft)]">
                  <span className="block text-[12px] font-semibold text-[var(--ed-ink)]">{layout.name}</span>
                  <span className="block text-[10px] text-[var(--ed-muted)]">{layoutHints[layout.id]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </nav>
  );
}
