import type { ColorToken, LibraryModel, ModelSource } from "@/slide-engine/schema";

/** Names and default descriptions of the built-in models. No three.js here: safe to import anywhere. */
export const modelCatalog: Record<LibraryModel, { name: string; alt: string }> = {
  globe: { name: "Globe", alt: "A turning globe with lines of latitude and longitude" },
  planet: { name: "Planet", alt: "A planet with rings and a small moon" },
  dna: { name: "DNA", alt: "A DNA double helix" },
  atom: { name: "Atom", alt: "An atom with electrons orbiting the nucleus" },
  rocket: { name: "Rocket", alt: "A rocket" },
  gear: { name: "Gears", alt: "Two interlocking gears" },
  crystal: { name: "Crystal", alt: "A cluster of crystals" },
  bars: { name: "3D bar chart", alt: "A rising 3D bar chart" },
  knot: { name: "Knot", alt: "An abstract knot" },
  bulb: { name: "Light bulb", alt: "A glowing light bulb" }
};

/** Colours a built-in model is drawn with. */
export type ModelPalette = { main: string; second: string; neutral: string; dark: string };

const luminance = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6).padEnd(6, "0"), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** Theme colours → model colours. `token` is the main colour (accent by default). */
export function modelPalette(colors: Record<ColorToken, string>, token: ColorToken = "accent"): ModelPalette {
  const main = colors[token];
  const second = token === "accent2" ? colors.accent : colors.accent2;
  const darkTheme = luminance(colors.background) < 0.45;
  return {
    main,
    second: second.toLowerCase() === main.toLowerCase() ? colors.muted : second,
    // Light parts (lines, rings) are pale on dark themes and mid-grey on light ones, so they always show.
    neutral: darkTheme ? "#e9e7f2" : "#a9a5bf",
    dark: darkTheme ? "#2b2840" : "#3b3950"
  };
}

export function modelName(source: ModelSource): string {
  return source.kind === "library" ? modelCatalog[source.model].name : source.name;
}
