import type { Theme } from "../themes";

/** "#rrggbb" → [r, g, b]. Anything else falls back to mid grey. */
function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (c: [number, number, number]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;

/** Mix two colours: t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

/**
 * Series colours from the theme: accent, accent2, then blends of them with the
 * text and background colours, so every chart matches its deck and theme
 * changes recolour it. Stable order: series 1 is always the accent.
 */
export function seriesColors(theme: Theme, count: number): string[] {
  const { accent, accent2, text, background } = theme.colors;
  const base = [
    accent,
    accent2,
    mix(accent, text, 0.45),
    mix(accent2, text, 0.45),
    mix(accent, background, 0.45),
    mix(accent2, background, 0.45),
    mix(accent, accent2, 0.5),
    mix(text, background, 0.35)
  ];
  return Array.from({ length: Math.max(0, count) }, (_, i) => (i < base.length ? base[i] : mix(base[i % base.length], background, 0.25 * Math.floor(i / base.length))));
}

/** Black or white text, whichever reads better on `fill`. */
export function readableOn(fill: string): string {
  const [r, g, b] = rgb(fill).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#111111" : "#ffffff";
}
