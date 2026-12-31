/**
 * Equations and formulas as people write them on a board (v4 Sprint 22): "2Mg + O2 -> 2MgO"
 * becomes "2Mg + O₂ → 2MgO", "x^2" becomes "x²". Plain Unicode, so it looks the same in
 * the app, when presenting and in PowerPoint, and stays editable text.
 *
 * Only a chemical formula's own digits become subscripts (after an element symbol or a
 * closing bracket): the leading coefficient in "2MgO" and ordinary numbers stay as they are.
 * Used for the "formula" field and for lines that are clearly equations (they have an arrow).
 */
const ELEMENTS = new Set(
  ("H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe " +
    "Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr").split(" ")
);
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", n: "ⁿ" };

/** Whether a word (without its leading coefficient) is built only of element symbols, digits and brackets. */
function isFormulaBody(body: string): boolean {
  if (!/[A-Z]/.test(body) || !/\d/.test(body)) return false;
  let rest = body;
  while (rest) {
    const m = /^(?:[A-Z][a-z]?|\d+|[()[\]])/.exec(rest);
    if (!m) return false;
    // Every capital starts a real element symbol: "MP3" or "COVID19" are not formulas.
    if (/^[A-Z]/.test(m[0]) && !ELEMENTS.has(m[0])) return false;
    rest = rest.slice(m[0].length);
  }
  return true;
}

/** "Ca(OH)2" → "Ca(OH)₂"; "2H2O" → "2H₂O". Anything that isn't a formula is returned unchanged. */
export function chemicalWord(word: string): string {
  const m = /^(\d*)(.+)$/.exec(word);
  if (!m) return word;
  const [, coefficient, body] = m;
  if (!isFormulaBody(body)) return word;
  return coefficient + body.replace(/([A-Za-z)\]])(\d+)/g, (_, before: string, digits: string) => before + [...digits].map((d) => SUB[d]).join(""));
}

/** Arrows, powers and chemical formulas in one line or a few lines of an equation. */
export function formatFormula(text: string): string {
  return text
    .replace(/<-+>|<=>|⇄/g, "⇌")
    .replace(/-{1,2}>|=>/g, "→")
    .replace(/\^\(?([+\-−]?[0-9n]+[+\-]?)\)?/g, (_, p: string) => [...p].map((ch) => SUP[ch] ?? ch).join(""))
    // A word with its state symbol stays together: "H2O(l)" → "H₂O(l)".
    .replace(/\b\d*(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+/g, (w) => chemicalWord(w));
}

/** A line that reads as an equation: it has a reaction or result arrow. */
export const isEquationLine = (line: string) => /(?:-{1,2}>|=>|→|⇌|<=>)/.test(line);

/** Formats only the lines of a text that are equations; other lines are left exactly as written. */
export function formatEquationLines(text: string): string {
  return text.split("\n").map((line) => (isEquationLine(line) ? formatFormula(line) : line)).join("\n");
}

/**
 * Chemical formulas written inside ordinary sentences ("CaO plus H2O", "CuSO4 solution") get
 * their subscripts too. Only in teaching decks, and only words of two or more element symbols
 * with a digit, so "B2B", "MP3" or "V8" in other decks are never touched.
 */
export function formatChemicalWords(text: string): string {
  return text.replace(/\b\d*(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*){2,}\b/g, (w) => {
    const symbols = w.replace(/^\d+/, "").match(/[A-Z][a-z]?/g) ?? [];
    return symbols.length >= 2 ? chemicalWord(w) : w;
  });
}
