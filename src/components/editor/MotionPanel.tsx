"use client";

import { Play, Sparkles, WandSparkles } from "lucide-react";
import type { Operation } from "@/features/editing/operations";
import { deckStyle, listLines, morphPairs, resolveTransition, revealSchedule } from "@/features/motion/engine";
import { buildEffects, motionStyles, transitionKinds, type ElementBuild, type MotionStyle, type PresentationDocument, type SlideElement, type SlideTransition } from "@/slide-engine/schema";

const styleInfo: Record<MotionStyle, { name: string; hint: string }> = {
  off: { name: "Off", hint: "Slides change instantly" },
  subtle: { name: "Subtle", hint: "Gentle fades" },
  smooth: { name: "Smooth", hint: "Elegant morphs and builds" },
  cinematic: { name: "Cinematic", hint: "Bold, camera-like moves" }
};
const kindNames: Record<SlideTransition["kind"], string> = { auto: "Auto", none: "None (instant)", fade: "Fade", slide: "Slide in", push: "Push", zoom: "Zoom", morph: "Smart Morph" };
const effectNames: Record<ElementBuild["effect"], string> = { fade: "Fade", rise: "Rise", scale: "Scale up", wipe: "Wipe" };
const speeds = [
  { label: "Style default", value: "" },
  { label: "Fast", value: "400" },
  { label: "Normal", value: "700" },
  { label: "Slow", value: "1200" }
];

const label = "mb-1 block text-[11px] font-bold tracking-wide text-[#6e6c80]";
const field = "w-full rounded-lg border border-[#e4e1ee] bg-white px-2 py-1.5 text-[12px] text-[#25233a] focus:border-[#8c72ff] focus:outline-none";

function describe(el: SlideElement) {
  if (el.type === "text") return `${el.role === "title" ? "Title" : el.role === "body" ? "Text" : el.role ? el.role[0].toUpperCase() + el.role.slice(1) : "Text"}: ${el.content.replace(/\n/g, " · ").slice(0, 36) || "empty"}`;
  if (el.type === "shape") return `${el.shape === "roundedRectangle" ? "Card" : el.shape[0].toUpperCase() + el.shape.slice(1)} shape`;
  return el.type;
}

/**
 * Motion tab (v2): the deck's motion style, how this slide arrives, and which
 * elements build in on later clicks. Every change is an undoable operation.
 */
export function MotionPanel({ doc, slideIndex, selectedId, onSelect, dispatch, onPreview }: {
  doc: PresentationDocument;
  slideIndex: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  dispatch: (op: Operation) => void;
  onPreview: () => void;
}) {
  const style = deckStyle(doc);
  const slide = doc.slides[slideIndex];
  const schedule = revealSchedule(slide, style);
  const resolved = resolveTransition(doc, slideIndex);
  const requested = slide.transition?.kind ?? "auto";
  const linkedWithPrev = slideIndex > 0 ? morphPairs(doc.slides[slideIndex - 1], slide).length : 0;
  const maxClick = Math.max(1, ...slide.elements.map((e) => e.build?.step ?? 0)) + 1;

  const setBuild = (el: SlideElement, build: ElementBuild | null) => dispatch({ type: "set_element_build", slideId: slide.id, elementId: el.id, build });

  return (
    <div className="space-y-5 p-4">
      <section aria-labelledby="motion-style">
        <h2 id="motion-style" className={label}>DECK MOTION</h2>
        <div role="radiogroup" aria-label="Motion style" className="grid grid-cols-2 gap-2">
          {motionStyles.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={style === s} onClick={() => dispatch({ type: "set_motion_style", style: s })}
              className={`rounded-lg border-2 bg-white px-2.5 py-2 text-left ${style === s ? "border-[#6a4ee6] bg-[#f6f3ff]" : "border-[#eae9f1] hover:border-[#d8ceff]"}`}>
              <b className="block text-[12px] text-[#25233a]">{styleInfo[s].name}</b>
              <span className="block text-[10.5px] leading-tight text-[#6e6c80]">{styleInfo[s].hint}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => dispatch({ type: "plan_motion", style: style === "off" ? "smooth" : style })}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d8ceff] bg-[#f6f3ff] px-3 py-2 text-[12px] font-semibold text-[#4b3aa8] hover:bg-[#efe9ff]">
          <WandSparkles size={14} /> Auto-plan motion for every slide
        </button>
        <p className="m-0 mt-1 text-[10.5px] text-[#8a88a0]">Links titles across slides for Smart Morph and builds the slides that benefit. Replaces earlier builds — undo with Ctrl+Z.</p>
      </section>

      {style === "off" ? (
        <p className="m-0 rounded-lg bg-[#f7f6fb] px-3 py-2 text-[12px] text-[#6e6c80]">Motion is off: slides change instantly and everything shows at once. Pick a style above to turn it on.</p>
      ) : (
        <>
          <section aria-labelledby="motion-transition" className="space-y-2">
            <h2 id="motion-transition" className={label}>SLIDE {slideIndex + 1} ARRIVES WITH</h2>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <select aria-label="Transition" className={field} value={requested}
                onChange={(e) => dispatch({ type: "set_slide_transition", slideId: slide.id, transition: { kind: e.target.value as SlideTransition["kind"], durationMs: slide.transition?.durationMs } })}>
                {transitionKinds.map((k) => <option key={k} value={k}>{k === "auto" ? `Auto (${kindNames[resolved.kind]})` : kindNames[k]}</option>)}
              </select>
              <select aria-label="Transition speed" className={field} value={slide.transition?.durationMs ? String(slide.transition.durationMs) : ""}
                onChange={(e) => dispatch({ type: "set_slide_transition", slideId: slide.id, transition: { kind: requested, durationMs: e.target.value ? Number(e.target.value) : undefined } })}>
                {speeds.map((s) => <option key={s.label} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            {slideIndex === 0 && <p className="m-0 text-[10.5px] text-[#8a88a0]">The first slide appears when the presentation starts.</p>}
            {slideIndex > 0 && (
              <p className="m-0 flex items-start gap-1 text-[10.5px] text-[#6e6c80]">
                <Sparkles size={11} className="mt-[1px] shrink-0 text-[#6246dc]" />
                {linkedWithPrev > 0
                  ? `${linkedWithPrev} element${linkedWithPrev === 1 ? "" : "s"} glide${linkedWithPrev === 1 ? "s" : ""} from the previous slide with Smart Morph.`
                  : "Tip: duplicate a slide (Ctrl+D) and move things on the copy — Smart Morph glides them into place."}
              </p>
            )}
          </section>

          <section aria-labelledby="motion-builds" className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 id="motion-builds" className={label}>BUILDS ON THIS SLIDE</h2>
              <span className="text-[10.5px] text-[#8a88a0]">{schedule.total === 0 ? "All at once" : `${schedule.total} click${schedule.total === 1 ? "" : "s"}`}</span>
            </div>
            <ul className="m-0 list-none space-y-1.5 p-0">
              {slide.elements.map((el) => {
                const lines = listLines(el).length;
                return (
                  <li key={el.id} className={`rounded-lg border px-2 py-1.5 ${selectedId === el.id ? "border-[#8c72ff] bg-[#faf8ff]" : "border-[#eeecf5]"}`}>
                    <button type="button" onClick={() => onSelect(el.id)} className="block w-full truncate border-0 bg-transparent p-0 text-left text-[11.5px] font-semibold text-[#25233a]" title="Select on the slide">
                      {describe(el)}
                    </button>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <select aria-label={`When ${describe(el)} appears`} className={field} value={el.build ? String(el.build.step) : "0"}
                        onChange={(e) => {
                          const step = Number(e.target.value);
                          setBuild(el, step === 0 ? null : { step, effect: el.build?.effect ?? "fade", byItem: el.build?.byItem });
                        }}>
                        <option value="0">With the slide</option>
                        {Array.from({ length: Math.min(30, maxClick) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>On click {n}</option>)}
                      </select>
                      <select aria-label={`Effect for ${describe(el)}`} className={field} disabled={!el.build} value={el.build?.effect ?? "fade"}
                        onChange={(e) => el.build && setBuild(el, { ...el.build, effect: e.target.value as ElementBuild["effect"] })}>
                        {buildEffects.map((f) => <option key={f} value={f}>{effectNames[f]}</option>)}
                      </select>
                    </div>
                    {el.build && lines > 1 && (
                      <label className="mt-1 flex items-center gap-1.5 text-[11px] text-[#4a4860]">
                        <input type="checkbox" checked={Boolean(el.build.byItem)} onChange={(e) => setBuild(el, { ...el.build!, byItem: e.target.checked || undefined })} />
                        One line per click ({lines} lines)
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      <button type="button" onClick={onPreview} className="flex w-full items-center justify-center gap-1.5 rounded-lg border-0 bg-[#6246dc] px-3 py-2 text-[12px] font-semibold text-white hover:bg-[#5236c8]">
        <Play size={13} /> Preview this slide&apos;s motion
      </button>
      <p className="m-0 text-[10.5px] leading-snug text-[#8a88a0]">
        Motion plays when presenting. On older laptops it&apos;s automatically lighter, and with &ldquo;reduce motion&rdquo; turned on in the system it becomes calm fades. PowerPoint and PDF exports stay static.
      </p>
    </div>
  );
}
