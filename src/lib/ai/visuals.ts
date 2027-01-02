/**
 * Visual intelligence (v4 Sprint 19B, ADR-044). After the AI writes the deck, code
 * looks at each slide's content shape and picks the visual that explains it best,
 * then makes sure a longer deck is not all text. General rules only (no topic lists):
 *  - dated points → timeline; ordered steps or stages → process diagram;
 *  - "A vs B", pros/cons, before/after → comparison; roles or teams → columns;
 *  - decks of 8+ slides get at least one diagram, chart or table;
 *  - the opening slide gets a cover design that suits the deck type.
 * Words are never changed, only how they are drawn.
 */
import { bulletsToItems, isItemLayout, TEXT_MAX, type LayoutId, type SlideContent, type SlideItem } from "@/slide-engine/layouts";
import type { DeckPlan } from "@/features/generation/schemas";
import { firstYear } from "@/features/quality/content-checks";

type Planned = { layoutId: LayoutId; content: SlideContent };

/** Layouts whose points code may redraw (text layouts, not visuals, photos or statements). */
const REDRAWABLE = new Set<LayoutId>(["bullets", "cards", "agenda", "columns", "terms", "two-column"]);
const VISUAL = new Set<LayoutId>(["chart", "diagram", "table"]);

const DATE = /^(?:(?:c\.\s*)?(?:1[0-9]|20)\d{2}s?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}|q[1-4]\s+\d{4}|\d{1,2}(?:st|nd|rd|th)\s+century|(?:early|mid|late)[\s-]\d{4}s?)\b/i;
const STEP_LABEL = /^(?:step|stage|phase|level|week|day|month)\s*\d+\b/i;
const STEP_TITLE = /\b(?:steps?|process|how\s+to|stages?|phases?|workflow|life\s?cycle|procedure|roadmap|pipeline|journey)\b/i;
const VERSUS_TITLE = /\b(?:vs\.?|versus|compared?|comparison|pros\s+and\s+cons|before\s+and\s+after|differences?\s+between)\b/i;
const ROLE_TITLE = /\b(?:roles?|team|who\s+does\s+what|stakeholders?|responsibilit(?:y|ies)|players)\b/i;

/** Items of a slide: its items, its "Label: text" bullets, or a two-sides slide's two sides. */
function itemsOf(p: Planned): SlideItem[] {
  const c = p.content;
  if (p.layoutId === "two-column" && c.leftHeading && c.rightHeading) {
    return [
      // Every point of each side, whole (a 220-character cut once ended a side on "Unreactive
      // metals li", reviewer, Sprint 22); sides too long for a diagram box stay two columns.
      { label: c.leftHeading, text: (c.leftBullets ?? []).join("\n") },
      { label: c.rightHeading, text: (c.rightBullets ?? []).join("\n") }
    ];
  }
  return c.items?.length ? c.items : bulletsToItems(c.bullets);
}

/** Up to `max` characters, cut at a word. */
function short(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).replace(/[\s,;:.-]+$/u, "")}…`;
}

const startOf = (it: SlideItem) => (it.label ?? it.text ?? "").trim();
/** A year anywhere in the point ("launched in 1986"), not just at its start. */
const yearIn = (it: SlideItem) => firstYear(`${it.label ?? ""} ${it.text ?? ""}`);
/** Every point has a year: only then is a list a timeline (an undated step has no place on it). */
const allDated = (items: SlideItem[]) => items.length > 0 && items.every((it) => yearIn(it) !== undefined);
/** A timeline point's second line: its date, then its explanation (drawn as a caption). */
const withDate = (date: string, text?: string) => (text?.trim() ? `${date} · ${text.trim()}` : date).slice(0, TEXT_MAX.diagramDetail);
const mostly = (items: SlideItem[], test: (it: SlideItem) => boolean) => items.filter(test).length >= Math.ceil(items.length * 0.75);

/** Sentences a redraw leaves off the slide go into the speaker notes, so nothing is lost. */
function keepInNotes<T extends Planned>(p: T, lines: string[]): T {
  const kept = lines.map((l) => l.trim()).filter(Boolean);
  if (!kept.length || !("speakerNotes" in p)) return p;
  const notes = String((p as { speakerNotes?: unknown }).speakerNotes ?? "").trim();
  return { ...p, speakerNotes: [notes, ...kept].filter(Boolean).join("\n") };
}

/** Whether every point fits a diagram box whole (no diagram ever cuts a point). */
const fitsBoxes = (items: SlideItem[]) => items.every((it) => (it.text ?? "").length <= TEXT_MAX.diagramDetail && (it.label ?? "").length <= 80);

function asDiagram<T extends Planned>(p: T, type: "timeline" | "process" | "comparison", items: SlideItem[]): T {
  if (!fitsBoxes(items)) return p;
  // Every point keeps its whole text on the slide (v4 Sprint 20A): the name in the shape,
  // the explanation as its caption; a timeline point also shows its date.
  const nodes = items.map((it) => {
    if (type === "timeline") {
      const lead = (it.label ?? it.text ?? "").match(DATE)?.[0];
      if (!lead && it.label && yearIn(it) !== undefined) {
        // "Official Adoption" + "On January 1, 1983, ARPANET switched…": the name, its year, the sentence.
        return { label: short(it.label, 80), detail: withDate(String(yearIn(it)), it.text) };
      }
      const year = yearIn(it);
      const date = lead ?? (it.label && !year ? it.label : year !== undefined ? String(year) : it.label ?? "");
      const rest = it.label && DATE.test(it.label) ? it.text ?? "" : (it.text ?? "").replace(DATE, "").replace(/^[\s:–—-]+/u, "");
      // A short event is the point's name; a long one is its caption under the date.
      return rest.length <= 80 && rest ? { label: rest, detail: short(date, 40) } : { label: short(date, 80), ...(rest ? { detail: rest.slice(0, TEXT_MAX.diagramDetail) } : {}) };
    }
    const label = it.label ?? short(it.text ?? "", 60);
    return { label: short(label, 80), ...(it.label && it.text ? { detail: it.text.slice(0, TEXT_MAX.diagramDetail) } : {}) };
  });
  return { ...p, layoutId: "diagram", content: { ...p.content, bullets: undefined, items: undefined, leftBullets: undefined, rightBullets: undefined, diagram: { type, items: nodes } } };
}

/** The visual a slide's content asks for, or the slide unchanged. */
export function visualFor<T extends Planned>(p: T): T {
  // A "process" whose steps are mostly dated events is a timeline (sorted by year).
  const d = p.content.diagram;
  const steps = d?.items.map((it) => ({ label: it.label, text: it.detail })) ?? [];
  if (p.layoutId === "diagram" && d?.type === "process" && steps.length >= 3 && allDated(steps)) {
    const items = [...steps].sort((a, b) => (yearIn(a) ?? 0) - (yearIn(b) ?? 0));
    return { ...p, content: { ...p.content, diagram: { ...d, type: "timeline", items: items.map((it) => ({ label: it.label, detail: withDate(String(yearIn(it)), it.text) })) } } };
  }
  if (!REDRAWABLE.has(p.layoutId)) return p;
  const items = itemsOf(p);
  const n = items.length;
  const title = p.content.title;
  if (n >= 3 && n <= 8 && mostly(items, (it) => DATE.test(startOf(it)))) return asDiagram(p, "timeline", items) as T;
  if (n >= 3 && n <= 6 && (mostly(items, (it) => STEP_LABEL.test(startOf(it))) || (STEP_TITLE.test(title) && p.layoutId !== "two-column"))) return asDiagram(p, "process", items) as T;
  if (n >= 2 && n <= 4 && VERSUS_TITLE.test(title) && items.every((it) => it.label)) {
    return (p.layoutId === "two-column" ? p : asDiagram(p, "comparison", items)) as T;
  }
  if (n >= 2 && n <= 4 && ROLE_TITLE.test(title) && items.every((it) => it.label && it.text) && isItemLayout(p.layoutId)) {
    return { ...p, layoutId: "columns", content: { ...p.content, items } };
  }
  return p;
}

/**
 * A deck of 8+ slides with no chart, diagram or table gets one: the middle-most slide
 * that reads as ordered steps (agenda) becomes a process, or a two-to-four-sided one
 * (two-column, columns, short cards) becomes a comparison.
 */
export function ensureVisual<T extends Planned>(planned: T[]): T[] {
  if (planned.length < 8 || planned.some((p) => VISUAL.has(p.layoutId))) return planned;
  const middle = (planned.length - 1) / 2;
  const inner = planned.map((_, i) => i).filter((i) => i > 0 && i < planned.length - 1).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  const fits = (i: number): "process" | "comparison" | "timeline" | undefined => {
    const p = planned[i];
    const items = itemsOf(p);
    if (p.layoutId === "agenda" && items.length >= 3 && items.length <= 6) return allDated(items) ? "timeline" : "process";
    if ((p.layoutId === "two-column" || p.layoutId === "columns" || p.layoutId === "cards") && items.length >= 2 && items.length <= 4 && items.every((it) => it.label)) return "comparison";
    return undefined;
  };
  const pick = inner.find((i) => fits(i));
  if (pick === undefined) return planned;
  const out = [...planned];
  out[pick] = asDiagram(out[pick], fits(pick)!, itemsOf(out[pick])) as T;
  return out;
}

/**
 * Two diagrams side by side look like one slide twice (v4 Sprint 22). The structure
 * planner runs before the timeline and visual steps, so those can still put a diagram
 * next to another one. The second of the two goes back to the layout the AI wrote, or,
 * when the AI wrote both as diagrams, becomes a numbered list of the same points.
 * Nothing is cut: every step keeps its name and its sentence.
 */
export function separateDiagrams<T extends Planned>(out: T[], written: T[]): T[] {
  const res = [...out];
  for (let i = 2; i < res.length - 1; i++) {
    if (res[i].layoutId !== "diagram" || res[i - 1].layoutId !== "diagram") continue;
    const before = written[i];
    const free = (l: LayoutId) => l !== res[i - 1].layoutId && l !== res[i + 1]?.layoutId;
    if (before && before.layoutId !== "diagram" && free(before.layoutId)) {
      res[i] = before;
      continue;
    }
    const steps = res[i].content.diagram?.items ?? [];
    if (steps.length < 2 || steps.length > 8) continue;
    const layoutId: LayoutId | undefined = free("agenda") ? "agenda" : steps.length <= 6 && free("cards") ? "cards" : undefined;
    if (!layoutId) continue;
    const items = steps.map((s) => ({ label: s.label, ...(s.detail ? { text: s.detail } : {}) }));
    res[i] = { ...res[i], layoutId, content: { ...res[i].content, diagram: undefined, items } };
  }
  return res;
}

/**
 * Decks of 10+ slides open with an agenda when slide 2 is an overview: its points
 * become the titles of the slides that follow, so the agenda matches the deck.
 */
export function agendaFromTitles<T extends Planned>(planned: T[], titles: string[], skipLast: boolean): T[] {
  if (planned.length < 10 || planned.length < 3) return planned;
  const second = planned[1];
  if (!isAgendaSlide(second)) return planned;
  const following = titles.slice(2, skipLast ? -1 : undefined).slice(0, 8).map((t) => ({ label: short(t, 60) }));
  if (following.length < 2) return planned;
  const out = [...planned];
  out[1] = { ...second, layoutId: "agenda", content: { ...second.content, bullets: undefined, items: following } };
  return out;
}

/** The cover design for a deck type: business and academic decks put the photo beside the title, others go full photo. */
export function coverFor(deckType: DeckPlan["deckType"] | undefined): LayoutId {
  if (deckType === "business" || deckType === "pitch" || deckType === "report" || deckType === "academic") return "cover-split";
  return "cover-photo";
}

/** An overview slide: its title (or its small label) says agenda, overview, roadmap, "what we will cover"… */
const AGENDA = /\b(?:agenda|overview|contents|outline|roadmap|what\s+we(?:'|’|\s+wi)ll\s+cover|what\s+we\s+will\s+cover|today(?:'|’)s\s+plan|plan\s+for\s+today)\b/i;
export const isAgendaSlide = (p: Planned) => AGENDA.test(p.content.title) || AGENDA.test(p.content.eyebrow ?? "");

/** Titles plus points of a slide, for finding its year. */
const slideText = (p: Planned) => [p.content.title, p.content.subtitle, ...(p.content.bullets ?? []), ...(p.content.items ?? []).flatMap((it) => [it.label, it.text]), ...(p.content.diagram?.items ?? []).flatMap((it) => [it.label, it.detail])].filter(Boolean).join(" ");

/**
 * A deck that moves through time (4+ slides with a year, mostly forward) shows its
 * history as a timeline (v4 Sprint 19C): the slide whose points are dated becomes one,
 * or else the agenda becomes a timeline of the slides that follow, each with its year.
 */
export function ensureTimeline<T extends Planned>(planned: T[]): T[] {
  if (planned.some((p) => p.content.diagram?.type === "timeline" && p.layoutId === "diagram")) return planned;
  const years = planned.map((p, i) => (i === 0 ? undefined : firstYear(slideText(p))));
  const dated = years.map((y, i) => ({ y, i })).filter((d): d is { y: number; i: number } => d.y !== undefined);
  if (dated.length < 4) return planned;
  const forward = dated.slice(1).filter((d, k) => d.y >= dated[k].y).length;
  if (forward / (dated.length - 1) < 0.7) return planned;
  const out = [...planned];
  const pick = out.findIndex((p, i) => i > 0 && i < out.length - 1 && REDRAWABLE.has(p.layoutId) && p.layoutId !== "two-column" && itemsOf(p).length >= 3 && itemsOf(p).length <= 8 && allDated(itemsOf(p)));
  if (pick > 0) {
    out[pick] = asDiagram(out[pick], "timeline", itemsOf(out[pick])) as T;
    return out;
  }
  // The agenda becomes a timeline of the slides that follow, each with its year; an agenda
  // point's own sentence stays as that point's caption. (A recap slide keeps its content.)
  const agenda = out.findIndex((p, i) => i > 0 && i < 3 && REDRAWABLE.has(p.layoutId) && isAgendaSlide(p));
  const later = dated.filter((d) => d.i > agenda);
  if (agenda > 0 && later.length >= 3) {
    const was = out[agenda];
    const own = itemsOf(was);
    const textFor = (title: string) => own.find((it) => (it.label ?? "").trim().toLowerCase() === title.trim().toLowerCase())?.text;
    const nodes = later.slice(0, 8).map((d) => ({ label: short(planned[d.i].content.title, 80), detail: withDate(String(d.y), textFor(planned[d.i].content.title)) }));
    const used = new Set(later.slice(0, 8).map((d) => planned[d.i].content.title.trim().toLowerCase()));
    out[agenda] = keepInNotes({ ...was, layoutId: "diagram", content: { ...was.content, items: undefined, bullets: undefined, leftBullets: undefined, rightBullets: undefined, diagram: { type: "timeline", items: nodes } } },
      own.filter((it) => !used.has((it.label ?? "").trim().toLowerCase())).map((it) => [it.label, it.text].filter(Boolean).join(": ")));
  }
  return out;
}
