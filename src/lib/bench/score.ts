/**
 * Quality benchmark scoring (v4 Sprint 17, ADR-041). Pure: takes a test case and
 * what Decko produced, returns pass/fail per hard rule plus structure numbers.
 * The release gates in docs/Decko_AI_V4_Intelligence_Update_Roadmap.pdf p6 are
 * computed from these over the whole prompt set.
 */
import type { Outline } from "@/features/generation/schemas";
import type { PresentationDocument, Slide } from "@/slide-engine/schema";
import { doubledWords, fillerPhrases, overclaims, repeatedSentences } from "@/features/quality/content-checks";

export type BenchExpect = {
  /** Total slides in the deck (thank-you included). */
  slides?: number;
  thankYouSlide?: boolean;
  /** Numbers from the prompt that must appear in the deck exactly (e.g. "120", "45%"). */
  numbers?: string[];
  /** Writing system the deck must use. */
  script?: "latin" | "devanagari" | "gujarati";
  /** Headings the user fixed, in order (slide titles must contain them). */
  headings?: string[];
  /** Words or names that must appear somewhere. */
  mustInclude?: string[];
  /** The deck should contain a chart / a code slide / a table. */
  chart?: boolean;
};

export type BenchCase = {
  id: string;
  category: string;
  /** Kept out of tuning: only measured (PDF p5 "held-out prompts"). */
  heldOut?: boolean;
  prompt: string;
  options?: Record<string, unknown>;
  expect?: BenchExpect;
};

export type BenchOutcome =
  | { status: "ok"; outline: Outline; deck: PresentationDocument; ms: number }
  | { status: "blocked" | "failed"; code: string; ms: number };

export type CheckResult = { name: string; pass: boolean; detail?: string };

export type StructureStats = {
  slides: number;
  distinctLayouts: number;
  /** Same layout on two slides in a row. */
  adjacentRepeats: number;
  /** Share of slides that are plain title + bullets. */
  bulletShare: number;
  photoSlides: number;
  visualSlides: number;
  wordsPerSlide: number;
  notesWordsPerSlide: number;
};

/** Writing problems in a deck (v4 Sprint 19A): counts over slide text. */
export type WritingStats = { doubledWords: number; fillerPhrases: number; overclaims: number; repeatedSentences: number };

export type CaseScore = {
  id: string;
  category: string;
  heldOut: boolean;
  status: BenchOutcome["status"];
  code?: string;
  ms: number;
  checks: CheckResult[];
  structure?: StructureStats;
  writing?: WritingStats;
};

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Every piece of text a viewer can read on a slide, charts and tables included. */
export function slideText(slide: Slide): string {
  const parts: string[] = [];
  for (const el of slide.elements) {
    if (el.type === "text") parts.push(el.content);
    else if (el.type === "table") parts.push(el.rows.flat().join("\n")); // cells are separate texts
    else if (el.type === "diagram") parts.push(el.nodes.map((n) => `${n.label}\n${n.detail ?? ""}`).join("\n"));
    else if (el.type === "chart") parts.push(el.title, ...el.data.flatMap((row) => Object.values(row).map(String)), ...el.series.map((s) => s.label));
  }
  return parts.join("\n");
}

const deckText = (deck: PresentationDocument) => deck.slides.map(slideText).join("\n");

/** Digits only, so "1,20,000", "120000" and "120 000" compare equal; keeps % and decimals. */
const normalNumber = (s: string) => s.replace(/[,\s]/g, "");

function scriptShare(text: string, script: NonNullable<BenchExpect["script"]>): number {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return 0;
  const re = script === "devanagari" ? /\p{Script=Devanagari}/u : script === "gujarati" ? /\p{Script=Gujarati}/u : /\p{Script=Latin}/u;
  return letters.filter((c) => re.test(c)).length / letters.length;
}

const isThankYou = (slide: Slide) => /thank|धन्यवाद|આભાર|શુક્રિયા|शुक्रिया/i.test(slideText(slide).slice(0, 200));

export function structureStats(deck: PresentationDocument): StructureStats {
  const layouts = deck.slides.map((s) => s.layoutId);
  const content = deck.slides.filter((_, i) => i > 0);
  return {
    slides: deck.slides.length,
    distinctLayouts: new Set(layouts).size,
    adjacentRepeats: layouts.filter((l, i) => i > 0 && l === layouts[i - 1]).length,
    bulletShare: layouts.length ? layouts.filter((l) => l === "bullets").length / layouts.length : 0,
    photoSlides: deck.slides.filter((s) => s.elements.some((e) => e.type === "image")).length,
    visualSlides: deck.slides.filter((s) => s.elements.some((e) => e.type === "chart" || e.type === "diagram" || e.type === "table")).length,
    wordsPerSlide: content.length ? Math.round(content.reduce((n, s) => n + words(slideText(s)), 0) / content.length) : 0,
    notesWordsPerSlide: content.length ? Math.round(content.reduce((n, s) => n + words(s.speakerNotes), 0) / content.length) : 0
  };
}

export function writingStats(deck: PresentationDocument): WritingStats {
  const texts = deck.slides.map(slideText);
  const count = (find: (t: string) => string[]) => texts.reduce((n, t) => n + find(t).length, 0);
  return { doubledWords: count(doubledWords), fillerPhrases: count(fillerPhrases), overclaims: count(overclaims), repeatedSentences: repeatedSentences(texts).length };
}

export function scoreCase(test: BenchCase, outcome: BenchOutcome): CaseScore {
  const base = { id: test.id, category: test.category, heldOut: Boolean(test.heldOut), status: outcome.status, ms: outcome.ms };
  if (outcome.status !== "ok") return { ...base, code: outcome.code, checks: [{ name: "completed", pass: false, detail: outcome.code }] };

  const { deck } = outcome;
  const expect = test.expect ?? {};
  const text = deckText(deck);
  const lower = text.toLowerCase();
  const checks: CheckResult[] = [{ name: "completed", pass: true }];

  if (expect.slides !== undefined) {
    checks.push({ name: "slide count", pass: deck.slides.length === expect.slides, detail: `${deck.slides.length}/${expect.slides}` });
  }
  if (expect.thankYouSlide !== undefined) {
    const last = deck.slides.at(-1);
    const has = Boolean(last && isThankYou(last));
    checks.push({ name: "thank-you slide", pass: has === expect.thankYouSlide, detail: has ? "present" : "absent" });
  }
  if (expect.numbers?.length) {
    const flat = normalNumber(text);
    const missing = expect.numbers.filter((n) => !flat.includes(normalNumber(n)));
    checks.push({ name: "numbers kept", pass: missing.length === 0, detail: missing.length ? `missing ${missing.join(", ")}` : undefined });
  }
  if (expect.script) {
    const share = scriptShare(text, expect.script);
    checks.push({ name: "language", pass: share >= 0.6, detail: `${Math.round(share * 100)}% ${expect.script}` });
  }
  if (expect.headings?.length) {
    const titles = outcome.outline.slides.map((s) => s.title.toLowerCase());
    let at = 0;
    const missing: string[] = [];
    for (const h of expect.headings) {
      const found = titles.findIndex((t, i) => i >= at && t.includes(h.toLowerCase()));
      if (found === -1) missing.push(h);
      else at = found + 1;
    }
    checks.push({ name: "headings in order", pass: missing.length === 0, detail: missing.length ? `missing ${missing.join(", ")}` : undefined });
  }
  if (expect.mustInclude?.length) {
    const missing = expect.mustInclude.filter((w) => !lower.includes(w.toLowerCase()));
    checks.push({ name: "must include", pass: missing.length === 0, detail: missing.length ? `missing ${missing.join(", ")}` : undefined });
  }
  if (expect.chart) {
    checks.push({ name: "has chart", pass: deck.slides.some((s) => s.elements.some((e) => e.type === "chart")) });
  }
  const writing = writingStats(deck);
  // A doubled word ("the the") is always a defect, whatever the prompt.
  checks.push({ name: "no doubled words", pass: writing.doubledWords === 0, detail: writing.doubledWords ? `${writing.doubledWords} found` : undefined });
  return { ...base, checks, structure: structureStats(deck), writing };
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 100);
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : 0);

export type BenchSummary = {
  cases: number;
  completed: number;
  blocked: number;
  failed: number;
  /** % of decks that finished (gate ≥ 95%). */
  successRate: number;
  /** % of hard-rule checks passed: slide count, thank-you, headings (gate 100%). */
  hardRuleFidelity: number;
  /** % of number checks passed (gate 100%). */
  numberFidelity: number;
  languageFidelity: number;
  /** % of decks where every check passed. */
  allChecksPassed: number;
  medianSeconds: number;
  structure: { distinctLayouts: number; adjacentRepeats: number; bulletShare: number; photoSlides: number; visualSlides: number; wordsPerSlide: number; notesWordsPerSlide: number };
  /** Averages per deck. */
  writing: WritingStats;
  byCategory: Record<string, { cases: number; allChecksPassed: number; blocked: number }>;
  failures: { id: string; checks: string[] }[];
};

export function summarize(scores: CaseScore[]): BenchSummary {
  const ok = scores.filter((s) => s.status === "ok");
  const checks = (names: string[]) => ok.flatMap((s) => s.checks.filter((c) => names.includes(c.name)));
  const rate = (list: CheckResult[]) => pct(list.filter((c) => c.pass).length, list.length);
  const times = scores.map((s) => s.ms).sort((a, b) => a - b);
  const stats = ok.map((s) => s.structure!).filter(Boolean);
  const byCategory: BenchSummary["byCategory"] = {};
  for (const s of scores) {
    const c = (byCategory[s.category] ??= { cases: 0, allChecksPassed: 0, blocked: 0 });
    c.cases++;
    if (s.status === "blocked") c.blocked++;
    if (s.checks.every((x) => x.pass)) c.allChecksPassed++;
  }
  return {
    cases: scores.length,
    completed: ok.length,
    blocked: scores.filter((s) => s.status === "blocked").length,
    failed: scores.filter((s) => s.status === "failed").length,
    successRate: pct(ok.length, scores.length),
    hardRuleFidelity: rate(checks(["slide count", "thank-you slide", "headings in order"])),
    numberFidelity: rate(checks(["numbers kept"])),
    languageFidelity: rate(checks(["language"])),
    allChecksPassed: pct(scores.filter((s) => s.checks.every((c) => c.pass)).length, scores.length),
    medianSeconds: times.length ? Math.round(times[Math.floor(times.length / 2)] / 100) / 10 : 0,
    structure: {
      distinctLayouts: avg(stats.map((s) => s.distinctLayouts)),
      adjacentRepeats: avg(stats.map((s) => s.adjacentRepeats)),
      bulletShare: avg(stats.map((s) => s.bulletShare)),
      photoSlides: avg(stats.map((s) => s.photoSlides)),
      visualSlides: avg(stats.map((s) => s.visualSlides)),
      wordsPerSlide: avg(stats.map((s) => s.wordsPerSlide)),
      notesWordsPerSlide: avg(stats.map((s) => s.notesWordsPerSlide))
    },
    writing: {
      doubledWords: avg(ok.map((s) => s.writing?.doubledWords ?? 0)),
      fillerPhrases: avg(ok.map((s) => s.writing?.fillerPhrases ?? 0)),
      overclaims: avg(ok.map((s) => s.writing?.overclaims ?? 0)),
      repeatedSentences: avg(ok.map((s) => s.writing?.repeatedSentences ?? 0))
    },
    byCategory,
    failures: scores.filter((s) => !s.checks.every((c) => c.pass)).map((s) => ({ id: s.id, checks: s.checks.filter((c) => !c.pass).map((c) => (c.detail ? `${c.name}: ${c.detail}` : c.name)) }))
  };
}

/** Short Markdown report for a run. */
export function reportMarkdown(summary: BenchSummary, meta: { model: string; date: string; promptVersion: string }): string {
  const gate = (v: number, min: number) => (v >= min ? "✅" : "❌");
  const lines = [
    `# Decko quality benchmark — ${meta.date}`,
    "",
    `Model \`${meta.model}\` · prompts \`${meta.promptVersion}\` · ${summary.cases} cases`,
    "",
    "| Gate (PDF p6) | Result | Target |",
    "|---|---|---|",
    `| Decks finished | ${gate(summary.successRate, 95)} ${summary.successRate}% | ≥ 95% |`,
    `| Hard rules kept (count, thank-you, headings) | ${gate(summary.hardRuleFidelity, 100)} ${summary.hardRuleFidelity}% | 100% |`,
    `| Numbers kept exactly | ${gate(summary.numberFidelity, 100)} ${summary.numberFidelity}% | 100% |`,
    `| Right language | ${gate(summary.languageFidelity, 100)} ${summary.languageFidelity}% | 100% |`,
    `| Blocked by the AI | ${summary.blocked} | 0 for allowed topics |`,
    `| Median time per deck | ${summary.medianSeconds}s | measured |`,
    "",
    "## Deck structure (averages per deck)",
    "",
    `Distinct layouts ${summary.structure.distinctLayouts} · same layout twice in a row ${summary.structure.adjacentRepeats} · plain bullet share ${Math.round(summary.structure.bulletShare * 100)}% · photo slides ${summary.structure.photoSlides} · chart/diagram/table slides ${summary.structure.visualSlides} · words per slide ${summary.structure.wordsPerSlide} · notes words per slide ${summary.structure.notesWordsPerSlide}`,
    "",
    "## Writing (averages per deck)",
    "",
    `Doubled words ${summary.writing.doubledWords} · generic AI phrases ${summary.writing.fillerPhrases} · overclaims ${summary.writing.overclaims} · near-repeated sentences ${summary.writing.repeatedSentences}`,
    "",
    "## By category",
    "",
    "| Category | Cases | All checks passed | Blocked |",
    "|---|---|---|---|",
    ...Object.entries(summary.byCategory).map(([c, v]) => `| ${c} | ${v.cases} | ${v.allChecksPassed} | ${v.blocked} |`),
    "",
    "## Failures",
    "",
    ...(summary.failures.length ? summary.failures.map((f) => `- \`${f.id}\`: ${f.checks.join("; ")}`) : ["None."])
  ];
  return lines.join("\n") + "\n";
}
