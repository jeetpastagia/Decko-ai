"use client";

import { useRef, useState } from "react";
import { Box, Loader2, MessageSquareText, Play, Sparkles, WandSparkles } from "lucide-react";
import type { Operation } from "@/features/editing/operations";
import { GenerationClientError, requestMotionPlan } from "@/features/generation/client";
import { motionPlanInput, resolveMotionPlan } from "@/features/motion/ai-plan";
import { syncBuildsToNotes } from "@/features/motion/notes-sync";
import { deckStyle, deckWorld, listLines, morphPairs, resolveTransition, revealSchedule } from "@/features/motion/engine";
import { ambientKinds, buildEffects, motionStyles, transitionKinds, worldKinds, worldSpeeds, type AmbientKind, type WorldKind, type WorldSpeed, type ElementBuild, type MotionStyle, type PresentationDocument, type SlideElement, type SlideTransition } from "@/slide-engine/schema";

const styleInfo: Record<MotionStyle, { name: string; hint: string }> = {
  off: { name: "Off", hint: "Slides change instantly" },
  subtle: { name: "Subtle", hint: "Gentle fades" },
  smooth: { name: "Smooth", hint: "Elegant morphs and builds" },
  cinematic: { name: "Cinematic", hint: "Bold, camera-like moves" }
};
const ambientInfo: Record<AmbientKind, { name: string; hint: string }> = {
  none: { name: "None", hint: "Still background" },
  aurora: { name: "Aurora", hint: "Slow colour waves" },
  glow: { name: "Glow", hint: "Soft breathing light" },
  drift: { name: "Drift", hint: "Floating particles" }
};
const worldInfo: Record<WorldKind, { name: string; hint: string }> = {
  off: { name: "Off", hint: "Flat slides" },
  path: { name: "Mosaic", hint: "Zoom out over a wall, dive into the next" },
  orbit: { name: "Carousel", hint: "Stand inside a ring and turn" },
  space: { name: "Warp", hint: "Hyperspace jumps, stars streak" }
};
const speedInfo: Record<WorldSpeed, string> = { slow: "Slow", normal: "Normal", fast: "Fast" };
const suggestions = ["Make it cinematic and dynamic", "Fly through it in 3D", "Calm and professional", "Reveal points in the order I speak"];
const kindNames: Record<SlideTransition["kind"], string> = { auto: "Auto", none: "None (instant)", fade: "Fade", slide: "Slide in", push: "Push", zoom: "Zoom", morph: "Smart Morph" };
const effectNames: Record<ElementBuild["effect"], string> = { fade: "Fade", rise: "Rise", scale: "Scale up", wipe: "Wipe" };
const speeds = [
  { label: "Style default", value: "" },
  { label: "Fast", value: "400" },
  { label: "Normal", value: "700" },
  { label: "Slow", value: "1200" }
];

const label = "mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]";
const field = "w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";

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
  const ambient = doc.motion?.ambient ?? "none";
  const world = deckWorld(doc);
  const worldSpeed = doc.motion?.worldSpeed ?? "normal";
  const followsNotes = syncBuildsToNotes(slide) === slide;

  // "Ask in words": the AI plans the whole deck's motion; applied as one undoable step.
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [aiNote, setAiNote] = useState<{ ok: boolean; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  async function planWithAI(instruction: string) {
    if (instruction.trim().length < 2 || asking) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setAsking(true);
    setAiNote(null);
    try {
      const { body, refs } = motionPlanInput(doc, instruction);
      const plan = await requestMotionPlan(body, controller.signal);
      dispatch({ type: "apply_motion_plan", plan: resolveMotionPlan(doc, refs, plan) });
      setAiNote({ ok: true, text: `${plan.summary} Undo with Ctrl+Z.` });
    } catch (e) {
      if (e instanceof GenerationClientError && e.code === "CANCELLED") return;
      setAiNote({ ok: false, text: e instanceof GenerationClientError ? e.message : "Couldn't plan the motion. Please try again." });
    } finally {
      if (abortRef.current === controller) setAsking(false);
    }
  }

  return (
    <div className="space-y-5 p-4">
      <section aria-labelledby="motion-ask" className="rounded-xl border border-[var(--ed-accent-line)] bg-gradient-to-b from-[var(--ed-subtle)] to-white p-3">
        <h2 id="motion-ask" className={`${label} flex items-center gap-1.5`}><MessageSquareText size={12} className="text-[var(--ed-accent)]" /> ASK AI FOR MOTION</h2>
        <form onSubmit={(e) => { e.preventDefault(); void planWithAI(ask); }}>
          <textarea aria-label="Describe the motion you want" value={ask} maxLength={300} rows={2} onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void planWithAI(ask); } }}
            placeholder="e.g. Make it cinematic, reveal each point as I talk about it" className={`${field} resize-none`} />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {suggestions.map((s) => (
              <button key={s} type="button" disabled={asking} onClick={() => { setAsk(s); void planWithAI(s); }}
                className="rounded-full border border-[var(--ed-accent-line)] bg-[var(--ed-surface)] px-2 py-0.5 text-[10.5px] text-[var(--ed-accent-ink)] hover:bg-[var(--ed-accent-soft)] disabled:opacity-50">{s}</button>
            ))}
          </div>
          <button type="submit" disabled={asking || ask.trim().length < 2}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border-0 bg-[var(--ed-accent)] px-3 py-2 text-[12px] font-semibold text-[var(--ed-on-accent)] disabled:opacity-50">
            {asking ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {asking ? "Planning motion…" : "Plan with AI"}
          </button>
        </form>
        {aiNote && <p role={aiNote.ok ? "status" : "alert"} className={`m-0 mt-2 rounded-lg px-2.5 py-1.5 text-[11px] ${aiNote.ok ? "bg-[var(--ed-good-bg)] text-[var(--ed-good)]" : "bg-[var(--ed-bad-bg)] text-[var(--ed-bad-ink)]"}`}>{aiNote.text}</p>}
        <p className="m-0 mt-1.5 text-[10px] text-[var(--ed-faint)]">Slide text and speaker notes are sent to Google Gemini. Uses 1 AI slide edit from your daily allowance.</p>
      </section>

      <section aria-labelledby="motion-style">
        <h2 id="motion-style" className={label}>DECK MOTION</h2>
        <div role="radiogroup" aria-label="Motion style" className="grid grid-cols-2 gap-2">
          {motionStyles.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={style === s} onClick={() => dispatch({ type: "set_motion_style", style: s })}
              className={`rounded-lg border-2 bg-[var(--ed-surface)] px-2.5 py-2 text-left ${style === s ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)] hover:border-[var(--ed-accent-line)]"}`}>
              <b className="block text-[12px] text-[var(--ed-ink)]">{styleInfo[s].name}</b>
              <span className="block text-[10.5px] leading-tight text-[var(--ed-muted)]">{styleInfo[s].hint}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => dispatch({ type: "plan_motion", style: style === "off" ? "smooth" : style })}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-3 py-2 text-[12px] font-semibold text-[var(--ed-accent-ink)] hover:bg-[var(--ed-accent-soft)]">
          <WandSparkles size={14} /> Auto-plan motion for every slide
        </button>
        <p className="m-0 mt-1 text-[10.5px] text-[var(--ed-faint)]">Links titles across slides for Smart Morph and builds the slides that benefit, in the order your speaker notes mention them. Replaces earlier builds — undo with Ctrl+Z.</p>
      </section>

      <section aria-labelledby="motion-world">
        <h2 id="motion-world" className={`${label} flex items-center gap-1.5`}><Box size={12} className="text-[var(--ed-accent)]" /> 3D WORLD</h2>
        <div role="radiogroup" aria-label="3D world" className="grid grid-cols-2 gap-2">
          {worldKinds.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={world === k} disabled={style === "off"} onClick={() => dispatch({ type: "set_world", world: k })}
              className={`rounded-lg border-2 bg-[var(--ed-surface)] px-2.5 py-1.5 text-left disabled:opacity-50 ${world === k ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)] hover:border-[var(--ed-accent-line)]"}`}>
              <b className="block text-[12px] text-[var(--ed-ink)]">{worldInfo[k].name}</b>
              <span className="block text-[10.5px] leading-tight text-[var(--ed-muted)]">{worldInfo[k].hint}</span>
            </button>
          ))}
        </div>
        {world !== "off" && style !== "off" && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[var(--ed-ink2)]">Camera speed</span>
            <div role="radiogroup" aria-label="Camera speed" className="flex flex-1 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-subtle)] p-0.5">
              {worldSpeeds.map((sp) => (
                <button key={sp} type="button" role="radio" aria-checked={worldSpeed === sp} onClick={() => dispatch({ type: "set_world_speed", speed: sp })}
                  className={`flex-1 rounded-md border-0 px-2 py-1 text-[11.5px] font-semibold ${worldSpeed === sp ? "bg-[var(--ed-surface)] text-[var(--ed-accent-ink)] shadow-sm" : "bg-transparent text-[var(--ed-muted)] hover:text-[var(--ed-accent-ink)]"}`}>
                  {speedInfo[sp]}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="m-0 mt-1 text-[10.5px] text-[var(--ed-faint)]">While presenting, your slides live in a 3D world and the camera travels from one to the next. Each world moves in its own way, with its own ending. Lighter on older laptops; calm fades with &ldquo;reduce motion&rdquo;.</p>
      </section>

      <section aria-labelledby="motion-ambient">
        <h2 id="motion-ambient" className={label}>LIVING BACKGROUND</h2>
        <div role="radiogroup" aria-label="Living background" className="grid grid-cols-2 gap-2">
          {ambientKinds.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={ambient === k} disabled={style === "off"} onClick={() => dispatch({ type: "set_ambient", ambient: k })}
              className={`rounded-lg border-2 bg-[var(--ed-surface)] px-2.5 py-1.5 text-left disabled:opacity-50 ${ambient === k ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)] hover:border-[var(--ed-accent-line)]"}`}>
              <b className="block text-[12px] text-[var(--ed-ink)]">{ambientInfo[k].name}</b>
              <span className="block text-[10.5px] leading-tight text-[var(--ed-muted)]">{ambientInfo[k].hint}</span>
            </button>
          ))}
        </div>
        <p className="m-0 mt-1 text-[10.5px] text-[var(--ed-faint)]">{world !== "off" ? "Not used in the 3D world, which has its own floating lights. " : ""}Moves gently behind your slides while presenting. Still when the viewer prefers reduced motion; not in exports.</p>
      </section>

      {style === "off" ? (
        <p className="m-0 rounded-lg bg-[var(--ed-subtle)] px-3 py-2 text-[12px] text-[var(--ed-muted)]">Motion is off: slides change instantly and everything shows at once. Pick a style above to turn it on.</p>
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
            {world !== "off" && <p className="m-0 text-[10.5px] text-[var(--ed-muted)]">3D world is on: the camera flies here instead. This transition is used when 3D is off or the viewer prefers reduced motion.</p>}
            {slideIndex === 0 && <p className="m-0 text-[10.5px] text-[var(--ed-faint)]">The first slide appears when the presentation starts.</p>}
            {slideIndex > 0 && (
              <p className="m-0 flex items-start gap-1 text-[10.5px] text-[var(--ed-muted)]">
                <Sparkles size={11} className="mt-[1px] shrink-0 text-[var(--ed-accent)]" />
                {linkedWithPrev > 0
                  ? `${linkedWithPrev} element${linkedWithPrev === 1 ? "" : "s"} glide${linkedWithPrev === 1 ? "s" : ""} from the previous slide with Smart Morph.`
                  : "Tip: duplicate a slide (Ctrl+D) and move things on the copy — Smart Morph glides them into place."}
              </p>
            )}
          </section>

          <section aria-labelledby="motion-builds" className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 id="motion-builds" className={label}>BUILDS ON THIS SLIDE</h2>
              <span className="text-[10.5px] text-[var(--ed-faint)]">{schedule.total === 0 ? "All at once" : `${schedule.total} click${schedule.total === 1 ? "" : "s"}`}</span>
            </div>
            {schedule.total >= 2 && slide.speakerNotes.trim() && (
              followsNotes ? (
                <p className="m-0 text-[10.5px] text-[var(--ed-good)]">✓ Builds follow the order of your speaker notes (or the notes don&apos;t decide it).</p>
              ) : (
                <button type="button" onClick={() => dispatch({ type: "sync_builds_to_notes", slideId: slide.id })}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--ed-accent-line)] bg-[var(--ed-surface)] px-3 py-1.5 text-[11.5px] font-semibold text-[var(--ed-accent-ink)] hover:bg-[var(--ed-accent-soft)]">
                  <MessageSquareText size={13} /> Reorder builds to match my speaker notes
                </button>
              )
            )}
            <ul className="m-0 list-none space-y-1.5 p-0">
              {slide.elements.map((el) => {
                const lines = listLines(el).length;
                return (
                  <li key={el.id} className={`rounded-lg border px-2 py-1.5 ${selectedId === el.id ? "border-[var(--ed-focus)] bg-[var(--ed-subtle)]" : "border-[var(--ed-line)]"}`}>
                    <button type="button" onClick={() => onSelect(el.id)} className="block w-full truncate border-0 bg-transparent p-0 text-left text-[11.5px] font-semibold text-[var(--ed-ink)]" title="Select on the slide">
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
                      <label className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--ed-ink2)]">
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

      <button type="button" onClick={onPreview} className="flex w-full items-center justify-center gap-1.5 rounded-lg border-0 bg-[var(--ed-accent)] px-3 py-2 text-[12px] font-semibold text-[var(--ed-on-accent)] hover:bg-[var(--ed-accent-hover)]">
        <Play size={13} /> Preview this slide&apos;s motion
      </button>
      <p className="m-0 text-[10.5px] leading-snug text-[var(--ed-faint)]">
        Motion plays when presenting. On older laptops it&apos;s automatically lighter, and with &ldquo;reduce motion&rdquo; turned on in the system it becomes calm fades. PowerPoint and PDF exports stay static.
      </p>
    </div>
  );
}
