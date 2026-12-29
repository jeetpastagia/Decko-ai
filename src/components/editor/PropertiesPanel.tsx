"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, AlignCenter, Box, AlignLeft, AlignRight, ChevronDown, ChevronUp, ImageIcon, Italic, Trash2, Underline, Bold, ChevronRight, RemoveFormatting, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalSpaceAround, AlignVerticalSpaceAround, Group, Ungroup, RotateCw } from "lucide-react";
import { shapeKinds, type ColorToken, type ImageElement, type ModelElement, type ShapeElement, type Slide, type SlideElement, type TextElement, type TextStyle } from "@/slide-engine/schema";
import { buildSlide, isPhotoLayout, layouts, slidePhoto, slideToContent, type LayoutId } from "@/slide-engine/layouts";
import { searchPhotos, toPhoto, trackPhoto } from "@/features/photos/client";
import { rankPhotos } from "@/lib/ai/photo-pick";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { sequentialIds } from "@/slide-engine/ids";
import { authorLink, photoSrc } from "@/slide-engine/photos";
import { PhotoPicker } from "./PhotoPicker";
import { BrandPanel } from "./BrandPanel";
import type { Brand } from "@/slide-engine/schema";
import { ChartProperties, DiagramProperties, TableProperties } from "./VisualProperties";
import { ModelPicker } from "./ModelPicker";
import { SourcesSection } from "./SourcesSection";
import { modelName } from "@/features/models/catalog";
import type { Theme } from "@/slide-engine/themes";
import { fontIds, fonts, type FontId } from "@/slide-engine/fonts";
import { bulletStyles, isListStyle, listStyleLabels, numberStyles, type ListStyle } from "@/slide-engine/lists";
import { contrastRatio } from "@/slide-engine/validation/contrast";
import { NumberField } from "@/components/ui/NumberField";
import { alignMoves, distributeMoves, type AlignEdge } from "@/features/editing/arrange";
import { ColorPicker } from "@/components/ui/ColorPicker";
import { rememberSection, sectionOpen } from "./panel-prefs";
import type { Operation } from "@/features/editing/operations";

type Props = {
  slide: Slide;
  slideIndex: number;
  allSlides: Slide[];
  deckTitle: string;
  theme: Theme;
  selected: SlideElement | null;
  /** Everything selected; 2+ shows align, distribute and group. */
  selection?: SlideElement[];
  onSelect: (id: string | null) => void;
  dispatch: (op: Operation) => void;
  /** The deck's brand (v3 Sprint 14). */
  brand?: Brand;
};

const field = "w-full rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]";

/**
 * A collapsible panel section (owner review page 4). Sprint 21 part 2 (D12): the fold is
 * remembered per section in this browser, and sections used less start folded.
 */
function Section({ id, title, hint, defaultOpen = true, children }: { id: string; title: string; hint?: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(() => sectionOpen(id, defaultOpen));
  return (
    <details open={open} data-section={id} onToggle={(e) => { const now = e.currentTarget.open; if (now !== open) { setOpen(now); rememberSection(id, now); } }} className="group/section border-b border-[var(--ed-line-soft)]">
      <summary title={hint ? `${hint} Click to ${open ? "fold" : "open"}.` : `Click to ${open ? "fold" : "open"}.`} className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 hover:bg-[var(--ed-subtle)] [&::-webkit-details-marker]:hidden">
        <h3 className="m-0 text-[11px] font-extrabold tracking-wide text-[var(--ed-ink)]">{title}</h3>
        <ChevronRight size={14} aria-hidden className="text-[var(--ed-faint)] transition-transform group-open/section:rotate-90" />
      </summary>
      <div className="px-4 pb-3">{children}</div>
    </details>
  );
}

/** Warn when text would be hard to read on the slide background (WCAG AA). */
function ContrastHint({ color, background, large }: { color: string; background: string; large: boolean }) {
  const ratio = contrastRatio(color, background);
  const needed = large ? 3 : 4.5;
  if (ratio >= needed) return null;
  return (
    <p role="status" className="m-0 flex items-start gap-1.5 rounded-md bg-[var(--ed-warn-bg)] px-2 py-1.5 text-[11px] text-[var(--ed-warn)]">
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
      <NumberField label="Rotation °" value={el.rotation ?? 0} min={-180} max={180} step={15} stepper disabled={el.locked} onChange={(rotation) => dispatch({ type: "set_rotation", slideId, elementId: el.id, rotation })} />
      <div className="flex items-end">
        <button type="button" disabled={el.locked || !el.rotation} onClick={() => dispatch({ type: "set_rotation", slideId, elementId: el.id, rotation: 0 })}
          className="flex h-[30px] w-full items-center justify-center gap-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[11px] disabled:opacity-40"><RotateCw size={12} /> Straighten</button>
      </div>
      <div className="col-span-2"><AlignButtons els={[el]} slideId={slideId} dispatch={dispatch} label="ALIGN ON SLIDE" /></div>
    </div>
  );
}

const alignIcons: [AlignEdge, string, typeof AlignStartVertical][] = [
  ["left", "Align left", AlignStartVertical], ["center", "Align centre", AlignCenterVertical], ["right", "Align right", AlignEndVertical],
  ["top", "Align top", AlignStartHorizontal], ["middle", "Align middle", AlignCenterHorizontal], ["bottom", "Align bottom", AlignEndHorizontal]
];

/** Six align buttons: to the slide for one element, to each other for several. */
function AlignButtons({ els, slideId, dispatch, label }: { els: SlideElement[]; slideId: string; dispatch: (op: Operation) => void; label: string }) {
  const movable = els.filter((e) => !e.locked);
  return (
    <div>
      <span className={labelCls}>{label}</span>
      <div className="flex gap-1" role="group" aria-label={label.toLowerCase()}>
        {alignIcons.map(([edge, name, Icon]) => (
          <button key={edge} type="button" aria-label={name} title={name} disabled={!movable.length}
            onClick={() => dispatch({ type: "move_elements", slideId, moves: alignMoves(els, edge).filter((m) => movable.some((e) => e.id === m.elementId)) })}
            className="grid h-7 flex-1 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)] disabled:opacity-40"><Icon size={14} /></button>
        ))}
      </div>
    </div>
  );
}

/** Several elements selected: align, distribute, group (owner review page 5). */
function MultiSelection({ els, slideId, dispatch, onSelect }: { els: SlideElement[]; slideId: string; dispatch: (op: Operation) => void; onSelect: (id: string | null) => void }) {
  const ids = els.map((e) => e.id);
  const grouped = els.length > 1 && Boolean(els[0].groupId) && els.every((e) => e.groupId === els[0].groupId);
  const anyGrouped = els.some((e) => e.groupId);
  const btn = "flex items-center justify-center gap-1.5 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[11px] font-semibold hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)] disabled:opacity-40";
  return (
    <div className="space-y-3">
      <p className="m-0 text-[12px] text-[var(--ed-ink2)]"><b>{els.length} elements</b> selected{grouped ? " (a group)" : ""}. Shift-click adds or removes one.</p>
      <AlignButtons els={els} slideId={slideId} dispatch={dispatch} label="ALIGN TO EACH OTHER" />
      <div>
        <span className={labelCls}>DISTRIBUTE (3 OR MORE)</span>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className={btn} disabled={els.length < 3} onClick={() => dispatch({ type: "move_elements", slideId, moves: distributeMoves(els, "horizontal") })}><AlignHorizontalSpaceAround size={13} /> Across</button>
          <button type="button" className={btn} disabled={els.length < 3} onClick={() => dispatch({ type: "move_elements", slideId, moves: distributeMoves(els, "vertical") })}><AlignVerticalSpaceAround size={13} /> Down</button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" className={btn} disabled={grouped} onClick={() => dispatch({ type: "group_elements", slideId, elementIds: ids })} title="Ctrl+G"><Group size={13} /> Group</button>
        <button type="button" className={btn} disabled={!anyGrouped} onClick={() => dispatch({ type: "ungroup_elements", slideId, elementIds: ids })} title="Ctrl+Shift+G"><Ungroup size={13} /> Ungroup</button>
      </div>
      <button type="button" onClick={() => { dispatch({ type: "delete_elements", slideId, elementIds: ids }); onSelect(null); }}
        className="flex w-full items-center justify-center gap-1 rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[11px] text-[var(--ed-bad)]"><Trash2 size={12} /> Delete {els.length} elements</button>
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
      className={`grid h-7 w-9 place-items-center rounded-md border ${pressed ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]" : "border-[var(--ed-line)] bg-[var(--ed-surface)]"}`}>{children}</button>
  );
}

/** Link a text box to a web page; it opens when clicked while presenting and in PowerPoint. */
function LinkField({ el, slideId, dispatch }: { el: TextElement; slideId: string; dispatch: (op: Operation) => void }) {
  const [value, setValue] = useState(el.href ?? "");
  const save = () => {
    const href = value.trim();
    if (href === (el.href ?? "")) return;
    dispatch({ type: "set_text_link", slideId, elementId: el.id, href: href || null });
  };
  const bad = value.trim() !== "" && !/^https?:\/\/\S+$/i.test(value.trim());
  return (
    <label className="block">
      <span className={labelCls}>LINK</span>
      <input className={field} type="url" inputMode="url" placeholder="https://… (opens when presenting)" value={value} maxLength={2000} aria-invalid={bad || undefined}
        onChange={(e) => setValue(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
      {bad && <span className="mt-1 block text-[10.5px] text-[var(--ed-bad)]">Links must start with http:// or https://</span>}
    </label>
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
    <>
    <Section key="text" id="text" title="Text" hint="What the box says, and an optional link.">
    <div className="space-y-3">
      <label className="block">
        <span className={labelCls}>TEXT</span>
        <textarea className={`${field} min-h-[80px] resize-y`} value={el.content} maxLength={5000}
          onChange={(e) => dispatch({ type: "update_text", slideId, elementId: el.id, content: e.target.value })} />
      </label>
      <LinkField key={el.id} el={el} slideId={slideId} dispatch={dispatch} />
    </div>
    </Section>
    <Section key="font" id="font" title="Font" hint="Typeface, size, weight, bold, italic and letter case.">
    <div className="space-y-3">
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
          <ToggleButton label="Bold" pressed={el.style.fontWeight >= 700} onClick={() => style({ fontWeight: el.style.fontWeight >= 700 ? 400 : 700 })}><Bold size={14} /></ToggleButton>
          <ToggleButton label="Italic" pressed={Boolean(el.style.italic)} onClick={() => style({ italic: !el.style.italic })}><Italic size={14} /></ToggleButton>
          <ToggleButton label="Underline" pressed={Boolean(el.style.underline)} onClick={() => style({ underline: !el.style.underline })}><Underline size={14} /></ToggleButton>
          <select aria-label="Letter case" title="Letter case" className={`${field} ml-1 w-auto flex-1`} value={el.style.textCase ?? "none"} onChange={(e) => style({ textCase: e.target.value as TextStyle["textCase"] })}>
            <option value="none">Aa As typed</option>
            <option value="uppercase">AA UPPERCASE</option>
            <option value="capitalize">Aa Title Case</option>
            <option value="lowercase">aa lowercase</option>
          </select>
          <ToggleButton label="Clear formatting" pressed={false} onClick={() => style({ italic: false, underline: false, textCase: "none", letterSpacing: 0, customColor: undefined, customFont: undefined })}><RemoveFormatting size={14} /></ToggleButton>
        </div>
      </div>
    </div>
    </Section>
    <Section key="paragraph" id="paragraph" title="Paragraph" hint="Alignment, spacing and lists.">
    <div className="space-y-3">
      <div>
        <span className={labelCls}>ALIGN</span>
        <div className="flex gap-1" role="group" aria-label="Text alignment">
          {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([value, Icon]) => (
            <ToggleButton key={value} label={`Align ${value}`} pressed={el.style.align === value} onClick={() => style({ align: value })}><Icon size={14} /></ToggleButton>
          ))}
          <select aria-label="Vertical alignment" title="Where the text sits in its box: top, middle or bottom" className={`${field} ml-1 w-auto flex-1`} value={el.style.verticalAlign} onChange={(e) => style({ verticalAlign: e.target.value as TextStyle["verticalAlign"] })}>
            <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={labelCls} title="Space between lines, as a multiple of the text size">LINE SPACING</span>
          <select className={field} value={String(el.style.lineHeight ?? 1.3)} onChange={(e) => style({ lineHeight: Number(e.target.value) })}>
            {!lineSpacings.includes(el.style.lineHeight ?? 1.3) && <option value={String(el.style.lineHeight)}>{el.style.lineHeight}</option>}
            {lineSpacings.map((v) => <option key={v} value={String(v)}>{v.toFixed(2).replace(/0$/, "")}</option>)}
          </select>
        </label>
        <label>
          <span className={labelCls} title="Space between letters">LETTER SPACING</span>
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
          <label className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--ed-ink2)]">
            <input type="checkbox" checked={Boolean(el.style.listAccent)} onChange={(e) => style({ listAccent: e.target.checked })} />
            Colour markers with the accent colour
          </label>
        )}
        {listOn && <p className="m-0 mt-1 text-[10px] text-[var(--ed-faint)]">Each line of text becomes one item.</p>}
      </div>
    </div>
    </Section>
    <Section key="text-colour" id="text-colour" title="Colour" hint="Text colour, with a warning if it is hard to read.">
    <div className="space-y-3">
      <ColorPicker label="COLOUR" theme={theme} value={{ token: el.style.colorToken, custom: el.style.customColor }}
        onChange={(v) => style({ colorToken: v.token ?? el.style.colorToken, customColor: v.custom })} />
      <ContrastHint color={el.style.customColor ?? theme.colors[el.style.colorToken]} background={theme.colors.background} large={el.style.fontSize >= 32} />
    </div>
    </Section>
    </>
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
          <input type="range" min={1} max={12} className="w-full accent-[var(--ed-accent)]" value={el.strokeWidth ?? 2} onChange={(e) => patch({ strokeWidth: Number(e.target.value) })} />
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
          <p className="m-0 text-[11px] text-[var(--ed-muted)]">
            Photo by <a href={authorLink(el.photo)} target="_blank" rel="noopener noreferrer" className="text-[var(--ed-accent)]">{el.photo.author}</a> on Unsplash
          </p>
        </>
      ) : (
        <p className="m-0 text-[12px] text-[var(--ed-muted)]">This frame has no photo yet.</p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => setPicking(true)} className="generate-button flex-1 justify-center"><ImageIcon size={14} /> {el.photo || el.upload ? "Change photo" : "Choose photo"}</button>
        {(el.photo || el.upload) && (
          <button type="button" onClick={() => dispatch({ type: "set_photo", slideId, elementId: el.id, photo: null })} className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 text-[11px] font-semibold">Remove</button>
        )}
      </div>
      <label className="block">
        <span className={labelCls}>DESCRIPTION (FOR SCREEN READERS)</span>
        <input className={field} maxLength={500} value={el.altText} onChange={(e) => dispatch({ type: "set_photo", slideId, elementId: el.id, photo: el.photo ?? null, ...(el.upload ? { upload: el.upload } : {}), altText: e.target.value })} />
      </label>
      {picking && (
        <PhotoPicker initialQuery={el.altText} onClose={() => setPicking(false)}
          onPick={(choice, altText) => dispatch({ type: "set_photo", slideId, elementId: el.id, photo: "photo" in choice ? choice.photo : null, ...("upload" in choice ? { upload: choice.upload } : {}), altText })} />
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
      <p className="m-0 flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ed-ink)]">
        <Box size={14} className="text-[var(--ed-accent)]" aria-hidden /> {modelName(el.source)}
        <span className="font-normal text-[var(--ed-faint)]">· {el.source.kind === "library" ? "built-in" : "your upload"}</span>
      </p>
      <button type="button" onClick={() => setPicking(true)} className="generate-button w-full justify-center"><Box size={14} /> Change model</button>
      <label className="flex items-center gap-2 text-[12px] text-[var(--ed-ink2)]">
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
                className={`h-7 w-7 rounded-full border-2 ${current === c.token ? "border-[var(--ed-accent)]" : "border-[var(--ed-line)]"}`}
                style={{ background: theme.colors[c.token] }} />
            ))}
          </div>
        </div>
      )}
      <label className="block">
        <span className={labelCls}>DESCRIPTION (FOR SCREEN READERS)</span>
        <input className={field} maxLength={500} value={el.altText} onChange={(e) => update({ altText: e.target.value })} />
      </label>
      <p className="m-0 text-[10.5px] text-[var(--ed-faint)]">While presenting, drag the model to turn it. PowerPoint and PDF get a still picture.</p>
      {picking && <ModelPicker theme={theme} onClose={() => setPicking(false)} onPick={(source, altText) => update({ source, altText })} />}
    </div>
  );
}

const swatchNames: [keyof Theme["colors"], string][] = [["background", "Background"], ["surface", "Surface"], ["text", "Text"], ["muted", "Muted text"], ["accent", "Accent"], ["accent2", "Second accent"]];

/** The deck's colours (theme, with brand colours if a brand is on). */
function ThemeSwatches({ theme }: { theme: Theme }) {
  return (
    <div>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {swatchNames.filter(([k]) => typeof theme.colors[k] === "string").map(([k, label]) => (
          <li key={k} title={`${label} ${theme.colors[k]}`} className="h-7 w-7 rounded-full ring-1 ring-[var(--ed-line)]" style={{ background: theme.colors[k] }}>
            <span className="sr-only">{label} {theme.colors[k]}</span>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-1.5 text-[10px] text-[var(--ed-faint)]">{theme.name}. Change the theme in the top bar.</p>
    </div>
  );
}

/** Layout thumbnails built from this slide's own content, so you see the result before choosing. */
function LayoutPicker({ slide, theme, dispatch }: { slide: Slide; theme: Theme; dispatch: (op: Operation) => void }) {
  const previews = useMemo(() => {
    const content = slideToContent(slide);
    const photo = slidePhoto(slide);
    // No photo yet: the preview shows a soft colour block where the photo will go
    // (one is found when the layout is chosen), not a dashed "empty frame".
    const tint = (el: SlideElement): SlideElement =>
      el.type === "image" && !el.photo && !el.upload
        ? { id: el.id, type: "shape", shape: "rectangle", x: el.x, y: el.y, width: el.width, height: el.height, fillToken: "accent", opacity: 0.35 }
        : el;
    return Object.values(layouts).map((l) => {
      const built = buildSlide(l.id, content, sequentialIds(`p-${l.id}-`), undefined, photo ? { photo } : undefined);
      return { id: l.id, name: l.name, slide: { ...built, elements: built.elements.map(tint) } };
    });
  }, [slide]);
  const [finding, setFinding] = useState<string | null>(null);
  // A photo layout chosen for a slide without a photo gets one found from its words,
  // so a cover never shows an empty frame under its wash. No photo found = empty frame to fill.
  const choose = async (layoutId: LayoutId) => {
    const hasPicture = slide.elements.some((e) => e.type === "image" && (e.photo || e.upload));
    if (!isPhotoLayout(layoutId) || hasPicture) return dispatch({ type: "change_layout", slideId: slide.id, layoutId });
    const content = slideToContent(slide);
    setFinding(layoutId);
    let photo;
    try {
      // Best match for this slide, not just the first result (v4 Sprint 20A): no photos of signs or text, the frame's shape.
      const [first] = rankPhotos((await searchPhotos(content.imageQuery || content.title || "", 1)).photos, { slide: content, layoutId });
      if (first) { photo = toPhoto(first); trackPhoto(first.id); }
    } catch {
      // Photos unavailable: switch anyway; the frame can be filled from the photo panel.
    }
    setFinding(null);
    dispatch({ type: "change_layout", slideId: slide.id, layoutId, ...(photo ? { photo } : {}) });
  };
  return (
    <div>
      {finding && <p role="status" className="m-0 mb-2 text-[11px] text-[var(--ed-muted)]">Finding a photo for this slide…</p>}
      <div role="radiogroup" aria-label="Layout" className="grid grid-cols-2 gap-2">
        {previews.map((p) => {
          const on = slide.layoutId === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} aria-label={p.name} title={p.name} disabled={Boolean(finding)} onClick={() => { if (!on) void choose(p.id as LayoutId); }}
              className={`block rounded-lg border-2 bg-transparent p-0.5 text-left ${on ? "border-[var(--ed-accent)]" : "border-[var(--ed-line)] hover:border-[var(--ed-accent-line)]"}`}>
              <span aria-hidden className="pointer-events-none block overflow-hidden rounded-md"><SlideRenderer slide={p.slide} theme={theme} /></span>
              <span className={`mt-0.5 block truncate px-0.5 text-[10px] font-semibold ${on ? "text-[var(--ed-accent)]" : "text-[var(--ed-muted)]"}`}>{p.name}</span>
            </button>
          );
        })}
      </div>
      <p className="m-0 mt-2 text-[10px] text-[var(--ed-faint)]">Switching layout keeps your text, notes, charts and 3D models, but resets positions and styling on this slide. Undo with Ctrl+Z.</p>
    </div>
  );
}

/** Right panel: element properties, slide layout, and AI rewrite. */
export function PropertiesPanel(props: Props) {
  const { slide, theme, selected, dispatch, onSelect, selection = [] } = props;
  return (
    <aside aria-label="Properties" className="h-full overflow-y-auto">
      {selection.length > 1 ? (
        <Section key="selection" id="selection" title="Selection" hint="Align, distribute, group or delete the selected elements.">
          <MultiSelection els={selection} slideId={slide.id} dispatch={dispatch} onSelect={onSelect} />
        </Section>
      ) : selected ? (
        <>
          {selected.type === "text" && <TextProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
          {selected.type !== "text" && <Section key={selected.type} id={selected.type} title={selected.type === "shape" ? "Shape" : selected.type === "image" ? "Photo" : selected.type === "model" ? "3D model" : selected.type === "chart" ? "Chart" : selected.type === "table" ? "Table" : "Diagram"}>
            {selected.type === "shape" && <ShapeProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type === "image" && <ImageProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
            {selected.type === "model" && <ModelProperties el={selected} slideId={slide.id} theme={theme} dispatch={dispatch} />}
            {selected.type === "chart" && <ChartProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
            {selected.type === "table" && <TableProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
            {selected.type === "diagram" && <DiagramProperties el={selected} slideId={slide.id} dispatch={dispatch} />}
          </Section>}
          <Section key="geometry" id="geometry" title="Position & size" hint="Exact place, size and rotation, in % of the slide.">
            <GeometryFields el={selected} slideId={slide.id} dispatch={dispatch} />
          </Section>
          <Section key="arrange" id="arrange" title="Arrange" hint="Layer order and delete." defaultOpen={false}>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" title="Move in front of the element above it" onClick={() => dispatch({ type: "reorder_element", slideId: slide.id, elementId: selected.id, direction: "forward" })} className="flex items-center gap-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 text-[11px]"><ChevronUp size={12} /> Bring forward</button>
              <button type="button" title="Move behind the element under it" onClick={() => dispatch({ type: "reorder_element", slideId: slide.id, elementId: selected.id, direction: "backward" })} className="flex items-center gap-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 text-[11px]"><ChevronDown size={12} /> Send backward</button>
              <button type="button" title="Delete (Del)" onClick={() => { dispatch({ type: "delete_element", slideId: slide.id, elementId: selected.id }); onSelect(null); }} className="flex items-center gap-1 rounded-md border border-[var(--ed-bad-line)] bg-[var(--ed-surface)] px-2 py-1 text-[11px] text-[var(--ed-bad)]"><Trash2 size={12} /> Delete</button>
            </div>
          </Section>
        </>
      ) : (
        <>
          <Section key="layout" id="layout" title="Slide layout" hint="Switch this slide's layout; your text, notes and charts are kept.">
            <LayoutPicker slide={slide} theme={theme} dispatch={dispatch} />
          </Section>
          <Section key="sources" id="sources" title={`Sources${slide.sources.length ? ` (${slide.sources.length})` : ""}`} hint="Where this slide's facts come from.">
            <SourcesSection key={slide.id} slide={slide} dispatch={dispatch} />
          </Section>
          <Section key="brand" id="brand" title="Brand" hint="Your logo, colours and fonts on every slide." defaultOpen={Boolean(props.brand)}>
            <BrandPanel brand={props.brand} dispatch={dispatch} />
          </Section>
          <Section key="theme-colours" id="theme-colours" title="Theme colours" hint="The colours of this deck's theme." defaultOpen={false}>
            <ThemeSwatches theme={theme} />
          </Section>
          <p className="m-0 px-4 py-3 text-[11px] text-[var(--ed-muted)]">Select something on the slide to edit it, or use Insert to add text, photos, 3D models, charts and more.</p>
        </>
      )}
    </aside>
  );
}
