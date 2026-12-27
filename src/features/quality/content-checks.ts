/**
 * Writing checks for slide text (v4 Sprint 19A, ADR-043). Pure and language-light:
 * doubled words work in any script; the phrase lists are English, where models
 * overuse them most. Used by generation (auto-fix), the health check and the benchmark.
 */

/** "the the", "is is" — the same word twice in a row (any script). Numbers are left alone ("10 10"). */
const DOUBLED = /(?<![\p{L}\p{N}])(\p{L}+)(\s+)\1(?![\p{L}\p{N}])/giu;

/** Removes doubled words. "Had had" and "that that" can be correct English, so they stay. */
export function fixDoubledWords(text: string): string {
  return text.replace(DOUBLED, (all, word: string) => (KEEP_DOUBLE.has(word.toLowerCase()) ? all : word));
}
const KEEP_DOUBLE = new Set(["had", "that", "very", "bye", "no", "so", "ha", "knock", "tut", "chop", "bora", "can"]);

export function doubledWords(text: string): string[] {
  return [...text.matchAll(DOUBLED)].map((m) => m[1]).filter((w) => !KEEP_DOUBLE.has(w.toLowerCase()));
}

/** Phrases that make text sound machine-written and say little. */
export const FILLER_PHRASES = [
  "in today's fast-paced world", "in today's digital age", "in today's world", "in the ever-evolving", "ever-changing landscape",
  "game-changer", "game changer", "unlock the potential", "unlock the power", "unlocking", "delve", "delves", "seamlessly", "seamless",
  "robust", "actionable insights", "fundamentally transforms", "revolutionize", "revolutionizes", "cutting-edge", "leverage the power",
  "harness the power", "paradigm shift", "a testament to", "plays a pivotal role", "pivotal role", "it is important to note", "navigate the complexities",
  "embark on a journey", "tapestry", "comprehensive"
];

/** Claims that are rarely true as stated. */
export const OVERCLAIM_WORDS = ["completely", "fully", "always", "never fails", "guarantees", "guaranteed", "ensures all", "ensures every", "100% accurate", "eliminates all", "solves all", "perfectly", "every single"];

const phraseRe = (list: string[]) => new RegExp(`(?<![\\p{L}])(?:${list.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]")).join("|")})(?![\\p{L}])`, "giu");
const FILLER_RE = phraseRe(FILLER_PHRASES);
const OVERCLAIM_RE = phraseRe(OVERCLAIM_WORDS);

const found = (re: RegExp, text: string) => [...new Set([...text.matchAll(re)].map((m) => m[0].toLowerCase().replace(/’/g, "'")))];
export const fillerPhrases = (text: string) => found(FILLER_RE, text);
export const overclaims = (text: string) => found(OVERCLAIM_RE, text);

/** Sentences (or bullet lines) of 6+ words, normalized for comparison. */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।])\s+|\n+/u)
    .map((s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim())
    .filter((s) => s.split(" ").length >= 6);
}

function similarity(a: string, b: string): number {
  const [x, y] = [new Set(a.split(" ")), new Set(b.split(" "))];
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return common / Math.max(x.size, y.size);
}

/**
 * Pairs of slides that say nearly the same sentence (80%+ of the same words).
 * Input: one text per slide. Output: [earlier slide, later slide] index pairs, once per later slide.
 */
export function repeatedSentences(slideTexts: string[]): [number, number][] {
  const per = slideTexts.map(sentences);
  const pairs: [number, number][] = [];
  for (let j = 1; j < per.length; j++) {
    const hit = per.slice(0, j).findIndex((earlier) => earlier.some((a) => per[j].some((b) => similarity(a, b) >= 0.8)));
    if (hit >= 0) pairs.push([hit, j]);
  }
  return pairs;
}

/** Every string inside a value (objects and arrays included) passed through `fix`. */
export function mapStrings<T>(value: T, fix: (s: string) => string): T {
  if (typeof value === "string") return fix(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fix)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fix)])) as T;
  return value;
}
