/**
 * Honest chart notes (v4 Sprint 22). The free model sometimes labels a chart built
 * from the user's own numbers "Source: Quarterly financial report", naming a report
 * that doesn't exist. The v4 release gate is zero invented sources, so code checks
 * every chart note that names a source:
 *  - kept when that source appears in the prompt, the user's files or the research;
 *  - otherwise "Source: your prompt" when the chart's numbers are in the prompt,
 *    "Source: your files" when they are in the files, or removed.
 * Notes that name no source ("Example data: replace with yours", "Values in crore")
 * are left alone. Only the note changes, never the chart's numbers.
 */
import type { ChartElement, Slide } from "@/slide-engine/schema";

export type NoteEvidence = { prompt: string; files?: string; research?: string; sourceNames?: string[] };

const SOURCE = /^\s*(?:data\s+)?sources?\s*[:\-–—]\s*(.+)$/i;
/** What Decko itself writes, always honest. */
const OWN = /^(?:your\s+(?:prompt|files?|data|document|powerpoint|instruction)|from\s+your\s+\w+|the\s+user|you)\b/i;

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}%.]+/gu, " ").replace(/\s+/g, " ").trim();
const words = (t: string) => norm(t).split(" ").filter((w) => w.length >= 4);

/** The numbers written in a text, as plain strings ("4.2", "1,100" → "1100"). */
function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = Number(m[0].replace(/,/g, ""));
    if (Number.isFinite(n)) out.add(String(n));
  }
  return out;
}

const chartNumbers = (el: ChartElement) => el.data.flatMap((row) => el.series.map((s) => row[s.key]).filter((v): v is number => typeof v === "number"));

/** Whether a named source is really there: its text, or all its longer words, in the evidence. */
function named(name: string, evidence: string): boolean {
  const n = norm(name);
  if (!n) return false;
  if (evidence.includes(n)) return true;
  const w = words(name);
  return w.length > 0 && w.every((x) => evidence.includes(x));
}

/** The honest note for one chart, or undefined to remove it. */
export function honestNote(el: ChartElement, ev: NoteEvidence): string | undefined {
  const note = el.dataNote?.trim();
  if (!note) return el.dataNote;
  const m = SOURCE.exec(note);
  if (!m) return note;
  const name = m[1].trim();
  if (OWN.test(name)) return note;
  const evidence = norm([ev.prompt, ev.files, ev.research, ...(ev.sourceNames ?? [])].filter(Boolean).join(" "));
  if (named(name, evidence)) return note;
  const values = chartNumbers(el).map(String);
  if (values.length) {
    const inPrompt = numbersIn(ev.prompt);
    if (values.every((v) => inPrompt.has(v))) return "Source: your prompt";
    const inFiles = numbersIn(ev.files ?? "");
    if (values.every((v) => inFiles.has(v) || inPrompt.has(v))) return "Source: your files";
  }
  return undefined;
}

/** Checks every chart note in the deck; returns how many were changed. Counts only. */
export function honestChartNotes(slides: Slide[], ev: NoteEvidence): number {
  let changed = 0;
  for (const slide of slides) {
    for (const el of slide.elements) {
      if (el.type !== "chart" || !el.dataNote) continue;
      const next = honestNote(el, ev);
      if (next === el.dataNote) continue;
      changed++;
      if (next) el.dataNote = next;
      else delete el.dataNote;
    }
  }
  return changed;
}
