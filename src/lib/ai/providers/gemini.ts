import "server-only";
import { AIError, type DeckoAIProvider, type ResearchRequest, type StructuredRequest, type StructuredResult } from "../types";
import type { GroundedAnswer } from "@/features/research/sources";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_ATTEMPTS = 4;
/** Waits before each retry when the model is busy (503), within the deck's time limit (v4 Sprint 22). */
const BUSY_WAITS_MS = [1500, 3000, 6000];

/** The model said it is overloaded (HTTP 503): worth waiting for, or another model. */
class BusyError extends AIError {}

/**
 * Block only clearly harmful output (v4 Sprint 19A): the default thresholds also refused
 * educational decks on topics like drug awareness, cyber safety or history of wars.
 * The prompts still require a factual, educational treatment.
 */
export const SAFETY_SETTINGS = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT", "HARM_CATEGORY_CIVIC_INTEGRITY"].map(
  (category) => ({ category, threshold: "BLOCK_ONLY_HIGH" })
);

type GeminiOptions = {
  apiKey: string;
  model: string;
  thinkingLevel?: string;
  /** Tried on the last attempt when the main model stays busy (v4 Sprint 22). Empty = none. */
  fallbackModel?: string;
};

type GroundingMetadata = {
  webSearchQueries?: string[];
  searchEntryPoint?: { renderedContent?: string };
  groundingChunks?: { web?: { uri?: string; title?: string } }[];
  groundingSupports?: { segment?: { text?: string }; groundingChunkIndices?: number[] }[];
};

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string; groundingMetadata?: GroundingMetadata }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { code?: number; status?: string; message?: string };
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Attached files as Gemini parts: PDFs/photos inline, document text labelled with its file name. */
function attachmentParts(input: StructuredRequest) {
  return (input.attachments ?? []).flatMap((a) =>
    a.kind === "binary"
      ? [{ text: `Attached file: ${a.name}` }, { inlineData: { mimeType: a.mediaType, data: a.data } }]
      : [{ text: `Attached file: ${a.name} (document text below)\n-----\n${a.data}\n-----` }]
  );
}

/**
 * Google Gemini adapter using the REST API directly (no SDK dependency).
 * The key is sent in a header, never in the URL, so it cannot leak into logs.
 */
export function createGeminiProvider({ apiKey, model, thinkingLevel, fallbackModel }: GeminiOptions): DeckoAIProvider {
  /** One request to Gemini; maps HTTP problems to safe errors. */
  async function post(body: unknown, remaining: number, useModel: string = model): Promise<GeminiResponse> {
    let response: Response;
    try {
      response = await fetch(`${ENDPOINT}/${encodeURIComponent(useModel)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(remaining)
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new AIError("AI_TIMEOUT", "The AI took too long to respond.", false);
      }
      throw new AIError("AI_UNAVAILABLE", "Could not reach the AI service.", true);
    }

    const json = (await response.json().catch(() => ({}))) as GeminiResponse;

    if (!response.ok) {
      if (response.status === 429) {
        throw new AIError("AI_RATE_LIMITED", "The AI service is busy or the free quota is used up. Please try again shortly.", true, 30);
      }
      if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404) {
        // Configuration problem (bad key/model). Log status only, never the key.
        console.error(`[ai] gemini config error status=${response.status} apiStatus=${json.error?.status ?? "?"}`);
        throw new AIError("AI_NOT_CONFIGURED", "The AI service is not configured correctly.", false);
      }
      // Status only, never content: tells a busy model (503) from other failures.
      console.warn(`[ai] gemini unavailable status=${response.status} apiStatus=${json.error?.status ?? "?"}`);
      if (response.status === 503) throw new BusyError("AI_UNAVAILABLE", "The AI service is very busy right now. Please try again in a minute.", true);
      throw new AIError("AI_UNAVAILABLE", "The AI service had a temporary problem.", response.status >= 500);
    }

    return json;
  }

  async function callOnce(input: StructuredRequest, deadline: number, useModel: string): Promise<StructuredResult> {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new AIError("AI_TIMEOUT", "The AI took too long to respond.", true);

    const body = {
      systemInstruction: { parts: [{ text: input.system }] },
      safetySettings: SAFETY_SETTINGS,
      contents: [{ role: "user", parts: [{ text: JSON.stringify(input.user) }, ...attachmentParts(input)] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: input.schema,
        temperature: 0.7,
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {})
      }
    };

    const json = await post(body, remaining, useModel);

    if (json.promptFeedback?.blockReason) {
      throw new AIError("AI_BLOCKED", "The AI declined this request. Try rephrasing the topic.", false);
    }
    const candidate = json.candidates?.[0];
    const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    if (!text) {
      const blocked = candidate?.finishReason === "SAFETY" || candidate?.finishReason === "PROHIBITED_CONTENT";
      throw blocked
        ? new AIError("AI_BLOCKED", "The AI declined this request. Try rephrasing the topic.", false)
        : new AIError("AI_BAD_RESPONSE", "The AI returned an empty response.", true);
    }

    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new AIError("AI_BAD_RESPONSE", "The AI returned malformed data.", true);
    }
    return {
      data,
      provider: "gemini",
      model: json.modelVersion ?? useModel,
      usage: { inputTokens: json.usageMetadata?.promptTokenCount, outputTokens: json.usageMetadata?.candidatesTokenCount }
    };
  }

  /** Grounding with Google Search: a plain-text answer (search can't be combined with a JSON schema on every model). */
  async function researchOnce(input: ResearchRequest, deadline: number, useModel: string): Promise<GroundedAnswer> {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new AIError("AI_TIMEOUT", "The AI took too long to respond.", true);
    const json = await post({
      systemInstruction: { parts: [{ text: input.system }] },
      safetySettings: SAFETY_SETTINGS,
      contents: [{ role: "user", parts: [{ text: input.prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.3, ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}) }
    }, remaining, useModel);
    if (json.promptFeedback?.blockReason) throw new AIError("AI_BLOCKED", "The AI declined this request. Try rephrasing the topic.", false);
    const candidate = json.candidates?.[0];
    const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("").trim() ?? "";
    if (!text) throw new AIError("AI_BAD_RESPONSE", "The web research came back empty.", true);
    const meta = candidate?.groundingMetadata ?? {};
    return {
      text,
      chunks: (meta.groundingChunks ?? []).map((c) => ({ uri: c.web?.uri ?? "", title: c.web?.title ?? "" })),
      supports: (meta.groundingSupports ?? []).map((g) => ({ text: g.segment?.text ?? "", chunks: g.groundingChunkIndices ?? [] })),
      queries: meta.webSearchQueries ?? [],
      ...(meta.searchEntryPoint?.renderedContent ? { suggestionsHtml: meta.searchEntryPoint.renderedContent } : {})
    };
  }

  /**
   * Short transient failures are tried again; quota errors are not (they won't clear in
   * seconds). A busy model (503) gets longer waits, and the last try goes to the fallback
   * model, which has its own free quota (v4 Sprint 22). Every wait fits the deadline.
   */
  async function withRetries<T>(timeoutMs: number, once: (deadline: number, useModel: string) => Promise<T>): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    let lastError: AIError | undefined;
    let useModel = model;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await once(deadline, useModel);
      } catch (error) {
        lastError = error instanceof AIError ? error : new AIError("AI_UNAVAILABLE", "Unexpected AI error.", false);
        if (!lastError.retryable || lastError.code === "AI_RATE_LIMITED" || attempt === MAX_ATTEMPTS) break;
        const busy = lastError instanceof BusyError;
        const wait = busy ? BUSY_WAITS_MS[attempt - 1] ?? 6000 : 800 * 2 ** (attempt - 1);
        // Leave time for the next try itself.
        const room = deadline - Date.now() - 8000;
        if (room <= 0) break;
        await sleep(Math.min(wait, room));
        if (busy && attempt === MAX_ATTEMPTS - 1 && fallbackModel && fallbackModel !== model) {
          useModel = fallbackModel;
          console.warn("[ai] gemini busy, trying the fallback model");
        }
      }
    }
    throw lastError!;
  }

  return {
    id: "gemini",
    getCapabilities: () => ({ structuredOutput: true, vision: true, toolCalling: true }),
    research: (input) => withRetries(input.timeoutMs, (deadline, useModel) => researchOnce(input, deadline, useModel)),
    generateStructured: (input) => withRetries(input.timeoutMs, (deadline, useModel) => callOnce(input, deadline, useModel))
  };
}
