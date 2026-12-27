/**
 * Image intelligence (v4 Sprint 20A, ADR-046). Stock photo search answers words, not
 * meaning: "internet history" returns signs that spell INTERNET. So a photo is chosen in
 * three steps, with general rules only (nothing knows about a topic, deck or template):
 *   1. Search words: each slide's own scene; a slide repeating another slide's words, or
 *      only the deck's subject, gets the words that make it different.
 *   2. Rank in code: what the photo shows (its description and tags) against this slide's
 *      distinctive words; photos of words, signs and logos, black-and-white photos, the
 *      wrong shape for the frame, too small for a large frame, or a scene already used are
 *      marked down.
 *   3. Look (when the model can see images): the top candidates of every photo slide,
 *      cropped as the slide shows them, go to one AI call that picks the photo that shows
 *      the slide's idea, or rejects them all and suggests better words (one more search).
 * Slides that summarise (agenda, recap, conclusion) get no stock photo: there is nothing
 * concrete to show.
 */
import { buildSlide, isCoverLayout, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { photoSrc } from "@/slide-engine/photos";
import type { Photo } from "@/slide-engine/schema";

export type Orientation = "landscape" | "portrait" | "squarish";
/** A search result with what the search engine says about it (all optional). */
export type PhotoCandidate = Photo & { alt?: string; tags?: string[]; likes?: number; width?: number; height?: number };
export type ImageData = { mediaType: string; data: string };
/**
 * Finds stock photos for a few search words (best first). Injected so the orchestrator
 * stays provider-agnostic and testable. `preview` downloads a small image to look at.
 */
export type PhotoFinder = ((query: string, opts?: { orientation?: Orientation }) => Promise<PhotoCandidate[]>) & {
  preview?: (url: string) => Promise<ImageData | null>;
};

type Planned = { layoutId: LayoutId; content: SlideContent };

/** The photo shape a frame needs: wide frames get landscape photos, side frames portrait. */
export function orientationFor(layoutId: LayoutId): Orientation {
  if (layoutId === "cover-photo" || layoutId === "photo-banner" || layoutId === "photo-background") return "landscape";
  if (layoutId === "cover-split") return "squarish";
  return "portrait";
}

const PLACEHOLDER: Photo = { provider: "unsplash", id: "frame", url: "https://images.unsplash.com/frame", author: "Frame", authorUrl: "https://unsplash.com/" };

/** Width ÷ height of the slide's photo frame as drawn (16:9 slide; boxes in % of the slide). */
export function frameAspect(p: Planned): number {
  const img = buildSlide(p.layoutId, p.content, sequentialIds("f"), undefined, { photo: PLACEHOLDER }).elements.find((e) => e.type === "image");
  if (!img || img.width <= 0 || img.height <= 0) return 16 / 9;
  return (img.width * 16) / (img.height * 9);
}

/** Large frames (covers, full-slide photos) need a sharper photo. */
const LARGE = new Set<LayoutId>(["cover-photo", "photo-background", "photo-banner"]);

const STOP = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "your", "their", "about", "how", "what", "are", "was", "has", "its", "our", "you", "who", "why", "when", "where", "which", "of", "in", "on", "to", "a", "an", "is", "by", "at", "or", "as", "be"]);
const wordsOf = (text: string) => new Set((text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !STOP.has(w)));
/** Same word or the same stem ("network" / "networks", "computing" / "computer"). */
const near = (a: string, b: string) => a === b || (a.length > 4 && b.length > 4 && a.slice(0, 5) === b.slice(0, 5));
const hits = (words: Set<string>, seen: Set<string>) => [...words].filter((w) => [...seen].some((x) => near(w, x))).length;

/** Words, signs, logos: a photo of text illustrates a word, not an idea. */
const TEXTY = /\b(?:signs?|signage|signboards?|neon|texts?|words?|letters?|lettering|logos?|posters?|billboards?|written|writing|typography|quotes?|screenshots?|graffiti|alphabet|scrabble|fonts?|headlines?|newspapers?|captions?)\b/i;
const MONO = /\b(?:black and white|black-and-white|monochrome|grayscale|greyscale|b&w)\b/i;

const slideText = (c: SlideContent) =>
  [c.title, c.subtitle, c.eyebrow, ...(c.bullets ?? []), ...(c.items ?? []).flatMap((it) => [it.label, it.text]), ...(c.leftBullets ?? []), ...(c.rightBullets ?? [])].filter(Boolean).join(" ");

const described = (c: PhotoCandidate) => [c.alt ?? "", ...(c.tags ?? [])].join(" ");

export type RankContext = {
  slide: SlideContent;
  layoutId: LayoutId;
  deckTitle?: string;
  /** Width ÷ height of the frame; defaults to the layout's frame. */
  aspect?: number;
  /** Photos already chosen for earlier slides. */
  chosen?: PhotoCandidate[];
};

/**
 * How well a photo suits a slide, from what the search engine says about it. Higher is
 * better; a photo with no description scores 0 apart from shape, size and position.
 */
export function photoScore(c: PhotoCandidate, ctx: RankContext, position = 0): number {
  const about = wordsOf(described(c));
  const deck = wordsOf(ctx.deckTitle ?? "");
  const query = wordsOf(ctx.slide.imageQuery ?? "");
  const own = wordsOf(slideText(ctx.slide));
  // The deck's subject is in every slide: words only this slide has count most.
  const distinct = new Set([...own].filter((w) => ![...deck].some((d) => near(w, d))));
  const queryDistinct = new Set([...query].filter((w) => ![...deck].some((d) => near(w, d))));
  let score = hits(queryDistinct, about) * 2 + hits(distinct, about) + (hits(query, about) - hits(queryDistinct, about)) * 0.75 + hits(deck, about) * 0.25;

  const asked = `${ctx.slide.imageQuery ?? ""} ${ctx.slide.title}`;
  if (TEXTY.test(described(c)) && !TEXTY.test(asked)) score -= 3;
  if (MONO.test(described(c)) && !MONO.test(asked)) score -= 1.5;
  if (c.likes !== undefined) score += Math.min(1, Math.log10(1 + Math.max(0, c.likes)) / 3);
  if (c.width && c.height) {
    const aspect = ctx.aspect ?? frameAspect({ layoutId: ctx.layoutId, content: ctx.slide });
    // Share of the photo that the crop throws away; a banner cut from a portrait photo loses most of it.
    const ratio = c.width / c.height / aspect;
    const lost = 1 - Math.min(ratio, 1 / ratio);
    if (lost > 0.4) score -= (lost - 0.4) * 3;
    if (LARGE.has(ctx.layoutId) && c.width < 1800) score -= 1;
  }
  for (const other of ctx.chosen ?? []) {
    const o = wordsOf(described(other));
    if (!o.size || !about.size) continue;
    const shared = hits(about, o);
    if (shared / Math.min(about.size, o.size) > 0.5) score -= 2;
    if (other.author === c.author) score -= 0.5;
  }
  return score - position * 0.05;
}

/** Candidates best first (never a photo already used elsewhere in the deck). */
export function rankPhotos<T extends PhotoCandidate>(list: T[], ctx: RankContext, used: Set<string> = new Set()): T[] {
  return list
    .map((c, k) => ({ c, s: photoScore(c, ctx, k) }))
    .filter(({ c }) => !used.has(c.id))
    .sort((a, b) => b.s - a.s)
    .map(({ c }) => c);
}

/** Slides that list or sum up other slides: a stock photo would only decorate them. */
const ABSTRACT = /\b(?:agenda|overview|contents|outline|summary|recap|key\s+takeaways|takeaways|conclusions?|in\s+short|questions|q\s*&\s*a|thank\s+you|references|sources|what\s+we(?:'|’|\s+wi)ll\s+cover|what\s+we\s+will\s+cover)\b/i;
export const isAbstractSlide = (c: SlideContent) => ABSTRACT.test(c.title) || ABSTRACT.test(c.eyebrow ?? "");

/**
 * Search words per slide. The AI's words are kept, unless they only name the deck's
 * subject or repeat an earlier slide's words: then the slide title's own words are added,
 * so two slides never search the same thing.
 */
export function photoQueries(planned: Planned[], deckTitle: string, isPhoto: (p: Planned) => boolean): (string | undefined)[] {
  const deck = wordsOf(deckTitle);
  const seen = new Set<string>();
  return planned.map((p, i) => {
    const q = (p.content.imageQuery ?? "").trim();
    if (!q || !isPhoto(p)) return undefined;
    const words = wordsOf(q);
    const generic = i > 0 && [...words].every((w) => [...deck].some((d) => near(w, d)));
    const key = [...words].sort().join(" ");
    let query = q;
    if (generic || seen.has(key)) {
      const extra = [...wordsOf(p.content.title)].filter((w) => !words.has(w) && ![...deck].some((d) => near(w, d))).slice(0, 3);
      if (extra.length) query = `${q} ${extra.join(" ")}`;
    }
    seen.add(key);
    return query;
  });
}

/** Size of the previews the model looks at: small, cropped like the frame. */
const PREVIEW_W = 320;
export const previewUrl = (c: Photo, aspect: number) => photoSrc(c, PREVIEW_W, Math.max(60, Math.min(640, Math.round(PREVIEW_W / aspect))));

export type LookSlide = { slide: number; index: number; isCover: boolean; candidates: PhotoCandidate[]; aspect: number };

/** The question for the look step: each slide's words and its candidates, labelled S<slide>-<letter>. */
export function lookRequest(slides: LookSlide[], planned: Planned[], deckTitle: string) {
  return {
    deckTitle,
    slides: slides.map((s) => {
      const c = planned[s.index].content;
      return {
        slide: s.slide,
        role: s.isCover ? "cover (the title goes over or beside the photo)" : "content",
        title: c.title,
        points: [...(c.bullets ?? []), ...(c.items ?? []).map((it) => `${it.label}: ${it.text}`)].slice(0, 5),
        searchedFor: c.imageQuery ?? "",
        candidates: s.candidates.map((_, k) => `S${s.slide}-${String.fromCharCode(65 + k)}`)
      };
    })
  };
}

export const isCover = (p: Planned) => isCoverLayout(p.layoutId);
