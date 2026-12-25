import { NextResponse } from "next/server";
import { CopilotRequest } from "@/features/copilot/plan";
import { planCopilot } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";
import { findSlidePhotos, photosEnabled } from "@/lib/photos/unsplash";
import { trackSlidePhotos } from "@/lib/photos/track";

// A whole-deck translation is one long answer.
export const maxDuration = 120;

/**
 * POST /api/generations/copilot — AI Copilot (v3 Sprint 15, ADR-034): proposed
 * changes to the deck, previewed in the editor before anything changes.
 * Counts as one AI slide edit in the daily allowance (no new quota kind, no migration).
 */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "slide", schema: CopilotRequest, burst: 20, maxBytes: 600_000 }, async (body, { requestId, usage }) => {
    const plan = await planCopilot(getProvider(), body, getServerEnv().AI_TIMEOUT_MS, photosEnabled() ? findSlidePhotos : undefined);
    trackSlidePhotos(plan.changes.flatMap((c) => (c.newSlide ? [c.newSlide] : [])));
    return NextResponse.json({ plan, requestId, usage });
  });
}
