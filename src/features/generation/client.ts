/** Browser-side calls to the generation API, with friendly error handling. */
import type { PresentationDocument, Slide } from "@/slide-engine/schema";
import type { z } from "zod";
import type { AIMotionPlan, MotionPlanRequest } from "@/features/motion/ai-plan";
import type { CopilotPlan, CopilotRequest } from "@/features/copilot/plan";
import type { Critique, CritiqueRequest } from "@/features/critic/review";
import type { RedesignReport, RedesignRequest } from "@/features/redesign/schema";
import type { Attachment } from "@/features/attachments/schema";
import type { GenerationRequest, Outline, RegenerateSlideRequest as RegenerateSlideRequestSchema } from "./schemas";
import { parseStage, type StageListener } from "./stages";

export class GenerationClientError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryable: boolean,
    /** The server gave the try back (Decko failed, not the request): it didn't count. */
    public readonly refunded = false,
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
  }
}

/** Errors where "Try again" can't help (sign in first, or wait for tomorrow's allowance). */
const notRetryable = new Set(["AI_NOT_CONFIGURED", "INVALID_REQUEST", "UNAUTHENTICATED", "QUOTA_EXCEEDED", "SITE_QUOTA_EXCEEDED"]);

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
const cancelled = () => new GenerationClientError("Cancelled.", "CANCELLED", true);
const networkError = () => new GenerationClientError("Network problem — check your connection and try again.", "NETWORK", true);

/** The error envelope from the API as a client error. */
function toError(error: unknown): GenerationClientError {
  const e = (error ?? {}) as { code?: unknown; message?: unknown; refunded?: unknown; retryAfterSeconds?: unknown };
  const code = typeof e.code === "string" ? e.code : "UNKNOWN";
  const message = typeof e.message === "string" ? e.message : "Something went wrong. Please try again.";
  return new GenerationClientError(message, code, !notRetryable.has(code), e.refunded === true, typeof e.retryAfterSeconds === "number" ? e.retryAfterSeconds : undefined);
}

async function send(url: string, body: unknown, signal: AbortSignal | undefined, accept?: string): Promise<Response> {
  try {
    return await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(accept ? { accept } : {}) }, body: JSON.stringify(body), signal });
  } catch (error) {
    throw isAbort(error) ? cancelled() : networkError();
  }
}

async function post<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await send(url, body, signal);
  const json = await response.json().catch(() => null);
  if (!response.ok) throw toError(json?.error);
  return json as T;
}

/**
 * Like `post`, but asks for progress (v4 Sprint 21): the server streams one JSON object
 * per line — stages, then the result or an error. Errors before the work starts
 * (sign-in, allowance, invalid request) still come back as a plain JSON error.
 */
export async function postWithStages<T>(url: string, body: unknown, onStage: StageListener, signal?: AbortSignal): Promise<T> {
  const response = await send(url, body, signal, "application/x-ndjson");
  if (!response.ok || !(response.headers.get("content-type") ?? "").includes("ndjson") || !response.body) {
    const json = await response.json().catch(() => null);
    if (!response.ok) throw toError(json?.error);
    if (json) return json as T;
    throw networkError();
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handle = (line: string): { done: true; value: T } | null => {
    if (!line.trim()) return null;
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return null;
    }
    if (event.type === "stage") {
      const stage = parseStage(event);
      if (stage) onStage(stage);
      return null;
    }
    if (event.type === "error") throw toError(event.error);
    if (event.type === "result") return { done: true, value: event as T };
    return null;
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = done ? "" : lines.pop() ?? "";
      for (const line of lines) {
        const r = handle(line);
        if (r) return r.value;
      }
      if (done) break;
    }
  } catch (error) {
    if (error instanceof GenerationClientError) throw error;
    throw isAbort(error) ? cancelled() : networkError();
  }
  // The connection closed before the answer: a network problem, not a finished deck.
  throw new GenerationClientError("The connection dropped before the answer arrived. Please try again.", "NETWORK", true);
}

export const requestOutline = (request: GenerationRequest, signal?: AbortSignal, attachments: Attachment[] = [], onStage?: StageListener) => {
  const body = attachments.length ? { ...request, attachments } : request;
  const call = onStage ? postWithStages<{ outline: Outline }>("/api/generations/outline", body, onStage, signal) : post<{ outline: Outline }>("/api/generations/outline", body, signal);
  return call.then((r) => r.outline);
};

/** Slides the server wrote from the outline because the AI failed on them (1-based). */
export type DeckResult = { deck: PresentationDocument; fallback: number[] };

export const requestDeck = (request: GenerationRequest, outline: Outline, signal?: AbortSignal, onStage?: StageListener): Promise<DeckResult> => {
  type Answer = { deck: PresentationDocument; report?: { fallback?: number[] } };
  const body = { request, outline };
  const call = onStage ? postWithStages<Answer>("/api/generations/slides", body, onStage, signal) : post<Answer>("/api/generations/slides", body, signal);
  return call.then((r) => ({ deck: r.deck, fallback: (r.report?.fallback ?? []).filter((n) => Number.isInteger(n) && n > 0) }));
};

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
