"use client";

import { useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Lightbulb, Sparkles } from "lucide-react";
import type { Issue, IssueFix, IssueSeverity } from "@/features/quality/health-check";
import { copilotFixFor } from "@/features/quality/copilot-fixes";

const icons: Record<IssueSeverity, React.ReactNode> = {
  error: <AlertOctagon size={14} className="text-[var(--ed-bad)]" aria-label="Problem" />,
  warning: <AlertTriangle size={14} className="text-[var(--ed-warn)]" aria-label="Warning" />,
  tip: <Lightbulb size={14} className="text-[var(--ed-accent)]" aria-label="Tip" />
};

const fixLabels: Record<IssueFix, string> = { shrink_text: "Shrink text to fit", delete_element: "Remove box", move_inside: "Move onto the slide", match_font: "Use the same font", remove_doubled_word: "Remove the repeat" };

type Props = {
  issues: Issue[];
  activeSlideId: string;
  onGo: (issue: Issue) => void;
  onFix: (issue: Issue) => void;
  /** Opens the Copilot for the issue's slide with a ready request (Sprint 21). */
  onCopilot?: (issue: Issue, instruction: string) => void;
  /** What the last "Shrink text to fit" did: fixed, or what's left (D06). */
  note?: { ok: boolean; text: string } | null;
};

/** Right-hand "Check" tab: lists deck problems; click one to jump to it. */
export function HealthPanel({ issues, activeSlideId, onGo, onFix, onCopilot, note }: Props) {
  const [showTips, setShowTips] = useState(false);
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const tips = issues.length - errors - warnings;
  const visible = showTips ? issues : issues.filter((i) => i.severity !== "tip");

  return (
    <div className="px-4 py-3">
      <h3 className="m-0 text-[11px] font-extrabold tracking-wide text-[var(--ed-ink)]">DECK HEALTH CHECK</h3>
      <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">
        {errors} problem{errors === 1 ? "" : "s"} · {warnings} warning{warnings === 1 ? "" : "s"} · {tips} tip{tips === 1 ? "" : "s"}
      </p>
      <label className="mt-2 flex items-center gap-2 text-[11px] text-[var(--ed-ink2)]">
        <input type="checkbox" checked={showTips} onChange={(e) => setShowTips(e.target.checked)} /> Show tips
      </label>
      <p role="status" className={note ? `mt-2 mb-0 flex items-start gap-2 rounded-lg px-2.5 py-2 text-[11px] leading-snug ${note.ok ? "bg-[var(--ed-good-bg)] text-[var(--ed-good)]" : "border border-[var(--ed-line)] bg-[var(--ed-subtle)] text-[var(--ed-ink)]"}` : "sr-only"}>
        {note && (note.ok ? <CheckCircle2 size={13} className="mt-px shrink-0" /> : <AlertTriangle size={13} className="mt-px shrink-0 text-[var(--ed-warn)]" />)}
        {note?.text}
      </p>

      {visible.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-[var(--ed-good-bg)] px-3 py-2.5 text-[12px] text-[var(--ed-good)]">
          <CheckCircle2 size={15} /> {issues.length === 0 ? "Looks great — no issues found." : "No problems or warnings. Turn on tips for polish ideas."}
        </p>
      ) : (
        <ul className="m-0 mt-3 list-none space-y-1.5 p-0" aria-label="Issues">
          {visible.map((issue) => (
            <li key={issue.id} className={`rounded-lg border px-2.5 py-2 ${issue.slideId === activeSlideId ? "border-[var(--ed-accent-line)] bg-[var(--ed-subtle)]" : "border-[var(--ed-line)] bg-[var(--ed-surface)]"}`}>
              <button type="button" onClick={() => onGo(issue)} title={`Show it on slide ${issue.slideIndex + 1}`} className="flex w-full cursor-pointer items-start gap-2 rounded border-0 bg-transparent p-0 text-left hover:opacity-80">
                <span className="mt-px shrink-0">{icons[issue.severity]}</span>
                <span className="min-w-0 flex-1 text-[12px] leading-snug text-[var(--ed-ink)]">
                  <span className="mr-1 text-[10px] font-bold text-[var(--ed-faint)]">SLIDE {issue.slideIndex + 1}</span>
                  {issue.message}
                </span>
              </button>
              <IssueActions issue={issue} onFix={onFix} onCopilot={onCopilot} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[10px] leading-relaxed text-[var(--ed-faint)]">Checks: text that doesn&apos;t fit, things that overlap or run off the slide, readability (contrast, also on photos, and tiny text), mixed fonts, blurry photos, crowded slides, empty boxes and frames, missing notes, alt text and repeated titles.</p>
    </div>
  );
}

const action = "rounded-md border border-[var(--ed-accent-line)] bg-[var(--ed-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ed-accent)] hover:bg-[var(--ed-accent-soft)]";

/** The item's own fix (code) and, for wording problems, "Fix with Copilot" (a ready request for that slide). */
function IssueActions({ issue, onFix, onCopilot }: { issue: Issue; onFix: (issue: Issue) => void; onCopilot?: (issue: Issue, instruction: string) => void }) {
  const instruction = onCopilot ? copilotFixFor(issue) : null;
  if (!issue.fix && !instruction) return null;
  return (
    <div className="mt-1.5 ml-6 flex flex-wrap gap-1.5">
      {issue.fix && <button type="button" onClick={() => onFix(issue)} className={action}>{fixLabels[issue.fix]}</button>}
      {instruction && (
        <button type="button" onClick={() => onCopilot!(issue, instruction)} className={`${action} inline-flex items-center gap-1`} aria-label={`Fix with Copilot: slide ${issue.slideIndex + 1}`}>
          <Sparkles size={11} aria-hidden /> Fix with Copilot
        </button>
      )}
    </div>
  );
}
