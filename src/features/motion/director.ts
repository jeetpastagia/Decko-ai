/**
 * Motion director (v2, Sprint 7). Plans motion for a whole deck from its
 * structure: Smart Morph links between slides, and builds on slides that
 * benefit from them ("AI decides per slide" — owner decision 2026-12-19).
 * Deterministic and pure. Sprint 8 adds an AI-written plan that can also
 * follow the speaker notes; this stays as the fallback.
 */
import type { ElementBuild, MotionStyle, PresentationDocument, Slide, SlideElement } from "@/slide-engine/schema";
import { listLines } from "./engine";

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
      const cards = slide.elements.filter((e) => e.type === "shape" && e.shape === "roundedRectangle");
      for (const el of cards) builds.set(el.id, { step: el.x < 50 ? 1 : 2, effect: "fade" });
      break;
    }
    case "stat": {
      // The number lands first, then what it means.
      const context = slide.elements.filter((e) => e.type === "text" && (e.role === "subtitle" || e.role === "body"));
      for (const el of context) builds.set(el.id, { step: 1, effect });
      break;
    }
    default:
      break; // title, section, quote, closing: shown at once.
  }
  return builds;
}

/** Plans one slide (e.g. after "Rewrite this slide"), keeping its transition. */
export function directSlide(slide: Slide, style: MotionStyle): Slide {
  const builds = buildsFor(slide, style);
  return {
    ...slide,
    elements: slide.elements.map((el) => {
      const next = { ...el };
      delete next.build;
      delete next.morphKey;
      const key = style === "off" ? undefined : morphKeyFor(el, slide.layoutId);
      if (key) next.morphKey = key;
      const build = builds.get(el.id);
      if (build) next.build = build;
      return next;
    })
  };
}

/**
 * Returns a copy of `doc` with a motion plan for `style`. Replaces earlier
 * builds and morph links; slide transitions go back to "auto" so the style decides.
 */
export function directMotion(doc: PresentationDocument, style: MotionStyle): PresentationDocument {
  return {
    ...doc,
    motion: { style, plannedBy: "director" },
    slides: doc.slides.map((slide) => {
      const copy = directSlide(slide, style);
      delete copy.transition;
      return copy;
    })
  };
}
