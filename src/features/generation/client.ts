/** Browser-side calls to the generation API, with friendly error handling. */
import type { PresentationDocument, Slide } from "@/slide-engine/schema";
import type { z } from "zod";
import type { AIMotionPlan, MotionPlanRequest } from "@/features/motion/ai-plan";
import type { CopilotPlan, CopilotRequest } from "@/features/copilot/plan";
import type { Critique, CritiqueRequest } from "@/features/critic/review";
import type { RedesignReport, RedesignRequest } from "@/features/redesign/schema";
import type { Attachment } from "@/features/attachments/schema";
import type { GenerationRequest, Outline, RegenerateSlideRequest as RegenerateSlideRequestSchema } from "./schemas";

export class GenerationClientError extends Error {
  constructor(message: string, public readonly code: string, public readonly retryable: boolean) {
    super(message);
  }
}

/** Errors where "Try again" can't help (sign in first, or wait for tomorrow's allowance). */
const notRetryable = new Set(["AI_NOT_CONFIGURED", "INVALID_REQUEST", "UNAUTHENTICATED", "QUOTA_EXCEEDED", "SITE_QUOTA_EXCEEDED"]);

async function post<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw new GenerationClientError("Cancelled.", "CANCELLED", true);
    throw new GenerationClientError("Network problem — check your connection and try again.", "NETWORK", true);
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const error = json?.error;
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    const message = typeof error?.message === "string" ? error.message : "Something went wrong. Please try again.";
    throw new GenerationClientError(message, code, !notRetryable.has(code));
  }
  return json as T;
}

export const requestOutline = (request: GenerationRequest, signal?: AbortSignal, attachments: Attachment[] = []) =>
  post<{ outline: Outline }>("/api/generations/outline", attachments.length ? { ...request, attachments } : request, signal).then((r) => r.outline);

export const requestDeck = (request: GenerationRequest, outline: Outline, signal?: AbortSignal) =>
  post<{ deck: PresentationDocument }>("/api/generations/slides", { request, outline }, signal).then((r) => r.deck);

export const requestSlideRegeneration = (body: z.input<typeof RegenerateSlideRequestSchema>, signal?: AbortSignal) =>
  post<{ slide: Slide }>("/api/generations/slide", body, signal).then((r) => r.slide);

export const requestMotionPlan = (body: MotionPlanRequest, signal?: AbortSignal) =>
  post<{ plan: AIMotionPlan }>("/api/generations/motion", body, signal).then((r) => r.plan);

export const requestCopilot = (body: CopilotRequest, signal?: AbortSignal) =>
  post<{ plan: CopilotPlan }>("/api/generations/copilot", body, signal).then((r) => r.plan);

/** AI Presentation Critic (v3 Sprint 15 part 2): a review of the deck. */
export const requestCritique = (body: CritiqueRequest, signal?: AbortSignal) =>
  post<{ critique: Critique }>("/api/generations/critique", body, signal).then((r) => r.critique);

/** AI Redesign (v3 Sprint 16 part 1): an imported PowerPoint's content → a redesigned deck. */
export const requestRedesign = (body: RedesignRequest, signal?: AbortSignal) =>
  post<{ deck: PresentationDocument; report: RedesignReport }>("/api/generations/redesign", body, signal);
