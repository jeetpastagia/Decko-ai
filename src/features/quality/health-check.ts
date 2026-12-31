/**
 * Slide health check ("layout QA"): finds problems a presenter would want to
 * fix before presenting or exporting. Pure function: the editor measures text
 * overflow in the browser and passes the result in.
 */
import { doubledWords, fillerPhrases, overclaims, repeatedSentences, yearsOutOfOrder } from "./content-checks";
import type { ImageElement, PresentationDocument, ShapeElement, Slide, SlideElement, TextElement } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import { contrastRatio } from "@/slide-engine/validation/contrast";
import { fonts, type FontId } from "@/slide-engine/fonts";
import { brokenWordIds, isThinSlide, notesProblem, smallBodyIds } from "./inspect";
import { slideFactText, stillSays } from "@/features/research/facts";

export type IssueSeverity = "error" | "warning" | "tip";
export type IssueKind =
  | "overflow" | "contrast" | "tiny_text" | "too_many_words" | "too_many_bullets" | "empty_text" | "missing_notes" | "duplicate_title"
  // v3 Sprint 15 part 2: the extended quality checker.
  | "overlap" | "off_slide" | "too_many_fonts" | "odd_font" | "low_resolution" | "empty_photo" | "missing_alt"
  // v3 Sprint 16 part 2: a figure or strong claim with no source on the slide.
  | "unsourced_claim"
  // v4 Sprint 19A: writing checks (content-checks.ts).
  | "doubled_word" | "filler_phrase" | "overclaim" | "repeated_sentence"
  // v4 Sprint 19C: text fitting and speaker notes (inspect.ts), years out of order.
  | "broken_word" | "small_body_text" | "notes_short" | "notes_long" | "notes_repeat" | "out_of_order" | "thin_slide"
  // v4 Sprint 20B: a fact generation couldn't find in the research, files, prompt or outline.
  | "unverified_fact"
  // v4 Sprint 22: the summary names a topic no slide teaches.
  | "uncovered_topic";
export type IssueFix = "shrink_text" | "delete_element" | "move_inside" | "match_font" | "remove_doubled_word";

export type Issue = {
  id: string;
  kind: IssueKind;
  severity: IssueSeverity;
  slideId: string;
  slideIndex: number;
  elementId?: string;
  message: string;
  fix?: IssueFix;
};

/** Element id → how much taller the text is than its box (1.2 = 20% too tall). */
export type OverflowMap = ReadonlyMap<string, number>;

export const LIMITS = {
  /** Smallest comfortable font size, in 1/1000 of slide width (≈ 18px on a 1280px slide). */
  minFontSize: 14,
  maxWordsPerSlide: 90,
  maxListItems: 6,
  /** Different font families in one deck before it looks inconsistent. */
  maxFonts: 3,
  /** A photo shown more than this many times bigger than its pixels looks blurry. */
  maxUpscale: 1.5,
  /** Share of the smaller element's area two elements may overlap. */
  maxOverlap: 0.2
} as const;

/** The slide size Decko checks image sharpness against (Full HD projector or screen). */
export const CHECK_SIZE = { width: 1920, height: 1080 } as const;

const severityRank: Record<IssueSeverity, number> = { error: 0, warning: 1, tip: 2 };

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

function contains(outer: { x: number; y: number; width: number; height: number }, inner: { x: number; y: number; width: number; height: number }) {
  return outer.x <= inner.x + 0.5 && outer.y <= inner.y + 0.5 && outer.x + outer.width >= inner.x + inner.width - 0.5 && outer.y + outer.height >= inner.y + inner.height - 0.5;
}

type Box = { x: number; y: number; width: number; height: number };
const area = (b: Box) => Math.max(0, b.width) * Math.max(0, b.height);
function intersection(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * The colour behind a text element: the top-most filled shape or photo under it,
 * else the slide background. A stock photo counts as its average colour; your own
 * photo has no known colour, so the answer is null (contrast can't be checked).
 */
export function backgroundBehind(slide: Slide, el: TextElement, theme: Theme): string | null {
  const index = slide.elements.indexOf(el);
  const z = (i: number) => slide.elements[i].zIndex ?? i;
  const below = slide.elements
    .map((e, i) => ({ e, i }))
    .filter(({ e, i }) => i !== index && z(i) < z(index) && contains(e, el) &&
      ((e.type === "shape" && e.shape !== "line" && e.shape !== "arrow") || (e.type === "image" && Boolean(e.photo || e.upload))))
    .sort((a, b) => z(b.i) - z(a.i));
  // Walk down through see-through shapes (a dark wash over a photo), blending as we go.
  const colorAt = (k: number): string | null => {
    const top = below[k]?.e;
    if (!top) return theme.colors.background;
    if (top.type === "image") return top.upload ? null : (top.photo?.color ?? null);
    const shape = top as ShapeElement;
    const fill = shape.customFill ?? theme.colors[shape.fillToken ?? "accent"];
    if (shape.opacity === undefined || shape.opacity >= 1) return fill;
    const under = colorAt(k + 1);
    // An unknown photo under a wash of 50%+: the wash decides how it reads.
    if (!under) return shape.opacity >= 0.5 ? fill : null;
    return mixHex(fill, under, shape.opacity);
  };
  return colorAt(0);
}

/** `a` laid over `b` at `amount` (0–1) opacity. */
function mixHex(a: string, b: string, amount: number): string {
  const rgb = (h: string) => { const n = h.replace("#", ""); const f = n.length === 3 ? n.split("").map((c) => c + c).join("") : n.slice(0, 6); return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v * amount + y[i] * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}

/** The font a text box is drawn in (its own pick, else the theme's or brand's heading/body font), by name. */
export function fontOf(el: TextElement, theme: Theme): string {
  return el.style.customFont ? fonts[el.style.customFont].label : labelOf(theme.fonts[el.style.fontFamilyToken]);
}
const labelOf = (font: { css: string; pptx: string }) => Object.values(fonts).find((f) => f.css === font.css)?.label ?? font.pptx;
const fontIdOf = (label: string) => (Object.keys(fonts) as FontId[]).find((id) => fonts[id].label === label);

/** How many times larger than its pixels your own photo is shown on a Full HD screen (1 = sharp). */
export function upscaleOf(el: ImageElement): number | null {
  if (!el.upload) return null;
  const cropW = (el.crop?.width ?? 100) / 100;
  const cropH = (el.crop?.height ?? 100) / 100;
  const srcW = el.upload.width * cropW;
  const srcH = el.upload.height * cropH;
  const boxW = (el.width / 100) * CHECK_SIZE.width;
  const boxH = (el.height / 100) * CHECK_SIZE.height;
  const scale = el.fit === "cover" ? Math.max(boxW / srcW, boxH / srcH) : Math.min(boxW / srcW, boxH / srcH);
  return Number.isFinite(scale) ? scale : null;
}

/**
 * Roughly where a text box's letters are (its box is often bigger than the text):
 * the longest line's width and the wrapped line count, placed by its alignment.
 * Font size is in 1/1000 of slide width; an average letter is about half as wide as tall.
 */
export function inkBox(el: TextElement): Box {
  const size = el.style.fontSize / 10; // % of slide width
  const charW = size * 0.5;
  const lineH = size * (el.style.lineHeight ?? 1.2) * (16 / 9); // % of slide height
  const lines = el.content.split("\n").filter((l) => l.trim());
  const longest = Math.max(...lines.map((l) => l.trim().length), 0) * charW + (el.style.listStyle && el.style.listStyle !== "none" ? size : 0);
  const width = Math.min(el.width, longest);
  const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil((l.trim().length * charW) / Math.max(1, el.width))), 0);
  const height = Math.min(el.height, rows * lineH);
  const x = el.style.align === "left" ? el.x : el.style.align === "right" ? el.x + el.width - width : el.x + (el.width - width) / 2;
  const y = el.style.verticalAlign === "top" ? el.y : el.style.verticalAlign === "bottom" ? el.y + el.height - height : el.y + (el.height - height) / 2;
  return { x, y, width, height };
}

/** Things a viewer reads or looks at (decoration shapes and lines don't count for overlap). */
function isContent(e: SlideElement): boolean {
  if (e.type === "text") return Boolean(e.content.trim());
  return e.type === "image" || e.type === "chart" || e.type === "diagram" || e.type === "table" || e.type === "model";
}
/** A photo or 3D scene filling (almost) the whole slide is a backdrop: text on it is intended. */
const isBackdrop = (e: SlideElement) => (e.type === "image" || e.type === "model") && area(e) >= 6000;
const kindName = (e: SlideElement) =>
  e.type === "text" ? (e.role === "title" ? "the title" : "a text box") : e.type === "image" ? "a photo" : e.type === "model" ? "a 3D model" : `a ${e.type}`;

/** Figures and strong claims an audience may ask "says who?" about. Plain years don't count. */
const CLAIM_PATTERNS = [
  /\d(?:[\d,.]*\d)?\s?%/,
  /[$€£₹¥]\s?\d/,
  /\d(?:[\d,.]*\d)?\s?(?:million|billion|trillion|crore|lakh|thousand)\b/i,
  /\b\d+(?:\.\d+)?\s?[x×](?!\w)/,
  /\b(?:largest|biggest|fastest|highest|lowest|most popular|fastest-growing|world'?s (?:first|largest|biggest|leading)|record-breaking|number one)\b/i
];

/** The first figure or strong claim in `text`, if any (e.g. "68%"). */
export function findClaim(text: string): string | null {
  for (const pattern of CLAIM_PATTERNS) {
    // An all-zero figure ("$0B", "0%", "000+") is a placeholder to replace, not a claim (D05).
    const match = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
    for (const m of text.matchAll(match)) {
      const figure = /^\D*([\d,.]*\d)/.exec(text.slice(m.index))?.[1];
      if (!figure || /[1-9]/.test(figure)) return m[0].trim();
    }
  }
  return null;
}

/** Slides that never need a source: the cover, closings and the Sources slide itself. */
const NO_SOURCE_LAYOUTS = new Set(["title", "closing", "sources"]);

export function checkDeck(doc: PresentationDocument, theme: Theme, overflow: OverflowMap = new Map()): Issue[] {
  const issues: Issue[] = [];
  const titleSeen = new Map<string, number>();
  // In a deck that cites sources, a missing one matters more.
  const deckHasSources = doc.slides.some((s) => s.sources.length > 0);
  // Later slide → the earlier slide it repeats a sentence from.
  const repeats = new Map(repeatedSentences(doc.slides.map((s) => s.elements.filter((e): e is TextElement => e.type === "text" && !e.code).map((e) => e.content).join("\n"))).map(([a, b]) => [b, a]));

  // Slide titles carry the story's dates; a history deck that jumps back is flagged.
  const backwards = yearsOutOfOrder(doc.slides.map((s) => s.elements.filter((e): e is TextElement => e.type === "text" && e.role === "title").map((e) => e.content).join(" ")));

  doc.slides.forEach((slide, slideIndex) => {
    const add = (issue: Omit<Issue, "id" | "slideId" | "slideIndex">) =>
      issues.push({ ...issue, id: `${issue.kind}:${slide.id}:${issue.elementId ?? ""}`, slideId: slide.id, slideIndex });
    const all = slide.elements.filter((e): e is TextElement => e.type === "text");
    // Code (Sprint 20C) is checked for fit and size, not as writing: no word counts, phrases or claims.
    const texts = all.filter((e) => !e.code);

    for (const el of all) {
      const label = el.role === "title" ? "The title" : el.code ? "The code" : "A text box";
      const ratio = overflow.get(el.id);
      // A lone decorative glyph (the big quote mark) isn't text a reader can lose (D05).
      const decorative = el.role === "label" && /^\p{P}$/u.test(el.content.trim());
      if (ratio !== undefined && ratio > 1 && !decorative) {
        add({ kind: "overflow", severity: "error", elementId: el.id, message: `${label} doesn't fit its box — about ${Math.round((ratio - 1) * 100)}% of the text is cut off.`, fix: "shrink_text" });
      }
      if (!el.content.trim()) {
        add({ kind: "empty_text", severity: "tip", elementId: el.id, message: "Empty text box — type something or remove it.", fix: "delete_element" });
        continue;
      }
      const textColor = el.style.customColor ?? theme.colors[el.style.colorToken];
      const large = el.style.fontSize >= 32 || (el.style.fontSize >= 24 && el.style.fontWeight >= 700);
      const ratioNeeded = large ? 3 : 4.5;
      const behind = backgroundBehind(slide, el, theme);
      const contrast = behind ? contrastRatio(textColor, behind) : Infinity;
      if (contrast < ratioNeeded && !el.code) {
        add({ kind: "contrast", severity: "warning", elementId: el.id, message: `${label} is hard to read (contrast ${contrast.toFixed(1)}:1, aim for ${ratioNeeded}:1).` });
      }
      if (el.style.fontSize < LIMITS.minFontSize) {
        add({ kind: "tiny_text", severity: "warning", elementId: el.id, message: `${label} is very small and may be unreadable on a projector.` });
      }
      if (el.style.listStyle && el.style.listStyle !== "none") {
        const items = el.content.split("\n").filter((l) => l.trim()).length;
        if (items > LIMITS.maxListItems) {
          add({ kind: "too_many_bullets", severity: "warning", elementId: el.id, message: `${items} list items — try ${LIMITS.maxListItems} or fewer, or split across two slides.` });
        }
      }
    }

    for (const el of slide.elements) {
      const b = rotatedBounds(el);
      if (b.x < -1 || b.y < -1 || b.x + b.width > 101 || b.y + b.height > 101) {
        const fits = b.width <= 100 && b.height <= 100 && !el.locked;
        add({ kind: "off_slide", severity: "warning", elementId: el.id, message: `${capital(kindName(el))} runs off the edge of the slide and will be cut off.`, ...(fits ? { fix: "move_inside" as const } : {}) });
      }
      if (el.type !== "image") continue;
      if (!el.photo && !el.upload) {
        add({ kind: "empty_photo", severity: "tip", elementId: el.id, message: "Empty photo frame — add a photo or remove it.", fix: "delete_element" });
        continue;
      }
      const scale = upscaleOf(el);
      if (scale !== null && scale > LIMITS.maxUpscale && el.upload) {
        add({ kind: "low_resolution", severity: "warning", elementId: el.id, message: `This photo is only ${el.upload.width}×${el.upload.height} pixels, so it will look blurry this big. Use a larger photo or make it smaller.` });
      }
      if (!el.altText.trim()) add({ kind: "missing_alt", severity: "tip", elementId: el.id, message: "Photo has no description (alt text) for screen readers." });
    }

    // Overlap: two things to read or look at covering each other (not a backdrop, not one group).
    const content = slide.elements.map((e, i) => ({ e, z: e.zIndex ?? i, box: e.type === "text" ? inkBox(e) : e })).filter(({ e }) => isContent(e) && !isBackdrop(e));
    const flagged = new Set<string>();
    for (let a = 0; a < content.length; a++) {
      for (let b = a + 1; b < content.length; b++) {
        const [lo, hi] = content[a].z <= content[b].z ? [content[a], content[b]] : [content[b], content[a]];
        const low = lo.e, high = hi.e;
        if (low.groupId && low.groupId === high.groupId) continue;
        const shared = intersection(lo.box, hi.box);
        if (shared < 1 || shared < LIMITS.maxOverlap * Math.min(area(lo.box), area(hi.box)) || flagged.has(high.id)) continue;
        flagged.add(high.id);
        add({ kind: "overlap", severity: "warning", elementId: high.id, message: `${capital(kindName(high))} overlaps ${kindName(low)} — move one so both can be seen.` });
      }
    }

    const total = texts.reduce((n, t) => n + words(t.content), 0);
    if (total > LIMITS.maxWordsPerSlide) {
      add({ kind: "too_many_words", severity: "warning", message: `${total} words on one slide — audiences read instead of listening. Aim for under ${LIMITS.maxWordsPerSlide}.` });
    }

    // Writing: one issue per kind per slide, on the first text box that has it.
    const firstWith = (find: (text: string) => string[]) => texts.map((t) => ({ t, hits: find(t.content) })).find((x) => x.hits.length);
    const doubled = firstWith(doubledWords);
    if (doubled) add({ kind: "doubled_word", severity: "warning", elementId: doubled.t.id, message: `"${doubled.hits[0]} ${doubled.hits[0]}" — the same word twice in a row.`, fix: "remove_doubled_word" });
    const filler = firstWith(fillerPhrases);
    if (filler) add({ kind: "filler_phrase", severity: "tip", elementId: filler.t.id, message: `"${filler.hits[0]}" sounds generic. Say the specific thing instead.` });
    const overclaim = firstWith(overclaims);
    if (overclaim) add({ kind: "overclaim", severity: "tip", elementId: overclaim.t.id, message: `"${overclaim.hits[0]}" may overstate it. Is it really true in every case?` });
    const repeat = repeats.get(slideIndex);
    if (repeat !== undefined) add({ kind: "repeated_sentence", severity: "tip", message: `Says nearly the same thing as slide ${repeat + 1}. Cut one, or make this slide add something new.` });

    for (const id of brokenWordIds(slide).slice(0, 1)) {
      add({ kind: "broken_word", severity: "warning", elementId: id, message: "A long word breaks in the middle in this box. Make the text smaller or the box wider, or switch layout.", fix: "shrink_text" });
    }
    for (const id of smallBodyIds(slide).slice(0, 1)) {
      add({ kind: "small_body_text", severity: "tip", elementId: id, message: "Body text is under about 16 pt — hard to read from the back of a room. Make the box bigger or switch to a roomier layout." });
    }
    // A template slide is short on purpose: it says what to put there (D05).
    if (doc.origin !== "template" && slideIndex > 0 && slideIndex < doc.slides.length - 1 && isThinSlide(slide)) {
      add({ kind: "thin_slide", severity: "warning", message: "This slide has very little on it. Add the points it should teach, or regenerate it." });
    }
    const back = backwards.get(slideIndex);
    if (back) add({ kind: "out_of_order", severity: "tip", message: `Goes back to ${back.year} after slide ${back.from + 1} (${back.before}). Is the order right for the story?` });
    if (!slide.speakerNotes.trim()) add({ kind: "missing_notes", severity: "tip", message: "No speaker notes yet." });
    else {
      const notes = notesProblem(slide);
      const content = slideIndex > 0 && !NO_SOURCE_LAYOUTS.has(slide.layoutId) && slide.layoutId !== "section";
      if (notes === "short" && content) add({ kind: "notes_short", severity: "tip", message: "Speaker notes are short. Aim for 40–120 words: an opening line, the explanation, an example and a link to the next slide." });
      if (notes === "long") add({ kind: "notes_long", severity: "tip", message: "Speaker notes are over 120 words — hard to use while presenting. Keep the key points." });
      if (notes === "repeat") add({ kind: "notes_repeat", severity: "tip", message: "Speaker notes mostly repeat the slide. Add what you'll say beyond it: an example, a reason, a story." });
    }

    // Facts generation couldn't find anywhere (Sprint 20B), while the slide still says them.
    const factText = slide.unverified?.length ? slideFactText(slide).all : "";
    const open = (slide.unverified ?? []).filter((f) => stillSays(factText, f.text));
    if (open.length) {
      const named = open.slice(0, 3).map((f) => `"${f.text}"`).join(", ") + (open.length > 3 ? ` and ${open.length - 3} more` : "");
      const where = open[0].against === "research" ? "in the research, your files or your prompt" : "in your outline or prompt";
      const holder = texts.find((t) => stillSays(t.content, open[0].text));
      add({ kind: "unverified_fact", severity: open[0].against === "research" ? "warning" : "tip", ...(holder ? { elementId: holder.id } : {}),
        message: `${named} ${open.length > 1 ? "weren't" : "wasn't"} found ${where}. Check ${open.length > 1 ? "them" : "it"} before presenting, and add a source if you have one.` });
    }

    if (!open.length && !slide.sources.length && slideIndex > 0 && !NO_SOURCE_LAYOUTS.has(slide.layoutId)) {
      const claim = texts.map((t) => ({ t, found: findClaim(t.content) })).find((c) => c.found);
      const chart = slide.elements.find((e) => e.type === "chart" && !e.dataNote?.trim());
      if (claim) {
        add({ kind: "unsourced_claim", severity: deckHasSources ? "warning" : "tip", elementId: claim.t.id,
          message: `"${claim.found}" has no source on this slide. Check it, then add where it comes from under Sources.` });
      } else if (chart) {
        add({ kind: "unsourced_claim", severity: deckHasSources ? "warning" : "tip", elementId: chart.id,
          message: "This chart doesn't say where its numbers come from. Add a source, or a note under the chart." });
      }
    }

    const title = texts.find((t) => t.role === "title")?.content.trim().toLowerCase();
    if (title) {
      const first = titleSeen.get(title);
      if (first !== undefined) add({ kind: "duplicate_title", severity: "tip", message: `Same title as slide ${first + 1} — consider making each title unique.` });
      else titleSeen.set(title, slideIndex);
    }
  });

  issues.push(...checkFonts(doc, theme));
  issues.push(...checkCoverage(doc));
  return issues.sort((a, b) => a.slideIndex - b.slideIndex || severityRank[a.severity] - severityRank[b.severity]);
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Inconsistent fonts: more than LIMITS.maxFonts families in the deck (one warning,
 * on the slide where the extra font first appears), and titles that use a different
 * font from most other titles (a tip with a one-click "match" fix).
 */
function checkFonts(doc: PresentationDocument, theme: Theme): Issue[] {
  const issues: Issue[] = [];
  const seen: string[] = [];
  let warned = false;
  const titles: { el: TextElement; slide: Slide; slideIndex: number; font: string }[] = [];
  doc.slides.forEach((slide, slideIndex) => {
    for (const el of slide.elements) {
      if (el.type !== "text" || !el.content.trim()) continue;
      const font = fontOf(el, theme);
      if (!seen.includes(font)) {
        seen.push(font);
        if (seen.length > LIMITS.maxFonts && !warned) {
          warned = true;
          issues.push({ id: `too_many_fonts:${slide.id}:${el.id}`, kind: "too_many_fonts", severity: "warning", slideId: slide.id, slideIndex, elementId: el.id,
            message: `Your deck uses ${seen.length}+ fonts (${seen.join(", ")}…). Two or three look more consistent.` });
        }
      }
      if (el.role === "title") titles.push({ el, slide, slideIndex, font });
    }
  });
  if (titles.length >= 3) {
    const counts = new Map<string, number>();
    for (const t of titles) counts.set(t.font, (counts.get(t.font) ?? 0) + 1);
    const [main, mainCount] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (mainCount > titles.length / 2) {
      for (const t of titles) {
        if (t.font === main) continue;
        issues.push({ id: `odd_font:${t.slide.id}:${t.el.id}`, kind: "odd_font", severity: "tip", slideId: t.slide.id, slideIndex: t.slideIndex, elementId: t.el.id,
          message: `This title is in ${t.font}; your other titles use ${main}.`, fix: "match_font" });
      }
    }
  }
  return issues;
}

/** The style change that makes a title use the font most titles use (for the "match_font" fix). */
export function matchingFont(doc: PresentationDocument, theme: Theme, el: TextElement): { customFont?: FontId } | null {
  const fontsUsed = doc.slides.flatMap((s) => s.elements.filter((e): e is TextElement => e.type === "text" && e.role === "title" && Boolean(e.content.trim())).map((e) => fontOf(e, theme)));
  const counts = new Map<string, number>();
  for (const f of fontsUsed) counts.set(f, (counts.get(f) ?? 0) + 1);
  const main = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!main || main === fontOf(el, theme)) return null;
  // The theme's own font for this box: drop the custom pick. Otherwise pick that font.
  if (labelOf(theme.fonts[el.style.fontFamilyToken]) === main) return { customFont: undefined };
  const id = fontIdOf(main);
  return id ? { customFont: id } : null;
}

/**
 * The box an element really covers once rotated, in % of the slide. The layout
 * keeps unrotated boxes on the slide; a turned one can still poke out at the corners.
 */
export function rotatedBounds(el: Box & { rotation?: number }): Box {
  const turn = ((el.rotation ?? 0) * Math.PI) / 180;
  if (!turn) return { x: el.x, y: el.y, width: el.width, height: el.height };
  // Work in a 16:9 space so angles are true on screen.
  const w = el.width * 16, h = el.height * 9;
  const cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
  const width = (w * cos + h * sin) / 16, height = (w * sin + h * cos) / 9;
  return { x: el.x + el.width / 2 - width / 2, y: el.y + el.height / 2 - height / 2, width, height };
}

/** Where an element goes so all of it, rotation included, is on the slide (the "move_inside" fix). */
export function insideSlide(el: Box & { rotation?: number }): { x: number; y: number } {
  const b = rotatedBounds(el);
  const dx = b.x < 0 ? -b.x : b.x + b.width > 100 ? 100 - (b.x + b.width) : 0;
  const dy = b.y < 0 ? -b.y : b.y + b.height > 100 ? 100 - (b.y + b.height) : 0;
  return { x: el.x + dx, y: el.y + dy };
}

/** Worst severity per slide, for dots on the slide rail. */
export function worstBySlide(issues: Issue[]): Map<string, IssueSeverity> {
  const out = new Map<string, IssueSeverity>();
  for (const i of issues) {
    const current = out.get(i.slideId);
    if (!current || severityRank[i.severity] < severityRank[current]) out.set(i.slideId, i.severity);
  }
  return out;
}

/** A smaller font size that should make overflowing text fit (text area grows ~ with size²). */
export function shrunkFontSize(fontSize: number, overflowRatio: number): number {
  const next = Math.floor(fontSize / Math.sqrt(overflowRatio) * 0.96);
  return Math.max(8, Math.min(fontSize - 1, next));
}

/** How many shrink steps "Shrink text to fit" may take before it reports what's left (D06). */
export const SHRINK_STEPS = 6;

/**
 * One step of "Shrink text to fit" (Sprint 20C part 2, D06): after each shrink the editor
 * measures again and re-runs the check. Fixed when the issue is gone; otherwise shrink
 * again, but not below the smallest readable size, then say what's left.
 */
export function shrinkStep(fontSize: number, stillThere: boolean, overflowRatio: number | undefined, steps: number):
  { done: "fixed" } | { done: "stuck" } | { fontSize: number } {
  if (!stillThere) return { done: "fixed" };
  if (steps >= SHRINK_STEPS || fontSize <= LIMITS.minFontSize) return { done: "stuck" };
  return { fontSize: Math.max(LIMITS.minFontSize, shrunkFontSize(fontSize, Math.max(1.05, overflowRatio ?? 1.1))) };
}

/** A slide that sums up the deck: its title says summary, recap, review, takeaways or conclusion. */
const RECAP_TITLE = /\b(?:summary|recap|review|key\s+takeaways?|takeaways?|conclusions?|what\s+we(?:'|’|\s+ha)ve\s+learn(?:ed|t)|in\s+short)\b/i;

/** All words a slide shows: text boxes, diagram steps, table cells. */
function slideWords(slide: Slide): string {
  return slide.elements.flatMap((e) =>
    e.type === "text" ? [e.content]
      : e.type === "diagram" ? e.nodes.flatMap((n) => [n.label, n.detail ?? ""])
        : e.type === "table" ? e.rows.flat()
          : []).join(" ").toLowerCase();
}

/**
 * The topics a summary lists ("classified into combination, decomposition, displacement
 * and redox"): the last word of each part of a list of three or more. Latin script only.
 */
export function listedTopics(line: string): string[] {
  const parts = line.split(/,|;|\band\b|\bor\b|·/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return [];
  return parts.map((p) => p.replace(/[.:!?()]+/g, " ").trim().split(/\s+/).at(-1)?.toLowerCase() ?? "").filter((w) => /^[a-z][a-z-]{4,}$/.test(w));
}

/** A word's stem for loose matching ("decomposition" ~ "decomposes"): its first 7 letters. */
const stem = (w: string) => w.slice(0, Math.min(7, Math.max(5, w.length - 2)));

/**
 * Coverage (v4 Sprint 22, after the blind comparison: a lesson's summary named reaction types
 * no slide taught). A summary or recap slide that lists topics no other slide mentions gets
 * a tip; nothing is changed.
 */
function checkCoverage(doc: PresentationDocument): Issue[] {
  const issues: Issue[] = [];
  doc.slides.forEach((slide, slideIndex) => {
    if (slideIndex === 0) return;
    const title = slide.elements.find((e): e is TextElement => e.type === "text" && e.role === "title")?.content ?? "";
    if (!RECAP_TITLE.test(title)) return;
    const others = doc.slides.filter((_, i) => i !== slideIndex && i !== 0).map(slideWords).join(" ");
    const lines = slide.elements.filter((e): e is TextElement => e.type === "text" && e.role !== "title").flatMap((e) => e.content.split("\n"));
    const missing = [...new Set(lines.flatMap(listedTopics))].filter((w) => !others.includes(stem(w)));
    if (!missing.length) return;
    const named = missing.slice(0, 4).map((w) => `"${w}"`).join(", ");
    const one = missing.length === 1;
    issues.push({
      id: `uncovered_topic:${slide.id}:`, kind: "uncovered_topic", severity: "warning", slideId: slide.id, slideIndex,
      message: `The summary mentions ${named}, but no slide explains ${one ? "it" : "them"}. Add a slide for ${one ? "it" : "them"}, or take ${one ? "it" : "them"} out of the summary.`
    });
  });
  return issues;
}
