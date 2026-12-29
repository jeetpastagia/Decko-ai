import { NextResponse } from "next/server";
import { SlidesRequest } from "@/features/generation/schemas";
import { generateDeckWithReport } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { streamResponse, wantsStream } from "@/lib/api/stream";
import { getServerEnv } from "@/lib/config/server-env";
import { findSlidePhotos, photosEnabled } from "@/lib/photos/unsplash";
import { trackSlidePhotos } from "@/lib/photos/track";

export const maxDuration = 180;

/**
 * POST /api/generations/slides — approved outline → canonical PresentationDocument.
 * With `accept: application/x-ndjson` it streams each step first (v4 Sprint 21).
 * `report.fallback` lists slides written from the outline because the AI failed on them.
 */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "deck", schema: SlidesRequest, burst: 10, maxBytes: 200_000 }, async (body, { requestId, usage, refund, succeeded }) => {
    const make = async (onStage?: (s: Record<string, unknown>) => void) => {
      const { deck, report } = await generateDeckWithReport(getProvider(), body.request, body.outline, getServerEnv().AI_TIMEOUT_MS, photosEnabled() ? findSlidePhotos : undefined, { onStage });
      trackSlidePhotos(deck.slides);
      await succeeded(report.fallback.length);
      return { deck, report: { fallback: report.fallback }, requestId, usage };
    };
    if (wantsStream(request)) return streamResponse(requestId, (send) => make(send), refund);
    return NextResponse.json(await make());
  });
}
