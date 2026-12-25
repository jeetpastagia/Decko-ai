"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, MonitorOff, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { formatElapsed, keyToAction } from "@/features/present/state";
import { deckStyle, stepsPerSlide } from "@/features/motion/engine";
import { usePresentation } from "./usePresentation";

const btn = "flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[13px] text-white hover:bg-white/15 disabled:opacity-35";

/**
 * Speaker's window: current and next slide, speaker notes, timer and clock.
 * Stays in sync with the audience window (/present) of the same browser.
 */
export function SpeakerView({ deck }: { deck: PresentationDocument }) {
  const total = deck.slides.length;
  const theme = deckTheme(deck);
  const steps = useMemo(() => stepsPerSlide(deck), [deck]);
  const style = deckStyle(deck);
  const [state, dispatch] = usePresentation(steps, 0);
  const [notesSize, setNotesSize] = useState(20);
  // Timer: accumulated ms while paused + start of the running stretch.
  const [timer, setTimer] = useState<{ base: number; since: number | null }>(() => ({ base: 0, since: Date.now() }));
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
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

  const elapsed = timer.base + (timer.since ? now - timer.since : 0);
  const running = timer.since !== null;
  const ended = state.index >= total;
  const current = deck.slides[Math.min(state.index, total - 1)];
  const next = deck.slides[state.index + 1];
  const builds = ended ? 0 : steps[state.index];
  const moreBuilds = builds > 0 && state.step < builds;

  return (
    <main className="flex h-screen flex-col gap-4 bg-[#14121f] p-5 text-white">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold text-white/80">{deck.title} — speaker view</h1>
        <div className="flex items-center gap-2" aria-label="Timer">
          <span className="font-mono text-[28px] tabular-nums" role="timer" aria-label={`Elapsed ${formatElapsed(elapsed)}`}>{formatElapsed(elapsed)}</span>
          <button type="button" className={btn} aria-label={running ? "Pause timer" : "Resume timer"}
            onClick={() => setTimer(running ? { base: elapsed, since: null } : { base: timer.base, since: Date.now() })}>
            {running ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" className={btn} aria-label="Reset timer" onClick={() => setTimer({ base: 0, since: running ? Date.now() : null })}><RotateCcw size={14} /></button>
        </div>
        <span className="text-[15px] text-white/60 tabular-nums" aria-label="Current time">{new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="min-h-0">
          <p className="m-0 mb-2 text-[12px] font-bold tracking-wide text-white/55">
            {ended ? "END OF PRESENTATION" : `CURRENT — SLIDE ${state.index + 1} OF ${total}`}
            {builds > 0 && <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-white/80">BUILD {state.step} OF {builds}</span>}
            {state.black && <span className="ml-2 rounded bg-[#e0455f] px-1.5 py-0.5 text-white">SCREEN PAUSED</span>}
          </p>
          <div className="overflow-hidden rounded-lg ring-2 ring-[#7c5cff]">
            <SlideRenderer links slide={current} theme={theme} label={`Current slide ${Math.min(state.index + 1, total)}`} build={ended ? undefined : { step: state.step, style }} />
          </div>
        </section>

        <section className="flex min-h-0 flex-col gap-4">
          <div>
            <p className="m-0 mb-2 text-[12px] font-bold tracking-wide text-white/55">{moreBuilds ? "NEXT CLICK" : "NEXT"}</p>
            {moreBuilds ? (
              <div className="w-3/4 overflow-hidden rounded-md opacity-90"><SlideRenderer slide={current} theme={theme} label={`Next: build ${state.step + 1} of ${builds}`} build={{ step: state.step + 1, style }} /></div>
            ) : next ? (
              <div className="w-3/4 overflow-hidden rounded-md opacity-90"><SlideRenderer slide={next} theme={theme} label={`Next slide ${state.index + 2}`} /></div>
            ) : (
              <p className="m-0 text-[13px] text-white/45">{ended ? "—" : "This is the last slide."}</p>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-2 flex items-center justify-between">
              <p className="m-0 text-[12px] font-bold tracking-wide text-white/55">SPEAKER NOTES</p>
              <div className="flex gap-1">
                <button type="button" className={btn} aria-label="Smaller notes text" onClick={() => setNotesSize((s) => Math.max(14, s - 2))}><Minus size={12} /></button>
                <button type="button" className={btn} aria-label="Larger notes text" onClick={() => setNotesSize((s) => Math.min(40, s + 2))}><Plus size={12} /></button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-white/5 p-4 leading-relaxed whitespace-pre-wrap" style={{ fontSize: notesSize }} aria-label="Speaker notes">
              {ended ? "You're done — well presented!" : current.speakerNotes.trim() || <span className="text-white/40">No notes for this slide.</span>}
            </div>
          </div>
        </section>
      </div>

      <footer className="flex items-center justify-center gap-2">
        <button type="button" className={btn} onClick={() => dispatch({ type: "prev" })} disabled={state.index === 0}><ChevronLeft size={16} /> Previous</button>
        <button type="button" className={btn} onClick={() => dispatch({ type: "next" })} disabled={ended}>Next <ChevronRight size={16} /></button>
        <button type="button" className={btn} aria-pressed={state.black} onClick={() => dispatch({ type: "toggle_black" })}><MonitorOff size={16} /> {state.black ? "Show slide" : "Black screen"}</button>
      </footer>
    </main>
  );
}
