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
  })
    // Gases written alone: "H2 for hydrogen and O2 for oxygen" (real deck).
    .replace(/\b(H|O|N|Cl|F|Br|I)([23])\b/g, (_, el: string, d: string) => el + SUB[d]);
}

/* ---------- Balanced equations (v4 Sprint 22, reviewer: "scientific accuracy") ---------- */

const PLAIN_DIGIT: Record<string, string> = Object.fromEntries(Object.entries(SUB).map(([d, s]) => [s, d]));
const plainDigits = (t: string) => [...t].map((ch) => PLAIN_DIGIT[ch] ?? ch).join("");

/** Atoms in one formula ("Ca(OH)2" → Ca 1, O 2, H 2), or undefined when it isn't a formula. */
export function atomsOf(formula: string): Map<string, number> | undefined {
  const text = plainDigits(formula).replace(/\((?:s|l|g|aq)\)$/, "");
  if (!/^[A-Z(]/.test(text)) return undefined;
  const stack: Map<string, number>[] = [new Map()];
  const add = (m: Map<string, number>, el: string, n: number) => m.set(el, (m.get(el) ?? 0) + n);
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^([A-Z][a-z]?)(\d*)/.exec(rest))) {
      if (!ELEMENTS.has(m[1])) return undefined;
      add(stack[stack.length - 1], m[1], Number(m[2] || 1));
    } else if (rest[0] === "(" || rest[0] === "[") {
      stack.push(new Map());
      m = /^./.exec(rest)!;
    } else if ((m = /^[)\]](\d*)/.exec(rest))) {
      if (stack.length < 2) return undefined;
      const group = stack.pop()!;
      for (const [el, n] of group) add(stack[stack.length - 1], el, n * Number(m[1] || 1));
    } else return undefined;
    i += m[0].length;
  }
  return stack.length === 1 && stack[0].size ? stack[0] : undefined;
}

type Term = { coefficient: number; formula: string; atoms: Map<string, number> };
const ARROW = /\s*(?:→|⇌|->|=>)\s*/;
/** "Heat", "Energy", "Light", "Catalyst" written as a term carry no atoms. */
const NOT_MATTER = /^(?:heat|energy|light|electricity|catalyst|sunlight|electric current)$/i;

function termsOf(side: string): Term[] | undefined {
  const out: Term[] = [];
  for (const raw of side.split(/\s+\+\s+/)) {
    const t = raw.trim().replace(/[.,;]+$/, "");
    if (NOT_MATTER.test(t)) continue;
    const m = /^(\d*)\s*(\S+)$/.exec(plainDigits(t));
    if (!m) return undefined;
    const atoms = atomsOf(m[2]);
    if (!atoms) return undefined;
    out.push({ coefficient: Number(m[1] || 1), formula: t.replace(/^[\d]+\s*/, ""), atoms });
  }
  return out.length ? out : undefined;
}

const FORMULA_TERM = String.raw`\d*(?:[A-Z][a-z]?[\d₀-₉]*|[(\[](?:[A-Z][a-z]?[\d₀-₉]*)+[)\]][\d₀-₉]*)+(?:\((?:s|l|g|aq)\))?`;
const SIDE = String.raw`(?:${FORMULA_TERM}|Heat|Energy|Light)(?:\s\+\s(?:${FORMULA_TERM}|Heat|Energy|Light))*`;
const EQUATION = new RegExp(String.raw`(?<![\w(])(${SIDE})(\s*(?:→|⇌|->|=>)\s*)(${SIDE})(?![\w])`, "g");

const balanced = (left: Term[], right: Term[], cl: number[], cr: number[]) => {
  const count = (terms: Term[], cs: number[]) => {
    const m = new Map<string, number>();
    terms.forEach((t, i) => t.atoms.forEach((n, el) => m.set(el, (m.get(el) ?? 0) + n * cs[i])));
    return m;
  };
  const a = count(left, cl);
  const b = count(right, cr);
  return a.size === b.size && [...a].every(([el, n]) => b.get(el) === n);
};

/** The smallest whole-number coefficients (1–8) that balance the terms, if any. */
function solve(left: Term[], right: Term[]): { cl: number[]; cr: number[] } | undefined {
  const n = left.length + right.length;
  if (n > 6) return undefined;
  let best: { cl: number[]; cr: number[]; sum: number } | undefined;
  const cs = new Array<number>(n).fill(1);
  const walk = (i: number) => {
    if (i === n) {
      const cl = cs.slice(0, left.length);
      const cr = cs.slice(left.length);
      const sum = cs.reduce((x, y) => x + y, 0);
      if ((!best || sum < best.sum) && balanced(left, right, cl, cr)) best = { cl, cr, sum };
      return;
    }
    for (let c = 1; c <= 8; c++) {
      cs[i] = c;
      walk(i + 1);
    }
  };
  walk(0);
  return best && { cl: best.cl, cr: best.cr };
}

/** Whether a chemical equation balances: true, false, or undefined when it isn't one (words, maths). */
export function isBalanced(equation: string): boolean | undefined {
  const [l, r, ...more] = equation.split(ARROW);
  if (!l || !r || more.length) return undefined;
  const left = termsOf(l);
  const right = termsOf(r);
  if (!left || !right) return undefined;
  return balanced(left, right, left.map((t) => t.coefficient), right.map((t) => t.coefficient));
}

/**
 * Chemical equations in a text, balanced: "H₂ + O₂ → H₂O" becomes "2H₂ + O₂ → 2H₂O". Only
 * equations built from real formulas; words, maths and equations that no small coefficients
 * balance are left as written. Callers skip slides that teach balancing on purpose.
 */
export function balanceEquations(text: string): { text: string; fixed: number } {
  let fixed = 0;
  const out = text.replace(EQUATION, (whole: string, l: string, arrow: string, r: string) => {
    const left = termsOf(l);
    const right = termsOf(r);
    if (!left || !right || balanced(left, right, left.map((t) => t.coefficient), right.map((t) => t.coefficient))) return whole;
    const s = solve(left, right);
    if (!s) return whole;
    fixed++;
    const side = (terms: Term[], cs: number[], raw: string) => {
      const extras = raw.split(/\s+\+\s+/).map((t) => t.trim()).filter((t) => NOT_MATTER.test(t.replace(/[.,;]+$/, "")));
      return [...terms.map((t, i) => `${cs[i] > 1 ? cs[i] : ""}${t.formula}`), ...extras].join(" + ");
    };
    return `${side(left, s.cl, l)}${arrow}${side(right, s.cr, r)}`;
  });
  return { text: out, fixed };
}
