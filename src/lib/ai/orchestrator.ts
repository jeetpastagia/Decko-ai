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
import { copilotSystemPrompt, criticSystemPrompt, motionSystemPrompt, redesignSystemPrompt, outlineSystemPrompt, PROMPT_VERSION, regenerateSystemPrompt, repairSystemPrompt, slidesSystemPrompt } from "./prompts";
import { inspectPlanned, moveExtraToNotes, REPAIRABLE, repairLayouts, wordBudget, type RepairSlide } from "./repair";
import { fits, fitScore } from "@/features/quality/inspect";
import { AICopilotPlan, cleanCopilotPlan, contentFromTexts, CopilotPlan, type CleanChange, type CopilotRequest } from "@/features/copilot/plan";
import { modelCatalog } from "@/features/models/catalog";
import { AICritique, cleanCritique, Critique, type CritiqueRequest } from "@/features/critic/review";
import type { RedesignReport, RedesignRequest } from "@/features/redesign/schema";
import { chartAsLines, composeNotes, missingLines, originalLines, slideText, tableAsLines, withFullChart, withFullTable } from "@/features/redesign/keep";
import { AIMotionPlan, type MotionPlanRequest } from "@/features/motion/ai-plan";
import { researchTopic } from "./research";
import { documentSources, type ResearchSource } from "@/features/research/sources";
import { buildSourcesSlides } from "@/features/research/slide";
import type { SourceReference } from "@/slide-engine/schema";
import { clip, fitContent, fitLayout, fitPosition, overLimitText, tidyEyebrow } from "./fit-content";

/**
 * Finds stock photos for a few search words (best first). Injected so the
 * orchestrator stays provider-agnostic and testable; omitted = no photos, and
 * "photo" slides fall back to a text layout.
 */
export type PhotoFinder = (query: string, opts?: { orientation?: "landscape" | "portrait" | "squarish" }) => Promise<(Photo & { alt?: string })[]>;

/** The photo shape a frame needs: wide frames get landscape photos, side frames portrait. */
export function orientationFor(layoutId: LayoutId): "landscape" | "portrait" | "squarish" {
  if (layoutId === "cover-photo" || layoutId === "photo-banner" || layoutId === "photo-background") return "landscape";
  if (layoutId === "cover-split") return "squarish";
  return "portrait";
}

const STOP = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "your", "their", "about", "how", "what", "are", "was", "has", "its", "our", "you"]);
const wordsOf = (text: string) => new Set((text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !STOP.has(w)));

/**
 * Relevance of a photo to its slide (v4 Sprint 19C): how many of the photo's described
 * words appear in the slide's words (its search words count double) and the deck's title.
 * The search engine's order breaks ties, so a photo without a description still works.
 */
export function photoRelevance(alt: string | undefined, slide: SlideContent, deckTitle = ""): number {
  if (!alt) return 0;
  const a = wordsOf(alt);
  const hit = (set: Set<string>) => [...set].filter((w) => a.has(w) || [...a].some((x) => x.length > 4 && w.length > 4 && (x.startsWith(w.slice(0, 5)) || w.startsWith(x.slice(0, 5))))).length;
  const text = [slide.title, slide.subtitle, ...(slide.bullets ?? []), ...(slide.items ?? []).flatMap((it) => [it.label, it.text])].filter(Boolean).join(" ");
  return hit(wordsOf(slide.imageQuery ?? "")) * 2 + hit(wordsOf(text)) + hit(wordsOf(deckTitle)) * 0.5;
}

const asPhoto = (p: Photo & { alt?: string }): Photo => ({ provider: p.provider, id: p.id, url: p.url, author: p.author, authorUrl: p.authorUrl, ...(p.color ? { color: p.color } : {}) });

/** Text-only fallback for a photo slide when no photo was found: covers become the typographic cover. */
const withoutPhoto = (content: SlideContent, layoutId?: LayoutId): { layoutId: LayoutId; content: SlideContent } =>
  ({ layoutId: layoutId && isCoverLayout(layoutId) ? "title" : "bullets", content: { ...content, imageQuery: undefined } });

/**
 * Picks a photo for every "photo" slide. Searches run in parallel; then each
 * slide takes its best result not already used on an earlier slide.
 */
async function pickPhotos(planned: { layoutId: LayoutId; content: SlideContent }[], findPhotos?: PhotoFinder, deckTitle = ""): Promise<(Photo | undefined)[]> {
  const candidates = await Promise.all(
    planned.map((p) => (isPhotoLayout(p.layoutId) && p.content.imageQuery && findPhotos ? findPhotos(p.content.imageQuery, { orientation: orientationFor(p.layoutId) }).catch(() => []) : Promise.resolve([])))
  );
  const used = new Set<string>();
  return candidates.map((list, i) => {
    // The most relevant unused photo; the search order breaks ties.
    const ranked = list.map((c, k) => ({ c, score: photoRelevance(c.alt, planned[i].content, deckTitle) - k * 0.01 })).sort((a, b) => b.score - a.score);
    const photo = ranked.find(({ c }) => !used.has(c.id))?.c ?? list[0];
    if (photo) used.add(photo.id);
    return photo ? asPhoto(photo) : undefined;
  });
}

/**
 * Models often skip the photo layout, so code makes sure a deck gets some:
 * about one content slide in four (at least one from 4 slides up). The model's
 * own photo slides count first; then plain bullet slides with search words and
 * at most 4 points (so nothing is cut) are converted, never two photos in a row.
 */
export function choosePhotoSlides<T extends { layoutId: LayoutId; content: SlideContent }>(planned: T[]): T[] {
  const total = planned.length;
  const content = Math.max(0, total - 2);
  const target = total >= 4 ? Math.max(1, Math.round(content / 4)) : 0;
  const out = [...planned];
  const isPhoto = (i: number) => out[i]?.layoutId === "photo";
  let count = out.filter((p) => p.layoutId === "photo").length;
  // Spread picks out: walk the middle slides in an order that starts near the middle.
  const order = Array.from({ length: content }, (_, k) => k + 1).sort((a, b) => Math.abs(a - total / 2) - Math.abs(b - total / 2));
  for (const i of order) {
    if (count >= target) break;
    const p = out[i];
    const ok = p.layoutId === "bullets" && p.content.imageQuery && (p.content.bullets?.length ?? 0) >= 2 && (p.content.bullets?.length ?? 0) <= 4;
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
          system: slidesSystemPrompt,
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

  // Slides map to positions by order. A missing slide falls back to the approved outline.
  const planned = results.flatMap(({ positions, slides: aiSlides }) =>
    positions.map((index, i) => {
      const plan = outline.slides[index];
      const given = aiSlides[i] ?? { layoutId: "bullets" as const, content: { title: plan.title, bullets: plan.keyPoints }, speakerNotes: plan.purpose };
      // "the the" and other doubled words never reach a slide (v4 Sprint 19A).
      const raw = mapStrings(given, fixDoubledWords);
      const placed = fitPosition(raw.layoutId, fitContent(raw.content), index, total);
      const fitted = fitLayout(placed.layoutId, placed.content, index, sourceText);
      // Text the content limits shorten is kept, in full, in the notes (never lost silently).
      const longer = overLimitText(raw.content);
      const notes = [clip(raw.speakerNotes, 2000) ?? "", ...longer.map((t) => `Full point: ${t}`)].filter(Boolean).join("\n");
      return { ...fitted, speakerNotes: notes.slice(0, 4000), cites: index === 0 || plan.kind === "thank-you" ? [] : (raw.sources ?? []) };
    })
  );
  // Charts the user gave numbers for are drawn with exactly those numbers.
  const charted = applyChartRequests(planned, charts);
  const photoPlan = findPhotos ? choosePhotoSlides(charted) : charted;
  // A template's own order of layouts is kept; otherwise code sets the deck's rhythm (Sprint 18)
  // and picks visuals from the content's shape, a cover and an agenda (Sprint 19B).
  const withPhotos = template ? photoPlan : designDeck(photoPlan, outline, Boolean(findPhotos));
  const photos = await pickPhotos(withPhotos, findPhotos, outline.title);
  // Render → Inspect → Repair → Validate before the deck is delivered (Sprint 19C).
  const checked = await repairDeck(provider, withPhotos.map((p, i) => (isPhotoLayout(p.layoutId) && !photos[i] ? { ...p, ...withoutPhoto(p.content, p.layoutId) } : p)), photos, timeoutMs);
  const accessedAt = new Date().toISOString();
  const slides = checked.map((p, i) => {
    const photo = photos[i];
    const { layoutId, content } = isPhotoLayout(p.layoutId) && !photo ? withoutPhoto(p.content, p.layoutId) : p;
    return buildSlide(layoutId, tidyEyebrow(layoutId, content), () => newId("el"), { speakerNotes: p.speakerNotes, sources: citedSources(p.cites, outline.sources, accessedAt) }, photo ? { photo } : undefined);
  });
  for (const slide of slides) slide.id = newId("sl");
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

/** Code-only repair for one slide (regenerate, Copilot): a roomier layout, then extra points into the notes. */
function fitSlide(p: RepairSlide, photo?: Photo): RepairSlide {
  const [switched] = repairLayouts([p], [photo]).slides;
  return fits(inspectPlanned(switched, photo)) ? switched : moveExtraToNotes(switched, photo).slide;
}

/** The AI repair's answer: shorter text for the slides that did not fit. */
const AIRepair = z.object({
  slides: z.array(z.object({ slide: z.number().int(), content: AISlide.shape.content.partial(), notesAddition: z.string().optional() })).max(12)
});

/** Puts an AI repair's shorter text into a slide; charts, numbers, photos and values stay. */
function mergeRepair<T extends RepairSlide>(p: T, fix: z.infer<typeof AIRepair>["slides"][number]): T {
  const changed: Partial<SlideContent> = {};
  for (const key of REPAIRABLE) {
    const v = fix.content[key];
    if (v === undefined || (Array.isArray(v) && !v.length) || (typeof v === "string" && !v.trim())) continue;
    if (key === "items") {
      const old = p.content.items ?? [];
      changed.items = (v as SlideContent["items"])!.map((it, k) => ({ ...old[k], ...it }));
    } else (changed as Record<string, unknown>)[key] = v;
  }
  const content = fitContent(mapStrings({ ...p.content, ...changed }, fixDoubledWords) as SlideContent);
  const extra = clip(fix.notesAddition, 1500);
  return { ...p, content, speakerNotes: extra ? `${p.speakerNotes.trim()}\n${extra}`.trim() : p.speakerNotes };
}

/**
 * Repair (ADR-045): roomier layouts in code; then one bounded AI call shortens the
 * slides that still do not fit (at most 8, one request per deck); then whatever still
 * does not fit moves into the speaker notes. Validate = the same inspection again.
 * Logs counts only, never content.
 */
export async function repairDeck<T extends RepairSlide>(provider: DeckoAIProvider, planned: T[], photos: (Photo | undefined)[], timeoutMs: number): Promise<T[]> {
  const layout = repairLayouts(planned, photos);
  let slides = planned.map((p, i) => ({ ...p, layoutId: layout.slides[i].layoutId }));
  let shortened = 0;
  if (layout.failing.length) {
    const batch = layout.failing.slice(0, 8);
    try {
      const answer = await callValidated(provider, {
        task: "slide_repair",
        system: repairSystemPrompt,
        user: {
          slides: batch.map((i) => {
            const c = slides[i].content;
            const points = (c.items?.length ?? 0) || (c.bullets?.length ?? 0) || 4;
            return { slide: i + 1, layoutId: slides[i].layoutId, budget: wordBudget(slides[i].layoutId, points), content: Object.fromEntries(REPAIRABLE.filter((k) => c[k] !== undefined).map((k) => [k, c[k]])) };
          })
        },
        timeoutMs: Math.min(timeoutMs, 45_000)
      }, AIRepair);
      for (const fix of answer.slides) {
        const i = fix.slide - 1;
        if (!batch.includes(i)) continue;
        const merged = mergeRepair(slides[i], fix);
        if (fitScore(inspectPlanned(merged, photos[i])) < fitScore(inspectPlanned(slides[i], photos[i]))) {
          slides[i] = merged;
          shortened++;
        }
      }
    } catch (error) {
      // The repair is a bonus: a failed call leaves the code repairs in place.
      console.warn(`[ai] task=slide_repair failed code=${error instanceof AIError ? error.code : "unknown"}`);
    }
  }
  let moved = 0;
  let remaining = 0;
  slides = slides.map((p, i) => {
    if (fits(inspectPlanned(p, photos[i]))) return p;
    const r = moveExtraToNotes(p, photos[i]);
    moved += r.moved;
    if (!fits(inspectPlanned(r.slide, photos[i]))) remaining++;
    return { ...p, ...r.slide };
  });
  console.info(`[ai] task=quality slides=${planned.length} switched=${layout.switched.length} shortened=${shortened} movedToNotes=${moved} remaining=${remaining}`);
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
      [photo] = await pickPhotos([fitted], findPhotos);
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
