"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Loader2, Maximize2, RotateCcw, ShieldCheck, Sparkles, X } from "lucide-react";
import { slidePhoto, slideToContent } from "@/slide-engine/layouts";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import type { PresentationDocument, Slide } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import type { Operation } from "@/features/editing/operations";
import { copilotInput, resolveCopilot, type CopilotChange, type CopilotPlan, type CopilotRefs, type CopilotScope } from "@/features/copilot/plan";
import { keepInScope } from "@/features/copilot/safety";
import { GenerationClientError, requestCopilot, requestSlideRegeneration } from "@/features/generation/client";
import { loadGenerationContext } from "@/features/presentations/local-store";
import { useAuth } from "@/features/auth/useAuth";
import { startGuest } from "@/features/auth/guest";
import Link from "next/link";

/** The Copilot request survives the sign-in detour (D02), in this tab only. */
const COPILOT_DRAFT = "decko:copilot-draft";
function readCopilotDraft(): string {
  try { return typeof window === "undefined" ? "" : sessionStorage.getItem(COPILOT_DRAFT) ?? ""; } catch { return ""; }
}
function saveCopilotDraft(text: string) {
  try { if (text.trim()) sessionStorage.setItem(COPILOT_DRAFT, text.slice(0, 500)); else sessionStorage.removeItem(COPILOT_DRAFT); } catch { /* storage blocked */ }
}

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
  /** Element over the canvas column where the large before → after preview is drawn. */
  previewHost?: HTMLElement | null;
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

function Copilot({ doc, slideIndex, selectedId, theme, dispatch, onUndo, initialInstruction, initialScope, previewHost }: Props) {
  const selectedText = useMemo(() => {
    const el = doc.slides[slideIndex]?.elements.find((e) => e.id === selectedId);
    return el?.type === "text" && el.content.trim() ? el : null;
  }, [doc.slides, slideIndex, selectedId]);
  const [scope, setScope] = useState<CopilotScope>(initialScope ?? "deck");
  const effectiveScope: CopilotScope = scope === "selection" && !selectedText ? "slide" : scope;
  const [instruction, setInstruction] = useState(() => initialInstruction || readCopilotDraft());
  const auth = useAuth();
  // D02: say up front that AI needs a session, instead of failing after "Ask".
  const needsSession = auth.status === "signed-out";
  const [signInNeeded, setSignInNeeded] = useState(false);
  useEffect(() => saveCopilotDraft(instruction), [instruction]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // "Refine with AI" opens this panel with a suggestion: put the cursor in it.
  useEffect(() => { if (initialInstruction) inputRef.current?.focus(); }, [initialInstruction]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  /** The change shown large over the canvas (null = closed). */
  const [large, setLarge] = useState<number | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function ask() {
    if (needsSession) {
      // A free guest session (no email) is enough; if guests are off, keep the request and offer sign-in.
      setBusy(true);
      const guest = await startGuest();
      setBusy(false);
      if (!guest.ok) { setSignInNeeded(true); return; }
    }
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
      // Checked again here (Sprint 21): nothing outside the chosen scope is ever shown or applied.
      const { plan } = keepInScope(await requestCopilot(body, controller.signal), body);
      // Changes with numbers that aren't in the deck start unticked.
      setResult({ plan, refs, chosen: new Set(plan.changes.flatMap((c, i) => (c.review ? [] : [i]))) });
      saveCopilotDraft("");
      // Open the large preview straight away: the panel's pictures are small.
      setLarge(plan.changes.length ? 0 : null);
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

      {needsSession && (
        <p role="note" className="m-0 rounded-md bg-[var(--ed-accent-soft)] px-2 py-1.5 text-[11px] text-[var(--ed-accent-ink)]">
          {signInNeeded
            ? <>Sign in to use the Copilot. Your request is kept. <Link href={`/login?next=${encodeURIComponent(typeof window === "undefined" ? "/editor" : window.location.pathname + window.location.search)}`} className="font-semibold text-[var(--ed-accent)]">Sign in</Link></>
            : <>AI needs a free session: &quot;Ask Copilot&quot; starts one as a guest (no email), or <Link href={`/login?next=${encodeURIComponent(typeof window === "undefined" ? "/editor" : window.location.pathname + window.location.search)}`} className="font-semibold text-[var(--ed-accent)]">sign in</Link>.</>}
        </p>
      )}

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
        <Preview doc={doc} theme={theme} result={result} host={previewHost ?? null} large={large} onLarge={setLarge}
          onToggle={(i) => setResult((r) => { if (!r) return r; const chosen = new Set(r.chosen); if (chosen.has(i)) chosen.delete(i); else chosen.add(i); return { ...r, chosen }; })}
          onReject={() => { setResult(null); setLarge(null); }}
          onApply={(ops, count) => { dispatch({ type: "batch", ops }); setResult(null); setLarge(null); setApplied(`Applied ${count} change${count === 1 ? "" : "s"}.`); }} />
      )}

      <p className="m-0 flex items-start gap-1 text-[10px] text-[var(--ed-faint)]"><ShieldCheck size={12} className="mt-px shrink-0" /> Your slides&apos; text, notes and your request are sent to Google Gemini to suggest the changes.</p>
    </section>
  );
}

/** Numbers a change adds or drops (Sprint 21): shown before the user applies it. */
function Warnings({ change }: { change: CopilotChange }) {
  if (!change.warnings?.length) return null;
  return (
    <span className="mt-0.5 block space-y-0.5">
      {change.warnings.map((w) => (
        <span key={w} className="flex items-start gap-1 text-[10.5px] font-semibold text-[var(--ed-warn)]"><AlertTriangle size={11} className="mt-px shrink-0" aria-hidden /> {w}</span>
      ))}
    </span>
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

/** One change's slide before and after (undefined = none: an added or removed slide). */
type Pair = { before?: Slide; after?: Slide; stale: boolean; notesOnly: boolean };

function Preview({ doc, theme, result, host, large, onLarge, onToggle, onReject, onApply }: {
  doc: PresentationDocument; theme: Theme; result: Result; host: HTMLElement | null; large: number | null; onLarge: (i: number | null) => void;
  onToggle: (i: number) => void; onReject: () => void; onApply: (ops: Operation[], count: number) => void;
}) {
  const { plan, refs, chosen } = result;
  // Each change on its own (for its before → after), and the chosen ones together (to apply).
  const singles = useMemo(() => plan.changes.map((_, i) => resolveCopilot(doc, refs, { ...plan, world: undefined, language: undefined }, new Set([i]))), [doc, plan, refs]);
  const together = useMemo(() => resolveCopilot(doc, refs, plan, chosen), [doc, plan, refs, chosen]);
  const count = together.applied.length;
  const worldChange = plan.world && plan.world !== (doc.motion?.world ?? "off");
  const pairs: Pair[] = plan.changes.map((c, i) => {
    const before = c.action === "add" ? undefined : doc.slides.find((s) => s.id === refs[c.slide - 1]?.slideId);
    const single = singles[i];
    const after = c.action === "delete" ? undefined : c.action === "add" ? single.doc.slides.find((s) => s.id === c.newSlide?.id) : before && single.doc.slides.find((s) => s.id === before.id);
    return { before, after, stale: !single.applied.length, notesOnly: c.action === "edit" && !c.texts?.length };
  });
  const applyLabel = count ? `Apply ${count} change${count === 1 ? "" : "s"}` : "Apply";

  return (
    <div className="space-y-2 rounded-xl border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] p-2.5" aria-label="Suggested changes" role="region">
      <p className="m-0 text-[12px] font-semibold text-[var(--ed-ink)]">{plan.summary}</p>
      {plan.changes.length === 0 && <p className="m-0 text-[11px] text-[var(--ed-muted)]">No changes suggested. Try saying it another way.</p>}
      {plan.changes.length > 0 && host && large === null && (
        <button type="button" onClick={() => onLarge(0)} className={`${softButton} flex w-full items-center justify-center gap-1`}><Maximize2 size={12} /> Show large preview</button>
      )}
      <ul className="m-0 max-h-[52vh] list-none space-y-1.5 overflow-y-auto p-0">
        {plan.changes.map((c, i) => {
          const { before, after, stale, notesOnly } = pairs[i];
          return (
            <li key={i} className={`rounded-lg border bg-[var(--ed-surface)] p-2 ${large === i ? "border-[var(--ed-accent)]" : "border-[var(--ed-line)]"} ${stale ? "opacity-50" : ""}`}>
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={chosen.has(i) && !stale} disabled={stale} onChange={() => onToggle(i)} />
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold text-[var(--ed-ink)]">{changeLabel(c)}</span>
                  {c.why && <span className="block text-[11px] text-[var(--ed-muted)]">{c.why}</span>}
                  <Warnings change={c} />
                  {stale && <span className="block text-[10px] text-[var(--ed-faint)]">That slide changed meanwhile, so this can&apos;t be applied.</span>}
                </span>
              </label>
              {notesOnly ? (
                <p className="m-0 mt-1.5 line-clamp-3 rounded bg-[var(--ed-hover)] px-2 py-1 text-[10px] text-[var(--ed-ink2)]">{c.notes}</p>
              ) : (
                <button type="button" onClick={() => host && onLarge(i)} disabled={!host} aria-label={`Show change ${i + 1} large`} title="Show large"
                  className="mt-1.5 flex w-full items-center gap-1.5 border-0 bg-transparent p-0 hover:opacity-90 disabled:cursor-default">
                  {before && <Thumb slide={before} theme={theme} struck={c.action === "delete"} />}
                  {before && after && <ArrowRight size={12} className="shrink-0 text-[var(--ed-faint)]" />}
                  {after && <Thumb slide={after} theme={theme} />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {worldChange && <p className="m-0 text-[11px] text-[var(--ed-ink2)]">3D world: {worldNames[plan.world!]}.</p>}
      <div className="flex gap-2">
        <button type="button" disabled={!together.ops.length} onClick={() => onApply(together.ops, count)} className="generate-button flex-1 justify-center disabled:opacity-50">
          <Check size={14} /> {applyLabel}
        </button>
        <button type="button" onClick={onReject} className={`${softButton} flex items-center gap-1`}><X size={12} /> Reject</button>
      </div>
      {host && large !== null && large < plan.changes.length && createPortal(
        <LargePreview theme={theme} changes={plan.changes} pairs={pairs} index={large} chosen={chosen} summary={plan.summary}
          applyLabel={applyLabel} canApply={together.ops.length > 0}
          onIndex={onLarge} onToggle={onToggle} onClose={() => onLarge(null)} onReject={onReject} onApply={() => onApply(together.ops, count)} />,
        host
      )}
    </div>
  );
}

/**
 * The Copilot's preview, large, over the canvas column: the slide before and after
 * a change side by side, one change at a time. The side panel stays usable.
 */
function LargePreview({ theme, changes, pairs, index, chosen, summary, applyLabel, canApply, onIndex, onToggle, onClose, onReject, onApply }: {
  theme: Theme; changes: CopilotChange[]; pairs: Pair[]; index: number; chosen: ReadonlySet<number>; summary: string; applyLabel: string; canApply: boolean;
  onIndex: (i: number) => void; onToggle: (i: number) => void; onClose: () => void; onReject: () => void; onApply: () => void;
}) {
  const c = changes[index];
  const { before, after, stale, notesOnly } = pairs[index];
  const total = changes.length;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const go = (i: number) => onIndex(Math.max(0, Math.min(total - 1, i)));
  const notesChanged = c.notes !== undefined && before && c.notes !== before.speakerNotes;

  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-label="Large preview of the suggested changes"
      onKeyDown={(e) => {
        // Handled here only: the editor's own shortcuts (slide keys, delete, undo) don't run under the preview.
        e.stopPropagation();
        if (e.key === "Escape") { e.preventDefault(); onClose(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
      }}
      className="absolute inset-0 z-30 flex flex-col gap-3 overflow-y-auto bg-[var(--ed-app)] p-4 outline-none md:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[11px] font-bold tracking-wide text-[var(--ed-accent)]">COPILOT PREVIEW · CHANGE {index + 1} OF {total}</p>
          <h2 className="m-0 mt-0.5 text-[16px] font-extrabold text-[var(--ed-ink)]">{changeLabel(c)}</h2>
          <p className="m-0 mt-0.5 text-[12px] text-[var(--ed-muted)]">{c.why || summary}</p>
          <Warnings change={c} />
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Previous change" disabled={index === 0} onClick={() => go(index - 1)} className={`${softButton} disabled:opacity-40`}><ChevronLeft size={14} /></button>
          <button type="button" aria-label="Next change" disabled={index >= total - 1} onClick={() => go(index + 1)} className={`${softButton} disabled:opacity-40`}><ChevronRight size={14} /></button>
          <button type="button" onClick={onClose} className={`${softButton} flex items-center gap-1`}><ArrowLeft size={12} /> Back to editing</button>
        </div>
      </div>

      <div className={`grid gap-4 ${before && after ? "md:grid-cols-2" : "mx-auto w-full max-w-[760px]"}`}>
        {before && <Big label={c.action === "delete" ? "Slide to remove" : "Before"} slide={before} theme={theme} struck={c.action === "delete"} />}
        {after && <Big label={c.action === "add" ? "New slide" : "After"} slide={after} theme={theme} accent />}
      </div>

      {(notesOnly || notesChanged) && (
        <div className={`grid gap-4 ${before ? "md:grid-cols-2" : ""}`}>
          {before && <NotesBox label="Speaker notes before" text={before.speakerNotes} />}
          <NotesBox label="Speaker notes after" text={c.notes ?? ""} accent />
        </div>
      )}
      {stale && <p className="m-0 text-[12px] text-[var(--ed-bad)]">That slide changed meanwhile, so this change can&apos;t be applied.</p>}

      <div className="mt-auto flex flex-wrap items-center gap-2 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2">
        <label className="flex items-center gap-2 text-[12px] font-semibold text-[var(--ed-ink)]">
          <input type="checkbox" checked={chosen.has(index) && !stale} disabled={stale} onChange={() => onToggle(index)} /> Include this change
        </label>
        {total > 1 && (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Changes">
            {changes.map((_, i) => (
              <button key={i} type="button" aria-label={`Change ${i + 1}`} aria-current={i === index} onClick={() => go(i)}
                className={`h-6 min-w-6 rounded-md border px-1 text-[11px] font-bold ${i === index ? "border-[var(--ed-accent)] bg-[var(--ed-accent)] text-[var(--ed-on-accent)]" : chosen.has(i) && !pairs[i].stale ? "border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]" : "border-[var(--ed-line)] bg-transparent text-[var(--ed-faint)] line-through"}`}>
                {i + 1}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onReject} className={`${softButton} flex items-center gap-1`}><X size={12} /> Reject all</button>
          <button type="button" disabled={!canApply} onClick={onApply} className="generate-button justify-center disabled:opacity-50"><Check size={14} /> {applyLabel}</button>
        </div>
      </div>
    </div>
  );
}

function Big({ label, slide, theme, struck, accent }: { label: string; slide: Slide; theme: Theme; struck?: boolean; accent?: boolean }) {
  return (
    <figure className="m-0 min-w-0">
      <figcaption className={`mb-1.5 text-[11px] font-bold tracking-wide ${accent ? "text-[var(--ed-accent)]" : "text-[var(--ed-muted)]"}`}>{label.toUpperCase()}</figcaption>
      <div className={`pointer-events-none relative overflow-hidden rounded-lg border-2 shadow-sm ${accent ? "border-[var(--ed-accent)]" : "border-[var(--ed-line)]"} ${struck ? "opacity-60" : ""}`}>
        <SlideRenderer slide={slide} theme={theme} label={label} />
        {struck && <span className="absolute inset-0 grid place-items-center bg-[#0007] text-[18px] font-extrabold text-white">Removed</span>}
      </div>
    </figure>
  );
}

function NotesBox({ label, text, accent }: { label: string; text: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={`m-0 mb-1 text-[11px] font-bold tracking-wide ${accent ? "text-[var(--ed-accent)]" : "text-[var(--ed-muted)]"}`}>{label.toUpperCase()}</p>
      <p className="m-0 max-h-40 overflow-y-auto rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[12px] whitespace-pre-wrap text-[var(--ed-ink2)]">{text || "—"}</p>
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
