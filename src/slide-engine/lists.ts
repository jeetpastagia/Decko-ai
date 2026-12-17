/**
 * List marker styles. Markers are rendered explicitly (not via CSS list-style)
 * so the preview and the PowerPoint export use the same characters.
 */
export const bulletStyles = ["bullet", "circle", "square", "dash", "arrow", "check", "star", "diamond"] as const;
export const numberStyles = ["number", "number-paren", "letter", "letter-upper", "roman"] as const;
export const listStyles = ["none", ...bulletStyles, ...numberStyles] as const;
export type ListStyle = (typeof listStyles)[number];

export const bulletChars: Record<(typeof bulletStyles)[number], string> = {
  bullet: "•", circle: "◦", square: "▪", dash: "–", arrow: "→", check: "✓", star: "★", diamond: "◆"
};

export const listStyleLabels: Record<ListStyle, string> = {
  none: "None",
  bullet: "• Bullet", circle: "◦ Circle", square: "▪ Square", dash: "– Dash", arrow: "→ Arrow", check: "✓ Check", star: "★ Star", diamond: "◆ Diamond",
  number: "1. 2. 3.", "number-paren": "1) 2) 3)", letter: "a. b. c.", "letter-upper": "A. B. C.", roman: "i. ii. iii."
};

function toRoman(n: number): string {
  const table: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let out = "";
  for (const [value, sym] of table) while (n >= value) { out += sym; n -= value; }
  return out;
}

function toLetters(n: number): string {
  let out = "";
  while (n > 0) { n -= 1; out = String.fromCharCode(97 + (n % 26)) + out; n = Math.floor(n / 26); }
  return out;
}

export const isListStyle = (style: ListStyle | undefined): style is Exclude<ListStyle, "none"> => Boolean(style && style !== "none");
export const isNumbered = (style: ListStyle | undefined) => (numberStyles as readonly string[]).includes(style ?? "");

/** Marker text for the item at `index` (0-based). */
export function listMarker(style: Exclude<ListStyle, "none">, index: number): string {
  const n = index + 1;
  switch (style) {
    case "number": return `${n}.`;
    case "number-paren": return `${n})`;
    case "letter": return `${toLetters(n)}.`;
    case "letter-upper": return `${toLetters(n).toUpperCase()}.`;
    case "roman": return `${toRoman(n)}.`;
    default: return bulletChars[style];
  }
}
