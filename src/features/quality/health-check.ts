/**
 * Slide health check ("layout QA"): finds problems a presenter would want to
 * fix before presenting or exporting. Pure function: the editor measures text
 * overflow in the browser and passes the result in.
 */
import type { PresentationDocument, ShapeElement, Slide, TextElement } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import { contrastRatio } from "@/slide-engine/validation/contrast";

export type IssueSeverity = "error" | "warning" | "tip";
export type IssueKind = "overflow" | "contrast" | "tiny_text" | "too_many_words" | "too_many_bullets" | "empty_text" | "missing_notes" | "duplicate_title";
export type IssueFix = "shrink_text" | "delete_element";

export type Issue = {
  id: string;
  kind: IssueKind;
  severity: IssueSeverity;
  slideId: string;
  slideIndex: number;
  elementId?: string;
  message: string;
  fix?: IssueFix;
};

/** Element id → how much taller the text is than its box (1.2 = 20% too tall). */
export type OverflowMap = ReadonlyMap<string, number>;

export const LIMITS = {
  /** Smallest comfortable font size, in 1/1000 of slide width (≈ 18px on a 1280px slide). */
  minFontSize: 14,
  maxWordsPerSlide: 90,
  maxListItems: 6
} as const;

const severityRank: Record<IssueSeverity, number> = { error: 0, warning: 1, tip: 2 };

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

function contains(outer: { x: number; y: number; width: number; height: number }, inner: { x: number; y: number; width: number; height: number }) {
  return outer.x <= inner.x + 0.5 && outer.y <= inner.y + 0.5 && outer.x + outer.width >= inner.x + inner.width - 0.5 && outer.y + outer.height >= inner.y + inner.height - 0.5;
}

/** The colour behind a text element: the top-most filled shape under it, else the slide background. */
export function backgroundBehind(slide: Slide, el: TextElement, theme: Theme): string {
  const index = slide.elements.indexOf(el);
  const z = (i: number) => slide.elements[i].zIndex ?? i;
  const below = slide.elements
    .map((e, i) => ({ e, i }))
    .filter(({ e, i }) => e.type === "shape" && i !== index && z(i) < z(index) && e.shape !== "line" && e.shape !== "arrow" && contains(e, el))
    .sort((a, b) => z(b.i) - z(a.i));
  const shape = below[0]?.e as ShapeElement | undefined;
  if (shape) return shape.customFill ?? theme.colors[shape.fillToken ?? "accent"];
  return theme.colors.background;
}

export function checkDeck(doc: PresentationDocument, theme: Theme, overflow: OverflowMap = new Map()): Issue[] {
  const issues: Issue[] = [];
  const titleSeen = new Map<string, number>();

  doc.slides.forEach((slide, slideIndex) => {
    const add = (issue: Omit<Issue, "id" | "slideId" | "slideIndex">) =>
      issues.push({ ...issue, id: `${issue.kind}:${slide.id}:${issue.elementId ?? ""}`, slideId: slide.id, slideIndex });
    const texts = slide.elements.filter((e): e is TextElement => e.type === "text");

    for (const el of texts) {
      const label = el.role === "title" ? "The title" : "A text box";
      const ratio = overflow.get(el.id);
      if (ratio !== undefined && ratio > 1) {
        add({ kind: "overflow", severity: "error", elementId: el.id, message: `${label} doesn't fit its box — about ${Math.round((ratio - 1) * 100)}% of the text is cut off.`, fix: "shrink_text" });
      }
      if (!el.content.trim()) {
        add({ kind: "empty_text", severity: "tip", elementId: el.id, message: "Empty text box — type something or remove it.", fix: "delete_element" });
        continue;
      }
      const textColor = el.style.customColor ?? theme.colors[el.style.colorToken];
      const large = el.style.fontSize >= 32 || (el.style.fontSize >= 24 && el.style.fontWeight >= 700);
      const ratioNeeded = large ? 3 : 4.5;
      const contrast = contrastRatio(textColor, backgroundBehind(slide, el, theme));
      if (contrast < ratioNeeded) {
        add({ kind: "contrast", severity: "warning", elementId: el.id, message: `${label} is hard to read (contrast ${contrast.toFixed(1)}:1, aim for ${ratioNeeded}:1).` });
      }
      if (el.style.fontSize < LIMITS.minFontSize) {
        add({ kind: "tiny_text", severity: "warning", elementId: el.id, message: `${label} is very small and may be unreadable on a projector.` });
      }
      if (el.style.listStyle && el.style.listStyle !== "none") {
        const items = el.content.split("\n").filter((l) => l.trim()).length;
        if (items > LIMITS.maxListItems) {
          add({ kind: "too_many_bullets", severity: "warning", elementId: el.id, message: `${items} list items — try ${LIMITS.maxListItems} or fewer, or split across two slides.` });
        }
      }
    }

    const total = texts.reduce((n, t) => n + words(t.content), 0);
    if (total > LIMITS.maxWordsPerSlide) {
      add({ kind: "too_many_words", severity: "warning", message: `${total} words on one slide — audiences read instead of listening. Aim for under ${LIMITS.maxWordsPerSlide}.` });
    }

    if (!slide.speakerNotes.trim()) add({ kind: "missing_notes", severity: "tip", message: "No speaker notes yet." });

    const title = texts.find((t) => t.role === "title")?.content.trim().toLowerCase();
    if (title) {
      const first = titleSeen.get(title);
      if (first !== undefined) add({ kind: "duplicate_title", severity: "tip", message: `Same title as slide ${first + 1} — consider making each title unique.` });
      else titleSeen.set(title, slideIndex);
    }
  });

  return issues.sort((a, b) => a.slideIndex - b.slideIndex || severityRank[a.severity] - severityRank[b.severity]);
}

/** Worst severity per slide, for dots on the slide rail. */
export function worstBySlide(issues: Issue[]): Map<string, IssueSeverity> {
  const out = new Map<string, IssueSeverity>();
  for (const i of issues) {
    const current = out.get(i.slideId);
    if (!current || severityRank[i.severity] < severityRank[current]) out.set(i.slideId, i.severity);
  }
  return out;
}

/** A smaller font size that should make overflowing text fit (text area grows ~ with size²). */
export function shrunkFontSize(fontSize: number, overflowRatio: number): number {
  const next = Math.floor(fontSize / Math.sqrt(overflowRatio) * 0.96);
  return Math.max(8, Math.min(fontSize - 1, next));
}
