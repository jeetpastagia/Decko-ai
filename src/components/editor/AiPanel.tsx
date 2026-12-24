"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { slidePhoto, slideToContent } from "@/slide-engine/layouts";
import type { Slide } from "@/slide-engine/schema";
import type { Operation } from "@/features/editing/operations";
import { GenerationClientError, requestSlideRegeneration } from "@/features/generation/client";
import { loadGenerationContext } from "@/features/presentations/local-store";

/**
 * AI tab (v3 Sprint 12): opened by "AI assist" in the top bar or "Refine with AI"
 * on a selected element. Rewrites only the current slide; other slides and
 * edits stay as they are. The deck-wide Copilot comes in Sprint 15.
 */
type Props = {
  slide: Slide;
  slideIndex: number;
  allSlides: Slide[];
  deckTitle: string;
  dispatch: (op: Operation) => void;
  onSelect: (id: string | null) => void;
  initialInstruction: string;
};

const field = "w-full rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const labelCls = "mb-1 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]";
const ideas = ["Make it shorter", "Add a real-world example", "Make it more persuasive", "Turn it into a process diagram", "Compare two options in a table"];

export function AiPanel(props: Props) {
  return (
    <div className="space-y-3 px-4 py-3">
      <div>
        <h3 className="m-0 flex items-center gap-1.5 text-[13px] font-extrabold text-[var(--ed-ink)]"><Sparkles size={14} className="text-[var(--ed-accent)]" /> Rewrite slide {props.slideIndex + 1}</h3>
        <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">Say what should change. Only this slide is rewritten, and Ctrl+Z brings the old one back.</p>
      </div>
      <RewriteSlide {...props} />
    </div>
  );
}

function RewriteSlide({ slide, slideIndex, allSlides, deckTitle, dispatch, onSelect, initialInstruction }: Props) {
  const [instruction, setInstruction] = useState(initialInstruction);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // "Refine with AI" opens this panel with a suggestion: put the cursor in it.
  useEffect(() => { if (initialInstruction) inputRef.current?.focus(); }, [initialInstruction]);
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
        <textarea ref={inputRef} className={`${field} min-h-[80px] resize-y`} maxLength={300} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="e.g. Make it shorter, add an example, compare two options" />
      </label>
      <div className="flex flex-wrap gap-1" aria-label="Ideas">
        {ideas.map((idea) => (
          <button key={idea} type="button" onClick={() => setInstruction(idea)} className="rounded-full border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-0.5 text-[10px] text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]">{idea}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={regenerate} className="generate-button flex-1 justify-center">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? "Rewriting…" : "Rewrite this slide"}
        </button>
        {busy && <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 text-[11px] font-semibold">Cancel</button>}
      </div>
      {message && <p role={message.kind === "error" ? "alert" : "status"} className={`m-0 text-[11px] ${message.kind === "error" ? "text-[var(--ed-bad)]" : "text-[var(--ed-good)]"}`}>{message.text}</p>}
      <p className="m-0 flex items-start gap-1 text-[10px] text-[var(--ed-faint)]"><ShieldCheck size={12} className="mt-px shrink-0" /> This slide&apos;s text, the slide titles and your instruction are sent to Google Gemini. Other slides are not changed.</p>
    </div>
  );
}

