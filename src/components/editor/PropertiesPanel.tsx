"use client";

import { useRef, useState } from "react";
import { AlertTriangle, AlignCenter, Box, AlignLeft, AlignRight, ChevronDown, ChevronUp, ImageIcon, Italic, Loader2, ShieldCheck, Sparkles, Trash2, Underline } from "lucide-react";
import { shapeKinds, type ColorToken, type ImageElement, type ModelElement, type ShapeElement, type Slide, type SlideElement, type TextElement, type TextStyle } from "@/slide-engine/schema";
import { layouts, layoutIds, slidePhoto, slideToContent, type LayoutId } from "@/slide-engine/layouts";
import { authorLink, photoSrc } from "@/slide-engine/photos";
import { PhotoPicker } from "./PhotoPicker";
import { ChartProperties, DiagramProperties, TableProperties } from "./VisualProperties";
import { ModelPicker } from "./ModelPicker";
import { modelName } from "@/features/models/catalog";
import type { Theme } from "@/slide-engine/themes";
import { fontIds, fonts, type FontId } from "@/slide-engine/fonts";
import { bulletStyles, isListStyle, listStyleLabels, numberStyles, type ListStyle } from "@/slide-engine/lists";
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

const weightLabels: Record<TextStyle["fontWeight"], string> = { 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black" };
const lineSpacings = [1, 1.15, 1.3, 1.5, 1.75, 2];
const letterSpacings: [number, string][] = [[-0.02, "Tight"], [0, "Normal"], [0.05, "Wide"], [0.12, "Extra wide"]];
const fontCategories = ["Sans serif", "Serif", "Monospace", "Handwriting"] as const;

function ToggleButton({ label, pressed, onClick, children }: { label: string; pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}
      className={`grid h-7 w-9 place-items-center rounded-md border ${pressed ? "border-[#6246dc] bg-[#f4f1ff] text-[#6246dc]" : "border-[#e4e1ee] bg-white"}`}>{children}</button>
  );
}

function TextProperties({ el, slideId, theme, dispatch }: { el: TextElement; slideId: string; theme: Theme; dispatch: (op: Operation) => void }) {
  const style = (patch: Partial<TextStyle>) => dispatch({ type: "update_text_style", slideId, elementId: el.id, style: patch });
  const fontValue = el.style.customFont ? `font:${el.style.customFont}` : el.style.fontFamilyToken;
  const onFont = (value: string) => {
    if (value.startsWith("font:")) style({ customFont: value.slice(5) as FontId });
    else style({ fontFamilyToken: value as TextStyle["fontFamilyToken"], customFont: undefined });
  };
  const listOn = isListStyle(el.style.listStyle);
  const letterValue = String(letterSpacings.reduce((best, [v]) => Math.abs(v - (el.style.letterSpacing ?? 0)) < Math.abs(best - (el.style.letterSpacing ?? 0)) ? v : best, 0));
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>TEXT</span>
        <textarea className={`${field} min-h-[80px] resize-y`} value={el.content} maxLength={5000}
          onChange={(e) => dispatch({ type: "update_text", slideId, elementId: el.id, content: e.target.value })} />
      </label>
      <label className="block">
        <span className={labelCls}>FONT</span>
        <select className={field} value={fontValue} onChange={(e) => onFont(e.target.value)}
          style={{ fontFamily: el.style.customFont ? fonts[el.style.customFont].css : undefined }}>
          <optgroup label="Theme fonts">
            <option value="heading">Heading — {theme.fonts.heading.pptx}</option>
            <option value="body">Body — {theme.fonts.body.pptx}</option>
          </optgroup>
          {fontCategories.map((cat) => (
            <optgroup key={cat} label={cat}>
              {fontIds.filter((id) => fonts[id].category === cat).map((id) => <option key={id} value={`font:${id}`}>{fonts[id].label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="SIZE" value={el.style.fontSize} min={8} max={200} step={2} stepper onChange={(fontSize) => style({ fontSize })} />
        <label>
          <span className={labelCls}>WEIGHT</span>
          <select className={field} value={el.style.fontWeight} onChange={(e) => style({ fontWeight: Number(e.target.value) as TextStyle["fontWeight"] })}>
            {([300, 400, 500, 600, 700, 800, 900] as const).map((w) => <option key={w} value={w}>{weightLabels[w]}</option>)}
          </select>
        </label>
      </div>
      <div>
        <span className={labelCls}>STYLE</span>
        <div className="flex gap-1" role="group" aria-label="Text style">
          <ToggleButton label="Italic" pressed={Boolean(el.style.italic)} onClick={() => style({ italic: !el.style.italic })}><Italic size={14} /></ToggleButton>
          <ToggleButton label="Underline" pressed={Boolean(el.style.underline)} onClick={() => style({ underline: !el.style.underline })}><Underline size={14} /></ToggleButton>
          <select aria-label="Letter case" className={`${field} ml-1 w-auto flex-1`} value={el.style.textCase ?? "none"} onChange={(e) => style({ textCase: e.target.value as TextStyle["textCase"] })}>
            <option value="none">Aa As typed</option>
            <option value="uppercase">AA UPPERCASE</option>
            <option value="capitalize">Aa Title Case</option>
            <option value="lowercase">aa lowercase</option>
          </select>
        </div>
      </div>
      <div>
        <span className={labelCls}>ALIGN</span>
        <div className="flex gap-1" role="group" aria-label="Text alignment">
          {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([value, Icon]) => (
            <ToggleButton key={value} label={`Align ${value}`} pressed={el.style.align === value} onClick={() => style({ align: value })}><Icon size={14} /></ToggleButton>
          ))}
          <select aria-label="Vertical alignment" className={`${field} ml-1 w-auto flex-1`} value={el.style.verticalAlign} onChange={(e) => style({ verticalAlign: e.target.value as TextStyle["verticalAlign"] })}>
            <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={labelCls}>LINE SPACING</span>
          <select className={field} value={String(el.style.lineHeight ?? 1.3)} onChange={(e) => style({ lineHeight: Number(e.target.value) })}>
            {!lineSpacings.includes(el.style.lineHeight ?? 1.3) && <option value={String(el.style.lineHeight)}>{el.style.lineHeight}</option>}
            {lineSpacings.map((v) => <option key={v} value={String(v)}>{v.toFixed(2).replace(/0$/, "")}</option>)}
          </select>
        </label>
        <label>
          <span className={labelCls}>LETTER SPACING</span>
          <select className={field} value={letterValue} onChange={(e) => style({ letterSpacing: Number(e.target.value) })}>
            {letterSpacings.map(([v, label]) => <option key={v} value={String(v)}>{label}</option>)}
          </select>
        </label>
      </div>
      <div>
        <label className="block">
          <span className={labelCls}>LIST</span>
          <select className={field} value={el.style.listStyle ?? "none"} onChange={(e) => style({ listStyle: e.target.value as ListStyle })}>
            <option value="none">None</option>
            <optgroup label="Bullets">
              {bulletStyles.map((s) => <option key={s} value={s}>{listStyleLabels[s]}</option>)}
            </optgroup>
            <optgroup label="Numbered">
              {numberStyles.map((s) => <option key={s} value={s}>{listStyleLabels[s]}</option>)}
            </optgroup>
          </select>
        </label>
        {listOn && (
          <label className="mt-1.5 flex items-center gap-2 text-[11px] text-[#4a4860]">
            <input type="checkbox" checked={Boolean(el.style.listAccent)} onChange={(e) => style({ listAccent: e.target.checked })} />
            Colour markers with the accent colour
          </label>
        )}
        {listOn && <p className="m-0 mt-1 text-[10px] text-[#8a889c]">Each line of text becomes one item.</p>}
      </div>
      <ColorPicker label="COLOUR" theme={theme} value={{ token: el.style.colorToken, custom: el.style.customColor }}
        onChange={(v) => style({ colorToken: v.token ?? el.style.colorToken, customColor: v.custom })} />
      <ContrastHint color={el.style.customColor ?? theme.colors[el.style.colorToken]} background={theme.colors.background} large={el.style.fontSize >= 32} />
    </div>
  );
}

const shapeLabels: Record<ShapeElement["shape"], string> = {
  rectangle: "Rectangle", roundedRectangle: "Rounded rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow",
  triangle: "Triangle", diamond: "Diamond", pentagon: "Pentagon", hexagon: "Hexagon", star: "Star"
};

function ShapeProperties({ el, slideId, theme, dispatch }: { el: ShapeElement; slideId: string; theme: Theme; dispatch: (op: Operation) => void }) {
  const patch = (p: Partial<Pick<ShapeElement, "shape" | "fillToken" | "strokeToken" | "strokeWidth" | "customFill" | "customStroke">>) =>
    dispatch({ type: "update_shape", slideId, elementId: el.id, patch: p });
  const isLine = el.shape === "line" || el.shape === "arrow";
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>SHAPE</span>
        <select className={field} value={el.shape} onChange={(e) => patch({ shape: e.target.value as ShapeElement["shape"] })}>
          {shapeKinds.map((k) => <option key={k} value={k}>{shapeLabels[k]}</option>)}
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

function ImageProperties({ el, slideId, dispatch }: { el: ImageElement; slideId: string; dispatch: (op: Operation) => void }) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="space-y-2">
      {el.photo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- Unsplash CDN */}
          <img src={photoSrc(el.photo, 400)} alt="" className="block aspect-[4/3] w-full rounded-md object-cover" style={{ background: el.photo.color ?? "#eee" }} />
          <p className="m-0 text-[11px] text-[#6e6c80]">
            Photo by <a href={authorLink(el.photo)} target="_blank" rel="noopener noreferrer" className="text-[#6246dc]">{el.photo.author}</a> on Unsplash
          </p>
        </>
      ) : (
        <p className="m-0 text-[12px] text-[#6e6c80]">This frame has no photo yet.</p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => setPicking(true)} className="generate-button flex-1 justify-center"><ImageIcon size={14} /> {el.photo ? "Change photo" : "Choose photo"}</button>
        {el.photo && (
          <button type="button" onClick={() => dispatch({ type: "set_photo", slideId, elementId: el.id, photo: null })} className="rounded-md border border-[#e4e1ee] bg-white px-2.5 text-[11px] font-semibold">Remove</button>
        )}
      </div>
      <label className="block">
        <span className={labelCls}>DESCRIPTION (FOR SCREEN READERS)</span>
        <input className={field} maxLength={500} value={el.altText} onChange={(e) => dispatch({ type: "set_photo", slideId, elementId: el.id, photo: el.photo ?? null, altText: e.target.value })} />
      </label>
      {picking && (
        <PhotoPicker initialQuery={el.altText} onClose={() => setPicking(false)}
          onPick={(photo, altText) => dispatch({ type: "set_photo", slideId, elementId: el.id, photo, altText })} />
      )}
    </div>
  );
}

const modelColors: { token: ColorToken; label: string }[] = [
  { token: "accent", label: "Accent" },
  { token: "accent2", label: "Second accent" },
  { token: "text", label: "Text colour" },
  { token: "muted", label: "Muted" }
];

function ModelProperties({ el, slideId, theme, dispatch }: { el: ModelElement; slideId: string; theme: Theme; dispatch: (op: Operation) => void }) {
  const [picking, setPicking] = useState(false);
  const update = (patch: Extract<Operation, { type: "update_model" }>["patch"]) => dispatch({ type: "update_model", slideId, elementId: el.id, patch });
  const current = el.colorToken ?? "accent";
  return (
    <div className="space-y-2.5">
      <p className="m-0 flex items-center gap-1.5 text-[12.5px] font-semibold text-[#25233a]">
        <Box size={14} className="text-[#6246dc]" aria-hidden /> {modelName(el.source)}
        <span className="font-normal text-[#8a88a0]">· {el.source.kind === "library" ? "built-in" : "your upload"}</span>
      </p>
      <button type="button" onClick={() => setPicking(true)} className="generate-button w-full justify-center"><Box size={14} /> Change model</button>
      <label className="flex items-center gap-2 text-[12px] text-[#3b3950]">
        <input type="checkbox" checked={el.autoSpin !== false} onChange={(e) => update({ autoSpin: e.target.checked })} />
        Turn slowly on its own
      </label>
      {el.source.kind === "library" && (
        <div>
          <span className={labelCls}>COLOUR</span>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Model colour">
            {modelColors.map((c) => (
              <button key={c.token} type="button" role="radio" aria-checked={current === c.token} aria-label={c.label} title={c.label}
                onClick={() => update({ colorToken: c.token })}
                className={`h-7 w-7 rounded-full border-2 ${current === c.token ? "border-[#6246dc]" : "border-[#e4e1ee]"}`}
                style={{ background: theme.colors[c.token] }} />
            ))}
          </div>
        </div>
      )}
      <label className="block">
        <span className={labelCls}>DESCRIPTION (FOR SCREEN READERS)</span>
        <input className={field} maxLength={500} value={el.altText} onChange={(e) => update({ altText: e.target.value })} />
      </label>
      <p className="m-0 text-[10.5px] text-[#8a88a0]">While presenting, drag the model to turn it. PowerPoint and PDF get a still picture.</p>
      {picking && <ModelPicker theme={theme} onClose={() => setPicking(false)} onPick={(source, altText) => update({ source, altText })} />}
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
          keepPhoto: Boolean(slidePhoto(slide)),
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
          <Section title={selected.type === "text" ? "Text" : selected.type === "shape" ? "Shape" : selected.type === "image" ? "Photo" : selected.type === "model" ? "3D model" : selected.type === "chart" ? "Chart" : selected.type === "table" ? "Table" : "Diagram"}>
            {selected.type === "text" && <TextProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type === "shape" && <ShapeProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type === "image" && <ImageProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
            {selected.type === "model" && <ModelProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type === "chart" && <ChartProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
            {selected.type === "table" && <TableProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
            {selected.type === "diagram" && <DiagramProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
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
