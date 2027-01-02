/**
 * AI orchestrator: runs the outline and slide-content tasks, validates every
 * model response, and assembles a canonical PresentationDocument.
 * The model chooses layouts and words; code builds all geometry.
 */
import { directMotion } from "@/features/motion/director";
import { DEFAULT_STYLE } from "@/features/motion/engine";
import { z } from "zod";
import { readPromptRules } from "@/features/generation/prompt-rules";
import { planStructure } from "./structure";
import { applyChartRequests, cleanPlan, lockHeadings, mergeRepeatedTopics, orderBySlidePlan, slidesForHeadings } from "./prompt-plan";
import { fixDoubledWords, mapStrings } from "@/features/quality/content-checks";
import { AIOutline, AISlide, AISlides, MAX_OUTLINE_SLIDES, Outline, outlineRange, type GenerationRequest, type OutlineSlide, type RegenerateSlideRequest } from "@/features/generation/schemas";
import { describeAttachments, type Attachment } from "@/features/attachments/schema";
import { buildSlide, isCoverLayout, isPhotoLayout, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { honestChartNotes } from "./chart-notes";
import { capPromptStrips, isTeachingDeck, limitPrompts, numberSections, restoreNumbers, routeFormula, withChemistry } from "./teaching";
import { agendaFromTitles, coverFor, ensureTimeline, ensureVisual, separateDiagrams, visualFor } from "./visuals";
import { newId } from "@/slide-engine/ids";
import { normalizePresentation } from "@/slide-engine/schema/normalize";
import { getTemplate, templateStructure } from "@/features/templates/catalog";
import { PresentationDocument, SCHEMA_VERSION, type Photo, type Slide } from "@/slide-engine/schema";
import { defaultThemeId, getTheme } from "@/slide-engine/themes";
import { AIError, type DeckoAIProvider, type StructuredRequest } from "./types";
import { copilotSystemPrompt, criticSystemPrompt, motionSystemPrompt, photoLookSystemPrompt, redesignSystemPrompt, outlineSystemPrompt, PROMPT_VERSION, regenerateSystemPrompt, slidesSystemPrompt } from "./prompts";
import { inspectPlanned, repairLayouts, type RepairSlide } from "./repair";
import { fits } from "@/features/quality/inspect";
import { AICopilotPlan, cleanCopilotPlan, contentFromTexts, CopilotPlan, type CleanChange, type CopilotRequest } from "@/features/copilot/plan";
import { modelCatalog } from "@/features/models/catalog";
import { asksForData, withSafetyChecks } from "@/features/copilot/safety";
import type { StageListener } from "@/features/generation/stages";
import { AICritique, cleanCritique, Critique, type CritiqueRequest } from "@/features/critic/review";
import type { RedesignReport, RedesignRequest } from "@/features/redesign/schema";
import { chartAsLines, composeNotes, missingLines, originalLines, slideText, tableAsLines, withFullChart, withFullTable } from "@/features/redesign/keep";
import { AIMotionPlan, type MotionPlanRequest } from "@/features/motion/ai-plan";
import { researchTopic } from "./research";
import { exampleKind, exampleSection } from "./prompts/examples";
import { documentSources, type ResearchSource } from "@/features/research/sources";
import { buildSourcesSlides } from "@/features/research/slide";
import { buildEvidence, checkFacts, slideFacts, unverifiedFacts } from "@/features/research/facts";
import type { SourceReference } from "@/slide-engine/schema";
import { clip, fillThin, fitContent, fitLayout, fitPosition, manyPoints, overLimitText, strayClosing, tidyEyebrow } from "./fit-content";

import { frameAspect, isCover, lookRequest, orientationFor, photoQueries, photoScore, previewUrl, rankPhotos, isAbstractSlide, type ImageData, type PhotoCandidate, type PhotoFinder } from "./photo-pick";
export type { PhotoFinder } from "./photo-pick";
export { orientationFor } from "./photo-pick";

/**
 * Relevance of a photo to its slide from its description (kept for callers; the full
 * ranking, with marks for text, shape and repeats, is photoScore in photo-pick).
 */
export function photoRelevance(alt: string | undefined, slide: SlideContent, deckTitle = ""): number {
  if (!alt) return 0;
  return Math.max(0, photoScore({ ...PROBE, alt }, { slide, layoutId: "photo", deckTitle, aspect: 1 }));
}
const PROBE: PhotoCandidate = { provider: "unsplash", id: "probe", url: "https://images.unsplash.com/probe", author: "probe", authorUrl: "https://unsplash.com/" };

const asPhoto = (p: PhotoCandidate): Photo => ({ provider: p.provider, id: p.id, url: p.url, author: p.author, authorUrl: p.authorUrl, ...(p.color ? { color: p.color } : {}) });

/** Text-only fallback for a photo slide when no photo was found: covers become the typographic cover. */
const withoutPhoto = (content: SlideContent, layoutId?: LayoutId): { layoutId: LayoutId; content: SlideContent } =>
  ({ layoutId: layoutId && isCoverLayout(layoutId) ? "title" : "bullets", content: { ...content, imageQuery: undefined } });

/** How many candidates of each slide the model looks at, and how many slides at most. */
const LOOK_CANDIDATES = 3;
const LOOK_SLIDES = 8;
/** A photo with a clearly bad description (text, repeats) is not used without being seen. */
const MIN_BLIND_SCORE = -1.5;
/** Searches with the model's better words, at most (the free photo quota is small). */
const MAX_RESEARCH = 3;

const AIPhotoLook = z.object({
  picks: z.array(z.object({
    slide: z.number().int().min(1).max(200),
    photo: z.string().max(12).nullable(),
    betterSearch: z.string().max(80).optional()
  })).max(LOOK_SLIDES)
});

/**
 * Picks a photo for every photo slide (v4 Sprint 20A, ADR-046): searches run in parallel
 * with each slide's own words; candidates are ranked in code; then, when the provider can
 * see images and the finder can preview them, one AI call looks at the top candidates,
 * cropped as each frame shows them, and picks one per slide or rejects them all (one more
 * search with its better words, ranked in code). Without the look step, the code ranking
 * decides. A slide left without a photo falls back to a text layout.
 */
async function pickPhotos(planned: { layoutId: LayoutId; content: SlideContent }[], findPhotos?: PhotoFinder, deckTitle = "", provider?: DeckoAIProvider, timeoutMs = 30_000): Promise<(Photo | undefined)[]> {
  if (!findPhotos) return planned.map(() => undefined);
  const queries = photoQueries(planned, deckTitle, (p) => isPhotoLayout(p.layoutId));
  const search = async (query: string, layoutId: LayoutId) => {
    const found = await findPhotos(query, { orientation: orientationFor(layoutId) }).catch(() => [] as PhotoCandidate[]);
    // Long, specific words can find nothing: try once with fewer words.
    const shorter = shorterSearch(query);
    return found.length || !shorter ? found : findPhotos(shorter, { orientation: orientationFor(layoutId) }).catch(() => [] as PhotoCandidate[]);
  };
  const candidates = await Promise.all(planned.map((p, i) => (queries[i] ? search(queries[i]!, p.layoutId) : Promise.resolve([] as PhotoCandidate[]))));
  const empty = queries.filter((q, i) => q && !candidates[i].length).length;
  if (empty) console.info(`[photos] slides without results=${empty}`);
  const aspects = planned.map((p, i) => (queries[i] ? frameAspect(p) : 1));
  const ctx = (i: number, chosen: PhotoCandidate[]) => ({ slide: planned[i].content, layoutId: planned[i].layoutId, deckTitle, aspect: aspects[i], chosen });

  // Code ranking, slide by slide: the cover first (it matters most), then in order.
  const order = planned.map((_, i) => i).filter((i) => candidates[i].length).sort((a, b) => Number(isCover(planned[b])) - Number(isCover(planned[a])) || a - b);
  const used = new Set<string>();
  const chosen: PhotoCandidate[] = [];
  const ranked: PhotoCandidate[][] = planned.map(() => []);
  const picks: (PhotoCandidate | undefined)[] = planned.map(() => undefined);
  for (const i of order) {
    ranked[i] = rankPhotos(candidates[i], ctx(i, chosen), used);
    const best = ranked[i][0];
    if (best && photoScore(best, ctx(i, chosen)) >= MIN_BLIND_SCORE) {
      picks[i] = best;
      used.add(best.id);
      chosen.push(best);
    }
  }

  const look = provider?.getCapabilities().vision && findPhotos.preview ? await lookAtPhotos(provider, findPhotos, planned, order, ranked, aspects, deckTitle, timeoutMs) : undefined;
  if (look) {
    const taken = new Set<string>();
    let searches = 0;
    // Slides that searched again: their new candidates are looked at too (one more call).
    const second: PhotoCandidate[][] = planned.map(() => []);
    for (const i of order) {
      const verdict = look.get(i);
      if (!verdict) continue;
      if (verdict.pick) {
        picks[i] = verdict.pick;
      } else if (verdict.betterSearch && searches++ < MAX_RESEARCH) {
        const more = await search(verdict.betterSearch, planned[i].layoutId);
        const list = rankPhotos(more, { ...ctx(i, chosen), slide: { ...planned[i].content, imageQuery: verdict.betterSearch } }, new Set([...taken, ...ranked[i].map((c) => c.id)]));
        const best = list[0];
        picks[i] = best && photoScore(best, { ...ctx(i, chosen), slide: { ...planned[i].content, imageQuery: verdict.betterSearch } }) >= 0 ? best : undefined;
        if (picks[i]) second[i] = list;
      } else {
        picks[i] = undefined;
      }
      // Two slides never share a photo: the later one takes its next candidate.
      if (picks[i] && taken.has(picks[i]!.id)) picks[i] = ranked[i].find((c) => !taken.has(c.id));
      if (picks[i]) taken.add(picks[i]!.id);
    }
    const again = order.filter((i) => second[i].length);
    if (again.length) {
      const verdicts = await lookAtPhotos(provider!, findPhotos, planned, again, second, aspects, deckTitle, timeoutMs);
      // Seen and rejected again: no photo (a text layout) rather than a poor one. A failed call keeps the code's pick.
      if (verdicts) for (const i of again) picks[i] = verdicts.get(i)?.pick;
    }
  }
  return picks.map((p) => (p ? asPhoto(p) : undefined));
}

type LookVerdict = { pick?: PhotoCandidate; betterSearch?: string };

/** The look step: one call with small previews; any failure returns undefined (code ranking stands). */
async function lookAtPhotos(provider: DeckoAIProvider, findPhotos: PhotoFinder, planned: { layoutId: LayoutId; content: SlideContent }[], order: number[], ranked: PhotoCandidate[][], aspects: number[], deckTitle: string, timeoutMs: number): Promise<Map<number, LookVerdict> | undefined> {
  const slides = order.slice(0, LOOK_SLIDES).map((i) => ({ slide: i + 1, index: i, isCover: isCover(planned[i]), candidates: ranked[i].slice(0, LOOK_CANDIDATES), aspect: aspects[i] })).filter((s) => s.candidates.length);
  if (!slides.length) return undefined;
  try {
    const images = await Promise.all(slides.map((s) => Promise.all(s.candidates.map((c) => findPhotos.preview!(previewUrl(c, s.aspect)).catch(() => null)))));
    // A candidate the model could not see is not offered.
    const shown = slides.map((s, k) => ({ ...s, candidates: s.candidates.filter((_, j) => images[k][j]), images: images[k].filter((x): x is ImageData => Boolean(x)) })).filter((s) => s.candidates.length);
    if (!shown.length) return undefined;
    const started = Date.now();
    const answer = await callValidated(provider, {
      task: "photo_look",
      system: photoLookSystemPrompt,
      user: lookRequest(shown, planned, deckTitle),
      attachments: shown.flatMap((s) => s.images.map((img, j) => ({ name: `S${s.slide}-${String.fromCharCode(65 + j)}`, mediaType: img.mediaType, kind: "binary" as const, data: img.data }))),
      timeoutMs: Math.min(timeoutMs, 30_000)
    }, AIPhotoLook);
    const out = new Map<number, LookVerdict>();
    for (const p of answer.picks) {
      const s = shown.find((x) => x.slide === p.slide);
      if (!s) continue;
      const m = /^S?\d*-?([A-Z])$/i.exec((p.photo ?? "").trim());
      const pick = m ? s.candidates[m[1].toUpperCase().charCodeAt(0) - 65] : undefined;
      out.set(s.index, pick ? { pick } : { betterSearch: cleanSearch(p.betterSearch) });
    }
    const rejected = [...out.values()].filter((v) => !v.pick).length;
    console.info(`[ai] task=photo_look slides=${shown.length} images=${shown.reduce((n, s) => n + s.images.length, 0)} rejected=${rejected} ms=${Date.now() - started}`);
    return out;
  } catch (error) {
    console.warn(`[ai] task=photo_look failed code=${error instanceof AIError ? error.code : "unknown"}`);
    return undefined;
  }
}

/** The search with its last words dropped (3 words left), or undefined when it is already short. */
export function shorterSearch(query: string): string | undefined {
  const words = query.trim().split(/\s+/).filter((w) => !/^(?:a|an|the|at|on|in|of|for|with|and|to|by|from|into|during)$/i.test(w));
  const short = words.slice(0, 3).join(" ");
  return words.length >= 2 && short.toLowerCase() !== query.trim().toLowerCase() ? short : undefined;
}

const cleanSearch = (q?: string) => {
  const t = (q ?? "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
  return t.split(" ").length >= 2 ? t.slice(0, 80) : undefined;
};

/**
 * Models often skip the photo layout, so code makes sure a deck gets some:
 * about one content slide in four (at least one from 4 slides up). The model's
 * own photo slides count first; then plain bullet slides with search words and
 * at most 4 points (so nothing is cut) are converted, never two photos in a row.
 * Slides that list or sum up others (agenda, recap, conclusion) never get a stock
 * photo: there is nothing concrete to show (v4 Sprint 20A).
 */
export function choosePhotoSlides<T extends { layoutId: LayoutId; content: SlideContent }>(planned: T[], every = 4): T[] {
  const total = planned.length;
  const content = Math.max(0, total - 2);
  // Teaching decks: about one in three (pictures help learners; Sprint 22). Others: one in four.
  const target = total >= 4 ? Math.max(1, Math.round(content / every)) : 0;
  const out = planned.map((p, i) => (i > 0 && isPhotoLayout(p.layoutId) && !isCoverLayout(p.layoutId) && isAbstractSlide(p.content) ? { ...p, ...withoutPhoto(p.content, p.layoutId) } : p));
  const isPhoto = (i: number) => out[i]?.layoutId === "photo";
  let count = out.filter((p) => p.layoutId === "photo").length;
  // Spread picks out: walk the middle slides in an order that starts near the middle.
  const order = Array.from({ length: content }, (_, k) => k + 1).sort((a, b) => Math.abs(a - total / 2) - Math.abs(b - total / 2));
  for (const i of order) {
    if (count >= target) break;
    const p = out[i];
    const ok = p.layoutId === "bullets" && p.content.imageQuery && !isAbstractSlide(p.content) && (p.content.bullets?.length ?? 0) >= 2 && (p.content.bullets?.length ?? 0) <= 4;
    if (ok && !isPhoto(i - 1) && !isPhoto(i + 1)) {
      out[i] = { ...p, layoutId: "photo" };
      count++;
    }
  }
  // Teaching decks (every 3) still short of pictures: a card or list slide of 2–4 complete
  // points shows them beside a photo, every point kept as "label: text" (Sprint 22).
  if (every <= 3) {
    for (const i of order) {
      if (count >= target) break;
      const p = out[i];
      const items = p.content.items ?? [];
      const ok = (p.layoutId === "cards" || p.layoutId === "agenda") && p.content.imageQuery && !isAbstractSlide(p.content) && items.length >= 2 && items.length <= 4 && items.every((it) => it.label && it.text);
      if (ok && !isPhoto(i - 1) && !isPhoto(i + 1)) {
        out[i] = { ...p, layoutId: "photo", content: { ...p.content, items: undefined, bullets: items.map((it) => `${it.label}: ${it.text}`) } };
        count++;
      }
    }
  }
  return out;
}

/** Slides written per model call; batches run in parallel to cut waiting time. */
export const SLIDES_PER_BATCH = 4;

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  delete json.$schema; // not accepted by all providers
  return json;
}

/**
 * `schema` validates the response leniently; `modelSchema` (optional) is the
 * stricter shape sent to the model, e.g. an exact slide count.
 */
/** Attempts per call when the answer doesn't match the schema (v4 Sprint 21: bounded repair). */
export const MAX_SCHEMA_ATTEMPTS = 2;

export async function callValidated<T>(provider: DeckoAIProvider, request: Omit<StructuredRequest, "schema">, schema: z.ZodType<T>, modelSchema: z.ZodType = schema) {
  const started = Date.now();
  const json = jsonSchema(modelSchema);
  for (let attempt = 1; ; attempt++) {
    const callStarted = Date.now();
    // Every attempt shares the call's own time limit, so a retry never doubles the wait.
    const timeoutMs = Math.max(1, request.timeoutMs - (callStarted - started));
    const result = await provider.generateStructured({ ...request, timeoutMs, schema: json });
    // Metadata only — never log prompt or deck content.
    console.info(`[ai] task=${request.task} provider=${result.provider} model=${result.model} prompt=${PROMPT_VERSION} ms=${Date.now() - callStarted} in=${result.usage?.inputTokens ?? "?"} out=${result.usage?.outputTokens ?? "?"}${attempt > 1 ? ` attempt=${attempt}` : ""}`);
    const parsed = schema.safeParse(result.data);
    if (parsed.success) return parsed.data;
    // One more try for a malformed answer, only while at least half the time is left.
    const halfLeft = Date.now() - started < request.timeoutMs / 2;
    console.warn(`[ai] task=${request.task} invalid answer attempt=${attempt} retry=${attempt < MAX_SCHEMA_ATTEMPTS && halfLeft}`);
    if (attempt >= MAX_SCHEMA_ATTEMPTS || !halfLeft) throw new AIError("AI_BAD_RESPONSE", "The AI returned data in an unexpected format. Please try again.", true);
  }
}

/**
 * Web research for the outline. A failed search never blocks the deck: Google Search has its
 * own, smaller free quota than plain generation, so a search limit falls back to no research.
 * Only a blocked topic stops here (the outline would be blocked too).
 */
async function researchFor(provider: DeckoAIProvider, request: GenerationRequest, timeoutMs: number) {
  if (!request.research) return { found: undefined, unavailable: false };
  try {
    const found = await researchTopic(provider, request, Math.min(timeoutMs, 60_000));
    return { found, unavailable: !found };
  } catch (error) {
    if (error instanceof AIError && error.code === "AI_BLOCKED") throw error;
    console.warn(`[ai] task=research failed code=${error instanceof AIError ? error.code : "unknown"}`);
    return { found: undefined, unavailable: true };
  }
}

/** How sources are listed for the AI: number, kind and title only. */
const sourceList = (sources: ResearchSource[]) => sources.map((s) => ({ n: s.n, kind: s.kind, title: s.title }));

const AGENDA_TITLE = /\b(agenda|overview|contents|outline|roadmap|what we('ll| will) cover|today)\b/i;

/**
 * Decks of 10+ slides get an agenda as slide 2 when the model wrote none and there is
 * room in the range. English only for now (the heading is not translated).
 */
export function withAgenda(slides: OutlineSlide[], max: number, language: string): OutlineSlide[] {
  if (slides.length < 10 || slides.length >= max || !/^en/i.test(language)) return slides;
  if (slides.slice(1, 3).some((s) => AGENDA_TITLE.test(s.title))) return slides;
  const following = slides.slice(1).filter((s) => s.kind !== "thank-you").map((s) => s.title).slice(0, 6);
  return [slides[0], { title: "Agenda", purpose: "What this talk covers, in order.", keyPoints: following }, ...slides.slice(1)];
}

export async function generateOutline(provider: DeckoAIProvider, request: GenerationRequest, timeoutMs: number, attachments: Attachment[] = [], onStage?: StageListener): Promise<Outline> {
  // Rules written in the prompt ("8 slides", "no thank-you slide") beat the picker settings.
  const rules = readPromptRules(request.topic);
  const thankYouSlide = rules.thankYouSlide ?? request.thankYouSlide;
  const base = rules.slides ?? outlineRange({ ...request, thankYouSlide });
  // Fixed headings need room: the cover, one slide each, and the closing slide (unless the prompt set a count).
  const need = rules.headings && !rules.slides ? slidesForHeadings(rules.headings, thankYouSlide) : 0;
  const range = need > base.min ? { min: need, max: Math.min(MAX_OUTLINE_SLIDES, Math.max(base.max, need)) } : base;
  const template = getTemplate(request.templateId);
  if (request.research) onStage?.({ stage: "research" });
  const { found, unavailable } = await researchFor(provider, request, timeoutMs);
  onStage?.({ stage: "outline" });
  const webSources = found?.sources ?? [];
  // The user's files are sources too, numbered after the web pages (only in a researched deck).
  const sources = request.research ? [...webSources, ...documentSources(attachments.map((a) => a.name), webSources.length + 1)] : [];
  const raw = await callValidated(
    provider,
    {
      task: "outline",
      system: outlineSystemPrompt,
      user: {
        topic: request.topic,
        audience: request.audience,
        tone: request.tone,
        language: request.language,
        slideCountRange: range,
        detail: request.detail,
        endWithThankYouSlide: thankYouSlide,
        ...(rules.headings ? { requiredHeadings: rules.headings } : {}),
        ...(rules.charts ? { requestedCharts: rules.charts } : {}),
        ...(rules.slidePlan ? { slidePlan: rules.slidePlan.map((e) => ({ slide: e.position + 1, covers: e.topic })) } : {}),
        ...(template ? { templateStructure: templateStructure(template).map(({ position, role }) => ({ position, role })) } : {}),
        ...(request.lengthMode === "duration" ? { talkMinutes: request.durationMinutes } : {}),
        ...(attachments.length ? { attachedFiles: describeAttachments(attachments) } : {}),
        ...(found?.research.brief ? { webResearch: found.research.brief, sources: sourceList(sources) } : {})
      },
      timeoutMs,
      ...(attachments.length ? { attachments } : {})
    },
    AIOutline,
    // The model is held to the range by the response schema itself.
    AIOutline.extend({ slides: AIOutline.shape.slides.min(range.min).max(range.max) })
  );
  const written: OutlineSlide[] = raw.slides.slice(0, range.max).map((slide, i, all) => ({
    title: clip(fixDoubledWords(slide.title), 120) ?? "Untitled",
    purpose: clip(slide.purpose, 240) ?? "",
    keyPoints: (slide.keyPoints ?? []).map((p) => clip(fixDoubledWords(p), 200)).filter((p): p is string => Boolean(p)).slice(0, 6),
    ...(thankYouSlide && i === all.length - 1 ? { kind: "thank-you" as const } : {})
  }));
  // Headings the user fixed win over the model's titles (v4 Sprint 19A).
  const headed = rules.headings ? lockHeadings(written, rules.headings) : written;
  // A slide-by-slide plan in the prompt fixes the order (v4 Sprint 21): planned slides go where the user said.
  const planned = rules.slidePlan && !rules.headings ? orderBySlidePlan(headed, rules.slidePlan) : { slides: headed, moved: 0 };
  if (planned.moved) console.info(`[ai] task=outline slide_plan=${rules.slidePlan!.length} moved=${planned.moved}`);
  // The same topic twice is one slide with both slides' points (Sprint 22), unless the user fixed the slides.
  const fixedSlides = Boolean(rules.slides || rules.headings || rules.slidePlan || template);
  const once = fixedSlides ? { slides: planned.slides, merged: 0 } : mergeRepeatedTopics(planned.slides, range.min);
  if (once.merged) console.info(`[ai] task=outline repeated_topics_merged=${once.merged}`);
  const locked = once.slides;
  // A long talk opens with an agenda (v4 Sprint 19C): added by code when the model left it out.
  const slides = rules.slides || rules.headings || rules.slidePlan || template ? locked : withAgenda(locked, range.max, request.language);
  const plan = cleanPlan(raw.plan);
  // The brief only matters when files were attached; otherwise it would just repeat the outline.
  const brief = attachments.length ? clip(raw.brief, 3000) : undefined;
  const outline = Outline.safeParse({
    title: clip(fixDoubledWords(raw.title), 120) ?? request.topic.slice(0, 120),
    slides,
    ...(plan ? { plan } : {}),
    ...(brief ? { brief } : {}),
    ...(sources.length ? { sources } : {}),
    ...(found ? { research: found.research } : {}),
    ...(unavailable ? { researchUnavailable: true } : {})
  });
  if (!outline.success) throw new AIError("AI_BAD_RESPONSE", "The AI produced an incomplete outline. Please try again.", true);
  return outline.data;
}

export type { GenerationStage, StageListener } from "@/features/generation/stages";

/** What happened while a deck was made: counts and slide numbers only, never content. */
export type DeckReport = {
  /** 1-based slides built from the approved outline because the AI failed on them twice. */
  fallback: number[];
  /** Batches that were tried a second time. */
  retried: number;
  /** Time per stage, for the logs. */
  ms: { write: number; photos: number; check: number; total: number };
};

export type DeckOptions = {
  onStage?: StageListener;
  /** Total time for the deck (the route's own limit minus a margin). */
  budgetMs?: number;
};

/** Errors a second try can't fix: stop at once instead of using more of the free quota. */
const FINAL_CODES = new Set(["AI_NOT_CONFIGURED", "AI_BLOCKED", "AI_RATE_LIMITED"]);
/** A failed batch is tried again only when this much of the deck's time is left. */
const MIN_RETRY_MS = 30_000;
export const DECK_BUDGET_MS = 150_000;

/**
 * A slide written from the approved outline alone (v4 Sprint 21): used when the AI failed on its
 * batch twice, so the deck still arrives whole. Full points from the outline, nothing cut.
 */
export function slideFromOutline(plan: OutlineSlide, index: number, total: number): AISlide {
  const notes = notesFromPlan(plan);
  if (index === 0) return { layoutId: "title", content: { title: plan.title, ...(plan.purpose ? { subtitle: clip(plan.purpose, 160) } : {}) }, speakerNotes: notes };
  if (index === total - 1 && plan.kind === "thank-you") return { layoutId: "closing", content: { title: plan.title }, speakerNotes: notes };
  const bullets = plan.keyPoints.length ? plan.keyPoints : plan.purpose ? [plan.purpose] : [];
  return { layoutId: "bullets", content: { title: plan.title, ...(bullets.length ? { bullets } : {}) }, speakerNotes: notes };
}

export async function generateDeck(provider: DeckoAIProvider, request: GenerationRequest, outline: Outline, timeoutMs: number, findPhotos?: PhotoFinder, options: DeckOptions = {}): Promise<PresentationDocument> {
  return (await generateDeckWithReport(provider, request, outline, timeoutMs, findPhotos, options)).deck;
}

export async function generateDeckWithReport(
  provider: DeckoAIProvider,
  request: GenerationRequest,
  outline: Outline,
  timeoutMs: number,
  findPhotos?: PhotoFinder,
  { onStage, budgetMs = DECK_BUDGET_MS }: DeckOptions = {}
): Promise<{ deck: PresentationDocument; report: DeckReport }> {
  const started = Date.now();
  const deadline = started + budgetMs;
  const indexes = outline.slides.map((_, i) => i);
  const batches: number[][] = [];
  for (let i = 0; i < indexes.length; i += SLIDES_PER_BATCH) batches.push(indexes.slice(i, i + SLIDES_PER_BATCH));

  const total = outline.slides.length;
  const template = getTemplate(request.templateId);
  const { charts } = readPromptRules(request.topic);
  // The template's layout for each position; its last layout (the closing) goes to the last slide.
  const suggested = (i: number) => !template ? undefined : i === total - 1 ? template.slides[template.slides.length - 1].layout : i < template.slides.length - 1 ? template.slides[i].layout : undefined;
  let written = 0;
  onStage?.({ stage: "write", done: 0, total });
  const writeBatch = (positions: number[], callTimeout: number) =>
      callValidated(
        provider,
        {
          task: "slide_content",
          // A sample of finished slides for this kind of deck (Sprint 20C): quality and format, not content.
          system: `${slidesSystemPrompt}\n\n${exampleSection(exampleKind(`${request.topic} ${outline.title}`, outline.plan))}`,
          user: {
            topic: request.topic,
            audience: request.audience,
            tone: request.tone,
            language: request.language,
            detail: request.detail,
            deckTitle: outline.title,
            // Whole story for context; only `writeSlides` are written in this call.
            storyline: outline.slides.map((s, i) => `${i + 1}. ${s.title}`),
            ...(outline.plan ? { deckPlan: { purpose: outline.plan.purpose, audienceLevel: outline.plan.audienceLevel, deckType: outline.plan.deckType } } : {}),
            ...(charts ? { requestedCharts: charts } : {}),
            ...(outline.brief ? { sourceBrief: outline.brief } : {}),
            ...(outline.sources?.length ? { sources: sourceList(outline.sources) } : {}),
            ...(outline.research?.brief ? { webResearch: outline.research.brief } : {}),
            writeSlides: positions.map((i) => ({
              slideNumber: i + 1,
              isFirstSlide: i === 0,
              isLastSlide: i === total - 1,
              isThankYouSlide: outline.slides[i].kind === "thank-you",
              title: outline.slides[i].title,
              purpose: outline.slides[i].purpose,
              keyPoints: outline.slides[i].keyPoints,
              ...(suggested(i) ? { suggestedLayout: suggested(i) } : {})
            }))
          },
          timeoutMs: callTimeout
        },
        AISlides,
        z.object({ slides: z.array(AISlide).length(positions.length) })
      ).then((r) => {
        written += positions.length;
        onStage?.({ stage: "write", done: Math.min(total, written), total });
        return { positions, slides: r.slides };
      });

  // Every batch runs at once; a failed batch is tried once more on its own (not the whole deck),
  // and if it fails again its slides are written from the approved outline (v4 Sprint 21).
  const settled = await Promise.allSettled(batches.map((positions) => writeBatch(positions, timeoutMs)));
  const failures = settled.flatMap((s) => (s.status === "rejected" ? [s.reason] : []));
  const final = failures.find((e) => e instanceof AIError && e.code === "AI_NOT_CONFIGURED");
  if (final) throw final;
  // Nothing written at all: report the real problem (quota, blocked, network) instead of an outline copy.
  if (failures.length === batches.length) throw failures[0] instanceof AIError ? failures[0] : new AIError("AI_UNAVAILABLE", "The AI service had a temporary problem.", true);
  let retried = 0;
  const results = await Promise.all(settled.map(async (s, k) => {
    if (s.status === "fulfilled") return s.value;
    const positions = batches[k];
    const left = deadline - Date.now();
    const code = s.reason instanceof AIError ? s.reason.code : "unknown";
    const retry = !FINAL_CODES.has(code) && left >= MIN_RETRY_MS;
    console.warn(`[ai] task=slide_content batch failed code=${code} slides=${positions.length} retry=${retry}`);
    if (retry) {
      retried++;
      try {
        // Leaves time for photos and the layout check after it.
        return await writeBatch(positions, Math.min(timeoutMs, left - 15_000));
      } catch (error) {
        console.warn(`[ai] task=slide_content retry failed code=${error instanceof AIError ? error.code : "unknown"}`);
      }
    }
    written += positions.length;
    onStage?.({ stage: "write", done: Math.min(total, written), total });
    return { positions, slides: positions.map((i) => slideFromOutline(outline.slides[i], i, total)), fallback: true };
  }));
  const fallback = results.flatMap((r) => ("fallback" in r ? r.positions.map((i) => i + 1) : []));
  const writeMs = Date.now() - started;

  // Text the user wrote or approved: the only place a big-number stat may come from.
  const sourceText = [request.topic, outline.title, outline.brief ?? "", outline.research?.brief ?? "", ...outline.slides.flatMap((s) => [s.title, s.purpose, ...s.keyPoints]),
    // Research sources may be named in a chart's note.
    ...(outline.sources ?? []).flatMap((s) => [s.title, s.publisher ?? ""])].join("\n");

  const technical = exampleKind(`${request.topic} ${outline.title}`, outline.plan) === "technical";
  // Slides map to positions by order. A missing slide falls back to the approved outline.
  const planned = results.flatMap(({ positions, slides: aiSlides }) =>
    positions.map((index, i) => {
      const plan = outline.slides[index];
      const fromPlan: AISlide = { layoutId: "bullets", content: { title: plan.title, bullets: plan.keyPoints }, speakerNotes: plan.purpose };
      // A "Thank you" the model wrote in place of a lesson slide would lose that topic: the
      // approved outline's slide is used instead (real chemistry deck, v4 Sprint 22).
      const stray = aiSlides[i] && strayClosing(aiSlides[i].content.title, plan, index, total);
      if (stray) console.info("[ai] task=stray_closing replaced=1");
      const given = (!stray && aiSlides[i]) || fromPlan;
      // "the the" and other doubled words never reach a slide (v4 Sprint 19A).
      // 7–8 points become a numbered list rather than losing any (Sprint 20B).
      const cleaned = manyPoints(mapStrings(given, fixDoubledWords));
      // Code slides only in programming/tech decks; elsewhere a code field is ignored (Sprint 20C).
      const raw = technical ? cleaned : { ...cleaned, layoutId: cleaned.layoutId === "code" ? ("bullets" as const) : cleaned.layoutId, content: { ...cleaned.content, code: undefined } };
      const placed = fitPosition(raw.layoutId, fitContent(raw.content), index, total);
      // A slide left nearly empty (a rejected visual, one line, an instruction) gets the outline's points.
      const fitted = index > 0 && index < total - 1 && plan.kind !== "thank-you" ? fillThin(fitLayout(placed.layoutId, placed.content, index, sourceText), plan.keyPoints) : fitLayout(placed.layoutId, placed.content, index, sourceText);
      // Text the content limits shorten is kept, in full, in the notes (never lost silently).
      const longer = overLimitText(raw.content);
      // Empty or junk notes ("test") are rebuilt from the approved outline (real-deck check, Sprint 20C).
      const own = clip(raw.speakerNotes, 2000) ?? "";
      const spoken = own.split(/\s+/).filter(Boolean).length >= 8 ? own : notesFromPlan(plan);
      const notes = [spoken, ...longer.map((t) => `Full point: ${t}`)].filter(Boolean).join("\n");
      return { ...fitted, speakerNotes: notes.slice(0, 4000), cites: index === 0 || plan.kind === "thank-you" ? [] : (raw.sources ?? []) };
    })
  );
  // Teaching decks (Sprint 22): formulas shown as worked examples, a few audience prompts,
  // and every number the user typed kept on a slide.
  const teaching = isTeachingDeck(outline.plan);
  const chem = planned.map(routeFormula).map((p) => (teaching ? withChemistry(p) : p));
  const balanced = chem.reduce((n, p) => n + ((p as { balanced?: number }).balanced ?? 0), 0);
  if (balanced) console.info(`[ai] task=equations balanced=${balanced}`);
  const taught = restoreNumbers(limitPrompts(chem, teaching), outline, request.topic);
  if (taught.restored) console.info(`[ai] task=numbers restored=${taught.restored}`);
  // Charts the user gave numbers for are drawn with exactly those numbers.
  const charted = applyChartRequests(taught.slides, charts);
  const photoPlan = findPhotos ? choosePhotoSlides(charted, teaching ? 3 : 4) : charted;
  // A template's own order of layouts is kept; otherwise code sets the deck's rhythm (Sprint 18)
  // and picks visuals from the content's shape, a cover and an agenda (Sprint 19B).
  const withPhotos = template ? photoPlan : designDeck(photoPlan, outline, Boolean(findPhotos));
  if (findPhotos) onStage?.({ stage: "photos" });
  const photosStarted = Date.now();
  // The photo look gets what is left of the deck's time (never more than its own limit).
  const photos = await pickPhotos(withPhotos, findPhotos, outline.title, provider, Math.max(5_000, Math.min(timeoutMs, deadline - Date.now() - 5_000)));
  const photosMs = Date.now() - photosStarted;
  onStage?.({ stage: "check" });
  const checkStarted = Date.now();
  // Render → Inspect → Repair → Validate before the deck is delivered (Sprint 19C).
  const checked = repairDeck(withPhotos.map((p, i) => (isPhotoLayout(p.layoutId) && !photos[i] ? { ...p, ...withoutPhoto(p.content, p.layoutId) } : p)), photos);
  const accessedAt = new Date().toISOString();
  const slides = checked.map((p, i) => {
    const photo = photos[i];
    const { layoutId, content } = isPhotoLayout(p.layoutId) && !photo ? withoutPhoto(p.content, p.layoutId) : p;
    return buildSlide(layoutId, tidyEyebrow(layoutId, content), () => newId("el"), { speakerNotes: p.speakerNotes, sources: citedSources(p.cites, outline.sources, accessedAt) }, photo ? { photo } : undefined);
  });
  for (const slide of slides) slide.id = newId("sl");
  // "Think about it" strips on at most one slide in three, where they found room (Sprint 22).
  if (teaching) capPromptStrips(slides);
  // Claim tracking (Sprint 20B): every fact is looked for in the research, files, prompt and outline.
  trackFacts(slides, outline, request.topic, accessedAt);
  // Honest chart notes (Sprint 22): a chart never names a source that isn't really there.
  const notes = honestChartNotes(slides, {
    prompt: request.topic,
    files: outline.brief,
    research: outline.research?.brief,
    sourceNames: (outline.sources ?? []).flatMap((s) => [s.title, s.publisher ?? "", s.url ? hostOf(s.url) : ""])
  });
  if (notes) console.info(`[ai] task=chart_notes changed=${notes}`);
  // A researched deck ends with its sources, before the thank-you slide if there is one.
  if (outline.sources?.length) {
    const listed = buildSourcesSlides(outline.sources.map((s) => toReference(s, accessedAt)), () => newId("el"));
    for (const slide of listed) slide.id = newId("sl");
    const at = outline.slides[outline.slides.length - 1]?.kind === "thank-you" ? slides.length - 1 : slides.length;
    slides.splice(at, 0, ...listed);
  }

  const now = new Date().toISOString();
  const doc = normalizePresentation({
    schemaVersion: SCHEMA_VERSION,
    id: newId("deck"),
    title: outline.title,
    origin: "ai",
    aspectRatio: "16:9",
    themeId: getTheme(request.themeId ?? defaultThemeId).id,
    locale: request.language.toLowerCase().startsWith("en") ? "en" : request.language.slice(0, 35),
    slides,
    createdAt: now,
    updatedAt: now,
    // A template brings its own motion style and 3D world or background (v3 Sprint 14).
    ...(template ? { motion: template.motion } : {})
  });
  // v2 motion: every new deck starts with a Smooth plan (owner decision 2026-12-19), or the template's style.
  const valid = PresentationDocument.safeParse(directMotion(doc, template?.motion.style ?? DEFAULT_STYLE));
  if (!valid.success) throw new AIError("AI_BAD_RESPONSE", "The generated deck failed validation. Please try again.", true);
  const report: DeckReport = { fallback, retried, ms: { write: writeMs, photos: photosMs, check: Date.now() - checkStarted, total: Date.now() - started } };
  // Counts and timings only, never content.
  console.info(`[ai] task=deck slides=${valid.data.slides.length} batches=${batches.length} retried=${retried} fallback=${fallback.length} write_ms=${report.ms.write} photos_ms=${report.ms.photos} check_ms=${report.ms.check} total_ms=${report.ms.total}`);
  return { deck: valid.data, report };
}

/**
 * Code-only repair for one slide (Regenerate, Copilot): a roomier layout for the same
 * content when it does not fit. Content is never shortened or moved off the slide
 * (v4 Sprint 20A): what still does not fit stays, and the Check tab points it out.
 */
function fitSlide(p: RepairSlide, photo?: Photo): RepairSlide {
  return repairLayouts([p], [photo]).slides[0];
}

/**
 * Render → Inspect → Repair → Validate before a deck is delivered (v4 Sprint 19C, ADR-045;
 * changed in Sprint 20A, ADR-046): every slide is built and inspected; a slide whose text
 * does not fit takes a roomier layout that holds the same content. Nothing is shortened,
 * cut or moved into the notes to fit a box — the owner's rule: full content on the slide,
 * the user adjusts the layout if needed. Counts are logged, never content.
 */
export function repairDeck<T extends RepairSlide>(planned: T[], photos: (Photo | undefined)[]): T[] {
  const layout = repairLayouts(planned, photos);
  const slides = planned.map((p, i) => ({ ...p, layoutId: layout.slides[i].layoutId }));
  const remaining = slides.filter((p, i) => !fits(inspectPlanned(p, photos[i]))).length;
  console.info(`[ai] task=quality slides=${planned.length} switched=${layout.switched.length} remaining=${remaining}`);
  return slides;
}

/**
 * Code's design pass over a written deck (not for templates): visuals from the content's
 * shape, the structure rules, at least one visual in longer decks, an agenda that lists
 * the deck, and a photo cover when photos are available and the AI gave cover words.
 */
export function designDeck<T extends { layoutId: LayoutId; content: SlideContent }>(planned: T[], outline: Outline, photos: boolean): T[] {
  const titles = outline.slides.map((s) => s.title);
  const lastIsThanks = outline.slides.at(-1)?.kind === "thank-you";
  const shaped = planned.map((p, i) => (i === 0 || i === planned.length - 1 ? p : visualFor(p)));
  const designed = separateDiagrams(ensureVisual(ensureTimeline(planStructure(agendaFromTitles(shaped, titles, lastIsThanks)))), planned);
  // Teaching decks number their sections: "01 · Observe" (Sprint 22).
  const out = isTeachingDeck(outline.plan) ? numberSections(designed) : designed;
  const cover = out[0];
  if (photos && cover?.layoutId === "title" && cover.content.imageQuery) {
    out[0] = { ...cover, layoutId: coverFor(outline.plan?.deckType) };
  }
  return out;
}

/** A numbered source as it is kept on a slide. */
function toReference(s: ResearchSource, accessedAt: string): SourceReference {
  return { id: newId("src"), title: s.title, kind: s.kind, ...(s.url ? { url: s.url, accessedAt } : {}), ...(s.publisher ? { publisher: s.publisher } : {}) };
}

/**
 * Claim tracking (v4 Sprint 20B, ADR-047). For each content slide (not the cover, not the
 * closing): its numbers, dates and names are looked for in the research, the user's files,
 * the prompt and the approved outline. A fact a research line states adds that line's
 * sources to the slide; facts found nowhere are listed in `unverified` for the Check tab.
 * Slide text is never changed. In a researched deck, slides with sourced facts show a source line.
 */
export function trackFacts(slides: Slide[], outline: Outline, prompt: string, accessedAt: string): { checked: number; sourced: number; unverified: number } {
  const researched = Boolean(outline.sources?.length);
  const fileSources = (outline.sources ?? []).filter((s) => s.kind === "document").map((s) => s.n);
  const evidence = buildEvidence({
    research: outline.research?.brief,
    files: outline.brief,
    fileSources,
    prompt,
    outline: [outline.title, ...outline.slides.flatMap((s) => [s.title, s.purpose, ...s.keyPoints])]
  });
  const totals = { checked: 0, sourced: 0, unverified: 0 };
  const last = slides.length - 1;
  slides.forEach((slide, i) => {
    if (i === 0 || (i === last && (slide.layoutId === "closing" || outline.slides[outline.slides.length - 1]?.kind === "thank-you"))) return;
    if (slide.layoutId === "closing" || slide.layoutId === "sources") return;
    const checked = checkFacts(slideFacts(slide), evidence);
    if (!checked.length) return;
    const found = checked.flatMap((f) => f.sources);
    if (found.length && outline.sources?.length) {
      const have = new Set(slide.sources.map((s) => s.title + (s.url ?? "")));
      const extra = citedSources(found, outline.sources, accessedAt).filter((s) => !have.has(s.title + (s.url ?? "")));
      slide.sources = [...slide.sources, ...extra].slice(0, 10);
    }
    const unverified = unverifiedFacts(checked, researched);
    if (unverified.length) slide.unverified = unverified.slice(0, 20).map((f) => ({ text: f.text.slice(0, 80), against: researched ? "research" : "outline" }));
    if (researched && slide.sources.length && checked.some((f) => f.status === "sourced")) slide.showSources = true;
    totals.checked += checked.length;
    totals.sourced += checked.filter((f) => f.status === "sourced").length;
    totals.unverified += unverified.length;
  });
  // Counts only — never the facts themselves.
  console.info(`[ai] task=facts checked=${totals.checked} sourced=${totals.sourced} unverified=${totals.unverified} researched=${researched}`);
  return totals;
}

/** Speaker notes from the outline when the model left none: the slide's purpose, then its points. */
export function notesFromPlan(plan: Pick<OutlineSlide, "purpose" | "keyPoints">): string {
  const sentence = (t: string) => { const x = t.trim().replace(/\s*\[\d+(?:,\s*\d+)*\]/g, ""); return x ? (/[.!?]$/.test(x) ? x : `${x}.`) : ""; };
  return [sentence(plan.purpose), ...plan.keyPoints.map(sentence)].filter(Boolean).join(" ").slice(0, 2000);
}

/** The sources a slide cites, by number; unknown numbers are dropped. */
export function citedSources(cites: number[], sources: ResearchSource[] | undefined, accessedAt: string): SourceReference[] {
  if (!sources?.length) return [];
  const byNumber = new Map(sources.map((s) => [s.n, s]));
  const numbers = [...new Set(cites.filter((n) => Number.isInteger(n)))].slice(0, 10);
  return numbers.flatMap((n) => (byNumber.has(n) ? [toReference(byNumber.get(n)!, accessedAt)] : []));
}

/**
 * Regenerate a single slide. Returns a new Slide (fresh element IDs); the caller
 * keeps the original slide ID via the `replace_slide` operation, so unrelated
 * slides and user edits elsewhere are never touched.
 */
export async function regenerateSlide(provider: DeckoAIProvider, input: RegenerateSlideRequest, timeoutMs: number, findPhotos?: PhotoFinder): Promise<Slide> {
  const total = input.storyline.length;
  const result = await callValidated(
    provider,
    {
      task: "slide_regenerate",
      system: regenerateSystemPrompt,
      user: { ...input.context, deckTitle: input.deckTitle, storyline: input.storyline, slideNumber: input.index + 1, current: input.current, instruction: input.instruction },
      timeoutMs
    },
    z.object({ slide: AISlide })
  );
  const c = input.current;
  const sourceText = [input.context.topic, input.deckTitle, ...input.storyline, input.instruction, c.title, c.subtitle, c.stat, ...(c.bullets ?? []), ...(c.leftBullets ?? []), ...(c.rightBullets ?? []),
    // The slide's own chart and table count as the user's data.
    ...(c.chart?.series.flatMap((x) => x.values.map(String)) ?? []), ...(c.table?.flat() ?? [])]
    .filter(Boolean)
    .join("\n");
  const placed = fitPosition(result.slide.layoutId, fitContent(result.slide.content), input.index, total);
  let fitted = fitLayout(placed.layoutId, placed.content, input.index, sourceText);
  let photo: Photo | undefined;
  if (isPhotoLayout(fitted.layoutId)) {
    const query = fitted.content.imageQuery ?? "";
    // Same words as the photo already on the slide: leave the frame empty here and
    // the editor keeps the existing photo (replace_slide), saving a search.
    const keep = input.keepPhoto && query.toLowerCase() === (c.imageQuery ?? "").trim().toLowerCase();
    if (!keep) {
      [photo] = await pickPhotos([fitted], findPhotos, input.deckTitle, provider, timeoutMs);
      if (!photo) fitted = withoutPhoto(fitted.content, fitted.layoutId);
    }
  }
  const checked = fitSlide({ ...fitted, speakerNotes: clip(result.slide.speakerNotes, 2000) ?? "" }, photo);
  const slide = buildSlide(checked.layoutId, tidyEyebrow(checked.layoutId, checked.content), () => newId("el"), { speakerNotes: checked.speakerNotes, sources: [] }, photo ? { photo } : undefined);
  slide.id = newId("sl");
  return slide;
}

/**
 * AI motion plan (Sprint 8): returns the model's validated plan. The browser
 * binds it to element ids and applies it as one undoable operation.
 */
export async function planMotion(provider: DeckoAIProvider, input: MotionPlanRequest, timeoutMs: number): Promise<AIMotionPlan> {
  const plan = await callValidated(provider, { task: "motion_plan", system: motionSystemPrompt, user: input, timeoutMs }, AIMotionPlan);
  return { ...plan, summary: clip(plan.summary, 240) ?? "Motion planned.", slides: plan.slides.slice(0, input.slides.length) };
}

/**
 * AI Copilot (v3 Sprint 15, ADR-034): one model call proposes changes; code keeps
 * only those that fit the request and scope, then builds any new or rewritten
 * slides (layout budgets, grounded numbers, photos). Nothing is applied here:
 * the browser previews the plan and applies what the user keeps.
 */
export async function planCopilot(provider: DeckoAIProvider, input: CopilotRequest, timeoutMs: number, findPhotos?: PhotoFinder): Promise<CopilotPlan> {
  const raw = await callValidated(provider, { task: "copilot", system: copilotSystemPrompt, user: input, timeoutMs }, AICopilotPlan);
  const plan = cleanCopilotPlan(input, raw);
  const total = input.slides.length;
  // Text already in the deck (and the instruction): the only place chart and stat numbers may come from.
  const sourceText = [input.context.topic, input.deckTitle, input.instruction,
    ...input.slides.flatMap((s) => [...s.texts.map((t) => t.text), s.notes ?? "", ...(s.data?.chart?.series.flatMap((x) => x.values.map(String)) ?? []), ...(s.data?.table?.flat() ?? [])])]
    .join("\n");

  const build = async (change: CleanChange): Promise<Slide | undefined> => {
    const described = change.action === "add" ? undefined : input.slides[change.slide - 1];
    if (change.action === "model") {
      // The slide's own words fill anything the AI left out (its tagline, its label).
      const own = fitContent(contentFromTexts(described?.texts ?? []));
      const ai = change.newSlide ? fitContent(change.newSlide.content) : own;
      const content = { ...ai, eyebrow: ai.eyebrow ?? own.eyebrow, bullets: ai.bullets?.length ? ai.bullets : own.bullets };
      const slide = buildSlide("photo", { ...content, bullets: content.bullets?.slice(0, 4), imageQuery: undefined }, () => newId("el"), { speakerNotes: described?.notes ?? "", sources: [] });
      const model = change.model ?? "globe";
      slide.elements = slide.elements
        .filter((e) => e.type !== "text" || e.content.trim())
        .map((e) => e.type === "image" ? { id: e.id, type: "model" as const, source: { kind: "library" as const, model }, x: 55, y: 12, width: 41, height: 76, altText: modelCatalog[model].alt } : e);
      return slide;
    }
    if (!change.newSlide) return undefined;
    // Position in the deck after the change: an added slide sits right after `slide`.
    const index = change.action === "add" ? change.slide : change.slide - 1;
    const size = change.action === "add" ? total + 1 : total;
    const ai = keepSlideData(change.newSlide.layoutId, fitContent(change.newSlide.content), described?.data, input.instruction);
    const placed = ai.kept ? { layoutId: ai.layoutId, content: ai.content } : fitPosition(ai.layoutId, ai.content, index, size);
    let fitted = fitLayout(placed.layoutId, placed.content, index, sourceText);
    let photo: Photo | undefined;
    if (fitted.layoutId === "photo") {
      const query = (fitted.content.imageQuery ?? "").trim().toLowerCase();
      // Same subject as the slide's photo: leave the frame empty and the editor keeps that photo.
      const keep = Boolean(described?.visuals.some((v) => v.toLowerCase() === `photo: ${query}`));
      if (!keep) {
        [photo] = await pickPhotos([fitted], findPhotos);
        if (!photo) fitted = withoutPhoto(fitted.content, fitted.layoutId);
      }
    }
    const checked = fitSlide({ ...fitted, speakerNotes: clip(change.newSlide.speakerNotes, 2000) ?? described?.notes ?? "" }, photo);
    return buildSlide(checked.layoutId, tidyEyebrow(checked.layoutId, checked.content), () => newId("el"), { speakerNotes: checked.speakerNotes, sources: [] }, photo ? { photo } : undefined);
  };

  const changes = await Promise.all(plan.changes.map(async (change) => {
    const rest = { action: change.action, slide: change.slide, why: change.why, ...(change.texts ? { texts: change.texts } : {}), ...(change.notes !== undefined ? { notes: change.notes } : {}) };
    if (change.action === "edit" || change.action === "delete") return rest;
    const slide = await build(change);
    if (!slide) return null;
    slide.id = newId("sl");
    return { ...rest, newSlide: slide };
  }));
  const parsed = CopilotPlan.safeParse({ ...plan, changes: changes.filter(Boolean) });
  if (!parsed.success) throw new AIError("AI_BAD_RESPONSE", "The AI's suggestions couldn't be used. Please try again.", true);
  // Numbers the change adds or drops are flagged; invented ones start unticked (Sprint 21).
  return withSafetyChecks(input, parsed.data);
}

/**
 * A rewritten slide keeps its chart or table data (v4 Sprint 21): the user's numbers are
 * never replaced by the model's unless the instruction is about that data. A chart stays
 * a chart and a table a table; the AI's new words become the title and points.
 */
export function keepSlideData(layoutId: LayoutId, content: SlideContent, data: CopilotRequest["slides"][number]["data"], instruction: string): { layoutId: LayoutId; content: SlideContent; kept: boolean } {
  if (!data || asksForData(instruction)) return { layoutId, content, kept: false };
  if (data.chart) return { layoutId: "chart", content: { ...content, chart: data.chart, table: undefined }, kept: true };
  if (data.table) return { layoutId: "table", content: { ...content, table: data.table, chart: undefined }, kept: true };
  return { layoutId, content, kept: false };
}

/** AI Presentation Critic (v3 Sprint 15 part 2, ADR-035): a review of the deck; nothing in it changes. */
export async function critiqueDeck(provider: DeckoAIProvider, input: CritiqueRequest, timeoutMs: number): Promise<Critique> {
  const raw = await callValidated(provider, { task: "critique", system: criticSystemPrompt, user: input, timeoutMs }, AICritique);
  const parsed = Critique.safeParse(cleanCritique(input, raw));
  if (!parsed.success) throw new AIError("AI_BAD_RESPONSE", "The AI's review couldn't be used. Please try again.", true);
  return parsed.data;
}

export const REDESIGN_PER_BATCH = 5;

/**
 * AI Redesign (v3 Sprint 16 part 1, ADR-036): an imported PowerPoint becomes a Decko
 * deck — same slides in the same order, new layouts, the theme, motion and 3D world the
 * user picked. The AI only arranges each slide's own words; code puts the file's chart
 * and table data back, keeps the original notes, and moves anything that didn't fit
 * into the notes, so nothing is lost.
 */
export async function redesignDeck(provider: DeckoAIProvider, input: RedesignRequest, timeoutMs: number, findPhotos?: PhotoFinder): Promise<{ deck: PresentationDocument; report: RedesignReport }> {
  const total = input.slides.length;
  const batches: number[][] = [];
  for (let i = 0; i < total; i += REDESIGN_PER_BATCH) batches.push(Array.from({ length: Math.min(REDESIGN_PER_BATCH, total - i) }, (_, k) => i + k));
  const storyline = input.slides.map((s, i) => `${i + 1}. ${s.title || "(no title)"}`);
  const results = await Promise.all(batches.map((positions) =>
    callValidated(provider, {
      task: "redesign",
      system: redesignSystemPrompt,
      user: {
        deckTitle: input.deckTitle,
        audience: input.audience || "Same as the original deck",
        wording: input.wording,
        storyline,
        redesignSlides: positions.map((i) => {
          const s = input.slides[i];
          return {
            slideNumber: i + 1, isFirstSlide: i === 0, isLastSlide: i === total - 1,
            title: s.title, blocks: s.blocks, notesStart: s.notes.slice(0, 400),
            hasChart: Boolean(s.chart), hasTable: Boolean(s.table && !s.chart), hasPicture: Boolean(s.photo)
          };
        })
      },
      timeoutMs
    }, AISlides, z.object({ slides: z.array(AISlide).length(positions.length) })).then((r) => ({ positions, slides: r.slides }))
  ));
  const ai = new Map<number, AISlide>();
  for (const { positions, slides } of results) positions.forEach((index, k) => slides[k] && ai.set(index, slides[k]));

  // Everything in the file: the only place numbers may come from.
  const sourceText = [input.deckTitle, ...input.slides.flatMap((s) => [...originalLines(s), s.notes, ...(s.table?.flat() ?? []), ...(s.chart ? chartAsLines(s.chart) : [])])].join("\n");
  const report: RedesignReport = { slides: total, charts: 0, tables: 0, photos: 0, movedToNotes: 0 };

  const planned = input.slides.map((orig, index) => {
    const lines = originalLines(orig);
    const fallback: AISlide = { layoutId: index === 0 ? "title" : "bullets", content: { title: orig.title || input.deckTitle, bullets: lines.slice(orig.title ? 1 : 0, 7) }, speakerNotes: "" };
    const raw = ai.get(index) ?? fallback;
    let layoutId: LayoutId = raw.layoutId;
    let content: SlideContent = fitContent({ ...raw.content, title: raw.content.title || orig.title || input.deckTitle });
    const table = orig.table && orig.table.length >= 2 && Math.max(...orig.table.map((r) => r.length)) >= 2 ? orig.table : undefined;
    const data = orig.chart ? "chart" : table ? "table" : null;
    if (orig.chart) {
      layoutId = "chart";
      content = { ...content, bullets: undefined, chart: {
        type: orig.chart.type,
        categories: orig.chart.categories.slice(0, 12).map((c) => c.slice(0, 40) || "-"),
        series: orig.chart.series.slice(0, 4).map((x) => ({ label: x.label.slice(0, 60), values: x.values.slice(0, 12) }))
      } };
      if (content.chart!.categories.length < 2) content.chart!.categories.push(" ");
    } else if (table) {
      layoutId = "table";
      content = { ...content, bullets: undefined, table: table.slice(0, 8).map((r) => Array.from({ length: Math.max(2, Math.min(5, Math.max(...table.map((x) => x.length)))) }, (_, c) => (r[c] ?? "").slice(0, 120))) };
    }
    let placed = data ? { layoutId, content } : fitPosition(layoutId, content, index, total);
    placed = data ? placed : fitLayout(placed.layoutId, placed.content, index, sourceText);
    // The slide's own picture: text beside it (not on the first slide, charts or tables).
    const ownPhoto = orig.photo && !data && index > 0 && ["bullets", "photo", "two-column"].includes(placed.layoutId) ? orig.photo : undefined;
    if (ownPhoto) {
      const c = placed.content;
      placed = { layoutId: "photo", content: { ...c, imageQuery: c.imageQuery || c.title, bullets: c.bullets ?? [...(c.leftBullets ?? []), ...(c.rightBullets ?? [])], leftBullets: undefined, rightBullets: undefined } };
      if (!placed.content.bullets?.length) placed.content.bullets = undefined;
    }
    return { orig, index, data, table, ownPhoto, layoutId: placed.layoutId, content: placed.content, aiNotes: clip(raw.speakerNotes, 4000) ?? "" };
  });

  // Stock photos only where the AI chose a photo layout for a slide without its own picture.
  const stock = await pickPhotos(planned.map((p) => (p.ownPhoto || p.layoutId !== "photo" ? { ...p, layoutId: "bullets" as LayoutId } : p)), findPhotos);
  const slides = planned.map((p, i) => {
    let { layoutId, content } = p;
    const photo = stock[i];
    if (layoutId === "photo" && !p.ownPhoto && !photo) ({ layoutId, content } = withoutPhoto(content));
    const slide = buildSlide(layoutId, tidyEyebrow(layoutId, content), () => newId("el"), { speakerNotes: "", sources: [] }, photo ? { photo } : undefined);
    slide.id = newId("sl");
    slide.elements = slide.elements.map((el) => {
      if (el.type === "image" && p.ownPhoto) return { ...el, assetId: newId("asset"), upload: p.ownPhoto, photo: undefined, altText: content.title.slice(0, 500) };
      if (el.type === "chart" && p.orig.chart) return withFullChart(el, p.orig.chart);
      if (el.type === "table" && p.table && !p.orig.chart) return withFullTable(el, p.table);
      return el;
    });
    const hasChart = slide.elements.some((e) => e.type === "chart");
    const hasTable = slide.elements.some((e) => e.type === "table");
    if (hasChart) report.charts++;
    if (hasTable) report.tables++;
    if (p.ownPhoto) report.photos++;
    // Lines (and data) the new slide doesn't show go into the notes.
    const lines = [...originalLines(p.orig),
      ...(p.orig.chart && !hasChart ? chartAsLines(p.orig.chart) : []),
      ...(p.orig.table && !hasTable ? tableAsLines(p.orig.table) : []),
      ...(p.orig.table && hasTable ? tableAsLines(p.orig.table.slice(15)) : [])];
    // Not on the slide, and not already in the AI's notes for it.
    const finalMissing = missingLines(lines, slideText(slide), input.wording).filter((l) => missingLines([l], p.aiNotes, input.wording).length > 0);
    report.movedToNotes += finalMissing.length;
    slide.speakerNotes = composeNotes(p.orig.notes, p.aiNotes, finalMissing);
    return slide;
  });

  const now = new Date().toISOString();
  const doc = normalizePresentation({
    schemaVersion: SCHEMA_VERSION,
    id: newId("deck"),
    title: input.deckTitle,
    origin: "redesign",
    aspectRatio: "16:9",
    themeId: getTheme(input.themeId ?? defaultThemeId).id,
    locale: "en",
    slides,
    createdAt: now,
    updatedAt: now,
    motion: { style: input.motion, ...(input.world !== "off" ? { world: input.world } : {}) }
  });
  const valid = PresentationDocument.safeParse(directMotion(doc, input.motion));
  if (!valid.success) throw new AIError("AI_BAD_RESPONSE", "The redesigned deck failed validation. Please try again.", true);
  return { deck: valid.data, report };
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
