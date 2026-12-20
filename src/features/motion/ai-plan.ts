/**
 * AI motion plan (v2, Sprint 8): "ask in words". The browser sends a compact,
 * text-only description of the deck (element refs like "e3", no ids, no
 * geometry beyond left/right), the AI answers with a typed plan, and the
 * browser turns it into one undoable `apply_motion_plan` operation.
 * Everything the AI says is validated and clamped; unknown refs are ignored.
 */
import { z } from "zod";
import {
  AmbientKind, buildEffects, MotionStyle, transitionKinds, WorldKind,
  type ElementBuild, type PresentationDocument, type SlideElement, type SlideTransition
} from "@/slide-engine/schema";
import { listLines } from "./engine";

export const MAX_PLAN_SLIDES = 60;
export const MAX_PLAN_ELEMENTS = 20;
/** Clicks per slide the AI may use (more than this tires the audience). */
export const MAX_AI_CLICKS = 8;

const elementKinds = ["title", "subtitle", "body", "list", "label", "caption", "card", "other"] as const;

/** Body of POST /api/generations/motion. */
export const MotionPlanRequest = z.object({
  instruction: z.string().trim().min(2, "Describe the motion you'd like.").max(300),
  currentStyle: MotionStyle,
  currentWorld: WorldKind.default("off"),
  deckTitle: z.string().trim().max(200).default(""),
  slides: z
    .array(
      z.object({
        layout: z.string().max(30),
        notes: z.string().max(600).default(""),
        elements: z
          .array(
            z.object({
              ref: z.string().regex(/^e\d{1,2}$/),
              kind: z.enum(elementKinds),
              text: z.string().max(140).default(""),
              lines: z.number().int().min(0).max(20).optional(),
              side: z.enum(["left", "right", "full"])
            })
          )
          .max(MAX_PLAN_ELEMENTS)
      })
    )
    .min(1)
    .max(MAX_PLAN_SLIDES)
});
export type MotionPlanRequest = z.infer<typeof MotionPlanRequest>;

/** What the model answers. Lenient (strings, any numbers); `cleanAIPlan` clamps it. */
export const AIMotionPlan = z.object({
  summary: z.string(),
  style: MotionStyle,
  ambient: AmbientKind,
  world: WorldKind,
  slides: z.array(
    z.object({
      slide: z.number(),
      transition: z.enum(transitionKinds),
      speed: z.enum(["default", "fast", "normal", "slow"]),
      builds: z.array(z.object({ ref: z.string(), click: z.number(), effect: z.enum(buildEffects), onePerLine: z.boolean().optional() }))
    })
  )
});
export type AIMotionPlan = z.infer<typeof AIMotionPlan>;

/** A plan bound to real slide/element ids, ready for the `apply_motion_plan` operation. */
export const ResolvedMotionPlan = z.object({
  style: MotionStyle,
  ambient: AmbientKind,
  world: WorldKind.optional(),
  slides: z
    .array(
      z.object({
        slideId: z.string(),
        transition: z.object({ kind: z.enum(transitionKinds), durationMs: z.number().int().min(150).max(2500).optional() }).nullable(),
        builds: z.record(z.string(), z.object({ step: z.number().int().min(1).max(30), effect: z.enum(buildEffects), byItem: z.boolean().optional() }))
      })
    )
    .max(200)
});
export type ResolvedMotionPlan = z.infer<typeof ResolvedMotionPlan>;

// --- Browser side: describe the deck ------------------------------------------

function kindOf(el: SlideElement): (typeof elementKinds)[number] | null {
  if (el.type === "text") {
    if (!el.content.trim()) return null;
    if (el.style.listStyle && el.style.listStyle !== "none") return "list";
    return el.role && (elementKinds as readonly string[]).includes(el.role) ? (el.role as (typeof elementKinds)[number]) : "other";
  }
  if (el.type === "shape") return el.shape === "roundedRectangle" && el.width >= 15 && el.height >= 15 ? "card" : null; // decorations stay put
  return "other";
}

const sideOf = (el: SlideElement) => {
  const centre = el.x + el.width / 2;
  return el.width > 60 ? "full" : centre < 45 ? "left" : centre > 55 ? "right" : "full";
};

/** Compact deck description for the AI, plus the ref → element id map per slide. */
export function motionPlanInput(doc: PresentationDocument, instruction: string): { body: MotionPlanRequest; refs: { slideId: string; ids: Map<string, string> }[] } {
  const refs: { slideId: string; ids: Map<string, string> }[] = [];
  const slides = doc.slides.slice(0, MAX_PLAN_SLIDES).map((slide) => {
    const ids = new Map<string, string>();
    const elements: MotionPlanRequest["slides"][number]["elements"] = [];
    for (const el of slide.elements) {
      const kind = kindOf(el);
      if (!kind || elements.length >= MAX_PLAN_ELEMENTS) continue;
      const ref = `e${elements.length + 1}`;
      ids.set(ref, el.id);
      const lines = listLines(el).length;
      elements.push({
        ref,
        kind,
        text: el.type === "text" ? el.content.replace(/\s+/g, " ").trim().slice(0, 140) : "",
        ...(lines > 1 ? { lines } : {}),
        side: sideOf(el)
      });
    }
    refs.push({ slideId: slide.id, ids });
    return { layout: slide.layoutId ?? "custom", notes: slide.speakerNotes.slice(0, 600), elements };
  });
  return {
    body: { instruction: instruction.trim().slice(0, 300), currentStyle: doc.motion?.style ?? "smooth", currentWorld: doc.motion?.world ?? "off", deckTitle: doc.title.slice(0, 200), slides },
    refs
  };
}

const speedMs: Record<AIMotionPlan["slides"][number]["speed"], number | undefined> = { default: undefined, fast: 400, normal: 700, slow: 1200 };

/** Bind an AI plan to the deck it was made for. Unknown slides/refs are dropped; clicks are made consecutive. */
export function resolveMotionPlan(doc: PresentationDocument, refs: { slideId: string; ids: Map<string, string> }[], plan: AIMotionPlan): ResolvedMotionPlan {
  const seen = new Set<number>();
  const slides: ResolvedMotionPlan["slides"] = [];
  for (const entry of plan.slides) {
    const index = Math.round(entry.slide) - 1;
    const ref = refs[index];
    if (!ref || seen.has(index)) continue;
    seen.add(index);
    const slide = doc.slides.find((s) => s.id === ref.slideId);
    if (!slide) continue;

    const transition: SlideTransition | null =
      entry.transition === "auto" && entry.speed === "default" ? null : { kind: entry.transition, ...(speedMs[entry.speed] ? { durationMs: speedMs[entry.speed] } : {}) };

    // Clicks → consecutive steps (1, 3, 7 → 1, 2, 3), leaving room for one-line-per-click lists.
    const wanted = entry.builds
      .map((b) => ({ ...b, id: ref.ids.get(b.ref) }))
      .filter((b): b is typeof b & { id: string } => Boolean(b.id) && Number.isFinite(b.click) && b.click >= 1);
    const clicks = [...new Set(wanted.map((b) => Math.round(b.click)))].sort((a, b) => a - b).slice(0, MAX_AI_CLICKS);
    const builds: Record<string, ElementBuild> = {};
    let cursor = 1;
    for (const click of clicks) {
      let width = 0; // a click whose builds were all dropped takes no step
      for (const b of wanted.filter((w) => Math.round(w.click) === click)) {
        if (builds[b.id]) continue;
        const el = slide.elements.find((e) => e.id === b.id);
        if (!el || (el.type === "text" && el.role === "title" && slide.layoutId !== "stat")) continue; // titles stay put
        const lines = el ? listLines(el).length : 0;
        const byItem = Boolean(b.onePerLine) && lines > 1;
        builds[b.id] = { step: Math.min(30, cursor), effect: b.effect, ...(byItem ? { byItem: true } : {}) };
        width = Math.max(width, byItem ? lines : 1);
      }
      cursor += width;
    }
    slides.push({ slideId: slide.id, transition, builds });
  }
  return { style: plan.style, ambient: plan.ambient, world: plan.world, slides };
}
