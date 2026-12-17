/** Contracts shared by the create flow (browser) and generation API (server). */
import { z } from "zod";
import { LayoutId } from "@/slide-engine/layouts";

export const MIN_SLIDES = 3;
export const MAX_SLIDES = 12;

export const GenerationRequest = z.object({
  topic: z.string().trim().min(3, "Describe your topic in at least 3 characters.").max(1000),
  audience: z.string().trim().max(100).default("General audience"),
  tone: z.string().trim().max(60).default("Clear and professional"),
  language: z.string().trim().min(2).max(40).default("English"),
  slideCount: z.number().int().min(MIN_SLIDES).max(MAX_SLIDES).default(7),
  themeId: z.string().max(64).optional()
});
export type GenerationRequest = z.infer<typeof GenerationRequest>;

export const OutlineSlide = z.object({
  title: z.string().trim().min(1).max(120),
  purpose: z.string().trim().max(240).default(""),
  keyPoints: z.array(z.string().trim().min(1).max(160)).max(6).default([])
});
export type OutlineSlide = z.infer<typeof OutlineSlide>;

export const Outline = z.object({
  title: z.string().trim().min(1).max(120),
  slides: z.array(OutlineSlide).min(MIN_SLIDES).max(MAX_SLIDES)
});
export type Outline = z.infer<typeof Outline>;

export const SlidesRequest = z.object({ request: GenerationRequest, outline: Outline });
export type SlidesRequest = z.infer<typeof SlidesRequest>;

/**
 * Shape we ask the model for. Deliberately lenient (no length limits) so one long
 * bullet doesn't fail a whole deck: the orchestrator trims to layout budgets.
 */
export const AIOutline = z.object({
  title: z.string(),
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
    attribution: z.string().optional()
  }),
  speakerNotes: z.string().optional()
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
      attribution: z.string().max(120).optional()
    }),
    instruction: z.string().trim().max(300).default("")
  })
  .refine((r) => r.index < r.storyline.length, { message: "index must point into storyline", path: ["index"] });
export type RegenerateSlideRequest = z.infer<typeof RegenerateSlideRequest>;
