/**
 * Extra fonts users can pick beyond the theme's heading/body fonts.
 * Each is self-hosted by next/font in app/layout.tsx under the CSS variable
 * below, and names a PowerPoint font for export (with a safe fallback).
 */
export const fontIds = [
  "inter", "manrope", "dm-sans", "poppins", "montserrat", "space-grotesk",
  "source-serif", "playfair", "lora", "merriweather", "jetbrains-mono", "caveat"
] as const;
export type FontId = (typeof fontIds)[number];

export type FontDefinition = { id: FontId; label: string; category: "Sans serif" | "Serif" | "Monospace" | "Handwriting"; css: string; pptx: string };

export const fonts: Record<FontId, FontDefinition> = {
  inter: { id: "inter", label: "Inter", category: "Sans serif", css: "var(--font-inter), 'Segoe UI', sans-serif", pptx: "Inter" },
  manrope: { id: "manrope", label: "Manrope", category: "Sans serif", css: "var(--font-manrope), 'Segoe UI', sans-serif", pptx: "Manrope" },
  "dm-sans": { id: "dm-sans", label: "DM Sans", category: "Sans serif", css: "var(--font-dm-sans), 'Segoe UI', sans-serif", pptx: "DM Sans" },
  poppins: { id: "poppins", label: "Poppins", category: "Sans serif", css: "var(--font-poppins), 'Segoe UI', sans-serif", pptx: "Poppins" },
  montserrat: { id: "montserrat", label: "Montserrat", category: "Sans serif", css: "var(--font-montserrat), 'Segoe UI', sans-serif", pptx: "Montserrat" },
  "space-grotesk": { id: "space-grotesk", label: "Space Grotesk", category: "Sans serif", css: "var(--font-space-grotesk), 'Segoe UI', sans-serif", pptx: "Space Grotesk" },
  "source-serif": { id: "source-serif", label: "Source Serif", category: "Serif", css: "var(--font-serif), Georgia, serif", pptx: "Georgia" },
  playfair: { id: "playfair", label: "Playfair Display", category: "Serif", css: "var(--font-playfair), Georgia, serif", pptx: "Playfair Display" },
  lora: { id: "lora", label: "Lora", category: "Serif", css: "var(--font-lora), Georgia, serif", pptx: "Lora" },
  merriweather: { id: "merriweather", label: "Merriweather", category: "Serif", css: "var(--font-merriweather), Georgia, serif", pptx: "Merriweather" },
  "jetbrains-mono": { id: "jetbrains-mono", label: "JetBrains Mono", category: "Monospace", css: "var(--font-mono), Consolas, monospace", pptx: "Consolas" },
  caveat: { id: "caveat", label: "Caveat", category: "Handwriting", css: "var(--font-caveat), 'Segoe Print', cursive", pptx: "Segoe Print" }
};
