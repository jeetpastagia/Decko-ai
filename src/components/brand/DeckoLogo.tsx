import { useId } from "react";

/**
 * The Decko AI logo mark: a geometric lowercase "d" with a spark, on a
 * rounded tile (owner's choice 2026-12-19, option 4 "Monogram d").
 *
 * Colours come from CSS variables so a future redesign can recolour it in one
 * place (globals.css :root): --logo-from / --logo-to (tile gradient) and
 * --logo-ink (the "d" and spark). The browser-tab icon is src/app/icon.svg —
 * keep its paths and colours in step with this file.
 */
export const LOGO_PATHS = {
  bowl: { cx: 28, cy: 38, r: 10.5, strokeWidth: 7 },
  stem: { x: 35, y: 13, width: 7, height: 36, rx: 3.5 },
  spark: "M20 11C21.08 15.92 21.08 15.92 26 17C21.08 18.08 21.08 18.08 20 23C18.92 18.08 18.92 18.08 14 17C18.92 15.92 18.92 15.92 20 11Z"
} as const;

export function DeckoLogo({ size = 32, className, title }: { size?: number; className?: string; title?: string }) {
  const gradientId = `decko-logo-${useId().replace(/:/g, "")}`;
  const { bowl, stem, spark } = LOGO_PATHS;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--logo-from, #8c72ff)" }} />
          <stop offset="1" style={{ stopColor: "var(--logo-to, #5a3fd6)" }} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${gradientId})`} />
      <circle cx={bowl.cx} cy={bowl.cy} r={bowl.r} fill="none" strokeWidth={bowl.strokeWidth} style={{ stroke: "var(--logo-ink, #fff)" }} />
      <rect x={stem.x} y={stem.y} width={stem.width} height={stem.height} rx={stem.rx} style={{ fill: "var(--logo-ink, #fff)" }} />
      <path d={spark} style={{ fill: "var(--logo-ink, #fff)" }} />
    </svg>
  );
}
