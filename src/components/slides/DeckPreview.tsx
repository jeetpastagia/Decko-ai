"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { getTheme, themes } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";

/**
 * Read-only deck viewer: thumbnails, large slide, theme switcher, notes.
 * The full editor (Sprint 3) builds on the same SlideRenderer.
 */
type DeckPreviewProps = {
  deck: PresentationDocument;
  /** Small label next to the title, e.g. "DEMO DECK". */
  badge?: string;
  onThemeChange?: (themeId: string) => void;
};

export function DeckPreview({ deck, badge, onThemeChange }: DeckPreviewProps) {
  const [active, setActive] = useState(0);
  const [themeId, setThemeIdState] = useState(deck.themeId);
  const setThemeId = (id: string) => {
    setThemeIdState(id);
    onThemeChange?.(id);
  };
  const theme = getTheme(themeId);
  const total = deck.slides.length;
  const slide = deck.slides[active];
  const go = (delta: number) => setActive((i) => Math.min(total - 1, Math.max(0, i + delta)));

  return (
    <section aria-labelledby="deck-preview-heading" className="rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="deck-preview-heading" className="m-0 font-[family-name:var(--font-manrope)] text-[15px] font-bold tracking-tight">
            {deck.title}{badge && <span className="ml-2 rounded bg-[var(--ed-subtle)] px-1.5 py-0.5 align-middle text-[9px] font-bold tracking-wider text-[var(--ed-muted)]">{badge}</span>}
          </h2>
          <p className="m-0 mt-1 text-[11px] text-[var(--ed-muted)]">{total} slides · switch themes any time.</p>
        </div>
        <fieldset className="flex flex-wrap gap-1.5 border-0 p-0" aria-label="Theme">
          {themes.map((t) => (
            <button
              key={t.id}
              type="button"
              title={`${t.name} — ${t.description}`}
              aria-label={`${t.name} theme`}
              aria-pressed={t.id === themeId}
              onClick={() => setThemeId(t.id)}
              className={`h-7 w-7 rounded-full border-2 p-0 ${t.id === themeId ? "border-[var(--ed-accent)]" : "border-transparent"}`}
              style={{ background: `linear-gradient(135deg, ${t.colors.background} 50%, ${t.colors.accent} 50%)`, boxShadow: "inset 0 0 0 1px #0002" }}
            />
          ))}
        </fieldset>
      </div>

      <div className="grid gap-4 md:grid-cols-[140px_minmax(0,1fr)]">
        <ol className="order-2 m-0 flex list-none gap-2 overflow-x-auto p-0 md:order-1 md:max-h-[420px] md:flex-col md:overflow-y-auto md:pr-1" aria-label="Slides">
          {deck.slides.map((s, i) => (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-current={i === active ? "true" : undefined}
                aria-label={`Show slide ${i + 1}`}
                className={`block w-[120px] rounded-md border-2 bg-transparent p-0 md:w-full ${i === active ? "border-[var(--ed-accent)]" : "border-transparent hover:border-[var(--ed-accent-line)]"}`}
              >
                <div className="pointer-events-none overflow-hidden rounded" aria-hidden>
                  <SlideRenderer slide={s} theme={theme} label={`Slide ${i + 1} thumbnail`} />
                </div>
              </button>
            </li>
          ))}
        </ol>

        <div className="order-1 md:order-2">
          <div className="overflow-hidden rounded-lg shadow-[0_8px_30px_#1b173c26]">
            <SlideRenderer slide={slide} theme={theme} label={`Slide ${active + 1} of ${total}`} />
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--ed-muted)]">
            <span>{theme.name} · {slide.layoutId}</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => go(-1)} disabled={active === 0} aria-label="Previous slide" className="grid h-7 w-7 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] disabled:opacity-40"><ChevronLeft size={15} /></button>
              <span aria-live="polite">{active + 1} / {total}</span>
              <button type="button" onClick={() => go(1)} disabled={active === total - 1} aria-label="Next slide" className="grid h-7 w-7 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] disabled:opacity-40"><ChevronRight size={15} /></button>
            </div>
          </div>
          {slide.speakerNotes && (
            <p className="mt-2 rounded-md bg-[var(--ed-subtle)] p-2.5 text-[11px] text-[var(--ed-ink2)]"><b>Speaker notes:</b> {slide.speakerNotes}</p>
          )}
        </div>
      </div>
    </section>
  );
}
