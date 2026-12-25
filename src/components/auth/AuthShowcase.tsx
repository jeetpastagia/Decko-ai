"use client";

import { useMemo } from "react";
import { samples } from "@/slide-engine/fixtures/sample-decks";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckTheme } from "@/slide-engine/themes";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";

const chips: [string, string][] = [["AI outline in seconds", "#a48dff"], ["Motion & 3D worlds", "#ff7ac0"], ["PowerPoint & PDF export", "#ffb86b"]];

/**
 * Right side of the sign-in screens (UI PDF p1–p2): real Decko sample slides floating
 * in 3D, in Decko's own words — never mock company names.
 */
export function AuthShowcase() {
  const cards = useMemo(() => {
    const pick = (id: string, index: number) => {
      const deck = samples.find((s) => s.id === id)!.deck();
      return { slide: deck.slides[Math.min(index, deck.slides.length - 1)], theme: deckTheme(deck) };
    };
    return [pick("demo", 0), pick("report", 3), pick("lesson", 2)];
  }, []);
  return (
    <aside className="auth-showcase" aria-hidden>
      <div className="auth-showcase-copy">
        <p className="auth-showcase-title">Ideas, <span className="auth-accent">beautifully presented.</span></p>
        <p className="auth-showcase-sub">Describe an idea. Decko writes the slides, designs them and brings them to life with motion and 3D.</p>
        <div className="auth-chips">
          {chips.map(([label, dot]) => <span key={label} className="auth-chip" style={{ "--dot": dot } as React.CSSProperties}><i />{label}</span>)}
        </div>
      </div>
      <div className="auth-stack">
        {cards.map(({ slide, theme }, i) => (
          <div key={i} className={`auth-card auth-card-${i + 1}`}>
            <ModelMode mode="off"><SlideRenderer slide={slide} theme={theme} /></ModelMode>
          </div>
        ))}
      </div>
    </aside>
  );
}
