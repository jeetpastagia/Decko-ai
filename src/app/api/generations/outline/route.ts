import { NextResponse } from "next/server";
import { GenerationRequest } from "@/features/generation/schemas";
import { generateOutline } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { errorResponse, handleRouteError, readJson } from "@/lib/api/respond";
import { getServerEnv } from "@/lib/config/server-env";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const maxDuration = 120;

/** POST /api/generations/outline — topic + preferences → editable outline. */
export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const limit = rateLimit(`outline:${clientKey(request)}`, 15, 10 * 60_000);
  if (!limit.allowed) {
    return errorResponse("GENERATION_RATE_LIMITED", "You've reached the current generation limit. Please wait a few minutes.", requestId, 429, limit.retryAfterSeconds);
  }
  const body = await readJson(request, GenerationRequest);
  if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);

  try {
    const outline = await generateOutline(getProvider(), body.data, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ outline, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
