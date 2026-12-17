import { NextResponse } from "next/server";
import { SlidesRequest } from "@/features/generation/schemas";
import { generateDeck } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { errorResponse, handleRouteError, readJson } from "@/lib/api/respond";
import { getServerEnv } from "@/lib/config/server-env";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const maxDuration = 180;

/** POST /api/generations/slides — approved outline → canonical PresentationDocument. */
export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const limit = rateLimit(`slides:${clientKey(request)}`, 10, 10 * 60_000);
  if (!limit.allowed) {
    return errorResponse("GENERATION_RATE_LIMITED", "You've reached the current generation limit. Please wait a few minutes.", requestId, 429, limit.retryAfterSeconds);
  }
  const body = await readJson(request, SlidesRequest);
  if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);

  try {
    const deck = await generateDeck(getProvider(), body.data.request, body.data.outline, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ deck, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
