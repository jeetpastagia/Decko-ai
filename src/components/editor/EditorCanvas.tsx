"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronDown, ChevronUp, Copy, Lock, MoreHorizontal, Sparkles, Trash2, Unlock } from "lucide-react";
import { SlideRenderer, textCss, themeVariables } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import type { Slide, SlideElement, TextElement } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import type { Operation } from "@/features/editing/operations";
import { HANDLES, resizeFrom, snapMove, type Guide, type Handle } from "@/features/editing/snapping";
import { clickTarget, elementsInBox, withGroup } from "@/features/editing/arrange";

type Props = {
  slide: Slide;
  slideIndex: number;
  total: number;
  theme: Theme;
  /** Selected elements (Shift/Ctrl-click adds; a group is selected as a whole). */
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  dispatch: (op: Operation) => void;
  /** Text elements whose content doesn't fit their box (from the health check). */
  overflowIds?: ReadonlySet<string>;
  /** "Refine with AI" on the selected element. */
  onRefine?: (el: SlideElement) => void;
  onDuplicate?: (el: SlideElement) => void;
};

/** A selection box dragged on the background (slide %); a click without moving selects `clickId`. */
type BoxDrag = { x0: number; y0: number; x1: number; y1: number; rect: DOMRect; moved: boolean; add: boolean; clickId?: string };

const isBackground = (el: SlideElement) => el.width >= 99 && el.height >= 99;

type Drag = { kind: "move" | "resize" | "rotate"; id: string; startX: number; startY: number; orig: SlideElement; rect: DOMRect; /** move: every selected element at drag start */ group: SlideElement[]; /** resize: which handle */ handle?: Handle };

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

function describe(el: SlideElement) {
  if (el.type === "text") return `${el.role ?? "text"}: ${el.content.slice(0, 40) || "empty"}`;
  if (el.type === "shape") return `${el.shape} shape`;
  return el.type;
}

/**
 * Interactive canvas: the real SlideRenderer underneath, plus a transparent
 * overlay of selectable boxes. Drag to move, any of the eight handles (corners
 * and side midpoints, as in PowerPoint) to resize,
 * double-click (or Enter) to edit text in place.
 */
export function EditorCanvas({ slide, slideIndex, total, theme, selectedIds, onSelectIds, dispatch, overflowIds, onRefine, onDuplicate }: Props) {
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const onSelect = (id: string | null) => onSelectIds(id ? [id] : []);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const boxRef = useRef<BoxDrag | null>(null);
  const [box, setBox] = useState<BoxDrag | null>(null);
  // A box focused by a click must not re-select itself (the click may have picked the photo under a wash).
  const pointerFocusRef = useRef(false);

  function startBox(event: PointerEvent, clickId?: string) {
    if (event.button !== 0 || !surfaceRef.current) return;
    const rect = surfaceRef.current.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    boxRef.current = { x0: x, y0: y, x1: x, y1: y, rect, moved: false, add: event.shiftKey || event.ctrlKey || event.metaKey, clickId };
  }

  // Leave text-editing mode when the slide or selection changes.
  const editing = editingId && editingId === selectedId ? (slide.elements.find((e) => e.id === editingId) as TextElement | undefined) : undefined;

  function startDrag(event: PointerEvent, el: SlideElement, kind: Drag["kind"], handle?: Handle) {
    if (event.button !== 0 || !surfaceRef.current) return;
    event.stopPropagation();
    pointerFocusRef.current = true;
    if (kind === "move") {
      // A wash over a photo hands the click to the photo; a full-slide background
      // selects on click and starts a selection box on drag.
      el = clickTarget(slide.elements, el);
      if (isBackground(el) && !editing) {
        if (!event.shiftKey && !event.ctrlKey && !event.metaKey) onSelectIds([]);
        startBox(event, el.id);
        return;
      }
    }
    const ids = withGroup(slide.elements, el.id);
    if (kind === "move" && (event.shiftKey || event.ctrlKey || event.metaKey)) {
      // Add to / remove from the selection; no drag.
      const has = ids.every((id) => selectedIds.includes(id));
      onSelectIds(has ? selectedIds.filter((id) => !ids.includes(id)) : [...new Set([...selectedIds, ...ids])]);
      return;
    }
    const keep = kind === "move" && selectedIds.includes(el.id);
    const selection = keep ? selectedIds : kind === "move" ? ids : [el.id];
    if (!keep) onSelectIds(selection);
    if (el.locked || editing) return;
    (event.target as Element).setPointerCapture(event.pointerId);
    const group = slide.elements.filter((e) => selection.includes(e.id) && !e.locked);
    dragRef.current = { kind, id: el.id, startX: event.clientX, startY: event.clientY, orig: el, rect: surfaceRef.current.getBoundingClientRect(), group, handle };
  }

  function onPointerMove(event: PointerEvent) {
    const b = boxRef.current;
    if (b) {
      b.x1 = Math.min(Math.max(((event.clientX - b.rect.left) / b.rect.width) * 100, 0), 100);
      b.y1 = Math.min(Math.max(((event.clientY - b.rect.top) / b.rect.height) * 100, 0), 100);
      if (Math.abs(b.x1 - b.x0) > 0.8 || Math.abs(b.y1 - b.y0) > 0.8) b.moved = true;
      if (b.moved) setBox({ ...b });
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 100;
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 100;
    if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) return;
    const r = (v: number) => Math.round(v * 10) / 10;
    // Hold Alt to place freely; otherwise snap to slide edges/centre and other elements.
    const others = event.altKey ? [] : slide.elements.filter((e) => e.id !== drag.id);
    const threshold = event.altKey ? 0 : undefined;
    if (drag.kind === "rotate") {
      // Angle from the element's centre to the pointer; Shift snaps to 15°.
      const cx = drag.rect.left + ((drag.orig.x + drag.orig.width / 2) / 100) * drag.rect.width;
      const cy = drag.rect.top + ((drag.orig.y + drag.orig.height / 2) / 100) * drag.rect.height;
      let deg = (Math.atan2(event.clientY - cy, event.clientX - cx) * 180) / Math.PI + 90;
      deg = event.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
      if (!event.shiftKey && Math.abs(((deg % 90) + 90) % 90) <= 2) deg = Math.round(deg / 90) * 90; // gentle pull to straight
      dispatch({ type: "set_rotation", slideId: slide.id, elementId: drag.id, rotation: deg });
      return;
    }
    if (drag.kind === "move" && drag.group.length > 1) {
      // Move the whole selection; snap its outer box (not each element).
      const b = { x: Math.min(...drag.group.map((e) => e.x)), y: Math.min(...drag.group.map((e) => e.y)) };
      const w = Math.max(...drag.group.map((e) => e.x + e.width)) - b.x;
      const h = Math.max(...drag.group.map((e) => e.y + e.height)) - b.y;
      const rest = event.altKey ? [] : slide.elements.filter((e) => !drag.group.some((g) => g.id === e.id));
      const snapped = snapMove({ x: b.x + dx, y: b.y + dy, width: w, height: h }, rest, threshold);
      const ddx = Math.min(Math.max(snapped.x - b.x, -b.x), 100 - w - b.x);
      const ddy = Math.min(Math.max(snapped.y - b.y, -b.y), 100 - h - b.y);
      setGuides(snapped.guides);
      dispatch({ type: "move_elements", slideId: slide.id, moves: drag.group.map((e) => ({ elementId: e.id, x: r(e.x + ddx), y: r(e.y + ddy) })) });
      return;
    }
    if (drag.kind === "move") {
      const snapped = snapMove({ ...drag.orig, x: drag.orig.x + dx, y: drag.orig.y + dy }, others, threshold);
      setGuides(snapped.guides);
      dispatch({ type: "move_element", slideId: slide.id, elementId: drag.id, x: r(snapped.x), y: r(snapped.y) });
    } else {
      const next = resizeFrom(drag.orig, drag.handle ?? { h: 1, v: 1 }, dx, dy, others, threshold, event.shiftKey);
      setGuides(next.guides);
      const resize: Operation = { type: "resize_element", slideId: slide.id, elementId: drag.id, width: r(next.width), height: r(next.height) };
      // A left or top handle moves the box too: one change, so one undo step.
      if (drag.handle?.h === -1 || drag.handle?.v === -1) {
        dispatch({ type: "batch", ops: [{ type: "move_element", slideId: slide.id, elementId: drag.id, x: r(next.x), y: r(next.y) }, resize] });
      } else dispatch(resize);
    }
  }

  const endDrag = () => {
    pointerFocusRef.current = false;
    const b = boxRef.current;
    if (b) {
      boxRef.current = null;
      setBox(null);
      if (b.moved) {
        const caught = elementsInBox(slide.elements, { x: Math.min(b.x0, b.x1), y: Math.min(b.y0, b.y1), width: Math.abs(b.x1 - b.x0), height: Math.abs(b.y1 - b.y0) });
        onSelectIds(b.add ? [...new Set([...selectedIds, ...caught])] : caught);
      } else if (b.clickId) {
        const ids = withGroup(slide.elements, b.clickId);
        onSelectIds(b.add ? [...new Set([...selectedIds, ...ids])] : ids);
      }
    }
    dragRef.current = null;
    setGuides([]);
  };

  function onBoxKeyDown(event: KeyboardEvent, el: SlideElement) {
    if (editing) return;
    const step = event.shiftKey ? 2 : 0.5;
    // The keys act on the selection (which may be the photo under a clicked wash).
    const many = selectedIds.length > 1 || (selectedIds.length === 1 && !selectedIds.includes(el.id));
    const targets = many ? slide.elements.filter((e) => selectedIds.includes(e.id)) : [el];
    if (!targets.length) return;
    const nudge = (dx: number, dy: number) => {
      // Keep the selection's shape at the slide edges instead of squashing it.
      const minX = Math.min(...targets.map((e) => e.x)), maxX = Math.max(...targets.map((e) => e.x + e.width));
      const minY = Math.min(...targets.map((e) => e.y)), maxY = Math.max(...targets.map((e) => e.y + e.height));
      const ddx = Math.min(Math.max(dx, -minX), 100 - maxX), ddy = Math.min(Math.max(dy, -minY), 100 - maxY);
      dispatch({ type: "move_elements", slideId: slide.id, moves: targets.map((e) => ({ elementId: e.id, x: e.x + ddx, y: e.y + ddy })) });
    };
    switch (event.key) {
      case "ArrowLeft": nudge(-step, 0); break;
      case "ArrowRight": nudge(step, 0); break;
      case "ArrowUp": nudge(0, -step); break;
      case "ArrowDown": nudge(0, step); break;
      case "Delete":
      case "Backspace":
        dispatch({ type: "delete_elements", slideId: slide.id, elementIds: targets.map((e) => e.id) });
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
      <div data-canvas ref={surfaceRef} className="relative overflow-hidden rounded-lg shadow-[0_8px_30px_#1b173c26] ring-1 ring-[var(--ed-line)]" onPointerDown={(e) => { onSelect(null); setEditingId(null); startBox(e); }}>
        <ModelMode mode="live"><SlideRenderer slide={slide} theme={theme} label={`Slide ${slideIndex + 1} of ${total} (editing)`} /></ModelMode>
        <div className="absolute inset-0" style={{ ...themeVariables(theme), containerType: "inline-size" }}>
          {slide.elements.map((el, i) => {
            const selected = selectedIds.includes(el.id);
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
                onFocus={() => { if (pointerFocusRef.current) { pointerFocusRef.current = false; return; } if (!selectedIds.includes(el.id)) onSelectIds(withGroup(slide.elements, el.id)); }}
                onKeyDown={(e) => onBoxKeyDown(e, el)}
                title={overflowing ? "Text doesn't fit this box" : undefined}
                className={`absolute ${overflowing ? "outline-2 outline-offset-1 outline-dashed outline-[#e0455f]" : "outline-none"} ${selected ? "ring-2 ring-[var(--ed-accent)]" : "hover:ring-1 hover:ring-[var(--ed-accent)]/60 focus-visible:ring-2 focus-visible:ring-[var(--ed-accent)]"} ${el.locked ? "cursor-default" : "cursor-move"}`}
                style={{ left: `${el.x}%`, top: `${el.y}%`, width: `${el.width}%`, height: `${el.height}%`, zIndex: (el.zIndex ?? i) + 1, touchAction: "none", transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined }}
              >
                {selected && selectedId === el.id && !el.locked && !editing && (
                  <span aria-hidden title="Drag to rotate (Shift: 15° steps)" onPointerDown={(e) => startDrag(e, el, "rotate")}
                    className="absolute -top-6 left-1/2 h-3.5 w-3.5 -translate-x-1/2 cursor-grab rounded-full border-2 border-white bg-[var(--ed-accent)] shadow after:absolute after:top-full after:left-1/2 after:h-2.5 after:w-px after:-translate-x-1/2 after:bg-[var(--ed-accent)]" />
                )}
                {selected && selectedId === el.id && !el.locked && !editing && (
                  HANDLES.map(({ name, handle, cursor }) => (
                    <span
                      key={name}
                      aria-hidden
                      data-handle={name}
                      title={handle.h && handle.v ? "Drag to resize (Shift keeps the proportions)" : "Drag to resize"}
                      onPointerDown={(e) => startDrag(e, el, "resize", handle)}
                      className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-white bg-[var(--ed-accent)] shadow"
                      style={{ left: `${(handle.h + 1) * 50}%`, top: `${(handle.v + 1) * 50}%`, cursor }}
                    />
                  ))
                )}
              </div>
            );
          })}

          {box && (
            <div aria-hidden data-select-box className="pointer-events-none absolute rounded-sm border border-[var(--ed-accent)] bg-[var(--ed-accent)]/10"
              style={{ left: `${Math.min(box.x0, box.x1)}%`, top: `${Math.min(box.y0, box.y1)}%`, width: `${Math.abs(box.x1 - box.x0)}%`, height: `${Math.abs(box.y1 - box.y0)}%`, zIndex: 2001 }} />
          )}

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
        Click to select · drag to move (snaps to guides; hold Alt for free placement) · drag a corner or side handle to resize · double-click to edit text · press ? for all shortcuts
      </p>
      <p className="mt-2 hidden text-[11px] text-[var(--ed-muted)] [@media(pointer:coarse)]:block">
        Tap to select · drag to move · drag a handle to resize · double-tap to edit text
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
  // Sits above the rotate handle (which is 24px above the element); no room above: under the element.
  const below = el.y < 14;
  const style = {
    left: `${Math.min(Math.max(el.x, 0), 72)}%`,
    top: below ? `calc(${Math.min(el.y + el.height, 100)}% + 10px)` : `calc(${el.y}% - 66px)`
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
