import type { Brand, ColorToken, FontToken, PresentationDocument } from "../schema";
import { fonts as fontCatalog } from "../fonts";
import { contrastRatio } from "../validation/contrast";

export type Theme = {
  id: string;
  name: string;
  /** Short description shown in the theme picker. */
  description: string;
  colors: Record<ColorToken, string>;
  fonts: Record<FontToken, { css: string; pptx: string }>;
  /** Brand Kit logo and footer drawn on every slide (v3 Sprint 14). */
  brand?: { logo?: string; logoAspect?: number; footer?: string };
};

const fonts = {
  manrope: { css: "var(--font-manrope), 'Segoe UI', sans-serif", pptx: "Manrope" },
  dmSans: { css: "var(--font-dm-sans), 'Segoe UI', sans-serif", pptx: "DM Sans" },
  serif: { css: "var(--font-serif), Georgia, serif", pptx: "Georgia" },
  inter: { css: "var(--font-inter), 'Segoe UI', sans-serif", pptx: "Inter" }
};

/**
 * Theme catalog (P0 requires 8–12). Every theme must pass the contrast test in
 * tests/unit/themes.test.ts: text and muted on background/surface, onAccent on accent.
 */
export const themes: Theme[] = [
  {
    id: "midnight-violet",
    name: "Midnight Violet",
    description: "Dark, premium, violet accent",
    colors: { background: "#120f24", surface: "#1d1838", text: "#f5f3ff", muted: "#b9b3d9", accent: "#9b87ff", accent2: "#4dd6e6", onAccent: "#120f24" },
    fonts: { heading: fonts.manrope, body: fonts.dmSans }
  },
  {
    id: "paper-light",
    name: "Paper",
    description: "Clean white with violet accent",
    colors: { background: "#ffffff", surface: "#f4f2fb", text: "#181725", muted: "#5d5b70", accent: "#6a4ee6", accent2: "#0e8fa3", onAccent: "#ffffff" },
    fonts: { heading: fonts.manrope, body: fonts.dmSans }
  },
  {
    id: "ocean",
    name: "Ocean",
    description: "Deep blue with cyan highlights",
    colors: { background: "#0b1d33", surface: "#12304f", text: "#eef6ff", muted: "#a6bfd8", accent: "#38c5e8", accent2: "#7fe0b5", onAccent: "#06182b" },
    fonts: { heading: fonts.inter, body: fonts.inter }
  },
  {
    id: "sunrise",
    name: "Sunrise",
    description: "Warm cream with coral accent",
    colors: { background: "#fff8f0", surface: "#ffeedd", text: "#2b1d14", muted: "#6e5547", accent: "#c2410c", accent2: "#b45309", onAccent: "#ffffff" },
    fonts: { heading: fonts.serif, body: fonts.dmSans }
  },
  {
    id: "forest",
    name: "Forest",
    description: "Calm green, natural tones",
    colors: { background: "#f3f7f2", surface: "#e2ede0", text: "#142218", muted: "#4b5f4f", accent: "#2f7d4a", accent2: "#8a6d1f", onAccent: "#ffffff" },
    fonts: { heading: fonts.manrope, body: fonts.inter }
  },
  {
    id: "graphite",
    name: "Graphite",
    description: "Neutral charcoal, business-ready",
    colors: { background: "#1c1d21", surface: "#2a2c31", text: "#f2f2f3", muted: "#a9abb3", accent: "#f5b942", accent2: "#7aa2ff", onAccent: "#1c1d21" },
    fonts: { heading: fonts.inter, body: fonts.inter }
  },
  {
    id: "editorial",
    name: "Editorial",
    description: "Magazine serif on off-white",
    colors: { background: "#faf7f2", surface: "#efe9df", text: "#1a1a1a", muted: "#5a5650", accent: "#a3123a", accent2: "#1f4e79", onAccent: "#ffffff" },
    fonts: { heading: fonts.serif, body: fonts.serif }
  },
  {
    id: "neon",
    name: "Neon",
    description: "Bold black with electric accents",
    colors: { background: "#08080c", surface: "#16161f", text: "#ffffff", muted: "#b4b4c6", accent: "#c6ff3d", accent2: "#ff4fd8", onAccent: "#08080c" },
    fonts: { heading: fonts.manrope, body: fonts.dmSans }
  }
];

export const defaultThemeId = "midnight-violet";

export function getTheme(themeId: string): Theme {
  return themes.find((theme) => theme.id === themeId) ?? themes.find((theme) => theme.id === defaultThemeId)!;
}

/** Readable text colour on a custom accent: white or near-black, whichever contrasts more. */
export function textOn(color: string): string {
  return contrastRatio(color, "#ffffff") >= contrastRatio(color, "#111111") ? "#ffffff" : "#111111";
}

/** The theme with a Brand Kit applied: brand accents and fonts, plus the logo and footer to draw. */
export function brandTheme(theme: Theme, brand: Brand | undefined): Theme {
  if (!brand) return theme;
  const accent = brand.accent ?? theme.colors.accent;
  const overlay = {
    ...(brand.logo && brand.showLogo !== false ? { logo: brand.logo, ...(brand.logoWidth && brand.logoHeight ? { logoAspect: brand.logoWidth / brand.logoHeight } : {}) } : {}),
    ...(brand.footer && brand.showFooter !== false ? { footer: brand.footer } : {})
  };
  return {
    ...theme,
    colors: { ...theme.colors, accent, accent2: brand.accent2 ?? theme.colors.accent2, onAccent: brand.accent ? textOn(accent) : theme.colors.onAccent },
    fonts: {
      heading: brand.headingFont ? fontCatalog[brand.headingFont] : theme.fonts.heading,
      body: brand.bodyFont ? fontCatalog[brand.bodyFont] : theme.fonts.body
    },
    ...(overlay.logo || overlay.footer ? { brand: overlay } : {})
  };
}

/** The theme a deck is drawn with: its theme plus its brand. Use this, not getTheme(doc.themeId). */
export function deckTheme(doc: Pick<PresentationDocument, "themeId" | "brand">): Theme {
  return brandTheme(getTheme(doc.themeId), doc.brand);
}
