import { NextResponse } from "next/server";
import { RegenerateSlideRequest } from "@/features/generation/schemas";
import { regenerateSlide } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { errorResponse, handleRouteError, readJson } from "@/lib/api/respond";
import { getServerEnv } from "@/lib/config/server-env";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

/** POST /api/generations/slide — rewrite one slide (optionally following an instruction). */
export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const limit = rateLimit(`slide:${clientKey(request)}`, 30, 10 * 60_000);
  if (!limit.allowed) {
    return errorResponse("GENERATION_RATE_LIMITED", "You've reached the current regeneration limit. Please wait a few minutes.", requestId, 429, limit.retryAfterSeconds);
  }
  const body = await readJson(request, RegenerateSlideRequest);
  if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);

  try {
    const slide = await regenerateSlide(getProvider(), body.data, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ slide, requestId });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
