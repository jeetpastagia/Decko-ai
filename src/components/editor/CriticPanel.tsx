"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, RefreshCw, ShieldCheck, Sparkles, Wand2 } from "lucide-react";
import type { PresentationDocument } from "@/slide-engine/schema";
import { categoryLabels, critiqueInput, criticCategories, type Critique, type CritiqueFinding, type CriticCategory, type CriticSeverity } from "@/features/critic/review";
import { GenerationClientError, requestCritique } from "@/features/generation/client";
import { loadGenerationContext } from "@/features/presentations/local-store";

/** A review and the deck it was made for (slide ids then, so findings follow slides that move). */
export type CritiqueState = { critique: Critique; slideIds: string[]; doc: PresentationDocument };

type Props = {
  doc: PresentationDocument;
  review: CritiqueState | null;
  onReview: (review: CritiqueState | null) => void;
  /** Show a slide (by id). */
  onGo: (slideId: string) => void;
  /** Open the Copilot with this instruction, for a slide (by id) or the whole deck (null). */
  onFix: (instruction: string, slideId: string | null) => void;
};

const field = "w-full rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const softButton = "flex items-center gap-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--ed-ink2)] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]";

const severityStyle: Record<CriticSeverity, { label: string; dot: string }> = {
  high: { label: "Important", dot: "bg-[var(--ed-bad)]" },
  medium: { label: "Worth fixing", dot: "bg-[var(--ed-warn)]" },
  low: { label: "Polish", dot: "bg-[var(--ed-accent)]" }
};

export function scoreBand(score: number): string {
  if (score >= 90) return "Ready to present";
  if (score >= 70) return "Good, with a few fixes";
  if (score >= 50) return "Needs work";
  return "Major problems";
}

/**
 * Check tab, top (v3 Sprint 15 part 2, ADR-035): the AI Presentation Critic. One
 * click reviews the whole deck for weak storytelling, dense slides, unsupported
 * claims, missing information and unclear wording. Each finding can open the
 * Copilot with a ready instruction, so the edit is previewed before it applies.
 */
export function CriticPanel({ doc, review, onReview, onGo, onFix }: Props) {
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CriticCategory | "all">("all");
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function run() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const critique = await requestCritique(critiqueInput(doc, loadGenerationContext(), goal), controller.signal);
      onReview({ critique, slideIds: doc.slides.map((s) => s.id), doc });
      setFilter("all");
    } catch (e) {
      if (e instanceof GenerationClientError && e.code === "CANCELLED") return;
      setError(e instanceof Error ? e.message : "The review didn't finish. Please try again.");
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }

  const findings = useMemo(() => review?.critique.findings ?? [], [review]);
  const counts = useMemo(() => {
    const out = new Map<CriticCategory, number>();
    for (const f of findings) out.set(f.category, (out.get(f.category) ?? 0) + 1);
    return out;
  }, [findings]);
  const visible = filter === "all" ? findings : findings.filter((f) => f.category === filter);
  const stale = review !== null && review.doc !== doc;

  /** Where a finding's slide is now (it may have moved or been deleted). */
  const target = (f: CritiqueFinding) => {
    if (!review || f.slide === 0) return { id: null, index: -1 };
    const id = review.slideIds[f.slide - 1] ?? null;
    return { id, index: id ? doc.slides.findIndex((s) => s.id === id) : -1 };
  };

  return (
    <section aria-labelledby="critic-heading" className="space-y-2 border-b border-[var(--ed-line)] px-4 pt-3 pb-4">
      <div>
        <h3 id="critic-heading" className="m-0 flex items-center gap-1.5 text-[13px] font-extrabold text-[var(--ed-ink)]"><Sparkles size={14} className="text-[var(--ed-accent)]" /> AI Presentation Critic</h3>
        <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">An honest review of your story, crowded slides, claims without proof and what your audience will miss. It changes nothing.</p>
      </div>

      {!review && (
        <label className="block">
          <span className="mb-1 block text-[10px] font-bold tracking-wide text-[var(--ed-muted)]">What is this deck for? (optional)</span>
          <input className={field} maxLength={300} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Win a seed round, teach a class" />
        </label>
      )}

      {(!review || stale) && (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={run} className="generate-button flex-1 justify-center disabled:opacity-50">
            {busy ? <Loader2 size={14} className="animate-spin" /> : review ? <RefreshCw size={14} /> : <Sparkles size={14} />} {busy ? "Reviewing…" : review ? "Review again" : "Review my deck"}
          </button>
          {busy && <button type="button" onClick={() => abortRef.current?.abort()} className={softButton}>Cancel</button>}
        </div>
      )}
      {error && <p role="alert" className="m-0 text-[11px] text-[var(--ed-bad)]">{error}</p>}

      {review && (
        <div className="space-y-2" aria-label="Review">
          {stale && <p className="m-0 rounded-md bg-[var(--ed-warn-bg)] px-2 py-1.5 text-[11px] text-[var(--ed-ink2)]">You&apos;ve edited the deck since this review.</p>}

          <div className="flex items-center gap-3 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2.5">
            <div className="text-center">
              <p className="m-0 text-[22px] leading-none font-extrabold text-[var(--ed-ink)]" aria-label={`Score ${review.critique.score} out of 100`}>{review.critique.score}</p>
              <p className="m-0 mt-0.5 text-[9px] font-bold tracking-wide text-[var(--ed-faint)]">/ 100</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="m-0 text-[12px] font-bold text-[var(--ed-ink)]">{scoreBand(review.critique.score)}</p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--ed-hover)]" aria-hidden>
                <div className="h-full rounded-full bg-[var(--ed-accent)]" style={{ width: `${review.critique.score}%` }} />
              </div>
              <p className="m-0 mt-1.5 text-[11px] leading-snug text-[var(--ed-ink2)]">{review.critique.summary}</p>
            </div>
          </div>

          {review.critique.strengths.length > 0 && (
            <div>
              <p className="m-0 text-[10px] font-bold tracking-wide text-[var(--ed-muted)]">WHAT WORKS</p>
              <ul className="m-0 mt-1 list-none space-y-0.5 p-0">
                {review.critique.strengths.map((s) => (
                  <li key={s} className="flex items-start gap-1.5 text-[11px] text-[var(--ed-ink2)]"><CheckCircle2 size={12} className="mt-px shrink-0 text-[var(--ed-good)]" /> {s}</li>
                ))}
              </ul>
            </div>
          )}

          {findings.length === 0 ? (
            <p className="m-0 flex items-center gap-2 rounded-lg bg-[var(--ed-good-bg)] px-3 py-2.5 text-[12px] text-[var(--ed-good)]"><CheckCircle2 size={15} /> No problems found.</p>
          ) : (
            <>
              <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
                {(["all", ...criticCategories.filter((c) => counts.has(c))] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(c)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${filter === c ? "border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]" : "border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)]"}`}>
                    {c === "all" ? `All ${findings.length}` : `${categoryLabels[c]} ${counts.get(c)}`}
                  </button>
                ))}
              </div>
              <ul className="m-0 list-none space-y-1.5 p-0" aria-label="Suggestions">
                {visible.map((f, i) => {
                  const where = target(f);
                  const gone = f.slide > 0 && where.index < 0;
                  return (
                    <li key={`${f.slide}:${f.category}:${i}`} className="rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 py-2">
                      <p className="m-0 flex items-center gap-1.5 text-[10px] font-bold text-[var(--ed-faint)]">
                        <span className={`inline-block size-2 shrink-0 rounded-full ${severityStyle[f.severity].dot}`} aria-label={severityStyle[f.severity].label} />
                        {f.slide === 0 ? "WHOLE DECK" : gone ? `SLIDE ${f.slide} (REMOVED)` : `SLIDE ${where.index + 1}`} · {categoryLabels[f.category].toUpperCase()}
                      </p>
                      <p className="m-0 mt-1 text-[12px] leading-snug font-semibold text-[var(--ed-ink)]">{f.problem}</p>
                      <p className="m-0 mt-0.5 text-[11px] leading-snug text-[var(--ed-ink2)]">{f.suggestion}</p>
                      {!gone && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {where.id && <button type="button" onClick={() => onGo(where.id!)} className={softButton}>Go to slide <ArrowRight size={11} /></button>}
                          {f.fix && (
                            <button type="button" onClick={() => onFix(f.fix!, where.id)} className={`${softButton} border-[var(--ed-accent-line)] text-[var(--ed-accent)]`}>
                              <Wand2 size={11} /> Fix with Copilot
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {!stale && <button type="button" onClick={() => onReview(null)} className="border-0 bg-transparent p-0 text-[11px] font-semibold text-[var(--ed-accent)] underline">New review</button>}
        </div>
      )}
      <p className="m-0 flex items-start gap-1 text-[10px] text-[var(--ed-faint)]"><ShieldCheck size={12} className="mt-px shrink-0" /> Your slides&apos; text and notes are sent to Google Gemini for the review. It counts as one AI edit.</p>
    </section>
  );
}
