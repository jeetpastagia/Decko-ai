"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import type { Theme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { deckStyle, flipFrom, morphPairs, resolveTransition, revealSchedule, type MotionTier, type ResolvedTransition } from "@/features/motion/engine";

type Shown = { index: number; step: number; from: { index: number; step: number } | null; id: number };

/**
 * Audience stage (v2 motion): plays the transition between the slide that is
 * leaving and the one arriving — fade, slide, push, zoom or Smart Morph — using
 * the Web Animations API on transform/opacity only (GPU-friendly). Builds
 * inside a slide are handled by SlideRenderer's `build` prop.
 */
export function MotionStage({ deck, theme, index, step, tier, label, endScreen }: {
  deck: PresentationDocument;
  theme: Theme;
  index: number;
  step: number;
  tier: MotionTier;
  label: (i: number) => string;
  endScreen: ReactNode;
}) {
  const total = deck.slides.length;
  const style = deckStyle(deck);
  const [shown, setShown] = useState<Shown>({ index, step, from: null, id: 0 });
  const enterRef = useRef<HTMLDivElement>(null);
  const leaveRef = useRef<HTMLDivElement>(null);
  const running = useRef<Animation[]>([]);

  // Derive the transition from the change of slide (React's "adjust state while rendering" pattern).
  if (shown.index !== index) {
    setShown({ index, step, from: { index: shown.index, step: shown.step }, id: shown.id + 1 });
  } else if (shown.step !== step) {
    setShown({ ...shown, step });
  }

  useLayoutEffect(() => {
    const from = shown.from;
    if (!from) return;
    // A new change interrupts the previous transition: jump it to its end.
    for (const a of running.current) a.finish();
    running.current = [];

    const enter = enterRef.current;
    const leave = leaveRef.current;
    const done = () => setShown((s) => (s.id === shown.id ? { ...s, from: null } : s));
    if (!enter || !leave || typeof enter.animate !== "function") return done();

    const forward = shown.index > from.index;
    const adjacent = Math.abs(shown.index - from.index) === 1;
    const endInvolved = shown.index >= total || from.index >= total;
    // Going back plays the arriving slide's transition in reverse.
    const spec: ResolvedTransition = endInvolved || !adjacent
      ? { ...resolveTransition(deck, Math.min(shown.index, total - 1), tier), kind: style === "off" ? "none" : "fade" }
      : resolveTransition(deck, forward ? shown.index : from.index, tier);
    if (spec.kind === "none" || spec.durationMs === 0) return done();

    const d = spec.durationMs;
    const anims: Animation[] = [];
    const animate = (el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions = {}) => {
      anims.push(el.animate(frames, { duration: d, easing: spec.easing, fill: "both", ...opts }));
    };
    const dir = forward ? 1 : -1;

    switch (spec.kind) {
      case "fade":
        animate(leave, [{ opacity: 1 }, { opacity: 0 }], { easing: "ease-out" });
        animate(enter, [{ opacity: 0 }, { opacity: 1 }], { easing: "ease-out" });
        break;
      case "slide":
        animate(leave, [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: `translateX(${-12 * dir}%)` }]);
        animate(enter, [{ transform: `translateX(${100 * dir}%)` }, { transform: "translateX(0)" }]);
        break;
      case "push":
        animate(leave, [{ transform: "translateX(0)" }, { transform: `translateX(${-100 * dir}%)` }]);
        animate(enter, [{ transform: `translateX(${100 * dir}%)` }, { transform: "translateX(0)" }]);
        break;
      case "zoom":
        animate(leave, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: `scale(${forward ? 1.14 : 0.9})` }]);
        animate(enter, [{ opacity: 0, transform: `scale(${forward ? 0.9 : 1.14})` }, { opacity: 1, transform: "scale(1)" }]);
        break;
      case "morph": {
        const fromSlide = deck.slides[from.index];
        const toSlide = deck.slides[shown.index];
        const pairs = fromSlide && toSlide ? morphPairs(fromSlide, toSlide) : [];
        const paired = new Set(pairs.map((p) => p.to));
        // The outgoing slide floats above the new one (same theme background), so its pieces can dissolve in place.
        leave.style.zIndex = "2";
        const leaveRoot = leave.querySelector<HTMLElement>("[role=group]");
        if (leaveRoot) leaveRoot.style.background = "transparent";
        // The living background is already on the entering slide; don't draw it twice.
        const leaveAmbient = leave.querySelector<HTMLElement>("[data-ambient]");
        if (leaveAmbient) leaveAmbient.style.visibility = "hidden";
        for (const { from: fromId, to: toId } of pairs) {
          const a = leave.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(fromId)}"]`);
          const b = enter.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(toId)}"]`);
          if (!a || !b) continue;
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          const toEl = toSlide.elements.find((e) => e.id === toId);
          const fromEl = fromSlide.elements.find((e) => e.id === fromId);
          const isText = toEl?.type === "text";
          const ratio = isText && fromEl?.type === "text" ? fromEl.style.fontSize / toEl.style.fontSize : undefined;
          const sameLook = JSON.stringify({ ...fromEl, id: "", x: 0, y: 0, width: 0, height: 0 }) === JSON.stringify({ ...toEl, id: "", x: 0, y: 0, width: 0, height: 0 });
          if (sameLook) {
            // Identical element that moved or resized: one crisp copy glides into place.
            a.style.visibility = "hidden";
            animate(b, [{ transform: flipFrom(ra, rb, isText, ratio), transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }]);
          } else {
            // Different text or style: a hand-over, not a double exposure. The old one heads towards the
            // new place and is gone within the first third (moved only, never stretched, so it can't spill
            // off the slide); the new one arrives along the same path, appearing once the old has faded.
            const dx = rb.left - ra.left;
            const dy = rb.top - ra.top;
            animate(a, [{ transform: "none", opacity: 1 }, { transform: `translate(${dx * 0.35}px, ${dy * 0.35}px)`, opacity: 0 }], { duration: d * 0.35, easing: "ease-in" });
            animate(b, [
              { transform: flipFrom(ra, rb, isText, ratio), transformOrigin: "0 0", opacity: 0 },
              { opacity: 0, offset: 0.3 },
              { transform: "none", transformOrigin: "0 0", opacity: 1 }
            ]);
          }
        }
        // Everything else hands over: old content clears quickly, then the new content rises in,
        // so the two slides' text never sits on top of each other.
        const pairedFrom = new Set(pairs.map((p) => p.from));
        const clear = Math.min(d * 0.25, 240);
        for (const el of leave.querySelectorAll<HTMLElement>("[data-element-id]")) {
          if (pairedFrom.has(el.dataset.elementId ?? "")) continue;
          animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: clear, easing: "ease-in" });
        }
        for (const el of enter.querySelectorAll<HTMLElement>("[data-element-id]")) {
          if (paired.has(el.dataset.elementId ?? "")) continue;
          animate(el, [{ opacity: 0, transform: "translateY(1.2cqw)" }, { opacity: 1, transform: "none" }], { delay: clear * 0.9, duration: Math.max(200, d - clear * 0.9), easing: "cubic-bezier(.2,.7,.2,1)" });
        }
        break;
      }
    }

    running.current = anims;
    let cancelled = false;
    Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (cancelled) return;
        // Hide the outgoing slide before dropping the fill styles: cancelling puts its pieces back at
        // full opacity, and React removes the layer a frame or more later. Without this the old slide
        // flashes over the new one at the end of every morph (it sits on top during a morph).
        leave.style.visibility = "hidden";
        for (const a of anims) a.cancel(); // the final state is the normal render
        done();
      },
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [shown.id]); // eslint-disable-line react-hooks/exhaustive-deps -- runs once per slide change

  const layer = (i: number, s: number) =>
    i >= total ? endScreen : (
      <SlideRenderer links slide={deck.slides[i]} theme={theme} label={label(i)} build={{ step: s, style, tier }} ambient={style === "off" ? undefined : { kind: deck.motion?.ambient ?? "none", tier }} />
    );

  const leavingSteps = shown.from && shown.from.index < total ? Math.max(shown.from.step, 0) : 0;
  return (
    <div className="relative" style={{ containerType: "inline-size", overflow: "hidden" }}>
      <div ref={enterRef} style={{ position: "relative", zIndex: 1, willChange: shown.from ? "transform, opacity" : undefined }}>
        {/* The slide on screen shows its 3D models live (drag to turn); the leaving copy uses still pictures. */}
        <ModelMode mode="live" interactive>{layer(shown.index, shown.step)}</ModelMode>
      </div>
      {shown.from && (
        <div key={shown.id} ref={leaveRef} aria-hidden style={{ position: "absolute", inset: 0, zIndex: 0, pointerEvents: "none", willChange: "transform, opacity" }}>
          {layer(shown.from.index, shown.from.index < total ? Math.min(leavingSteps, revealSchedule(deck.slides[shown.from.index], style).total) : 0)}
        </div>
      )}
    </div>
  );
}
