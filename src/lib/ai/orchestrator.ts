/**
 * AI orchestrator: runs the outline and slide-content tasks, validates every
 * model response, and assembles a canonical PresentationDocument.
 * The model chooses layouts and words; code builds all geometry.
 */
import { directMotion } from "@/features/motion/director";
import { DEFAULT_STYLE } from "@/features/motion/engine";
import { z } from "zod";
import { AIOutline, AISlide, AISlides, Outline, outlineRange, type GenerationRequest, type OutlineSlide, type RegenerateSlideRequest } from "@/features/generation/schemas";
import { buildSlide } from "@/slide-engine/layouts";
import { newId } from "@/slide-engine/ids";
import { normalizePresentation } from "@/slide-engine/schema/normalize";
import { PresentationDocument, SCHEMA_VERSION, type Slide } from "@/slide-engine/schema";
import { defaultThemeId, getTheme } from "@/slide-engine/themes";
import { AIError, type DeckoAIProvider, type StructuredRequest } from "./types";
import { motionSystemPrompt, outlineSystemPrompt, PROMPT_VERSION, regenerateSystemPrompt, slidesSystemPrompt } from "./prompts";
import { AIMotionPlan, type MotionPlanRequest } from "@/features/motion/ai-plan";
import { clip, fitContent, fitLayout, fitPosition, tidyEyebrow } from "./fit-content";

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

export async function generateOutline(provider: DeckoAIProvider, request: GenerationRequest, timeoutMs: number): Promise<Outline> {
  const range = outlineRange(request);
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
        endWithThankYouSlide: request.thankYouSlide,
        ...(request.lengthMode === "duration" ? { talkMinutes: request.durationMinutes } : {})
      },
      timeoutMs
    },
    AIOutline,
    // The model is held to the range by the response schema itself.
    AIOutline.extend({ slides: AIOutline.shape.slides.min(range.min).max(range.max) })
  );
  const slides: OutlineSlide[] = raw.slides.slice(0, range.max).map((slide, i, all) => ({
    title: clip(slide.title, 120) ?? "Untitled",
    purpose: clip(slide.purpose, 240) ?? "",
    keyPoints: (slide.keyPoints ?? []).map((p) => clip(p, 200)).filter((p): p is string => Boolean(p)).slice(0, 6),
    ...(request.thankYouSlide && i === all.length - 1 ? { kind: "thank-you" as const } : {})
  }));
  const outline = Outline.safeParse({ title: clip(raw.title, 120) ?? request.topic.slice(0, 120), slides });
  if (!outline.success) throw new AIError("AI_BAD_RESPONSE", "The AI produced an incomplete outline. Please try again.", true);
  return outline.data;
}

export async function generateDeck(
  provider: DeckoAIProvider,
  request: GenerationRequest,
  outline: Outline,
  timeoutMs: number
): Promise<PresentationDocument> {
  const indexes = outline.slides.map((_, i) => i);
  const batches: number[][] = [];
  for (let i = 0; i < indexes.length; i += SLIDES_PER_BATCH) batches.push(indexes.slice(i, i + SLIDES_PER_BATCH));

  const total = outline.slides.length;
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
            writeSlides: positions.map((i) => ({
              slideNumber: i + 1,
              isFirstSlide: i === 0,
              isLastSlide: i === total - 1,
              isThankYouSlide: outline.slides[i].kind === "thank-you",
              title: outline.slides[i].title,
              purpose: outline.slides[i].purpose,
              keyPoints: outline.slides[i].keyPoints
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
  const sourceText = [request.topic, outline.title, ...outline.slides.flatMap((s) => [s.title, s.purpose, ...s.keyPoints])].join("\n");

  // Slides map to positions by order. A missing slide falls back to the approved outline.
  const slides = results.flatMap(({ positions, slides: aiSlides }) =>
    positions.map((index, i) => {
      const plan = outline.slides[index];
      const raw = aiSlides[i] ?? { layoutId: "bullets" as const, content: { title: plan.title, bullets: plan.keyPoints }, speakerNotes: plan.purpose };
      const placed = fitPosition(raw.layoutId, fitContent(raw.content), index, total);
      const fitted = fitLayout(placed.layoutId, placed.content, index, sourceText);
      return buildSlide(fitted.layoutId, tidyEyebrow(fitted.layoutId, fitted.content), () => newId("el"), {
        speakerNotes: clip(raw.speakerNotes, 2000) ?? "",
        sources: []
      });
    })
  );
  for (const slide of slides) slide.id = newId("sl");

  const now = new Date().toISOString();
  const doc = normalizePresentation({
    schemaVersion: SCHEMA_VERSION,
    id: newId("deck"),
    title: outline.title,
    aspectRatio: "16:9",
    themeId: getTheme(request.themeId ?? defaultThemeId).id,
    locale: request.language.toLowerCase().startsWith("en") ? "en" : request.language.slice(0, 35),
    slides,
    createdAt: now,
    updatedAt: now
  });
  // v2 motion: every new deck starts with a Smooth plan (owner decision 2026-12-19).
  const valid = PresentationDocument.safeParse(directMotion(doc, DEFAULT_STYLE));
  if (!valid.success) throw new AIError("AI_BAD_RESPONSE", "The generated deck failed validation. Please try again.", true);
  return valid.data;
}

/**
 * Regenerate a single slide. Returns a new Slide (fresh element IDs); the caller
 * keeps the original slide ID via the `replace_slide` operation, so unrelated
 * slides and user edits elsewhere are never touched.
 */
export async function regenerateSlide(provider: DeckoAIProvider, input: RegenerateSlideRequest, timeoutMs: number): Promise<Slide> {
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
  const sourceText = [input.context.topic, input.deckTitle, ...input.storyline, input.instruction, c.title, c.subtitle, c.stat, ...(c.bullets ?? []), ...(c.leftBullets ?? []), ...(c.rightBullets ?? [])]
    .filter(Boolean)
    .join("\n");
  const placed = fitPosition(result.slide.layoutId, fitContent(result.slide.content), input.index, total);
  const fitted = fitLayout(placed.layoutId, placed.content, input.index, sourceText);
  const slide = buildSlide(fitted.layoutId, tidyEyebrow(fitted.layoutId, fitted.content), () => newId("el"), { speakerNotes: clip(result.slide.speakerNotes, 2000) ?? "", sources: [] });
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
