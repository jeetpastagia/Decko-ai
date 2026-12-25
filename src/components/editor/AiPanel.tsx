"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, RotateCcw, ShieldCheck, Sparkles, X } from "lucide-react";
import { slidePhoto, slideToContent } from "@/slide-engine/layouts";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import type { PresentationDocument, Slide } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import type { Operation } from "@/features/editing/operations";
import { copilotInput, resolveCopilot, type CopilotChange, type CopilotPlan, type CopilotRefs, type CopilotScope } from "@/features/copilot/plan";
import { GenerationClientError, requestCopilot, requestSlideRegeneration } from "@/features/generation/client";
import { loadGenerationContext } from "@/features/presentations/local-store";

/**
 * AI tab (v3 Sprint 15, ADR-034): the AI Copilot. Opened by "AI assist" in the top
 * bar or "Refine with AI" on a selection. Say what should change for the whole
 * deck, this slide or the selected text; the changes come back as a preview
 * (before → after) and nothing changes until "Apply". Applying is one undo step.
 */
type Props = {
  doc: PresentationDocument;
  slideIndex: number;
  selectedId: string | null;
  theme: Theme;
  dispatch: (op: Operation) => void;
  onUndo: () => void;
  onSelect: (id: string | null) => void;
  initialInstruction: string;
  initialScope?: CopilotScope;
};

const field = "w-full rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]";
const chip = "rounded-full border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-0.5 text-[10px] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]";
const softButton = "rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]";

const languages = ["Hindi", "Gujarati", "Marathi", "Bengali", "Tamil", "Telugu", "English", "Spanish", "French", "German", "Arabic", "Japanese"];
const audiences = ["investors", "clients", "executives", "students", "a general audience"];
const scopeLabels: Record<CopilotScope, string> = { deck: "Whole deck", slide: "This slide", selection: "Selected text" };

function ideasFor(scope: CopilotScope, slideCount: number): string[] {
  if (scope === "selection") return ["Make it shorter", "More professional", "Simpler words", "Fix spelling and grammar"];
  if (scope === "slide") return ["More professional, half the text", "Add a real-world example", "Turn it into a diagram", "Compare two options in a table", "Write speaker notes", "Turn this slide into a 3D scene"];
  const fewer = Math.max(3, Math.round(slideCount * 0.7));
  return ["Suggest the next slides", "Add speaker notes to every slide", ...(slideCount > 4 ? [`Compress to ${fewer} slides`] : []), "Make it more persuasive"];
}

export function AiPanel(props: Props) {
  const slide = props.doc.slides[props.slideIndex];
  return (
    <div className="space-y-3 px-4 py-3">
      <Copilot {...props} />
      <details className="rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2">
        <summary className="cursor-pointer text-[12px] font-semibold text-[var(--ed-ink2)]">Rewrite slide {props.slideIndex + 1} from scratch</summary>
        <div className="mt-2"><RewriteSlide slide={slide} slideIndex={props.slideIndex} allSlides={props.doc.slides} deckTitle={props.doc.title} dispatch={props.dispatch} onSelect={props.onSelect} /></div>
      </details>
    </div>
  );
}

type Result = { plan: CopilotPlan; refs: CopilotRefs; chosen: Set<number> };

function Copilot({ doc, slideIndex, selectedId, theme, dispatch, onUndo, initialInstruction, initialScope }: Props) {
  const selectedText = useMemo(() => {
    const el = doc.slides[slideIndex]?.elements.find((e) => e.id === selectedId);
    return el?.type === "text" && el.content.trim() ? el : null;
  }, [doc.slides, slideIndex, selectedId]);
  const [scope, setScope] = useState<CopilotScope>(initialScope ?? "deck");
  const effectiveScope: CopilotScope = scope === "selection" && !selectedText ? "slide" : scope;
  const [instruction, setInstruction] = useState(initialInstruction);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // "Refine with AI" opens this panel with a suggestion: put the cursor in it.
  useEffect(() => { if (initialInstruction) inputRef.current?.focus(); }, [initialInstruction]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function ask() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    setResult(null);
    setApplied(null);
    try {
      const context = loadGenerationContext();
      const { body, refs } = copilotInput(doc, instruction, { scope: effectiveScope, slideIndex, selectedId, context });
      const plan = await requestCopilot(body, controller.signal);
      setResult({ plan, refs, chosen: new Set(plan.changes.map((_, i) => i)) });
    } catch (e) {
      if (e instanceof GenerationClientError && e.code === "CANCELLED") return;
      setError(e instanceof Error ? e.message : "Copilot couldn't answer. Please try again.");
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }

  function pick(text: string, nextScope?: CopilotScope) {
    setInstruction(text);
    if (nextScope) setScope(nextScope);
    inputRef.current?.focus();
  }

  return (
    <section aria-labelledby="copilot-heading" className="space-y-2">
      <div>
        <h3 id="copilot-heading" className="m-0 flex items-center gap-1.5 text-[13px] font-extrabold text-[var(--ed-ink)]"><Sparkles size={14} className="text-[var(--ed-accent)]" /> AI Copilot</h3>
        <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">Say what should change. You see every change first; nothing changes until you apply it.</p>
      </div>

      <div role="radiogroup" aria-label="Change" className="grid grid-cols-3 gap-0.5 rounded-lg bg-[var(--ed-hover)] p-0.5">
        {(["deck", "slide", "selection"] as const).map((s) => {
          const disabled = s === "selection" && !selectedText;
          return (
            <button key={s} type="button" role="radio" aria-checked={effectiveScope === s} disabled={disabled} onClick={() => setScope(s)}
              title={disabled ? "Select a text box on the slide first" : undefined}
              className={`rounded-md border-0 px-1 py-1 text-[11px] font-semibold disabled:opacity-40 ${effectiveScope === s ? "bg-[var(--ed-surface)] text-[var(--ed-accent)] shadow-sm" : "bg-transparent text-[var(--ed-muted)]"}`}>
              {s === "slide" ? `Slide ${slideIndex + 1}` : scopeLabels[s]}
            </button>
          );
        })}
      </div>

      <label className="block">
        <span className={labelCls}>What should change?</span>
        <textarea ref={inputRef} className={`${field} min-h-[76px] resize-y`} maxLength={500} value={instruction} onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && instruction.trim().length >= 2 && !busy) { e.preventDefault(); void ask(); } }}
          placeholder={effectiveScope === "deck" ? "e.g. Make slide 4 more professional and cut its text by half" : "e.g. Shorter, more formal, add an example"} />
      </label>

      <div className="flex flex-wrap gap-1" aria-label="Ideas">
        {ideasFor(effectiveScope, doc.slides.length).map((idea) => (
          <button key={idea} type="button" onClick={() => pick(idea)} className={chip}>{idea}</button>
        ))}
      </div>
      {effectiveScope === "deck" && (
        <div className="grid grid-cols-2 gap-1.5">
          <select aria-label="Translate the deck" className={field} value="" onChange={(e) => e.target.value && pick(`Translate the whole deck into ${e.target.value}`, "deck")}>
            <option value="">Translate into…</option>
            {languages.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select aria-label="Adapt for an audience" className={field} value="" onChange={(e) => e.target.value && pick(`Adapt the whole deck for ${e.target.value}: their priorities, wording and level of detail`, "deck")}>
            <option value="">Adapt for…</option>
            {audiences.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
          </select>
        </div>
      )}

      <div className="flex gap-2">
        <button type="button" disabled={busy || instruction.trim().length < 2} onClick={ask} className="generate-button flex-1 justify-center disabled:opacity-50">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? "Thinking…" : "Ask Copilot"}
        </button>
        {busy && <button type="button" onClick={() => abortRef.current?.abort()} className={softButton}>Cancel</button>}
      </div>
      {error && <p role="alert" className="m-0 text-[11px] text-[var(--ed-bad)]">{error}</p>}
      {applied && (
        <p role="status" className="m-0 flex items-center justify-between gap-2 rounded-md bg-[var(--ed-accent-soft)] px-2 py-1.5 text-[11px] text-[var(--ed-good)]">
          <span className="flex items-center gap-1"><Check size={12} /> {applied}</span>
          <button type="button" onClick={() => { onUndo(); setApplied(null); }} className="flex items-center gap-1 rounded border-0 bg-transparent px-1 text-[11px] font-semibold text-[var(--ed-accent)] underline"><RotateCcw size={11} /> Undo</button>
        </p>
      )}

      {result && (
        <Preview doc={doc} theme={theme} result={result}
          onToggle={(i) => setResult((r) => { if (!r) return r; const chosen = new Set(r.chosen); if (chosen.has(i)) chosen.delete(i); else chosen.add(i); return { ...r, chosen }; })}
          onReject={() => setResult(null)}
          onApply={(ops, count) => { dispatch({ type: "batch", ops }); setResult(null); setApplied(`Applied ${count} change${count === 1 ? "" : "s"}.`); }} />
      )}

      <p className="m-0 flex items-start gap-1 text-[10px] text-[var(--ed-faint)]"><ShieldCheck size={12} className="mt-px shrink-0" /> Your slides&apos; text, notes and your request are sent to Google Gemini to suggest the changes.</p>
    </section>
  );
}

function changeLabel(c: CopilotChange): string {
  switch (c.action) {
    case "add": return c.slide === 0 ? "New slide at the start" : `New slide after slide ${c.slide}`;
    case "delete": return `Remove slide ${c.slide}`;
    case "rewrite": return `Slide ${c.slide}: new layout`;
    case "model": return `Slide ${c.slide}: 3D model`;
    case "edit": return `Slide ${c.slide}: ${c.texts?.length ? (c.notes !== undefined ? "text and notes" : "text") : "speaker notes"}`;
  }
}

const worldNames = { off: "no 3D world", path: "Mosaic", orbit: "Carousel", space: "Warp" } as const;

function Preview({ doc, theme, result, onToggle, onReject, onApply }: {
  doc: PresentationDocument; theme: Theme; result: Result;
  onToggle: (i: number) => void; onReject: () => void; onApply: (ops: Operation[], count: number) => void;
}) {
  const { plan, refs, chosen } = result;
  // Each change on its own (for its before → after), and the chosen ones together (to apply).
  const singles = useMemo(() => plan.changes.map((_, i) => resolveCopilot(doc, refs, { ...plan, world: undefined, language: undefined }, new Set([i]))), [doc, plan, refs]);
  const together = useMemo(() => resolveCopilot(doc, refs, plan, chosen), [doc, plan, refs, chosen]);
  const count = together.applied.length;
  const worldChange = plan.world && plan.world !== (doc.motion?.world ?? "off");

  return (
    <div className="space-y-2 rounded-xl border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] p-2.5" aria-label="Suggested changes" role="region">
      <p className="m-0 text-[12px] font-semibold text-[var(--ed-ink)]">{plan.summary}</p>
      {plan.changes.length === 0 && <p className="m-0 text-[11px] text-[var(--ed-muted)]">No changes suggested. Try saying it another way.</p>}
      <ul className="m-0 max-h-[52vh] list-none space-y-1.5 overflow-y-auto p-0">
        {plan.changes.map((c, i) => {
          const before = c.action === "add" ? undefined : doc.slides.find((s) => s.id === refs[c.slide - 1]?.slideId);
          const single = singles[i];
          const after = c.action === "delete" ? undefined : c.action === "add" ? single.doc.slides.find((s) => s.id === c.newSlide?.id) : before && single.doc.slides.find((s) => s.id === before.id);
          const stale = !single.applied.length;
          const notesOnly = c.action === "edit" && !c.texts?.length;
          return (
            <li key={i} className={`rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-2 ${stale ? "opacity-50" : ""}`}>
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={chosen.has(i) && !stale} disabled={stale} onChange={() => onToggle(i)} />
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold text-[var(--ed-ink)]">{changeLabel(c)}</span>
                  {c.why && <span className="block text-[11px] text-[var(--ed-muted)]">{c.why}</span>}
                  {stale && <span className="block text-[10px] text-[var(--ed-faint)]">That slide changed meanwhile, so this can&apos;t be applied.</span>}
                </span>
              </label>
              {notesOnly ? (
                <p className="m-0 mt-1.5 line-clamp-3 rounded bg-[var(--ed-hover)] px-2 py-1 text-[10px] text-[var(--ed-ink2)]">{c.notes}</p>
              ) : (
                <div className="mt-1.5 flex items-center gap-1.5" aria-hidden>
                  {before && <Thumb slide={before} theme={theme} struck={c.action === "delete"} />}
                  {before && after && <ArrowRight size={12} className="shrink-0 text-[var(--ed-faint)]" />}
                  {after && <Thumb slide={after} theme={theme} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {worldChange && <p className="m-0 text-[11px] text-[var(--ed-ink2)]">3D world: {worldNames[plan.world!]}.</p>}
      <div className="flex gap-2">
        <button type="button" disabled={!together.ops.length} onClick={() => onApply(together.ops, count)} className="generate-button flex-1 justify-center disabled:opacity-50">
          <Check size={14} /> {count ? `Apply ${count} change${count === 1 ? "" : "s"}` : "Apply"}
        </button>
        <button type="button" onClick={onReject} className={`${softButton} flex items-center gap-1`}><X size={12} /> Reject</button>
      </div>
    </div>
  );
}

function Thumb({ slide, theme, struck }: { slide: Slide; theme: Theme; struck?: boolean }) {
  return (
    <div className={`pointer-events-none relative w-[calc(50%-11px)] shrink-0 overflow-hidden rounded border border-[var(--ed-line)] ${struck ? "opacity-50" : ""}`}>
      <SlideRenderer slide={slide} theme={theme} />
      {struck && <span className="absolute inset-0 grid place-items-center bg-[#0006] text-[10px] font-bold text-white">Removed</span>}
    </div>
  );
}

/** One-click rewrite of the current slide (v3 Sprint 12), kept for a fresh start. */
function RewriteSlide({ slide, slideIndex, allSlides, deckTitle, dispatch, onSelect }: { slide: Slide; slideIndex: number; allSlides: Slide[]; deckTitle: string; dispatch: (op: Operation) => void; onSelect: (id: string | null) => void }) {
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
      <p className="m-0 text-[11px] text-[var(--ed-muted)]">Writes this slide again straight away (no preview). Ctrl+Z brings the old one back.</p>
      <input aria-label="Instructions for the rewrite (optional)" className={field} maxLength={300} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Optional: what should be different" />
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={regenerate} className={`${softButton} flex flex-1 items-center justify-center gap-1`}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} {busy ? "Rewriting…" : "Rewrite this slide"}
        </button>
        {busy && <button type="button" onClick={() => abortRef.current?.abort()} className={softButton}>Cancel</button>}
      </div>
      {message && <p role={message.kind === "error" ? "alert" : "status"} className={`m-0 text-[11px] ${message.kind === "error" ? "text-[var(--ed-bad)]" : "text-[var(--ed-good)]"}`}>{message.text}</p>}
    </div>
  );
}
