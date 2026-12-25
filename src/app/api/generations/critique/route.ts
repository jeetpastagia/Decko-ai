import { NextResponse } from "next/server";
import { CritiqueRequest } from "@/features/critic/review";
import { critiqueDeck } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";

// Reading a long deck closely takes a while.
export const maxDuration = 90;

/**
 * POST /api/generations/critique — AI Presentation Critic (v3 Sprint 15 part 2, ADR-035):
 * a review of the deck with specific suggestions. Changes nothing.
 * Counts as one AI slide edit in the daily allowance (no new quota kind, no migration).
 */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "slide", schema: CritiqueRequest, burst: 10, maxBytes: 600_000 }, async (body, { requestId, usage }) => {
    const critique = await critiqueDeck(getProvider(), body, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ critique, requestId, usage });
  });
}
