"use client";

import { HelpCircle, Lightbulb } from "lucide-react";
import type { DeckPlan } from "@/features/generation/schemas";

const LEVEL: Record<DeckPlan["audienceLevel"], string> = { beginner: "beginners", intermediate: "an intermediate audience", expert: "experts", mixed: "a mixed audience" };

const kind = (type: DeckPlan["deckType"]) => (type === "other" ? "a deck" : `${/^[aeiou]/.test(type) ? "an" : "a"} ${type} deck`);

/**
 * What Decko understood from the prompt (v4 Sprint 19A). When the prompt asks for two
 * things that clash, the outline call also returns one question: picking an answer
 * re-plans the outline with that clarification (one AI call, only when clicked).
 */
export function OutlinePlan({ plan, disabled, onClarify }: { plan: DeckPlan; disabled: boolean; onClarify: (answer: string) => void }) {
  return (
    <div className="rounded-xl border border-[var(--ed-line-soft)] bg-[var(--ed-subtle)] px-4 py-3 text-[12px]" aria-label="What Decko understood">
      <p className="m-0 flex items-start gap-2 text-[var(--ed-ink)]">
        <Lightbulb size={14} className="mt-0.5 shrink-0 text-[var(--ed-accent)]" aria-hidden />
        <span>
          <strong>Decko understood:</strong> {kind(plan.deckType)} for {LEVEL[plan.audienceLevel]}. {plan.purpose}
        </span>
      </p>
      {plan.assumptions.length > 0 && (
        <ul className="m-0 mt-1.5 list-disc pl-9 text-[var(--ed-muted)]">
          {plan.assumptions.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
      {plan.conflict && (
        <div className="mt-3 border-t border-[var(--ed-line-soft)] pt-3">
          <p className="m-0 flex items-start gap-2 font-semibold text-[var(--ed-ink)]"><HelpCircle size={14} className="mt-0.5 shrink-0 text-[var(--ed-accent)]" aria-hidden /> {plan.conflict.question}</p>
          <div className="mt-2 flex flex-wrap gap-2 pl-6">
            {plan.conflict.options.map((option) => (
              <button key={option} type="button" disabled={disabled} onClick={() => onClarify(option)} className="soft-button">{option}</button>
            ))}
          </div>
          <p className="m-0 mt-1.5 pl-6 text-[11px] text-[var(--ed-faint)]">Picking an answer plans the outline again with it.</p>
        </div>
      )}
    </div>
  );
}
