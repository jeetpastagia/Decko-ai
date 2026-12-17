"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { SlideRenderer, themeVariables } from "@/slide-engine/renderer/SlideRenderer";
import type { Slide, SlideElement, TextElement } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import type { Operation } from "@/features/editing/operations";

type Props = {
  slide: Slide;
  slideIndex: number;
  total: number;
  theme: Theme;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  dispatch: (op: Operation) => void;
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
export function EditorCanvas({ slide, slideIndex, total, theme, selectedId, onSelect, dispatch }: Props) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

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
    if (drag.kind === "move") dispatch({ type: "move_element", slideId: slide.id, elementId: drag.id, x: r(drag.orig.x + dx), y: r(drag.orig.y + dy) });
    else dispatch({ type: "resize_element", slideId: slide.id, elementId: drag.id, width: r(drag.orig.width + dx), height: r(drag.orig.height + dy) });
  }

  const endDrag = () => {
    dragRef.current = null;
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
      <div data-canvas ref={surfaceRef} className="relative overflow-hidden rounded-lg shadow-[0_8px_30px_#1b173c26]" onPointerDown={() => { onSelect(null); setEditingId(null); }}>
        <SlideRenderer slide={slide} theme={theme} label={`Slide ${slideIndex + 1} of ${total} (editing)`} />
        <div className="absolute inset-0" style={{ ...themeVariables(theme), containerType: "inline-size" }}>
          {slide.elements.map((el, i) => {
            const selected = el.id === selectedId;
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
                className={`absolute outline-none ${selected ? "ring-2 ring-[#7c5cff]" : "hover:ring-1 hover:ring-[#7c5cff]/60 focus-visible:ring-2 focus-visible:ring-[#7c5cff]"} ${el.locked ? "cursor-default" : "cursor-move"}`}
                style={{ left: `${el.x}%`, top: `${el.y}%`, width: `${el.width}%`, height: `${el.height}%`, zIndex: (el.zIndex ?? i) + 1, touchAction: "none" }}
              >
                {selected && !el.locked && !editing && (
                  <span
                    aria-hidden
                    onPointerDown={(e) => startDrag(e, el, "resize")}
                    className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border-2 border-white bg-[#7c5cff] shadow"
                  />
                )}
              </div>
            );
          })}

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
              className="absolute m-0 resize-none border-0 bg-transparent p-0 ring-2 ring-[#7c5cff] outline-none"
              style={{
                left: `${editing.x}%`,
                top: `${editing.y}%`,
                width: `${editing.width}%`,
                height: `${editing.height}%`,
                zIndex: 1000,
                fontFamily: `var(--deck-font-${editing.style.fontFamilyToken})`,
                fontSize: `${editing.style.fontSize * 0.1}cqw`,
                fontWeight: editing.style.fontWeight,
                lineHeight: editing.style.lineHeight ?? 1.3,
                textAlign: editing.style.align,
                color: editing.style.customColor ?? `var(--deck-${editing.style.colorToken})`
              }}
            />
          )}
        </div>
      </div>
      <p className="mt-2 text-[11px] text-[#6e6c80]">
        Click to select · drag to move · corner to resize · double-click or Enter to edit text · arrows nudge (Shift = bigger) · Delete removes
      </p>
    </div>
  );
}
