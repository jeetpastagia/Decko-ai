/**
 * Motion engine (v2, ADR-020). Pure functions, shared by the presenter, the
 * speaker view and the editor:
 *  - build schedule: which elements / list lines are visible at a given click;
 *  - transitions: how a slide arrives, given the deck style and device tier;
 *  - Smart Morph pairs: elements that glide from one slide into the next.
 * Only transform and opacity are animated, so motion stays smooth on older laptops.
 */
import type { MotionStyle, PresentationDocument, Slide, SlideElement, SlideTransition, WorldKind } from "@/slide-engine/schema";

export const DEFAULT_STYLE: MotionStyle = "smooth";
export const deckStyle = (doc: Pick<PresentationDocument, "motion">): MotionStyle => doc.motion?.style ?? DEFAULT_STYLE;
export const deckWorld = (doc: Pick<PresentationDocument, "motion">): WorldKind => doc.motion?.world ?? "off";

/**
 * Whether the presenter flies through the 3D world (Sprint 9). Never with motion
 * off or "reduce motion": those viewers get the normal calm transitions.
 */
export const worldActive = (doc: Pick<PresentationDocument, "motion">, tier: MotionTier): boolean =>
  deckWorld(doc) !== "off" && deckStyle(doc) !== "off" && tier !== "reduced";

// --- Builds -------------------------------------------------------------------

/** Lines of a list text element, as the renderer shows them. */
export const listLines = (el: SlideElement): string[] =>
  el.type === "text" && el.style.listStyle ? el.content.split("\n").filter((l) => l.trim()) : [];

export type RevealSchedule = {
  /** Clicks needed before the slide is complete (0 = everything shows at once). */
  total: number;
  /** Element id → click on which it appears (1-based). Absent = visible from the start. */
  element: Map<string, number>;
  /** Element id → click per list line, for `byItem` builds. */
  items: Map<string, number[]>;
};

/**
 * Turns the builds on a slide into consecutive clicks (gaps are closed, so
 * steps 1 and 4 become clicks 1 and 2). With motion off, nothing builds.
 */
export function revealSchedule(slide: Slide, style: MotionStyle = DEFAULT_STYLE): RevealSchedule {
  const element = new Map<string, number>();
  const items = new Map<string, number[]>();
  if (style === "off") return { total: 0, element, items };
  const raw: { id: string; steps: number[]; byItem: boolean }[] = [];
  for (const el of slide.elements) {
    if (!el.build) continue;
    const lines = el.build.byItem ? listLines(el) : [];
    raw.push(lines.length > 1
      ? { id: el.id, steps: lines.map((_, i) => el.build!.step + i), byItem: true }
      : { id: el.id, steps: [el.build.step], byItem: false });
  }
  const distinct = [...new Set(raw.flatMap((r) => r.steps))].sort((a, b) => a - b);
  const ordinal = new Map(distinct.map((s, i) => [s, i + 1]));
  for (const r of raw) {
    if (r.byItem) {
      const clicks = r.steps.map((s) => ordinal.get(s)!);
      items.set(r.id, clicks);
      element.set(r.id, clicks[0]);
    } else element.set(r.id, ordinal.get(r.steps[0])!);
  }
  return { total: distinct.length, element, items };
}

/** Build steps per slide, for the presenter's state machine. */
export const stepsPerSlide = (doc: PresentationDocument): number[] =>
  doc.slides.map((s) => revealSchedule(s, deckStyle(doc)).total);

// --- Device tiers ---------------------------------------------------------------

export type MotionTier = "full" | "lite" | "reduced";

/**
 * "reduced" when the person asked their system for less motion; "lite" on
 * low-power devices (≤ 4 cores or ≤ 4 GB memory, or data saver); else "full".
 */
export function motionTier(env: { reducedMotion: boolean; cores?: number; memoryGb?: number; saveData?: boolean }): MotionTier {
  if (env.reducedMotion) return "reduced";
  if (env.saveData || (env.cores !== undefined && env.cores <= 4) || (env.memoryGb !== undefined && env.memoryGb <= 4)) return "lite";
  return "full";
}

/** Reads the tier from the browser (call only on the client). */
export function browserMotionTier(): MotionTier {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return motionTier({
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    cores: nav.hardwareConcurrency || undefined,
    memoryGb: nav.deviceMemory,
    saveData: nav.connection?.saveData
  });
}

// --- Transitions ------------------------------------------------------------------

export type ResolvedTransition = { kind: Exclude<SlideTransition["kind"], "auto">; durationMs: number; easing: string };

const styleSpeed: Record<MotionStyle, number> = { off: 0, subtle: 420, smooth: 700, cinematic: 1000 };
/** Gentle "ease-out-quint"-like curve: quick start, long soft landing. */
export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * How slide `toIndex` arrives. "auto" follows the deck style:
 * subtle → fade; smooth → Smart Morph when elements are linked, else fade;
 * cinematic → Smart Morph when linked, else zoom.
 */
export function resolveTransition(doc: PresentationDocument, toIndex: number, tier: MotionTier = "full"): ResolvedTransition {
  const style = deckStyle(doc);
  const to = doc.slides[toIndex];
  const from = doc.slides[toIndex - 1];
  if (style === "off" || !to) return { kind: "none", durationMs: 0, easing: EASE };
  const requested = to.transition?.kind ?? "auto";
  let kind: ResolvedTransition["kind"];
  if (requested !== "auto") kind = requested;
  else if (style === "subtle") kind = "fade";
  else if (from && morphPairs(from, to).length > 0) kind = "morph";
  else kind = style === "cinematic" ? "zoom" : "fade";
  let durationMs = to.transition?.durationMs ?? styleSpeed[style];
  if (kind === "none") durationMs = 0;

  if (tier === "reduced") return kind === "none" ? { kind, durationMs: 0, easing: EASE } : { kind: "fade", durationMs: Math.min(durationMs, 250), easing: "ease-out" };
  if (tier === "lite") {
    if (kind === "zoom") kind = "fade";
    durationMs = Math.round(durationMs * 0.8);
  }
  return { kind, durationMs, easing: EASE };
}

// --- Smart Morph ---------------------------------------------------------------------

export type MorphPair = { from: string; to: string };

/**
 * Elements that glide from `from` into `to`: same `morphKey` (set by the
 * motion director, the AI, or by duplicating a slide). Each key pairs once.
 */
export function morphPairs(from: Slide, to: Slide): MorphPair[] {
  const pairs: MorphPair[] = [];
  const used = new Set<string>();
  for (const a of from.elements) {
    if (!a.morphKey) continue;
    const b = to.elements.find((e) => e.morphKey === a.morphKey && e.type === a.type && !used.has(e.id));
    if (!b) continue;
    used.add(b.id);
    pairs.push({ from: a.id, to: b.id });
  }
  return pairs;
}

/**
 * FLIP transform that makes the incoming element start where the outgoing
 * one was. Text scales uniformly — by font-size ratio when given, else by
 * width — so letters never stretch.
 */
export function flipFrom(fromRect: Rect, toRect: Rect, uniform: boolean, textScale?: number): string {
  // Text resizes by font size (so a big title visibly shrinks into a smaller one); boxes by their size.
  const sx = textScale ?? (toRect.width ? fromRect.width / toRect.width : 1);
  const sy = toRect.height ? fromRect.height / toRect.height : 1;
  const dx = fromRect.left - toRect.left;
  const dy = fromRect.top - toRect.top;
  const scale = uniform ? `scale(${round(sx)})` : `scale(${round(sx)}, ${round(sy)})`;
  return `translate(${round(dx)}px, ${round(dy)}px) ${scale}`;
}
export type Rect = { left: number; top: number; width: number; height: number };
const round = (n: number) => Math.round(n * 1000) / 1000;

// --- Build effects ---------------------------------------------------------------------

/** Hidden-state style for an element (or list line) that hasn't appeared yet. */
export function hiddenStyle(effect: NonNullable<SlideElement["build"]>["effect"]): { opacity: number; transform?: string; clipPath?: string } {
  switch (effect) {
    case "rise": return { opacity: 0, transform: "translateY(3cqw)" };
    case "scale": return { opacity: 0, transform: "scale(0.86)" };
    case "wipe": return { opacity: 0, clipPath: "inset(0 100% 0 0)" };
    case "fade": return { opacity: 0 };
  }
}

/** Build reveal speed per style and tier, in ms. */
export function buildDurationMs(style: MotionStyle, tier: MotionTier): number {
  if (tier === "reduced") return 150;
  const base = style === "cinematic" ? 650 : style === "subtle" ? 350 : 500;
  return tier === "lite" ? Math.round(base * 0.8) : base;
}
