/**
 * Claim tracking (v4 Sprint 20B, ADR-047). Pure and server/client safe.
 *
 * Finds the specific facts in slide text — numbers, dates (years) and names — and looks
 * for each one in what Decko actually has: the web research (lines with [n] markers),
 * the user's files (the outline's brief), the user's prompt and the approved outline.
 * A fact found in a research line adds that line's sources to the slide; a fact found
 * nowhere is kept on the slide (never cut) and flagged in the Check tab.
 */

export type FactKind = "number" | "date" | "name";
export type Fact = { text: string; kind: FactKind; value?: number; unit?: "%" };

/** Where a fact was found: research or files (with source numbers), the prompt, the outline, or nowhere. */
export type FactStatus = "sourced" | "given" | "outline" | "new";
export type CheckedFact = Fact & { status: FactStatus; sources: number[] };

export type EvidenceFrom = "research" | "files" | "prompt" | "outline";
export type Evidence = { text: string; sources: number[]; from: EvidenceFrom };

const SCALE: Record<string, number> = { thousand: 1e3, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9, bn: 1e9, trillion: 1e12 };

// "$4.2 billion", "68%", "1,000", "3.5", "1990s", "40 percent". Not part of a word or of another number.
const NUMBER = /(?<![\p{L}\p{N}.,])([$€£₹¥]\s?)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(s\b)?(\s?(?:%|percent\b|per cent\b))?(\s?(?:thousand|lakh|million|crore|billion|bn|trillion)\b)?(?![\p{L}\p{N}]|[.,]\d)/giu;

/** Numbers and years in a text. Small plain counts ("3 layers") are not facts worth checking. */
export function numberFacts(text: string): Fact[] {
  const out: Fact[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const [all, money, digits, decade, percent, scale] = m;
    const base = Number(digits.replace(/,/g, ""));
    if (!Number.isFinite(base)) continue;
    const plain = !money && !percent && !scale;
    if (plain && !digits.includes(",") && !digits.includes(".") && base >= 1000 && base <= 2099 && Number.isInteger(base)) {
      out.push({ text: all.trim(), kind: "date", value: base });
      continue;
    }
    if (decade) continue; // "80s" without a full year
    if (plain && Number.isInteger(base) && base < 10) continue;
    const value = base * (scale ? SCALE[scale.trim().toLowerCase()] : 1);
    out.push({ text: all.trim(), kind: "number", value, ...(percent ? { unit: "%" as const } : {}) });
  }
  return out;
}

/** Capitalised words that start sentences or name months and days — never names on their own. */
const NOT_NAMES = new Set([
  "a", "an", "the", "this", "these", "that", "those", "it", "its", "in", "on", "at", "by", "for", "from", "to", "of", "and", "or", "but", "with", "when", "while",
  "as", "after", "before", "during", "today", "now", "then", "each", "every", "all", "most", "many", "some", "our", "we", "you", "your", "they", "their", "i",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"
]);
/** Sentence-first words that describe rather than name (-ing, -ed, -ly, -est, and common adjectives). */
const DESCRIBING = /^(?:\p{Lu}\p{Ll}+(?:ing|ed|ly|est)|Best|Better|New|Key|Main|Major|Early|Late|Modern|Global|Local|Common|Core|Real|Rapid|High|Low|Big|Small|Great|Next|First|Final|Smart|Open|Digital|Social|Public|Private)$/u;
const JOINERS = new Set(["of", "de", "da", "van", "von", "der", "del", "la", "le", "bin", "al"]);
const CAPITAL = /^(?:\p{Lu}[\p{Ll}\p{M}'’]+(?:-\p{Lu}?[\p{Ll}\p{M}]+)*|\p{Lu}{2,}[\p{Lu}\p{N}/&-]*|\p{Lu}[\p{Ll}]*\p{Lu}[\p{L}]*)$/u;

/**
 * Names in a text: runs of 2+ capitalised words ("Tim Berners-Lee", "World Wide Web"), and single
 * capitalised words or acronyms inside a sentence ("Kahn", "CERN"). Sentence-first words are skipped.
 */
export function nameFacts(text: string): Fact[] {
  const out: Fact[] = [];
  for (const sentence of text.split(/(?<=[.!?:;])\s+|\n+|\s[—–]\s/u)) {
    const tokens = sentence.split(/\s+/).map((t) => t.replace(/^[("'“‘[]+|[)"'”’\],.!?:;]+$/gu, ""));
    let run: string[] = [];
    let runStart = 0;
    const flush = () => {
      while (run.length && JOINERS.has(run[run.length - 1].toLowerCase())) run.pop();
      let words = run;
      // The sentence's first word is capitalised anyway: it only counts inside a longer name.
      if (runStart === 0 && words.length && (NOT_NAMES.has(words[0].toLowerCase()) || words.length === 1)) words = words.slice(1);
      // "Weakened European", "Understanding Martian", "Best Fit": a describing word starts the sentence;
      // what is left is too uncertain to call a name.
      else if (runStart === 0 && words.length === 2 && DESCRIBING.test(words[0])) words = [];
      if (words.length && !(words.length === 1 && NOT_NAMES.has(words[0].toLowerCase())) && words.join(" ").length >= 3) {
        const name = words.join(" ");
        if (!out.some((f) => f.text === name)) out.push({ text: name, kind: "name" });
      }
      run = [];
    };
    tokens.forEach((t, i) => {
      if (t && CAPITAL.test(t) && !(run.length === 0 && NOT_NAMES.has(t.toLowerCase()) && i > 0)) {
        if (!run.length) runStart = i;
        run.push(t);
      } else if (run.length && JOINERS.has(t.toLowerCase())) run.push(t);
      else flush();
    });
    flush();
  }
  return out;
}

/** Every fact in a text, numbers and dates first; the same text once. */
export function extractFacts(text: string, kinds: FactKind[] = ["number", "date", "name"]): Fact[] {
  const all = [...numberFacts(text), ...nameFacts(text)].filter((f) => kinds.includes(f.kind));
  const seen = new Set<string>();
  return all.filter((f) => (seen.has(f.text.toLowerCase()) ? false : (seen.add(f.text.toLowerCase()), true)));
}

const MARKER = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g;

/** One evidence passage per line (research findings are one per line), with that line's [n] markers. */
export function evidenceLines(text: string, from: EvidenceFrom, defaultSources: number[] = []): Evidence[] {
  return text.split(/\n+/).map((line) => {
    const sources = [...new Set([...line.matchAll(MARKER)].flatMap((m) => m[1].split(",").map((n) => Number(n.trim()))))];
    return { text: line.replace(MARKER, " ").replace(/\s+/g, " ").trim(), sources: sources.length ? sources : defaultSources, from };
  }).filter((e) => e.text);
}

/** What a deck's facts are checked against. */
export function buildEvidence(input: { research?: string; files?: string; fileSources?: number[]; prompt?: string; outline?: string[] }): Evidence[] {
  return [
    ...(input.research ? evidenceLines(input.research, "research") : []),
    ...(input.files ? evidenceLines(input.files, "files", input.fileSources ?? []) : []),
    ...(input.prompt ? evidenceLines(input.prompt, "prompt") : []),
    ...(input.outline ?? []).flatMap((line) => evidenceLines(line, "outline"))
  ];
}

const close = (a: number, b: number) => a === b || Math.abs(a - b) <= Math.abs(b) * 0.005;
const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'");
const wordIn = (word: string, text: string) => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text);

/** True when `fact` is stated in `text`: the same number (and kind), the same year, or the same name. */
export function statedIn(fact: Fact, text: string): boolean {
  if (fact.kind === "name") {
    const t = fold(text);
    const name = fold(fact.text);
    if (wordIn(name, t)) return true;
    // "Berners-Lee" for "Tim Berners-Lee": every longer word of the name is there.
    const parts = name.split(/\s+/).filter((w) => w.length >= 3 && !JOINERS.has(w));
    return parts.length > 1 && parts.every((w) => wordIn(w, t));
  }
  return numberFacts(text).some((f) =>
    fact.kind === "date" ? (f.kind === "date" || f.kind === "number") && f.value === fact.value : f.kind === "number" && f.unit === fact.unit && close(f.value!, fact.value!)
  );
}

const RANK: Record<EvidenceFrom, number> = { research: 0, files: 0, prompt: 1, outline: 2 };
const STATUS: Record<EvidenceFrom, FactStatus> = { research: "sourced", files: "sourced", prompt: "given", outline: "outline" };

/** Where each fact is found; research and files give the sources of every passage that states it. */
export function checkFacts(facts: Fact[], evidence: Evidence[]): CheckedFact[] {
  return facts.map((fact) => {
    const hits = evidence.filter((e) => statedIn(fact, e.text));
    if (!hits.length) return { ...fact, status: "new", sources: [] };
    const best = hits.reduce((a, b) => (RANK[b.from] < RANK[a.from] ? b : a));
    const sources = [...new Set(hits.filter((h) => RANK[h.from] === 0).flatMap((h) => h.sources))].sort((a, b) => a - b);
    return { ...fact, status: STATUS[best.from], sources };
  });
}

/**
 * The facts to flag. In a researched deck, a fact counts when the research, the user's
 * files or the prompt state it; otherwise (no research) the approved outline counts too.
 */
export function unverifiedFacts(checked: CheckedFact[], researched: boolean): CheckedFact[] {
  return checked.filter((f) => f.status === "new" || (researched && f.status === "outline"));
}

/** True while a slide's text still says `fact` (it may have been edited since). */
export function stillSays(slideText: string, fact: string): boolean {
  return fold(slideText.replace(/(\d),(?=\d{3})/g, "$1")).includes(fold(fact.replace(/(\d),(?=\d{3})/g, "$1")));
}

type SlideLike = { elements: ReadonlyArray<{ type: string; role?: string; content?: string; nodes?: { label: string; detail?: string }[]; rows?: string[][] }> };

/**
 * A slide's text for fact checking: `body` is where names are looked for (body text, captions,
 * diagram and table text); `all` adds titles, labels and subtitles, which are title-cased, so
 * only their numbers and dates count.
 */
export function slideFactText(slide: SlideLike): { body: string; all: string } {
  const body: string[] = [];
  const rest: string[] = [];
  // A point's "Label:" lead and a diagram step's name are title-cased headings, like titles.
  const split = (text: string) => {
    for (const line of text.split("\n")) {
      const lead = /^(.{2,60}?):\s+(.+)$/u.exec(line.trim());
      if (lead) {
        rest.push(lead[1]);
        body.push(lead[2]);
      } else body.push(line);
    }
  };
  for (const e of slide.elements) {
    if (e.type === "text" && e.content && !(e as { code?: unknown }).code) {
      if (e.role === "body" || e.role === "caption") split(e.content);
      else rest.push(e.content);
    } else if (e.type === "diagram") {
      for (const n of e.nodes ?? []) {
        rest.push(n.label);
        if (n.detail) split(n.detail);
      }
    } else if (e.type === "table") body.push(...(e.rows ?? []).map((r) => r.join("; ")));
  }
  return { body: body.join("\n"), all: [...rest, ...body].join("\n") };
}

/** The facts on a slide: numbers and dates anywhere, names in its body text. */
export function slideFacts(slide: SlideLike): Fact[] {
  const { body, all } = slideFactText(slide);
  return [...extractFacts(all, ["number", "date"]), ...extractFacts(body, ["name"])].slice(0, 40);
}
