/**
 * Hard rules a user writes into the prompt itself ("make 12 slides", "no thank-you
 * slide"). They win over the length picker and the thank-you checkbox, because the
 * prompt is the most specific thing the user said (v4 Sprint 17, PDF "hard constraints").
 * Pure and shared: the server applies them, the create screen shows them.
 */
import { MAX_OUTLINE_SLIDES, MIN_SLIDES } from "./schemas";
import { chartTypes } from "@/slide-engine/schema";

/** A chart the user asked for, with numbers they wrote themselves (v4 Sprint 19A). */
export type ChartRequest = {
  type: (typeof chartTypes)[number];
  /** 0-based slide index, when the prompt names one ("on slide 4"). */
  position?: number;
  categories: string[];
  values: number[];
  valueSuffix?: string;
};

export type PromptRules = {
  /** Total slides the deck must have, thank-you slide included. */
  slides?: { min: number; max: number };
  /** true = end with a thank-you slide, false = no thank-you slide. */
  thankYouSlide?: boolean;
  /** Slide titles the user fixed, in order ("headings in this order: A, B, C"). */
  headings?: string[];
  /** Charts the user asked for, with their own data. */
  charts?: ChartRequest[];
  /** What each numbered slide covers ("slide 2 is problem, slide 3 solution"), in slide order (Sprint 21). */
  slidePlan?: SlidePlanEntry[];
};

/** One slide of a slide-by-slide plan: 0-based position and what it covers, in the user's words. */
export type SlidePlanEntry = { position: number; topic: string };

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
  const headings = readHeadings(prompt);
  if (headings) rules.headings = headings;
  const charts = readCharts(text);
  if (charts.length) rules.charts = charts;
  const plan = readSlidePlan(text);
  if (plan) rules.slidePlan = plan;
  return rules;
}

// "slide 2 is problem", "Slide 3: solution", "slide 4 shows a revenue chart", "slide 5 = business model".
const PLAN_RE = /\bslide\s+(?:no\.?\s*|number\s+|#)?(\d{1,2})\s*(?:is|=|:|-|–|—|will\s+be|should\s+be|shows?|covers?|has)?\s*(?:an?\s+|the\s+)?([^,.;:()\n]+?)(?=\s*(?:[,.;:()\n]|\band\s+slide\b|\bslide\s+\d|$))/giu;

/**
 * A slide-by-slide plan written in the prompt (v4 Sprint 21, the PDF's GreenBox case):
 * at least 3 numbered slides, each with a short topic. A single "on slide 4 add a chart"
 * is not a plan. The topic is the user's own words, cut at a comma or bracket.
 */
export function readSlidePlan(text: string): SlidePlanEntry[] | undefined {
  const seen = new Map<number, string>();
  for (const m of text.matchAll(PLAN_RE)) {
    const n = Number(m[1]);
    const topic = m[2].replace(/^(?:about|on)\s+/iu, "").trim();
    if (n < 1 || n > 40 || !topic || topic.split(/\s+/).length > 10 || seen.has(n - 1)) continue;
    seen.set(n - 1, topic.slice(0, 80));
  }
  if (seen.size < 3) return undefined;
  return [...seen].sort((a, b) => a[0] - b[0]).map(([position, topic]) => ({ position, topic }));
}

// "headings (in this order): A, B, C", "slide titles: …", "sections: …", "in this order: …".
// Only explicit words: "Topic: A, B and C" describes the subject, not the slides.
const HEADINGS_RE = /(?:\b(?:headings?|slide\s+titles?|sections?)\b[^:\n]{0,30}?|\bin\s+(?:this|the\s+following)\s+order\b[^:\n]{0,10}?)\s*:/iu;
const LIST_MARK = /^\s*(?:[-*•▪◦]|\d{1,2}[.)]|[a-z][.)])\s+/iu;

/** Split one line of headings: commas, semicolons, arrows, pipes; "A, B and C" too. */
function splitHeadings(line: string): string[] {
  return line
    .split(/\s*(?:,|;|\||→|->|=>|\s\/\s)\s*/u)
    .flatMap((part, i, all) => (i === all.length - 1 && all.length > 1 ? part.split(/\s+(?:and|&)\s+(?=\S)/iu).slice(0, 2) : [part]))
    .map((h) => h.replace(LIST_MARK, "").replace(/^(?:and|then)\s+/iu, "").replace(/^["'“‘]+|["'”’.]+$/gu, "").trim())
    .filter(Boolean);
}

/**
 * Headings the user fixed. Either the rest of the line after "headings:" (until a sentence
 * end), or a list on the following lines ("- A" / "1. B"). 2–20 headings of at most 12 words.
 */
export function readHeadings(prompt: string): string[] | undefined {
  const match = HEADINGS_RE.exec(prompt);
  if (!match) return undefined;
  const rest = prompt.slice(match.index + match[0].length);
  const firstLine = rest.split("\n")[0].trim();
  let found: string[];
  if (firstLine) {
    // A sentence end (". " before a capital) closes the list; "vs." inside a heading survives.
    const sentence = firstLine.split(/(?<!\bvs)\.\s+(?=\p{Lu})/u)[0];
    found = splitHeadings(sentence);
  } else {
    const lines = rest.split("\n").slice(1);
    found = [];
    for (const line of lines) {
      if (!line.trim()) { if (found.length) break; continue; }
      if (!LIST_MARK.test(line)) break;
      found.push(...splitHeadings(line.replace(LIST_MARK, "")));
    }
  }
  const headings = found.map((h) => h.slice(0, 120)).filter((h) => h.split(/\s+/).length <= 12);
  if (headings.length < 2 || headings.length !== found.length) return undefined;
  return headings.slice(0, 20);
}

const CHART_RE = new RegExp(String.raw`\b(${chartTypes.join("|")})\s+(?:chart|graph)\b`, "giu");
const NUMBER_PAIR = /^(.+?)\s*(?::|=|-|–|—|\bat\b|\bis\b|\bwas\b)?\s*(-?\d+(?:\.\d+)?)\s*(%|percent\b)?$/iu;
const CONNECTORS = /^(?:(?:of|with|showing|shows|for|comparing|compare|on|about|the|data|values?|numbers?|and|where|like)\s+)+/iu;

/** "label number" pairs from a list like "Teachers 45%, Students 60%, Parents 30%". */
function numberPairs(text: string): { label: string; value: number; percent: boolean }[] {
  const pairs: { label: string; value: number; percent: boolean }[] = [];
  // "and" only splits after a number ("A 45% and B 60%"), so "Research and Development 40%" stays one label.
  for (const raw of text.split(/\s*[,;]\s*|(?<=\d%?)\s+and\s+/iu)) {
    const part = raw.replace(CONNECTORS, "").replace(/[.!?)]+$/u, "").replace(/^["'“(]+|["'”]+$/gu, "").trim();
    const m = NUMBER_PAIR.exec(part);
    if (!m) continue;
    const label = m[1].replace(CONNECTORS, "").replace(/[:=-]\s*$/u, "").trim();
    if (!label || label.length > 40 || label.split(/\s+/).length > 5 || /^slides?\b/iu.test(label)) continue;
    pairs.push({ label, value: Number(m[2]), percent: Boolean(m[3]) });
  }
  return pairs;
}

/**
 * Chart requests: "(slide N …) a <type> chart" with "label number" pairs in the same
 * sentence (after a colon, if there is one) or in the sentence just before it.
 */
export function readCharts(text: string): ChartRequest[] {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/u).filter((s) => s.trim());
  const out: ChartRequest[] = [];
  sentences.forEach((sentence, i) => {
    for (const m of sentence.matchAll(CHART_RE)) {
      const after = sentence.slice((m.index ?? 0) + m[0].length);
      const colon = sentence.lastIndexOf(":");
      const own = numberPairs(colon > (m.index ?? 0) ? sentence.slice(colon + 1) : after);
      const pairs = own.length >= 2 ? own : i > 0 ? numberPairs(sentences[i - 1].slice(sentences[i - 1].lastIndexOf(":") + 1)) : [];
      if (pairs.length < 2) continue;
      // The "slide N" closest before the chart words ("slide 3 solution, slide 4 is a revenue chart" → 4).
      const before = [...sentence.slice(0, (m.index ?? 0)).matchAll(/\bslide\s+(?:no\.?\s*|number\s+|#)?(\d{1,2})\b/giu)];
      const slide = before.at(-1) ?? /\bslide\s+(?:no\.?\s*|number\s+|#)?(\d{1,2})\b/iu.exec(sentence);
      const percent = pairs.every((p) => p.percent);
      out.push({
        type: m[1].toLowerCase() as ChartRequest["type"],
        ...(slide && Number(slide[1]) >= 1 ? { position: Number(slide[1]) - 1 } : {}),
        categories: pairs.slice(0, 12).map((p) => p.label),
        values: pairs.slice(0, 12).map((p) => p.value),
        ...(percent ? { valueSuffix: "%" } : {})
      });
    }
  });
  return out.slice(0, 4);
}

/** One line for the create screen, or undefined when the prompt sets nothing. */
export function describePromptRules(rules: PromptRules): string | undefined {
  const parts: string[] = [];
  if (rules.slides) parts.push(rules.slides.min === rules.slides.max ? `exactly ${rules.slides.min} slides` : `${rules.slides.min}–${rules.slides.max} slides`);
  if (rules.thankYouSlide === false) parts.push("no thank-you slide");
  if (rules.thankYouSlide === true && !rules.slides) parts.push("a thank-you slide");
  if (rules.headings) parts.push(`${rules.headings.length} fixed headings in your order`);
  if (rules.charts) parts.push(rules.charts.length === 1 ? `a ${rules.charts[0].type} chart with your numbers` : `${rules.charts.length} charts with your numbers`);
  return parts.length ? `From your prompt: ${parts.join(", ")}.` : undefined;
}
