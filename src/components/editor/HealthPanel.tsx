"use client";

import { useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Lightbulb } from "lucide-react";
import type { Issue, IssueSeverity } from "@/features/quality/health-check";

const icons: Record<IssueSeverity, React.ReactNode> = {
  error: <AlertOctagon size={14} className="text-[#c0263e]" aria-label="Problem" />,
  warning: <AlertTriangle size={14} className="text-[#b26a00]" aria-label="Warning" />,
  tip: <Lightbulb size={14} className="text-[#6246dc]" aria-label="Tip" />
};

const fixLabels = { shrink_text: "Shrink text to fit", delete_element: "Remove box" } as const;

type Props = {
  issues: Issue[];
  activeSlideId: string;
  onGo: (issue: Issue) => void;
  onFix: (issue: Issue) => void;
};

/** Right-hand "Check" tab: lists deck problems; click one to jump to it. */
export function HealthPanel({ issues, activeSlideId, onGo, onFix }: Props) {
  const [showTips, setShowTips] = useState(false);
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const tips = issues.length - errors - warnings;
  const visible = showTips ? issues : issues.filter((i) => i.severity !== "tip");

  return (
    <div className="px-4 py-3">
      <h3 className="m-0 text-[11px] font-extrabold tracking-wide text-[#25233a]">DECK HEALTH CHECK</h3>
      <p className="m-0 mt-1 text-[11px] text-[#6e6c80]">
        {errors} problem{errors === 1 ? "" : "s"} · {warnings} warning{warnings === 1 ? "" : "s"} · {tips} tip{tips === 1 ? "" : "s"}
      </p>
      <label className="mt-2 flex items-center gap-2 text-[11px] text-[#4a4860]">
        <input type="checkbox" checked={showTips} onChange={(e) => setShowTips(e.target.checked)} /> Show tips
      </label>

      {visible.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-[#effaf3] px-3 py-2.5 text-[12px] text-[#1f6a3a]">
          <CheckCircle2 size={15} /> {issues.length === 0 ? "Looks great — no issues found." : "No problems or warnings. Turn on tips for polish ideas."}
        </p>
      ) : (
        <ul className="m-0 mt-3 list-none space-y-1.5 p-0" aria-label="Issues">
          {visible.map((issue) => (
            <li key={issue.id} className={`rounded-lg border px-2.5 py-2 ${issue.slideId === activeSlideId ? "border-[#cfc6f5] bg-[#faf9ff]" : "border-[#eeecf4] bg-white"}`}>
              <button type="button" onClick={() => onGo(issue)} className="flex w-full items-start gap-2 border-0 bg-transparent p-0 text-left">
                <span className="mt-px shrink-0">{icons[issue.severity]}</span>
                <span className="min-w-0 flex-1 text-[12px] leading-snug text-[#25233a]">
                  <span className="mr-1 text-[10px] font-bold text-[#8a88a0]">SLIDE {issue.slideIndex + 1}</span>
                  {issue.message}
                </span>
              </button>
              {issue.fix && (
                <button type="button" onClick={() => onFix(issue)} className="mt-1.5 ml-6 rounded-md border border-[#d8ceff] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6246dc] hover:bg-[#f4f1ff]">
                  {fixLabels[issue.fix]}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[10px] leading-relaxed text-[#8a88a0]">Checks: text that doesn&apos;t fit, readability (contrast, tiny text), crowded slides, empty boxes, missing notes and repeated titles.</p>
    </div>
  );
}
