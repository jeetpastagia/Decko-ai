"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronDown, ChevronUp, Copy, Lock, MoreHorizontal, Sparkles, Trash2, Unlock } from "lucide-react";
import { SlideRenderer, textCss, themeVariables } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import type { Slide, SlideElement, TextElement } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import type { Operation } from "@/features/editing/operations";
import { snapMove, snapResize, type Guide } from "@/features/editing/snapping";

type Props = {
  slide: Slide;
  slideIndex: number;
  total: number;
  theme: Theme;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  dispatch: (op: Operation) => void;
  /** Text elements whose content doesn't fit their box (from the health check). */
  overflowIds?: ReadonlySet<string>;
  /** "Refine with AI" on the selected element. */
  onRefine?: (el: SlideElement) => void;
  onDuplicate?: (el: SlideElement) => void;
};

type Drag = { kind: "move" | "resize"; id: string; startX: number; startY: number; orig: SlideElement; rect: DOMRect };

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

function describe(el: SlideElement) {
  if (el.type === "text") return `${el.role ?? "text"}: ${el.content.slice(0, 40) || "empty"}`;
  if (el.type === "shape") return `${el.shape} shape`;
  return el.type;
}

/**
 * Interactive canvas: the real SlideRenderer underneath, plus a transparent
 * overlay of selectable boxes. Drag to move, corner handle to resize,
 * double-click (or Enter) to edit text in place.
 */
export function EditorCanvas({ slide, slideIndex, total, theme, selectedId, onSelect, dispatch, overflowIds, onRefine, onDuplicate }: Props) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);

  // Leave text-editing mode when the slide or selection changes.
  const editing = editingId && editingId === selectedId ? (slide.elements.find((e) => e.id === editingId) as TextElement | undefined) : undefined;

  function startDrag(event: PointerEvent, el: SlideElement, kind: Drag["kind"]) {
    if (event.button !== 0 || !surfaceRef.current) return;
    event.stopPropagation();
    onSelect(el.id);
    if (el.locked || editing) return;
    (event.target as Element).setPointerCapture(event.pointerId);
    dragRef.current = { kind, id: el.id, startX: event.clientX, startY: event.clientY, orig: el, rect: surfaceRef.current.getBoundingClientRect() };
  }

  function onPointerMove(event: PointerEvent) {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 100;
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 100;
    if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) return;
    const r = (v: number) => Math.round(v * 10) / 10;
    // Hold Alt to place freely; otherwise snap to slide edges/centre and other elements.
    const others = event.altKey ? [] : slide.elements.filter((e) => e.id !== drag.id);
    const threshold = event.altKey ? 0 : undefined;
    if (drag.kind === "move") {
      const snapped = snapMove({ ...drag.orig, x: drag.orig.x + dx, y: drag.orig.y + dy }, others, threshold);
      setGuides(snapped.guides);
      dispatch({ type: "move_element", slideId: slide.id, elementId: drag.id, x: r(snapped.x), y: r(snapped.y) });
    } else {
      const snapped = snapResize({ ...drag.orig, width: drag.orig.width + dx, height: drag.orig.height + dy }, others, threshold);
      setGuides(snapped.guides);
      dispatch({ type: "resize_element", slideId: slide.id, elementId: drag.id, width: r(snapped.width), height: r(snapped.height) });
    }
  }

  const endDrag = () => {
    dragRef.current = null;
    setGuides([]);
  };

  function onBoxKeyDown(event: KeyboardEvent, el: SlideElement) {
    if (editing) return;
    const step = event.shiftKey ? 2 : 0.5;
    const nudge = (dx: number, dy: number) => dispatch({ type: "move_element", slideId: slide.id, elementId: el.id, x: el.x + dx, y: el.y + dy });
    switch (event.key) {
      case "ArrowLeft": nudge(-step, 0); break;
      case "ArrowRight": nudge(step, 0); break;
      case "ArrowUp": nudge(0, -step); break;
      case "ArrowDown": nudge(0, step); break;
      case "Delete":
      case "Backspace":
        dispatch({ type: "delete_element", slideId: slide.id, elementId: el.id });
        onSelect(null);
        break;
      case "Enter":
        if (el.type === "text") setEditingId(el.id);
        break;
      case "Escape":
        onSelect(null);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  // Focus the inline editor when it opens.
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) {
      const t = textareaRef.current;
      t?.focus();
      t?.setSelectionRange(t.value.length, t.value.length);
    }
  }, [editing]);

  return (
    <div className="relative w-full" onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
      {/* Hide the rendered copy of the element being edited in place. */}
      {editing && SAFE_ID.test(editing.id) && <style>{`[data-canvas] [data-element-id="${editing.id}"]{visibility:hidden}`}</style>}
      <div data-canvas ref={surfaceRef} className="relative overflow-hidden rounded-lg shadow-[0_8px_30px_#1b173c26] ring-1 ring-[var(--ed-line)]" onPointerDown={() => { onSelect(null); setEditingId(null); }}>
        <ModelMode mode="live"><SlideRenderer slide={slide} theme={theme} label={`Slide ${slideIndex + 1} of ${total} (editing)`} /></ModelMode>
        <div className="absolute inset-0" style={{ ...themeVariables(theme), containerType: "inline-size" }}>
          {slide.elements.map((el, i) => {
            const selected = el.id === selectedId;
            const overflowing = overflowIds?.has(el.id) ?? false;
            return (
              <div
                key={el.id}
                role="button"
                tabIndex={0}
                aria-label={`Select ${describe(el)}`}
                aria-pressed={selected}
                onPointerDown={(e) => startDrag(e, el, "move")}
                onDoubleClick={() => el.type === "text" && setEditingId(el.id)}
                onFocus={() => onSelect(el.id)}
                onKeyDown={(e) => onBoxKeyDown(e, el)}
                title={overflowing ? "Text doesn't fit this box" : undefined}
                className={`absolute ${overflowing ? "outline-2 outline-offset-1 outline-dashed outline-[#e0455f]" : "outline-none"} ${selected ? "ring-2 ring-[var(--ed-accent)]" : "hover:ring-1 hover:ring-[var(--ed-accent)]/60 focus-visible:ring-2 focus-visible:ring-[var(--ed-accent)]"} ${el.locked ? "cursor-default" : "cursor-move"}`}
                style={{ left: `${el.x}%`, top: `${el.y}%`, width: `${el.width}%`, height: `${el.height}%`, zIndex: (el.zIndex ?? i) + 1, touchAction: "none" }}
              >
                {selected && !el.locked && !editing && (
                  <span
                    aria-hidden
                    onPointerDown={(e) => startDrag(e, el, "resize")}
                    className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border-2 border-white bg-[var(--ed-accent)] shadow"
                  />
                )}
              </div>
            );
          })}

          {guides.map((g) => (
            <div key={`${g.axis}${g.position}`} aria-hidden data-snap-guide={g.axis}
              className="pointer-events-none absolute bg-[#ff3d8b]"
              style={g.axis === "x" ? { left: `${g.position}%`, top: 0, bottom: 0, width: 1, zIndex: 2000 } : { top: `${g.position}%`, left: 0, right: 0, height: 1, zIndex: 2000 }} />
          ))}

          {editing && (
            <textarea
              ref={textareaRef}
              aria-label="Edit text"
              value={editing.content}
              onChange={(e) => dispatch({ type: "update_text", slideId: slide.id, elementId: editing.id, content: e.target.value })}
              onBlur={() => setEditingId(null)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingId(null);
                }
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute m-0 resize-none border-0 bg-transparent p-0 ring-2 ring-[var(--ed-accent)] outline-none"
              style={{
                left: `${editing.x}%`,
                top: `${editing.y}%`,
                width: `${editing.width}%`,
                height: `${editing.height}%`,
                zIndex: 1000,
                ...textCss(editing.style),
                margin: 0
              }}
            />
          )}
        </div>
      </div>
      {(() => {
        const sel = slide.elements.find((e) => e.id === selectedId);
        return sel && !editing ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 aspect-video" style={{ zIndex: 30 }}>
            <SelectionBar key={sel.id} el={sel} slideId={slide.id} dispatch={dispatch} onSelect={onSelect} onRefine={onRefine} onDuplicate={onDuplicate} />
          </div>
        ) : null;
      })()}
      <p className="mt-2 text-[11px] text-[var(--ed-muted)] [@media(pointer:coarse)]:hidden">
        Click to select · drag to move (snaps to guides; hold Alt for free placement) · corner to resize · double-click to edit text · press ? for all shortcuts
      </p>
      <p className="mt-2 hidden text-[11px] text-[var(--ed-muted)] [@media(pointer:coarse)]:block">
        Tap to select · drag to move · drag a corner to resize · double-tap to edit text
      </p>
    </div>
  );
}

/**
 * Floating bar on the selection (owner review page 4): "Refine with AI" and a
 * ⋯ menu with duplicate, lock, layer order and delete.
 */
function SelectionBar({ el, slideId, dispatch, onSelect, onRefine, onDuplicate }: { el: SlideElement; slideId: string; dispatch: (op: Operation) => void; onSelect: (id: string | null) => void; onRefine?: (el: SlideElement) => void; onDuplicate?: (el: SlideElement) => void }) {
  const [menu, setMenu] = useState(false);
  const below = el.y < 9; // no room above: sit under the element
  const style = {
    left: `${Math.min(Math.max(el.x, 0), 72)}%`,
    top: below ? `calc(${Math.min(el.y + el.height, 100)}% + 8px)` : `calc(${el.y}% - 40px)`
  };
  const item = "flex w-full items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[12px] text-[var(--ed-ink)] hover:bg-[var(--ed-hover)]";
  const act = (fn: () => void) => () => { setMenu(false); fn(); };
  return (
    <div role="toolbar" aria-label="Selected element" className="pointer-events-auto absolute flex items-center gap-0.5 rounded-full border border-[var(--ed-accent-line)] bg-[var(--ed-surface)] p-0.5 shadow-lg" style={style}
      onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") setMenu(false); }}>
      {onRefine && (
        <button type="button" onClick={() => onRefine(el)} className="flex h-7 items-center gap-1.5 rounded-full border-0 bg-[var(--ed-accent-soft)] px-3 text-[12px] font-semibold text-[var(--ed-accent)] hover:bg-[var(--ed-hover)]">
          <Sparkles size={13} /> Refine with AI
        </button>
      )}
      <div className="relative">
        <button type="button" aria-label="More actions" title="More actions" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}
          className="grid h-7 w-7 place-items-center rounded-full border-0 bg-transparent text-[var(--ed-ink2)] hover:bg-[var(--ed-hover)]"><MoreHorizontal size={15} /></button>
        {menu && (
          <div role="menu" aria-label="Element actions" className="absolute top-full left-0 z-40 mt-1 w-48 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1 shadow-xl">
            {onDuplicate && <button role="menuitem" type="button" className={item} onClick={act(() => onDuplicate(el))}><Copy size={13} /> Duplicate</button>}
            <button role="menuitem" type="button" className={item} onClick={act(() => dispatch({ type: "set_locked", slideId, elementId: el.id, locked: !el.locked }))}>
              {el.locked ? <><Unlock size={13} /> Unlock</> : <><Lock size={13} /> Lock position</>}
            </button>
            <button role="menuitem" type="button" className={item} onClick={act(() => dispatch({ type: "reorder_element", slideId, elementId: el.id, direction: "forward" }))}><ChevronUp size={13} /> Bring forward</button>
            <button role="menuitem" type="button" className={item} onClick={act(() => dispatch({ type: "reorder_element", slideId, elementId: el.id, direction: "backward" }))}><ChevronDown size={13} /> Send backward</button>
            <button role="menuitem" type="button" className={`${item} text-[var(--ed-bad)]`} onClick={act(() => { dispatch({ type: "delete_element", slideId, elementId: el.id }); onSelect(null); })}><Trash2 size={13} /> Delete</button>
          </div>
        )}
      </div>
    </div>
  );
}
