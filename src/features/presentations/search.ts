/**
 * Presentation search, shared by the browser (instant results as you type)
 * and the server (which builds the compact text index from stored decks).
 *
 * Matching ignores case and accents ("cafe" finds "Café"). A query of several
 * words matches when every word appears somewhere in the deck; the whole
 * phrase appearing together ranks higher.
 */

/** Text of one slide, as the search index stores it. */
export type SearchSlide = { text: string; notes: string };
export type SearchEntry = { id: string; title: string; slides: SearchSlide[] };

export type SearchHit = {
  slideIndex: number;
  where: "slide" | "notes";
  /** The snippet, split so the matching part can be highlighted. */
  before: string;
  match: string;
  after: string;
};
export type SearchResult = { id: string; score: number; titleMatch: boolean; hit: SearchHit | null };

export const MAX_QUERY_LENGTH = 100;
const MAX_SLIDE_TEXT = 2000;
const MAX_NOTES_TEXT = 1000;
const SNIPPET_CONTEXT = 32;

// ------------------------------------------------------------ text extraction

const str = (v: unknown) => (typeof v === "string" ? v : "");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The searchable text of a slide: text boxes, chart titles and series, diagram
 * labels and image / 3D model descriptions, plus speaker notes separately. Reads unknown
 * data defensively, so the server can index stored decks without a full parse.
 */
export function slideSearchText(slide: unknown): SearchSlide {
  const s = (slide ?? {}) as { elements?: unknown; speakerNotes?: unknown };
  const parts: string[] = [];
  for (const raw of Array.isArray(s.elements) ? s.elements : []) {
    const el = (raw ?? {}) as Record<string, unknown>;
    if (el.type === "text") parts.push(str(el.content).split(/\s*\n+\s*/).join(" · "));
    else if (el.type === "chart") {
      parts.push(str(el.title));
      if (Array.isArray(el.series)) for (const series of el.series) parts.push(str((series as { label?: unknown })?.label));
    } else if (el.type === "table" && Array.isArray(el.rows)) {
      for (const row of el.rows) if (Array.isArray(row)) parts.push(...row.map(str));
    } else if (el.type === "diagram" && Array.isArray(el.nodes)) {
      for (const node of el.nodes) parts.push(str((node as { label?: unknown })?.label));
    } else if (el.type === "image" || el.type === "model") parts.push(str(el.altText));
  }
  return {
    text: squash(parts.filter(Boolean).join(" · ")).slice(0, MAX_SLIDE_TEXT),
    notes: squash(str(s.speakerNotes)).slice(0, MAX_NOTES_TEXT)
  };
}

export function deckSearchEntry(id: string, title: string, slides: unknown): SearchEntry {
  return { id, title: squash(title), slides: (Array.isArray(slides) ? slides : []).slice(0, 100).map(slideSearchText) };
}

// ------------------------------------------------------------------- matching

/**
 * Lower-cases and strips accents one character at a time, remembering where
 * each folded character came from, so a match in the folded text can be cut
 * out of the original text (for the highlighted snippet).
 */
function fold(text: string): { folded: string; origin: number[] } {
  let folded = "";
  const origin: number[] = [];
  let i = 0;
  for (const ch of text) {
    let f = ch.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (!f) f = ch.toLowerCase();
    for (let k = 0; k < f.length; k++) origin.push(i);
    folded += f;
    i += ch.length;
  }
  origin.push(text.length);
  return { folded, origin };
}

export const foldQuery = (query: string) => fold(squash(query).slice(0, MAX_QUERY_LENGTH)).folded;

function snippet(text: string, start: number, end: number): Omit<SearchHit, "slideIndex" | "where"> {
  let from = Math.max(0, start - SNIPPET_CONTEXT);
  let to = Math.min(text.length, end + SNIPPET_CONTEXT * 2);
  // Don't cut words in half.
  if (from > 0) { const space = text.indexOf(" ", from); if (space !== -1 && space < start) from = space + 1; }
  if (to < text.length) { const space = text.lastIndexOf(" ", to); if (space > end) to = space; }
  return {
    before: (from > 0 ? "…" : "") + text.slice(from, start),
    match: text.slice(start, end),
    after: text.slice(end, to) + (to < text.length ? "…" : "")
  };
}

type Found = { field: number; start: number; end: number };

/** Finds `needle` (already folded) in the original `text`; returns original positions. */
function find(text: string, needle: string): { start: number; end: number } | null {
  if (!needle) return null;
  const { folded, origin } = fold(text);
  const at = folded.indexOf(needle);
  if (at === -1) return null;
  return { start: origin[at], end: origin[at + needle.length] };
}

/**
 * Searches decks for `query`. Results keep the input order among equal scores
 * (the library is newest first), best matches first.
 */
export function searchDecks(entries: SearchEntry[], query: string, limit = Infinity): SearchResult[] {
  const phrase = foldQuery(query);
  if (!phrase) return [];
  const words = Array.from(new Set(phrase.split(" ").filter(Boolean)));
  const results: SearchResult[] = [];

  for (const entry of entries) {
    // Fields in priority order: title, then each slide's text, then each slide's notes.
    const fields: { text: string; slideIndex: number; where: "title" | "slide" | "notes" }[] = [{ text: entry.title, slideIndex: -1, where: "title" }];
    entry.slides.forEach((s, i) => fields.push({ text: s.text, slideIndex: i, where: "slide" }));
    entry.slides.forEach((s, i) => fields.push({ text: s.notes, slideIndex: i, where: "notes" }));

    let phraseAt: Found | null = null;
    for (let f = 0; f < fields.length && !phraseAt; f++) {
      const pos = find(fields[f].text, phrase);
      if (pos) phraseAt = { field: f, ...pos };
    }

    let score = 0;
    let shown: Found | null = phraseAt;
    if (phraseAt) {
      const where = fields[phraseAt.field].where;
      score = where === "title" ? (phraseAt.start === 0 ? 120 : 100) : where === "slide" ? 60 : 40;
    } else if (words.length > 1) {
      // Every word somewhere in the deck (any field).
      const all = fields.map((f) => fold(f.text).folded).join("\n");
      if (!words.every((w) => all.includes(w))) continue;
      score = 20;
      for (let f = 0; f < fields.length && !shown; f++) {
        const pos = find(fields[f].text, words[0]);
        if (pos) shown = { field: f, ...pos };
      }
    } else {
      continue;
    }

    const titleMatch = shown?.field === 0;
    let hit: SearchHit | null = null;
    // A title match needs no snippet; otherwise show where it was found.
    if (shown && !titleMatch) {
      const field = fields[shown.field];
      hit = { slideIndex: field.slideIndex, where: field.where as "slide" | "notes", ...snippet(field.text, shown.start, shown.end) };
    }
    results.push({ id: entry.id, score, titleMatch, hit });
  }

  return results
    .map((r, order) => ({ r, order }))
    .sort((a, b) => b.r.score - a.r.score || a.order - b.order)
    .slice(0, limit)
    .map(({ r }) => r);
}

/** Splits `text` around the first match of `query` (whole phrase), for highlighting; null when absent. */
export function highlight(text: string, query: string): { before: string; match: string; after: string } | null {
  const pos = find(text, foldQuery(query));
  return pos ? { before: text.slice(0, pos.start), match: text.slice(pos.start, pos.end), after: text.slice(pos.end) } : null;
}
