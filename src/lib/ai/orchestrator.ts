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
import { applyChartRequests, cleanPlan, lockHeadings, slidesForHeadings } from "./prompt-plan";
import { fixDoubledWords, mapStrings } from "@/features/quality/content-checks";
import { AIOutline, AISlide, AISlides, MAX_OUTLINE_SLIDES, Outline, outlineRange, type GenerationRequest, type OutlineSlide, type RegenerateSlideRequest } from "@/features/generation/schemas";
import { describeAttachments, type Attachment } from "@/features/attachments/schema";
import { buildSlide, isCoverLayout, isPhotoLayout, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { agendaFromTitles, coverFor, ensureTimeline, ensureVisual, visualFor } from "./visuals";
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
import { clip, fillThin, fitContent, fitLayout, fitPosition, manyPoints, overLimitText, tidyEyebrow } from "./fit-content";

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
export function choosePhotoSlides<T extends { layoutId: LayoutId; content: SlideContent }>(planned: T[]): T[] {
  const total = planned.length;
  const content = Math.max(0, total - 2);
  const target = total >= 4 ? Math.max(1, Math.round(content / 4)) : 0;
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
async function callValidated<T>(provider: DeckoAIProvider, request: Omit<StructuredRequest, "schema">, schema: z.ZodType<T>, modelSchema: z.ZodType = schema) {
  const started = Date.now();
  const result = await provider.generateStructured({ ...request, schema: jsonSchema(modelSchema) });
  // Metadata only — never log prompt or deck content.
  console.info(`[ai] task=${request.task} provider=${result.provider} model=${result.model} prompt=${PROMPT_VERSION} ms=${Date.now() - started} in=${result.usage?.inputTokens ?? "?"} out=${result.usage?.outputTokens ?? "?"}`);
  const parsed = schema.safeParse(result.data);
  if (!parsed.success) throw new AIError("AI_BAD_RESPONSE", "The AI returned data in an unexpected format. Please try again.", true);
  return parsed.data;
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

export async function generateOutline(provider: DeckoAIProvider, request: GenerationRequest, timeoutMs: number, attachments: Attachment[] = []): Promise<Outline> {
  // Rules written in the prompt ("8 slides", "no thank-you slide") beat the picker settings.
  const rules = readPromptRules(request.topic);
  const thankYouSlide = rules.thankYouSlide ?? request.thankYouSlide;
  const base = rules.slides ?? outlineRange({ ...request, thankYouSlide });
  // Fixed headings need room: the cover, one slide each, and the closing slide (unless the prompt set a count).
  const need = rules.headings && !rules.slides ? slidesForHeadings(rules.headings, thankYouSlide) : 0;
  const range = need > base.min ? { min: need, max: Math.min(MAX_OUTLINE_SLIDES, Math.max(base.max, need)) } : base;
  const template = getTemplate(request.templateId);
  const { found, unavailable } = await researchFor(provider, request, timeoutMs);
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
  const locked = rules.headings ? lockHeadings(written, rules.headings) : written;
  // A long talk opens with an agenda (v4 Sprint 19C): added by code when the model left it out.
  const slides = rules.slides || rules.headings || template ? locked : withAgenda(locked, range.max, request.language);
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

export async function generateDeck(
  provider: DeckoAIProvider,
  request: GenerationRequest,
  outline: Outline,
  timeoutMs: number,
  findPhotos?: PhotoFinder
): Promise<PresentationDocument> {
  const indexes = outline.slides.map((_, i) => i);
  const batches: number[][] = [];
  for (let i = 0; i < indexes.length; i += SLIDES_PER_BATCH) batches.push(indexes.slice(i, i + SLIDES_PER_BATCH));

  const total = outline.slides.length;
  const template = getTemplate(request.templateId);
  const { charts } = readPromptRules(request.topic);
  // The template's layout for each position; its last layout (the closing) goes to the last slide.
  const suggested = (i: number) => !template ? undefined : i === total - 1 ? template.slides[template.slides.length - 1].layout : i < template.slides.length - 1 ? template.slides[i].layout : undefined;
  const results = await Promise.all(
    batches.map((positions) =>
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
          timeoutMs
        },
        AISlides,
        z.object({ slides: z.array(AISlide).length(positions.length) })
      ).then((r) => ({ positions, slides: r.slides }))
    )
  );

  // Text the user wrote or approved: the only place a big-number stat may come from.
  const sourceText = [request.topic, outline.title, outline.brief ?? "", outline.research?.brief ?? "", ...outline.slides.flatMap((s) => [s.title, s.purpose, ...s.keyPoints]),
    // Research sources may be named in a chart's note.
    ...(outline.sources ?? []).flatMap((s) => [s.title, s.publisher ?? ""])].join("\n");

  const technical = exampleKind(`${request.topic} ${outline.title}`, outline.plan) === "technical";
  // Slides map to positions by order. A missing slide falls back to the approved outline.
  const planned = results.flatMap(({ positions, slides: aiSlides }) =>
    positions.map((index, i) => {
      const plan = outline.slides[index];
      const given = aiSlides[i] ?? { layoutId: "bullets" as const, content: { title: plan.title, bullets: plan.keyPoints }, speakerNotes: plan.purpose };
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
  // Charts the user gave numbers for are drawn with exactly those numbers.
  const charted = applyChartRequests(planned, charts);
  const photoPlan = findPhotos ? choosePhotoSlides(charted) : charted;
  // A template's own order of layouts is kept; otherwise code sets the deck's rhythm (Sprint 18)
  // and picks visuals from the content's shape, a cover and an agenda (Sprint 19B).
  const withPhotos = template ? photoPlan : designDeck(photoPlan, outline, Boolean(findPhotos));
  const photos = await pickPhotos(withPhotos, findPhotos, outline.title, provider, timeoutMs);
  // Render → Inspect → Repair → Validate before the deck is delivered (Sprint 19C).
  const checked = repairDeck(withPhotos.map((p, i) => (isPhotoLayout(p.layoutId) && !photos[i] ? { ...p, ...withoutPhoto(p.content, p.layoutId) } : p)), photos);
  const accessedAt = new Date().toISOString();
  const slides = checked.map((p, i) => {
    const photo = photos[i];
    const { layoutId, content } = isPhotoLayout(p.layoutId) && !photo ? withoutPhoto(p.content, p.layoutId) : p;
    return buildSlide(layoutId, tidyEyebrow(layoutId, content), () => newId("el"), { speakerNotes: p.speakerNotes, sources: citedSources(p.cites, outline.sources, accessedAt) }, photo ? { photo } : undefined);
  });
  for (const slide of slides) slide.id = newId("sl");
  // Claim tracking (Sprint 20B): every fact is looked for in the research, files, prompt and outline.
  trackFacts(slides, outline, request.topic, accessedAt);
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
  return valid.data;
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
  const out = ensureVisual(ensureTimeline(planStructure(agendaFromTitles(shaped, titles, lastIsThanks))));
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
    const placed = fitPosition(change.newSlide.layoutId, fitContent(change.newSlide.content), index, size);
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
  return parsed.data;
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
