import { NextResponse } from "next/server";
import { RedesignRequest } from "@/features/redesign/schema";
import { redesignDeck } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";
import { findSlidePhotos, photosEnabled } from "@/lib/photos/unsplash";
import { trackSlidePhotos } from "@/lib/photos/track";

// Up to 40 slides, written in parallel batches.
export const maxDuration = 180;

/**
 * POST /api/generations/redesign — AI Redesign (v3 Sprint 16 part 1, ADR-036): the
 * content of an uploaded PowerPoint (read in the browser) → a redesigned Decko deck.
 * Counts as one deck in the daily allowance (no new quota kind, no migration).
 */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "deck", schema: RedesignRequest, burst: 10, maxBytes: 900_000 }, async (body, { requestId, usage }) => {
    const { deck, report } = await redesignDeck(getProvider(), body, getServerEnv().AI_TIMEOUT_MS, photosEnabled() ? findSlidePhotos : undefined);
    trackSlidePhotos(deck.slides);
    return NextResponse.json({ deck, report, requestId, usage });
  });
}
