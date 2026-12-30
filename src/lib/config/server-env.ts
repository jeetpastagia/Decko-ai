import "server-only";
import { z } from "zod";

/**
 * Server-only configuration. Importing this from a client component fails the
 * build (via "server-only"), so secrets can never reach the browser bundle.
 */
const EnvSchema = z.object({
  AI_PROVIDER: z.enum(["gemini", "mock"]).default("gemini"),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().trim().optional(),
  /** Model alias; "-latest" aliases follow Google's current release. */
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-flash-lite-latest"),
  /** Tried when the main model stays busy (HTTP 503); it has its own free quota. Empty = no fallback. */
  GEMINI_FALLBACK_MODEL: z.string().trim().default("gemini-flash-latest"),
  /** Lower thinking = faster, cheaper. Empty = provider default. */
  GEMINI_THINKING_LEVEL: z.enum(["minimal", "low", "medium", "high", ""]).default(""),
  AI_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(300_000).default(90_000),
  /** Unsplash "Access Key" (not the secret key). Empty = photos turned off. */
  UNSPLASH_ACCESS_KEY: z.string().trim().optional()
});

export type ServerEnv = z.infer<typeof EnvSchema>;

export function getServerEnv(): ServerEnv {
  return EnvSchema.parse({
    AI_PROVIDER: process.env.AI_PROVIDER || undefined,
    GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY || undefined,
    GEMINI_MODEL: process.env.GEMINI_MODEL || undefined,
    GEMINI_FALLBACK_MODEL: process.env.GEMINI_FALLBACK_MODEL ?? undefined,
    GEMINI_THINKING_LEVEL: process.env.GEMINI_THINKING_LEVEL ?? undefined,
    AI_TIMEOUT_MS: process.env.AI_TIMEOUT_MS || undefined,
    UNSPLASH_ACCESS_KEY: process.env.UNSPLASH_ACCESS_KEY || undefined
  });
}
