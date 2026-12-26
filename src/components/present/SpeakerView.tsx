"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, LogOut, Maximize, Minimize, Minus, MonitorOff, Monitor, Pause, Play, Plus, RotateCcw, Timer } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { formatElapsed, keyToAction } from "@/features/present/state";
import { deckStyle, stepsPerSlide } from "@/features/motion/engine";
import { usePresentation } from "./usePresentation";

const btn = "pv-button";
const label = "m-0 mb-2.5 text-[11px] font-bold uppercase tracking-[1.2px] text-white/50";

/**
 * Presenter view (v3 redesign part 3, UI PDF p10): the current slide large, the next slide,
 * speaker notes, timer and clock. Stays in sync with the audience window (/present) of the same browser.
 */
export function SpeakerView({ deck, exitHref = "/editor", source = "" }: { deck: PresentationDocument; /** deckSource() of this deck: syncs with its audience window. */ source?: string; /** Where "Exit" goes when this isn't a pop-up window. */ exitHref?: string }) {
  const total = deck.slides.length;
  const theme = deckTheme(deck);
  const steps = useMemo(() => stepsPerSlide(deck), [deck]);
  const style = deckStyle(deck);
  const [state, dispatch] = usePresentation(steps, 0, { syncKey: source || "local", follow: true });
  const [notesSize, setNotesSize] = useState(18);
  // Timer: accumulated ms while paused + start of the running stretch.
  const [timer, setTimer] = useState<{ base: number; since: number | null }>(() => ({ base: 0, since: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => { window.clearInterval(id); document.removeEventListener("fullscreenchange", onFs); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const action = keyToAction(e.key);
      if (action) { e.preventDefault(); dispatch(action); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    // A pop-up opened from the audience window closes; otherwise go back to the editor.
    if (window.opener) window.close();
    else window.location.assign(exitHref);
  };

  const elapsed = timer.base + (timer.since ? now - timer.since : 0);
  const running = timer.since !== null;
  const ended = state.index >= total;
  const current = deck.slides[Math.min(state.index, total - 1)];
  const next = deck.slides[state.index + 1];
  const builds = ended ? 0 : steps[state.index];
  const moreBuilds = builds > 0 && state.step < builds;
  const progress = Math.min(1, (Math.min(state.index, total - 1) + 1) / total);

  return (
    <main className="pv-root">
      <header className="pv-top">
        <button type="button" className="pv-back" aria-label="Exit presenter view" title="Exit presenter view" onClick={exit}><ArrowLeft size={18} /></button>
        <h1 className="m-0 text-[15px] font-bold text-white">Presenter view</h1>
        <span className="h-4 w-px bg-white/15" aria-hidden />
        <p className="m-0 min-w-0 flex-1 truncate text-[13px] text-white/60">{deck.title}</p>
        <span className="text-[13px] text-white/60 tabular-nums" aria-label="Current time">{new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      </header>
      <div className="pv-progress" aria-hidden><span style={{ width: `${progress * 100}%` }} /></div>

      <div className="pv-body">
        <section className="flex min-h-0 min-w-0 flex-col">
          <p className={label}>
            {ended ? "END OF PRESENTATION" : `CURRENT — SLIDE ${state.index + 1} OF ${total}`}
            {builds > 0 && <span className="pv-tag">BUILD {state.step} OF {builds}</span>}
            {state.black && <span className="pv-tag bg-[#e0455f]! text-white!">SCREEN PAUSED</span>}
          </p>
          <div className="pv-current">
            <SlideRenderer links slide={current} theme={theme} label={`Current slide ${Math.min(state.index + 1, total)}`} build={ended ? undefined : { step: state.step, style }} />
          </div>
          <p className={`${label} mt-5`}>All slides</p>
          <ol className="pv-strip" aria-label="All slides">
            {deck.slides.map((slide, i) => (
              <li key={slide.id}>
                <button type="button" aria-label={`Go to slide ${i + 1}`} aria-current={i === state.index ? "true" : undefined} onClick={() => dispatch({ type: "goto", index: i })}>
                  <span className="pointer-events-none block" aria-hidden><SlideRenderer slide={slide} theme={theme} /></span>
                  <small>{i + 1}</small>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <aside className="flex min-h-0 min-w-0 flex-col gap-5">
          <section>
            <p className={label}>{moreBuilds ? "Next click" : "Next slide"}</p>
            {moreBuilds ? (
              <div className="pv-next"><SlideRenderer slide={current} theme={theme} label={`Next: build ${state.step + 1} of ${builds}`} build={{ step: state.step + 1, style }} /></div>
            ) : next ? (
              <div className="pv-next"><SlideRenderer slide={next} theme={theme} label={`Next slide ${state.index + 2}`} /></div>
            ) : (
              <p className="pv-empty">{ended ? "—" : "This is the last slide."}</p>
            )}
          </section>
          <section className="flex min-h-0 flex-1 flex-col">
            <div className="mb-2.5 flex items-center justify-between">
              <p className={`${label} mb-0!`}>Speaker notes</p>
              <div className="flex gap-1">
                <button type="button" className="pv-mini" aria-label="Smaller notes text" onClick={() => setNotesSize((s) => Math.max(14, s - 2))}><Minus size={12} /></button>
                <button type="button" className="pv-mini" aria-label="Larger notes text" onClick={() => setNotesSize((s) => Math.min(40, s + 2))}><Plus size={12} /></button>
              </div>
            </div>
            <div className="pv-notes" style={{ fontSize: notesSize }} aria-label="Speaker notes">
              {ended ? "You're done — well presented!" : current.speakerNotes.trim() || <span className="text-white/40">No notes for this slide.</span>}
            </div>
          </section>
        </aside>
      </div>

      <footer className="pv-bottom">
        <div className="pv-timer" aria-label="Timer">
          <Timer size={16} className="text-white/60" aria-hidden />
          <span className="font-mono text-[17px] tabular-nums" role="timer" aria-label={`Elapsed ${formatElapsed(elapsed)}`}>{formatElapsed(elapsed)}</span>
          <button type="button" className="pv-mini" aria-label={running ? "Pause timer" : "Resume timer"}
            onClick={() => setTimer(running ? { base: elapsed, since: null } : { base: timer.base, since: Date.now() })}>
            {running ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button type="button" className="pv-mini" aria-label="Reset timer" onClick={() => setTimer({ base: 0, since: running ? Date.now() : null })}><RotateCcw size={13} /></button>
        </div>

        <div className="pv-nav">
          <button type="button" className={btn} onClick={() => dispatch({ type: "prev" })} disabled={state.index === 0}><ArrowLeft size={16} /> Previous</button>
          <span className="min-w-[64px] text-center text-[13px] text-white/75 tabular-nums">{Math.min(state.index + 1, total)} of {total}</span>
          <button type="button" className={`${btn} pv-primary`} onClick={() => dispatch({ type: "next" })} disabled={ended}>Next <ArrowRight size={16} /></button>
        </div>

        <div className="pv-tools">
          <button type="button" className={btn} aria-pressed={state.black} onClick={() => dispatch({ type: "toggle_black" })}>{state.black ? <Monitor size={16} /> : <MonitorOff size={16} />} {state.black ? "Show slide" : "Black screen"}</button>
          <button type="button" className={btn} onClick={toggleFullscreen}>{fullscreen ? <Minimize size={16} /> : <Maximize size={16} />} {fullscreen ? "Exit full screen" : "Full screen"}</button>
          <button type="button" className={btn} onClick={exit}><LogOut size={16} /> Exit</button>
        </div>
      </footer>
    </main>
  );
}
