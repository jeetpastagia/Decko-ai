/**
 * Motion director (v2, Sprint 7). Plans motion for a whole deck from its
 * structure: Smart Morph links between slides, and builds on slides that
 * benefit from them ("AI decides per slide" — owner decision 2026-12-19).
 * Deterministic and pure. Builds follow the speaker notes' order. The AI plan
 * (Sprint 8, ai-plan.ts) is applied on top of this; the director is the fallback.
 */
import type { ElementBuild, MotionStyle, PresentationDocument, Slide, SlideElement } from "@/slide-engine/schema";
import { listLines } from "./engine";
import { elementsOn, isItemLayout, itemContainers } from "@/slide-engine/layouts";
import { syncBuildsToNotes } from "./notes-sync";

const CONTENT_KEYS = new Set(["formula", "prompt", "prompt-rule"]);

/** Stable keys so the same kind of element glides from slide to slide. */
function morphKeyFor(el: SlideElement, layoutId: string): string | undefined {
  if (el.type === "text") {
    // On "big number" slides the title role holds the number; it shouldn't morph into a heading.
    if (el.role === "title") return layoutId === "stat" ? undefined : "title";
    if (el.role === "label" && el.style.fontSize <= 20) return "eyebrow";
    return undefined;
  }
  // Thin accent bars (title / closing layouts) link to each other.
  if (el.type === "shape" && el.shape === "rectangle" && el.height <= 2 && el.fillToken === "accent") return "accent-bar";
  return undefined;
}

function buildsFor(slide: Slide, style: MotionStyle): Map<string, ElementBuild> {
  const builds = new Map<string, ElementBuild>();
  if (style === "off" || style === "subtle") return builds;
  const effect: ElementBuild["effect"] = style === "cinematic" ? "rise" : "fade";
  const bodies = slide.elements.filter((e) => e.type === "text" && e.role === "body");

  switch (slide.layoutId) {
    case "bullets": {
      // Three or more points: one per click, so the audience listens instead of reading ahead.
      const list = bodies.find((e) => listLines(e).length >= 3);
      if (list) builds.set(list.id, { step: 1, effect: "rise", byItem: true });
      break;
    }
    case "two-column": {
      // Left side first, then the right side (headings travel with their lists).
      const sides = slide.elements.filter((e) => e.type === "text" && (e.role === "subtitle" || e.role === "body"));
      for (const el of sides) builds.set(el.id, { step: el.x < 50 ? 1 : 2, effect });
      // Panels and their header bars arrive with their side.
      const panels = slide.elements.filter((e) => e.type === "shape" && (e.shape === "roundedRectangle" || (e.shape === "rectangle" && e.y > 20 && e.height > 2)));
      for (const el of panels) builds.set(el.id, { step: el.x < 50 ? 1 : 2, effect: "fade" });
      break;
    }
    case "stat": {
      // The number lands first, then what it means.
      const context = slide.elements.filter((e) => e.type === "text" && (e.role === "subtitle" || e.role === "body"));
      for (const el of context) builds.set(el.id, { step: 1, effect });
      break;
    }
    default:
      // Cards, numbered rows, columns, terms, key numbers (v4 Sprint 18): one item per click,
      // each card arriving with everything on it.
      if (isItemLayout(slide.layoutId)) {
        itemContainers(slide).slice(0, 8).forEach((box, i) => {
          builds.set(box.id, { step: i + 1, effect: "fade" });
          for (const el of elementsOn(slide, box)) builds.set(el.id, { step: i + 1, effect });
        });
      }
      break; // title, section, quote, closing: shown at once.
  }
  return builds;
}

/** Plans one slide (e.g. after "Rewrite this slide"), keeping its transition. */
export function directSlide(slide: Slide, style: MotionStyle): Slide {
  const builds = buildsFor(slide, style);
  // Builds follow the order the speaker notes talk about things (Sprint 8).
  return syncBuildsToNotes({
    ...slide,
    elements: slide.elements.map((el) => {
      const next = { ...el };
      delete next.build;
      // Keys that say what an element holds (a worked example's formula, an audience prompt)
      // are content, not motion: layout switches and rewrites read them back (Sprint 22).
      const content = el.morphKey && CONTENT_KEYS.has(el.morphKey) ? el.morphKey : undefined;
      delete next.morphKey;
      const key = content ?? (style === "off" ? undefined : morphKeyFor(el, slide.layoutId));
      if (key) next.morphKey = key;
      const build = builds.get(el.id);
      if (build) next.build = build;
      return next;
    })
  });
}

/**
 * Returns a copy of `doc` with a motion plan for `style`. Replaces earlier
 * builds and morph links; slide transitions go back to "auto" so the style decides.
 */
export function directMotion(doc: PresentationDocument, style: MotionStyle): PresentationDocument {
  return {
    ...doc,
    motion: {
      style,
      plannedBy: "director",
      ...(doc.motion?.ambient ? { ambient: doc.motion.ambient } : {}),
      ...(doc.motion?.world ? { world: doc.motion.world } : {}),
      ...(doc.motion?.worldSpeed ? { worldSpeed: doc.motion.worldSpeed } : {})
    },
    slides: doc.slides.map((slide) => {
      const copy = directSlide(slide, style);
      delete copy.transition;
      return copy;
    })
  };
}
