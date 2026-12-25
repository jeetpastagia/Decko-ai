"use client";

import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minimize, NotebookText, X } from "lucide-react";
import { deckTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { keyToAction, startIndexFromSearch } from "@/features/present/state";
import { browserMotionTier, stepsPerSlide, worldActive } from "@/features/motion/engine";
import { MotionStage } from "./MotionStage";
import { usePresentation } from "./usePresentation";
import type { WorldStageProps } from "./WorldStage";

/** Flat stage used while the 3D code downloads, or if it can't load. */
function FlatStage({ deck, theme, index, step, tier, label, endContent }: WorldStageProps) {
  return <MotionStage deck={deck} theme={theme} index={index} step={step} tier={tier} label={label} endScreen={<div className="grid aspect-video place-items-center bg-black text-center text-white">{endContent}</div>} />;
}
/** 3D world mode (Sprint 9): Three.js only downloads for decks that use it. */
const WorldStage = lazy(() => import("./WorldStage").catch(() => ({ default: FlatStage })));

const IDLE_MS = 2500;
const controlBtn = "grid h-9 w-9 place-items-center rounded-full border-0 bg-transparent text-white/85 transition-colors hover:bg-white/15 hover:text-white";

/** Opens the speaker's window (notes, next slide, timer). */
export function openSpeakerView(cloudId?: string) {
  const url = cloudId ? `/present/notes?id=${encodeURIComponent(cloudId)}` : "/present/notes";
  window.open(url, "decko-speaker-view", "popup,width=1200,height=760");
}

/**
 * Audience view: one slide, scaled to fill the screen. Keyboard, click and
 * on-screen controls; F for full screen, S for speaker view, Esc to exit.
 */
export function Presenter({ deck, cloudId, exitTo, speakerView = true }: { deck: PresentationDocument; cloudId?: string; /** Where Esc goes (samples go back to Home). */ exitTo?: string; /** Off for shared links: viewers have no notes. */ speakerView?: boolean }) {
  const exitHref = exitTo ?? (cloudId ? `/editor?id=${encodeURIComponent(cloudId)}` : "/editor");
  const total = deck.slides.length;
  const theme = deckTheme(deck);
  // The end screen says "Thank you" unless the deck's own last slide already does.
  const endsWithThanks = useMemo(() => {
    const last = deck.slides.at(-1);
    return Boolean(last?.elements.some((e) => e.type === "text" && /thank|danke|merci|gracias|obrigad|grazie|धन्यवाद|ありがとう|谢谢|شكر/i.test(e.content)));
  }, [deck]);
  const [initialIndex] = useState(() => startIndexFromSearch(window.location.search, total));
  const steps = useMemo(() => stepsPerSlide(deck), [deck]);
  const [tier] = useState(browserMotionTier);
  const [state, dispatch] = usePresentation(steps, initialIndex);
  const [idle, setIdle] = useState(false);
  const [hint, setHint] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  /** Phones: where a touch started, and whether it became a swipe (so the tap doesn't also advance). */
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    window.location.assign(exitHref);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void rootRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  useEffect(() => {
    const t = window.setTimeout(() => setHint(false), 4000);
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => { window.clearTimeout(t); document.removeEventListener("fullscreenchange", onFs); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const action = keyToAction(e.key);
      if (action) { e.preventDefault(); dispatch(action); return; }
      if (e.key === "f" || e.key === "F") { e.preventDefault(); toggleFullscreen(); }
      else if (speakerView && (e.key === "s" || e.key === "S")) { e.preventDefault(); openSpeakerView(cloudId); }
      else if (e.key === "Escape" && !document.fullscreenElement) { e.preventDefault(); exit(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
  };
  useEffect(() => () => window.clearTimeout(idleTimer.current), []);

  const ended = state.index >= total;
  const builds = ended ? 0 : steps[state.index];
  const endContent: ReactNode = (
    <div>
      {!endsWithThanks && <p className="m-0 mb-3 text-[clamp(32px,6vw,84px)] font-extrabold tracking-tight">Thank you</p>}
      <p className="m-0 text-[clamp(16px,2vw,28px)] opacity-80">End of presentation</p>
      <p className="m-0 mt-2 text-[13px] opacity-60">Click or press Esc to exit</p>
    </div>
  );
  const stageProps: WorldStageProps = { deck, theme, index: state.index, step: state.step, tier, label: (i) => `Slide ${i + 1} of ${total}`, endContent };

  return (
    <div
      ref={rootRef}
      onMouseMove={wake}
      onClick={() => { if (swiped.current) { swiped.current = false; return; } if (ended) exit(); else dispatch({ type: "next" }); }}
      onTouchStart={(e) => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; wake(); }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        // Swipe left → next, swipe right → back (taps still go to the next step).
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          swiped.current = true;
          window.setTimeout(() => { swiped.current = false; }, 400);
          dispatch({ type: dx < 0 ? "next" : "prev" });
        }
      }}
      className="fixed inset-0 grid place-items-center bg-black select-none"
      style={{ cursor: idle ? "none" : "default" }}
    >
      <div style={{ width: "min(100vw, calc(100vh * 16 / 9))" }}>
        {worldActive(deck, tier) ? (
          <Suspense fallback={<FlatStage {...stageProps} />}>
            <WorldStage {...stageProps} />
          </Suspense>
        ) : (
          <FlatStage {...stageProps} />
        )}
      </div>

      <div aria-hidden className={`fixed inset-x-0 bottom-0 z-20 h-[3px] bg-white/10 transition-opacity ${idle || state.black ? "opacity-0" : "opacity-100"}`}>
        <div className="h-full bg-[#8b6cff] transition-[width] duration-300" style={{ width: `${(Math.min(state.index + 1, total) / total) * 100}%` }} />
      </div>

      {state.black && <div aria-label="Screen paused (press B to resume)" role="status" className="fixed inset-0 bg-black" />}

      <p role="status" aria-live="polite" className="sr-only">{ended ? "End of presentation" : `Slide ${state.index + 1} of ${total}`}</p>

      {hint && !ended && (
        <>
          <p className="pointer-events-none fixed top-4 left-1/2 m-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-4 py-2 text-[12px] text-white/85 [@media(pointer:coarse)]:hidden">
            → / Space next · ← back · F full screen{speakerView ? " · S speaker notes" : ""} · B black screen · Esc exit
          </p>
          <p className="pointer-events-none fixed top-4 left-1/2 m-0 hidden -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-4 py-2 text-[12px] text-white/85 [@media(pointer:coarse)]:block">
            Tap or swipe to move<span className="[@media(orientation:landscape)]:hidden"> · turn your phone sideways</span>
          </p>
        </>
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        className={`fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-[#111111d9] px-2 py-1.5 text-white shadow-[0_18px_40px_-12px_#000] backdrop-blur-md transition-opacity ${idle ? "pointer-events-none opacity-0" : "opacity-100"}`}
        role="toolbar"
        aria-label="Presentation controls"
      >
        <button type="button" className={controlBtn} aria-label="Previous slide" onClick={() => dispatch({ type: "prev" })}><ChevronLeft size={18} /></button>
        <span className="min-w-[64px] text-center text-[13px] tabular-nums">
          {Math.min(state.index + 1, total)} / {total}
          {builds > 0 && <span className="ml-1.5 text-white/55" aria-label={`Build ${state.step} of ${builds}`}>· {state.step}/{builds}</span>}
        </span>
        <button type="button" className={controlBtn} aria-label="Next slide" onClick={() => dispatch({ type: "next" })}><ChevronRight size={18} /></button>
        <span className="mx-1 h-5 w-px bg-white/15" />
        {speakerView && <button type="button" className={controlBtn} aria-label="Open speaker view (S)" title="Speaker view: notes, next slide, timer (S)" onClick={() => openSpeakerView(cloudId)}><NotebookText size={16} /></button>}
        <button type="button" className={controlBtn} aria-label={fullscreen ? "Exit full screen (F)" : "Full screen (F)"} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}</button>
        <button type="button" className={controlBtn} aria-label="Exit presentation (Esc)" onClick={exit}><X size={16} /></button>
      </div>
    </div>
  );
}
