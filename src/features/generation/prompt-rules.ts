/**
 * Hard rules a user writes into the prompt itself ("make 12 slides", "no thank-you
 * slide"). They win over the length picker and the thank-you checkbox, because the
 * prompt is the most specific thing the user said (v4 Sprint 17, PDF "hard constraints").
 * Pure and shared: the server applies them, the create screen shows them.
 */
import { MAX_OUTLINE_SLIDES, MIN_SLIDES } from "./schemas";

export type PromptRules = {
  /** Total slides the deck must have, thank-you slide included. */
  slides?: { min: number; max: number };
  /** true = end with a thank-you slide, false = no thank-you slide. */
  thankYouSlide?: boolean;
};

const WORDS: Record<string, number> = {
  three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, "twenty-one": 21
};

/** Devanagari (०-९) and Gujarati (૦-૯) digits to 0-9. */
const asciiDigits = (s: string) =>
  s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6));

const NUM = String.raw`(\d{1,2}|${Object.keys(WORDS).join("|")})`;
// "slide", "slides", Hindi स्लाइड / स्लाइड्स, Gujarati સ્લાઇડ / સ્લાઈડ.
const SLIDE = String.raw`(?:slides?|स्लाइड(?:्स)?|સ્લા(?:ઇ|ઈ)ડ(?:્સ)?)`;
const RANGE_RE = new RegExp(String.raw`(?<![\w.])${NUM}\s*(?:-|–|—|to)\s*${NUM}[\s-]*${SLIDE}`, "iu");
const COUNT_RE = new RegExp(String.raw`(?<![\w.])${NUM}[\s-]*${SLIDE}`, "iu");

const toNumber = (raw: string) => (/^\d+$/.test(raw) ? Number(raw) : WORDS[raw.toLowerCase()]);
const clamp = (n: number) => Math.min(MAX_OUTLINE_SLIDES, Math.max(MIN_SLIDES, n));

const NO_THANKS = /\b(?:no|without|skip|don'?t\s+(?:add|include|want|need)|do\s+not\s+(?:add|include|want|need)|exclude|remove)\s+(?:a\s+|any\s+|the\s+)?(?:thank[\s-]?you|thanks)\b/i;
const WANT_THANKS = /\b(?:add|include|with|end\s+with|finish\s+with)\s+(?:a\s+)?(?:thank[\s-]?you|thanks)\s+slide\b/i;

export function readPromptRules(prompt: string): PromptRules {
  const text = asciiDigits(prompt);
  const rules: PromptRules = {};

  const range = RANGE_RE.exec(text);
  if (range) {
    const [a, b] = [toNumber(range[1]), toNumber(range[2])];
    if (a && b) rules.slides = { min: clamp(Math.min(a, b)), max: clamp(Math.max(a, b)) };
  } else {
    const count = COUNT_RE.exec(text);
    const n = count ? toNumber(count[1]) : undefined;
    // "1 slide" or "2 slides" is about a single slide ("put the chart on 2 slides"), not the deck.
    if (n && n >= MIN_SLIDES) rules.slides = { min: clamp(n), max: clamp(n) };
  }

  if (NO_THANKS.test(text)) rules.thankYouSlide = false;
  else if (WANT_THANKS.test(text)) rules.thankYouSlide = true;
  return rules;
}

/** One line for the create screen, or undefined when the prompt sets nothing. */
export function describePromptRules(rules: PromptRules): string | undefined {
  const parts: string[] = [];
  if (rules.slides) parts.push(rules.slides.min === rules.slides.max ? `exactly ${rules.slides.min} slides` : `${rules.slides.min}–${rules.slides.max} slides`);
  if (rules.thankYouSlide === false) parts.push("no thank-you slide");
  if (rules.thankYouSlide === true && !rules.slides) parts.push("a thank-you slide");
  return parts.length ? `From your prompt: ${parts.join(", ")}.` : undefined;
}
