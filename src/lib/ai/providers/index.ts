import "server-only";
import { getServerEnv } from "@/lib/config/server-env";
import { AIError, type DeckoAIProvider } from "../types";
import { createGeminiProvider } from "./gemini";
import { createMockProvider } from "./mock";

/** Provider router: picks the configured adapter. Add Claude/OpenRouter here later. */
export function getProvider(): DeckoAIProvider {
  const env = getServerEnv();
  if (env.AI_PROVIDER === "mock") return createMockProvider();
  if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new AIError("AI_NOT_CONFIGURED", "The AI service is not configured. Add GOOGLE_GENERATIVE_AI_API_KEY to .env.local.");
  }
  return createGeminiProvider({
    apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
    model: env.GEMINI_MODEL,
    thinkingLevel: env.GEMINI_THINKING_LEVEL || undefined,
    fallbackModel: env.GEMINI_FALLBACK_MODEL || undefined
  });
}
