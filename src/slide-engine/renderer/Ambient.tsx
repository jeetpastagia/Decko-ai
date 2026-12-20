"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { AmbientKind } from "../schema";
import type { MotionTier } from "@/features/motion/engine";

/**
 * Living background (v2, Sprint 8): slow, theme-coloured movement behind the
 * slide's content while presenting. Soft radial gradients only (no blur
 * filters) and transform/opacity animation, so it stays cheap on older
 * laptops. Low opacity keeps text contrast. Reduced motion → a still image.
 * Every slide's layer shares one clock, so the movement continues smoothly
 * across slide changes instead of restarting.
 */
const blob = (color: string, alpha: number): CSSProperties => ({
  position: "absolute",
  borderRadius: "50%",
  background: `radial-gradient(closest-side, color-mix(in srgb, var(--deck-${color}) ${alpha}%, transparent), transparent)`,
  willChange: "transform, opacity"
});

/**
 * Drift: soft bokeh lights (blurred-looking discs made from radial gradients,
 * no filters) that rise slowly and sway. A few large, very faint ones for depth,
 * more small ones. Deterministic, so every render matches.
 */
const particles = Array.from({ length: 12 }, (_, i) => {
  const big = i % 4 === 0;
  return {
    left: (i * 37 + 7) % 94,
    size: big ? 7 + (i % 3) * 1.5 : 1.6 + ((i * 7) % 5) * 0.45,
    alpha: big ? 16 : 34,
    duration: (big ? 38 : 26) + ((i * 13) % 11),
    delay: -((i * 5.3) % 34),
    sway: (i % 2 ? 1 : -1) * (1.5 + (i % 3)),
    color: i % 3 === 0 ? "accent2" : "accent"
  };
});

export function Ambient({ kind, tier }: { kind: AmbientKind; tier: MotionTier }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = tier === "reduced";

  // Shared clock: offset each animation by the time already elapsed on the page.
  useLayoutEffect(() => {
    if (still || !ref.current) return;
    const now = performance.now() / 1000;
    for (const el of ref.current.querySelectorAll<HTMLElement>("[data-ambient-part]")) {
      const period = Number(el.dataset.period) || 1;
      const own = Number(el.dataset.delay) || 0;
      el.style.animationDelay = `${own - (now % period)}s`;
    }
  }, [still, kind]);

  if (kind === "none") return null;
  const anim = (name: string, seconds: number, extra = "ease-in-out infinite alternate"): CSSProperties =>
    still ? {} : { animation: `${name} ${seconds}s ${extra}` };

  return (
    <div ref={ref} aria-hidden data-ambient={kind} style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {kind === "aurora" && (
        <>
          <div data-ambient-part data-period={48} style={{ ...blob("accent", 30), left: "-20%", top: "-35%", width: "80%", height: "120%", ...anim("decko-aurora-a", 24) }} />
          {tier !== "lite" && (
            <div data-ambient-part data-period={60} style={{ ...blob("accent2", 24), right: "-25%", bottom: "-45%", width: "85%", height: "130%", ...anim("decko-aurora-b", 30) }} />
          )}
        </>
      )}
      {kind === "glow" && (
        <div data-ambient-part data-period={18} style={{ ...blob("accent", 26), right: "-12%", top: "8%", width: "62%", height: "110%", ...anim("decko-glow", 9) }} />
      )}
      {kind === "drift" &&
        particles.slice(0, tier === "lite" ? 6 : particles.length).map((p, i) => (
          <div key={i} data-ambient-part data-period={p.duration} data-delay={p.delay}
            style={{
              position: "absolute",
              left: `${p.left}%`,
              top: still ? `${(i * 29) % 90}%` : "100%",
              width: `${p.size}cqw`,
              height: `${p.size}cqw`,
              marginLeft: `${-p.size / 2}cqw`,
              borderRadius: "50%",
              background: `radial-gradient(closest-side, color-mix(in srgb, var(--deck-${p.color}) ${p.alpha}%, transparent), color-mix(in srgb, var(--deck-${p.color}) ${Math.round(p.alpha * 0.45)}%, transparent) 55%, transparent)`,
              ["--sway" as string]: `${p.sway}cqw`,
              willChange: "transform, opacity",
              ...(still ? { opacity: 0.7 } : { animation: `decko-drift ${p.duration}s linear infinite`, animationDelay: `${p.delay}s` })
            }}
          />
        ))}
    </div>
  );
}
