/** Contracts shared by the create flow (browser) and generation API (server). */
import { z } from "zod";
import { LayoutId, SlideContent } from "@/slide-engine/layouts";
import { chartTypes, diagramTypes } from "@/slide-engine/schema";
import { Attachments } from "@/features/attachments/schema";
import { templateIds } from "@/features/templates/catalog";
import { MAX_SOURCES, Research, ResearchSource } from "@/features/research/sources";

export const MIN_SLIDES = 3;
export const MAX_SLIDES = 20;
/** The optional "Thank you" slide comes on top of the chosen length. */
export const MAX_OUTLINE_SLIDES = MAX_SLIDES + 1;
export const detailLevels = ["concise", "detailed"] as const;

export const GenerationRequest = z.object({
  topic: z.string().trim().min(3, "Describe your topic in at least 3 characters.").max(1000),
  audience: z.string().trim().max(100).default("General audience"),
  tone: z.string().trim().max(60).default("Clear and professional"),
  language: z.string().trim().min(2).max(40).default("English"),
  /**
   * How the deck length is chosen:
   * - "auto": the AI picks what the topic needs (AUTO_RANGE)
   * - "duration": derived from talk length in minutes
   * - "exact": exactly slideCount
   */
  lengthMode: z.enum(["auto", "duration", "exact"]).default("exact"),
  slideCount: z.number().int().min(MIN_SLIDES).max(MAX_SLIDES).default(7),
  durationMinutes: z.number().int().min(1).max(120).default(10),
  themeId: z.string().max(64).optional(),
  /** End the deck with a "Thank you / Questions?" slide (in the deck's language). */
  thankYouSlide: z.boolean().default(true),
  /** How much each slide says: "concise" = short phrases, "detailed" = full informative points. */
  detail: z.enum(detailLevels).default("detailed"),
  /** Template from the gallery (v3 Sprint 14): the AI follows its structure; the deck gets its motion and 3D world. */
  templateId: z.enum(templateIds).optional(),
  /** Search the web first and cite sources on the slides (v3 Sprint 16, ADR-037). */
  research: z.boolean().default(false)
});
export type GenerationRequest = z.infer<typeof GenerationRequest>;

export const AUTO_RANGE = { min: 5, max: 10 } as const;
export const DURATION_PRESETS = [5, 10, 15, 20, 30] as const;

const clampSlides = (n: number) => Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, n));

/**
 * Slide range for a request. Talk length uses roughly 1–2 minutes per slide,
 * capped at MAX_SLIDES. The optional thank-you slide is extra (see outlineRange).
 */
export function slideRange(request: Pick<GenerationRequest, "lengthMode" | "slideCount" | "durationMinutes">): { min: number; max: number } {
  switch (request.lengthMode) {
    case "exact":
      return { min: request.slideCount, max: request.slideCount };
    case "duration": {
      const min = clampSlides(Math.round(request.durationMinutes * 0.45) + 2);
      return { min, max: clampSlides(min + 2) };
    }
    case "auto":
      return { ...AUTO_RANGE };
  }
}

/** Range sent to the AI for the outline: the content range, plus one when a thank-you slide is wanted. */
export function outlineRange(request: Pick<GenerationRequest, "lengthMode" | "slideCount" | "durationMinutes" | "thankYouSlide">): { min: number; max: number } {
  const range = slideRange(request);
  const extra = request.thankYouSlide ? 1 : 0;
  return { min: range.min + extra, max: range.max + extra };
}

export const OutlineSlide = z.object({
  title: z.string().trim().min(1).max(120),
  purpose: z.string().trim().max(240).default(""),
  keyPoints: z.array(z.string().trim().min(1).max(200)).max(6).default([]),
  /** Set by Decko on the automatic closing slide, so it is written as a thank-you slide. */
  kind: z.enum(["thank-you"]).optional()
});
export type OutlineSlide = z.infer<typeof OutlineSlide>;

export const audienceLevels = ["beginner", "intermediate", "expert", "mixed"] as const;
export const deckTypes = ["educational", "business", "pitch", "report", "training", "academic", "awareness", "personal", "other"] as const;

/**
 * What Decko understood from the prompt (v4 Sprint 19A), written by the outline call:
 * shown on the outline step and given to the slide writer.
 */
export const DeckPlan = z.object({
  purpose: z.string().trim().max(240),
  audienceLevel: z.enum(audienceLevels),
  deckType: z.enum(deckTypes),
  assumptions: z.array(z.string().trim().min(1).max(160)).max(4).default([]),
  /** Two parts of the prompt pull in different directions: one question, 2–4 answers. */
  conflict: z.object({ question: z.string().trim().min(1).max(200), options: z.array(z.string().trim().min(1).max(80)).min(2).max(4) }).optional()
});
export type DeckPlan = z.infer<typeof DeckPlan>;

export const Outline = z.object({
  title: z.string().trim().min(1).max(120),
  slides: z.array(OutlineSlide).min(MIN_SLIDES).max(MAX_OUTLINE_SLIDES),
  plan: DeckPlan.optional(),
  /**
   * Key facts, figures and terms taken from the user's attached files (ADR-023),
   * written by the outline step and given to the slide writer, so slides can use
   * the files' details without sending the files twice.
   */
  brief: z.string().trim().max(3000).optional(),
  /**
   * Numbered sources the slides may cite (v3 Sprint 16, ADR-037): web pages from the
   * research step, then the user's attached files.
   */
  sources: z.array(ResearchSource).max(MAX_SOURCES * 2).optional(),
  /** What the web research found, with [n] markers pointing into `sources`. */
  research: Research.optional(),
  /** Research was asked for but the web search wasn't available; the deck uses the AI's own knowledge. */
  researchUnavailable: z.boolean().optional()
});
export type Outline = z.infer<typeof Outline>;

export const SlidesRequest = z.object({ request: GenerationRequest, outline: Outline });

/** Outline step: the usual request plus optional attached files. */
export const OutlineRequest = GenerationRequest.extend({ attachments: Attachments.optional() });
export type OutlineRequest = z.infer<typeof OutlineRequest>;
export type SlidesRequest = z.infer<typeof SlidesRequest>;

/**
 * Shape we ask the model for. Deliberately lenient (no length limits) so one long
 * bullet doesn't fail a whole deck: the orchestrator trims to layout budgets.
 */
export const AIOutline = z.object({
  title: z.string(),
  brief: z.string().optional(),
  plan: z.object({
    purpose: z.string().optional(),
    audienceLevel: z.string().optional(),
    deckType: z.string().optional(),
    assumptions: z.array(z.string()).optional(),
    conflict: z.object({ question: z.string(), options: z.array(z.string()) }).optional()
  }).optional(),
  slides: z.array(z.object({ title: z.string(), purpose: z.string().optional(), keyPoints: z.array(z.string()).optional() }))
});

export const AISlide = z.object({
  layoutId: LayoutId,
  content: z.object({
    eyebrow: z.string().optional(),
    title: z.string(),
    subtitle: z.string().optional(),
    bullets: z.array(z.string()).optional(),
    leftHeading: z.string().optional(),
    leftBullets: z.array(z.string()).optional(),
    rightHeading: z.string().optional(),
    rightBullets: z.array(z.string()).optional(),
    stat: z.string().optional(),
    attribution: z.string().optional(),
    imageQuery: z.string().optional(),
    chart: z.object({
      type: z.enum(chartTypes),
      categories: z.array(z.string()),
      series: z.array(z.object({ label: z.string(), values: z.array(z.number()) })),
      valueSuffix: z.string().optional(),
      note: z.string().optional()
    }).optional(),
    diagram: z.object({ type: z.enum(diagramTypes), items: z.array(z.object({ label: z.string(), detail: z.string().optional() })) }).optional(),
    table: z.array(z.array(z.string())).optional(),
    /** cards, agenda, columns, terms, numbers (v4 Sprint 18). */
    items: z.array(z.object({ label: z.string().optional(), text: z.string().optional(), value: z.string().optional(), icon: z.string().optional() })).optional(),
    /** "code" layout (v4 Sprint 20C): a short, real snippet. */
    code: z.object({ language: z.string().optional(), text: z.string() }).optional(),
    /** "example" layout (v4 Sprint 22): an equation, formula or worked calculation. */
    formula: z.string().optional(),
    /** A question or clue for the audience, shown at the foot of the slide (v4 Sprint 22). */
    prompt: z.string().optional()
  }),
  speakerNotes: z.string().optional(),
  /** Numbers of the sources (from "sources") this slide's facts come from. */
  sources: z.array(z.number()).optional()
});
export const AISlides = z.object({ slides: z.array(AISlide) });
export type AISlide = z.infer<typeof AISlide>;

/** Regenerate one slide in an existing deck. Only this slide changes. */
export const RegenerateSlideRequest = z
  .object({
    context: z.object({
      topic: z.string().trim().max(1000).default(""),
      audience: z.string().trim().max(100).default("General audience"),
      tone: z.string().trim().max(60).default("Clear and professional"),
      language: z.string().trim().min(2).max(40).default("English")
    }),
    deckTitle: z.string().trim().min(1).max(200),
    storyline: z.array(z.string().trim().max(120)).min(1).max(100),
    index: z.number().int().min(0),
    current: z.object({
      eyebrow: z.string().max(60).optional(),
      title: z.string().max(120),
      subtitle: z.string().max(240).optional(),
      bullets: z.array(z.string().max(160)).max(6).optional(),
      leftHeading: z.string().max(60).optional(),
      leftBullets: z.array(z.string().max(120)).max(5).optional(),
      rightHeading: z.string().max(60).optional(),
      rightBullets: z.array(z.string().max(120)).max(5).optional(),
      stat: z.string().max(16).optional(),
      attribution: z.string().max(120).optional(),
      imageQuery: z.string().max(100).optional(),
      chart: SlideContent.shape.chart,
      diagram: SlideContent.shape.diagram,
      table: SlideContent.shape.table
    }),
    instruction: z.string().trim().max(300).default(""),
    /** The slide already shows a photo: keep it (no new search) when the rewrite keeps the same imageQuery. */
    keepPhoto: z.boolean().default(false)
  })
  .refine((r) => r.index < r.storyline.length, { message: "index must point into storyline", path: ["index"] });
export type RegenerateSlideRequest = z.infer<typeof RegenerateSlideRequest>;
