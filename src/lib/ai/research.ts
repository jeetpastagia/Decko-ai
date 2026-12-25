/**
 * The research step (v3 Sprint 16 part 2, ADR-037). Server only.
 * One grounded web search per outline; the found pages become numbered sources.
 */
import { citeText, siteName, type GroundedAnswer, type Research, type ResearchSource } from "@/features/research/sources";
import type { GenerationRequest } from "@/features/generation/schemas";
import type { DeckoAIProvider } from "./types";
import { researchSystemPrompt } from "./prompts";

/** Web pages kept per deck (the rest of MAX_SOURCES is room for the user's files). */
export const MAX_WEB_SOURCES = 12;
/** Gemini's source links go through this redirect host; only it is ever fetched. */
export const REDIRECT_HOST = "vertexaisearch.cloud.google.com";
const RESOLVE_TIMEOUT_MS = 4000;

const isHttp = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

/**
 * Turns Gemini's redirect link into the page's real address by reading the redirect
 * (never following it, never fetching the page itself). Other links are returned as they are.
 */
export async function resolveSourceUrl(uri: string, fetcher: typeof fetch = fetch): Promise<string> {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return uri;
  }
  if (url.protocol !== "https:" || url.hostname !== REDIRECT_HOST) return uri;
  try {
    const response = await fetcher(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS) });
    const location = response.headers.get("location");
    return location && isHttp(location) && location.length <= 2000 ? location : uri;
  } catch {
    return uri;
  }
}

/** What the request asks the search to cover. Topic text is data, never instructions. */
function researchPrompt(request: GenerationRequest): string {
  return [
    `Topic for a presentation: ${request.topic}`,
    `Audience: ${request.audience}`,
    `Write the findings in: ${request.language}`
  ].join("\n");
}

/** Grounded answer → numbered web sources and a brief with [n] markers. */
export async function toResearch(answer: GroundedAnswer, fetcher: typeof fetch = fetch): Promise<{ sources: ResearchSource[]; research: Research }> {
  // Pages in order of first use; the same page twice gets one number.
  const order: number[] = [];
  const seen = new Map<string, number>();
  const numberOfChunk = new Map<number, number>();
  const used = [...new Set([...answer.supports.flatMap((s) => s.chunks), ...answer.chunks.map((_, i) => i)])];
  for (const index of used) {
    const chunk = answer.chunks[index];
    if (!chunk || !isHttp(chunk.uri) || chunk.uri.length > 2000) continue;
    const key = chunk.uri;
    if (seen.has(key)) {
      numberOfChunk.set(index, seen.get(key)!);
      continue;
    }
    if (order.length >= MAX_WEB_SOURCES) continue;
    order.push(index);
    seen.set(key, order.length);
    numberOfChunk.set(index, order.length);
  }
  const urls = await Promise.all(order.map((index) => resolveSourceUrl(answer.chunks[index].uri, fetcher)));
  const sources: ResearchSource[] = order.map((index, i) => {
    const chunk = answer.chunks[index];
    const url = urls[i];
    const site = siteName(url, "");
    // Gemini often titles a page with just its domain; keep it short and readable.
    const title = (chunk.title.trim() || site || `Source ${i + 1}`).slice(0, 300);
    return { n: i + 1, kind: "web", title, url, ...(site && !title.toLowerCase().includes(site.toLowerCase()) ? { publisher: site.slice(0, 200) } : {}) };
  });
  const brief = citeText(answer, (chunk) => numberOfChunk.get(chunk)).slice(0, 8000);
  return {
    sources,
    research: {
      brief,
      queries: answer.queries.map((q) => q.trim().slice(0, 200)).filter(Boolean).slice(0, 10),
      ...(answer.suggestionsHtml && answer.suggestionsHtml.length <= 30000 ? { suggestionsHtml: answer.suggestionsHtml } : {})
    }
  };
}

/** Runs the web search, or returns undefined when the provider has none. */
export async function researchTopic(provider: DeckoAIProvider, request: GenerationRequest, timeoutMs: number): Promise<{ sources: ResearchSource[]; research: Research } | undefined> {
  if (!provider.research) return undefined;
  const started = Date.now();
  const answer = await provider.research({ task: "research", system: researchSystemPrompt, prompt: researchPrompt(request), timeoutMs });
  const result = await toResearch(answer);
  // Metadata only — never log the topic or findings.
  console.info(`[ai] task=research provider=${provider.id} ms=${Date.now() - started} sources=${result.sources.length} queries=${result.research.queries.length}`);
  return result.sources.length || result.research.brief ? result : undefined;
}

