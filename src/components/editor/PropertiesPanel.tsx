"use client";

import { useRef, useState } from "react";
import { AlertTriangle, AlignCenter, AlignLeft, AlignRight, ChevronDown, ChevronUp, Loader2, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { type ShapeElement, type Slide, type SlideElement, type TextElement, type TextStyle } from "@/slide-engine/schema";
import { layouts, layoutIds, slideToContent, type LayoutId } from "@/slide-engine/layouts";
import type { Theme } from "@/slide-engine/themes";
import { contrastRatio } from "@/slide-engine/validation/contrast";
import { NumberField } from "@/components/ui/NumberField";
import { ColorPicker } from "@/components/ui/ColorPicker";
import type { Operation } from "@/features/editing/operations";
import { GenerationClientError, requestSlideRegeneration } from "@/features/generation/client";
import { loadGenerationContext } from "@/features/presentations/local-store";

type Props = {
  slide: Slide;
  slideIndex: number;
  allSlides: Slide[];
  deckTitle: string;
  theme: Theme;
  selected: SlideElement | null;
  onSelect: (id: string | null) => void;
  dispatch: (op: Operation) => void;
};

const field = "w-full rounded-md border border-[#e4e1ee] bg-white px-2 py-1.5 text-[12px] text-[#25233a] focus:border-[#8c72ff] focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-bold tracking-wide text-[#6e6c80]";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-[#f0eef6] px-4 py-3">
      <h3 className="m-0 mb-2 text-[11px] font-extrabold tracking-wide text-[#25233a]">{title}</h3>
      {children}
    </section>
  );
}

/** Warn when text would be hard to read on the slide background (WCAG AA). */
function ContrastHint({ color, background, large }: { color: string; background: string; large: boolean }) {
  const ratio = contrastRatio(color, background);
  const needed = large ? 3 : 4.5;
  if (ratio >= needed) return null;
  return (
    <p role="status" className="m-0 flex items-start gap-1.5 rounded-md bg-[#fff8e6] px-2 py-1.5 text-[11px] text-[#7a5200]">
      <AlertTriangle size={13} className="mt-px shrink-0" /> Low contrast ({ratio.toFixed(1)}:1) on this theme&apos;s background — may be hard to read. Aim for {needed}:1 or more.
    </p>
  );
}

function GeometryFields({ el, slideId, dispatch }: { el: SlideElement; slideId: string; dispatch: (op: Operation) => void }) {
  const move = (x: number, y: number) => dispatch({ type: "move_element", slideId, elementId: el.id, x, y });
  const size = (width: number, height: number) => dispatch({ type: "resize_element", slideId, elementId: el.id, width, height });
  return (
    <div className="grid grid-cols-2 gap-2">
      <NumberField label="X %" value={el.x} min={0} max={100} step={0.5} disabled={el.locked} onChange={(x) => move(x, el.y)} />
      <NumberField label="Y %" value={el.y} min={0} max={100} step={0.5} disabled={el.locked} onChange={(y) => move(el.x, y)} />
      <NumberField label="Width %" value={el.width} min={1} max={100} step={0.5} disabled={el.locked} onChange={(w) => size(w, el.height)} />
      <NumberField label="Height %" value={el.height} min={1} max={100} step={0.5} disabled={el.locked} onChange={(h) => size(el.width, h)} />
    </div>
  );
}

function TextProperties({ el, slideId, theme, dispatch }: { el: TextElement; slideId: string; theme: Theme; dispatch: (op: Operation) => void }) {
  const style = (patch: Partial<TextStyle>) => dispatch({ type: "update_text_style", slideId, elementId: el.id, style: patch });
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>TEXT</span>
        <textarea className={`${field} min-h-[80px] resize-y`} value={el.content} maxLength={5000}
          onChange={(e) => dispatch({ type: "update_text", slideId, elementId: el.id, content: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="SIZE" value={el.style.fontSize} min={8} max={200} step={2} stepper onChange={(fontSize) => style({ fontSize })} />
        <label>
          <span className={labelCls}>WEIGHT</span>
          <select className={field} value={el.style.fontWeight} onChange={(e) => style({ fontWeight: Number(e.target.value) as TextStyle["fontWeight"] })}>
            {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w === 400 ? "Regular" : w === 700 ? "Bold" : w === 800 ? "Extra bold" : w}</option>)}
          </select>
        </label>
        <label>
          <span className={labelCls}>FONT</span>
          <select className={field} value={el.style.fontFamilyToken} onChange={(e) => style({ fontFamilyToken: e.target.value as TextStyle["fontFamilyToken"] })}>
            <option value="heading" title={theme.fonts.heading.pptx}>Heading</option>
            <option value="body" title={theme.fonts.body.pptx}>Body</option>
          </select>
        </label>
        <label>
          <span className={labelCls}>LIST</span>
          <select className={field} value={el.style.listStyle ?? "none"} onChange={(e) => style({ listStyle: e.target.value as TextStyle["listStyle"] })}>
            <option value="none">None</option>
            <option value="bullet">Bullets</option>
            <option value="number">Numbered</option>
          </select>
        </label>
      </div>
      <div>
        <span className={labelCls}>ALIGN</span>
        <div className="flex gap-1" role="group" aria-label="Text alignment">
          {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([value, Icon]) => (
            <button key={value} type="button" aria-label={`Align ${value}`} aria-pressed={el.style.align === value} onClick={() => style({ align: value })}
              className={`grid h-7 w-9 place-items-center rounded-md border ${el.style.align === value ? "border-[#6246dc] bg-[#f4f1ff] text-[#6246dc]" : "border-[#e4e1ee] bg-white"}`}><Icon size={14} /></button>
          ))}
          <select aria-label="Vertical alignment" className={`${field} ml-1 w-auto`} value={el.style.verticalAlign} onChange={(e) => style({ verticalAlign: e.target.value as TextStyle["verticalAlign"] })}>
            <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
          </select>
        </div>
      </div>
      <ColorPicker label="COLOUR" theme={theme} value={{ token: el.style.colorToken, custom: el.style.customColor }}
        onChange={(v) => style({ colorToken: v.token ?? el.style.colorToken, customColor: v.custom })} />
      <ContrastHint color={el.style.customColor ?? theme.colors[el.style.colorToken]} background={theme.colors.background} large={el.style.fontSize >= 32} />
    </div>
  );
}

function ShapeProperties({ el, slideId, theme, dispatch }: { el: ShapeElement; slideId: string; theme: Theme; dispatch: (op: Operation) => void }) {
  const patch = (p: Partial<Pick<ShapeElement, "shape" | "fillToken" | "strokeToken" | "strokeWidth" | "customFill" | "customStroke">>) =>
    dispatch({ type: "update_shape", slideId, elementId: el.id, patch: p });
  const isLine = el.shape === "line" || el.shape === "arrow";
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>SHAPE</span>
        <select className={field} value={el.shape} onChange={(e) => patch({ shape: e.target.value as ShapeElement["shape"] })}>
          <option value="rectangle">Rectangle</option><option value="roundedRectangle">Rounded rectangle</option><option value="ellipse">Ellipse</option><option value="line">Line</option><option value="arrow">Arrow</option>
        </select>
      </label>
      {!isLine && (
        <ColorPicker label="FILL" theme={theme} allowNone value={{ token: el.fillToken, custom: el.customFill }}
          onChange={(v) => patch({ fillToken: v.token, customFill: v.custom })} />
      )}
      <ColorPicker label={isLine ? "COLOUR" : "BORDER"} theme={theme} allowNone={!isLine} value={{ token: el.strokeToken, custom: el.customStroke }}
        onChange={(v) => {
          const has = Boolean(v.token || v.custom);
          patch({ strokeToken: v.token ?? (isLine && v.custom ? el.strokeToken : undefined), customStroke: v.custom, strokeWidth: has ? el.strokeWidth ?? 2 : undefined });
        }} />
      {(el.strokeToken || el.customStroke) && (
        <label className="block">
          <span className={labelCls}>{isLine ? "THICKNESS" : "BORDER WIDTH"}</span>
          <input type="range" min={1} max={12} className="w-full accent-[#6a4ee6]" value={el.strokeWidth ?? 2} onChange={(e) => patch({ strokeWidth: Number(e.target.value) })} />
        </label>
      )}
    </div>
  );
}

function RegeneratePanel({ slide, slideIndex, allSlides, deckTitle, dispatch, onSelect }: Pick<Props, "slide" | "slideIndex" | "allSlides" | "deckTitle" | "dispatch" | "onSelect">) {
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function regenerate() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setMessage(null);
    try {
      const context = loadGenerationContext();
      const fresh = await requestSlideRegeneration(
        {
          context: { topic: context.topic ?? deckTitle, audience: context.audience, tone: context.tone, language: context.language },
          deckTitle,
          storyline: allSlides.map((s) => slideToContent(s).title),
          index: slideIndex,
          current: slideToContent(slide),
          instruction
        },
        controller.signal
      );
      dispatch({ type: "replace_slide", slideId: slide.id, slide: fresh });
      onSelect(null);
      setMessage({ kind: "ok", text: "Slide rewritten. Press Ctrl+Z to undo." });
    } catch (error) {
      if (error instanceof GenerationClientError && error.code === "CANCELLED") return;
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "Could not regenerate this slide." });
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="block">
        <span className={labelCls}>WHAT SHOULD CHANGE? (OPTIONAL)</span>
        <textarea className={`${field} min-h-[64px] resize-y`} maxLength={300} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="e.g. Make it shorter, add an example, compare two options" />
      </label>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={regenerate} className="generate-button flex-1 justify-center">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? "Rewriting…" : "Rewrite this slide"}
        </button>
        {busy && <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-md border border-[#e4e1ee] bg-white px-2.5 text-[11px] font-semibold">Cancel</button>}
      </div>
      {message && <p role={message.kind === "error" ? "alert" : "status"} className={`m-0 text-[11px] ${message.kind === "error" ? "text-[#a3123a]" : "text-[#2f7d4a]"}`}>{message.text}</p>}
      <p className="m-0 flex items-start gap-1 text-[10px] text-[#8a88a0]"><ShieldCheck size={12} className="mt-px shrink-0" /> This slide&apos;s text, the slide titles and your instruction are sent to Google Gemini. Other slides are not changed.</p>
    </div>
  );
}

/** Right panel: element properties, slide layout, and AI rewrite. */
export function PropertiesPanel(props: Props) {
  const { slide, theme, selected, dispatch, onSelect } = props;
  return (
    <aside aria-label="Properties" className="h-full overflow-y-auto">
      {selected ? (
        <>
          <Section title={selected.type === "text" ? "Text" : selected.type === "shape" ? "Shape" : selected.type}>
            {selected.type === "text" && <TextProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type === "shape" && <ShapeProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type !== "text" && selected.type !== "shape" && <p className="m-0 text-[12px] text-[#6e6c80]">Editing for this element type arrives in a later sprint.</p>}
          </Section>
          <Section title="Position & size">
            <GeometryFields el={selected} slideId={slide.id} dispatch={dispatch} />
          </Section>
          <Section title="Arrange">
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => dispatch({ type: "reorder_element", slideId: slide.id, elementId: selected.id, direction: "forward" })} className="flex items-center gap-1 rounded-md border border-[#e4e1ee] bg-white px-2 py-1 text-[11px]"><ChevronUp size={12} /> Bring forward</button>
              <button type="button" onClick={() => dispatch({ type: "reorder_element", slideId: slide.id, elementId: selected.id, direction: "backward" })} className="flex items-center gap-1 rounded-md border border-[#e4e1ee] bg-white px-2 py-1 text-[11px]"><ChevronDown size={12} /> Send backward</button>
              <button type="button" onClick={() => { dispatch({ type: "delete_element", slideId: slide.id, elementId: selected.id }); onSelect(null); }} className="flex items-center gap-1 rounded-md border border-[#f3c9d1] bg-white px-2 py-1 text-[11px] text-[#a3123a]"><Trash2 size={12} /> Delete</button>
            </div>
          </Section>
        </>
      ) : (
        <Section title="Slide layout">
          <label className="block">
            <span className={labelCls}>LAYOUT</span>
            <select className={field} value={(layoutIds as readonly string[]).includes(slide.layoutId) ? slide.layoutId : ""}
              onChange={(e) => dispatch({ type: "change_layout", slideId: slide.id, layoutId: e.target.value as LayoutId })}>
              {!(layoutIds as readonly string[]).includes(slide.layoutId) && <option value="">Custom</option>}
              {Object.values(layouts).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <p className="m-0 mt-1.5 text-[10px] text-[#8a88a0]">Switching layout keeps your text and notes but resets positions and styling on this slide. Undo with Ctrl+Z.</p>
          <p className="m-0 mt-3 text-[11px] text-[#6e6c80]">Select an element on the slide to edit it.</p>
        </Section>
      )}
      <Section title="AI: rewrite slide">
        <RegeneratePanel {...props} />
      </Section>
    </aside>
  );
}
