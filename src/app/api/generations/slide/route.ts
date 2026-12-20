import { NextResponse } from "next/server";
import { RegenerateSlideRequest } from "@/features/generation/schemas";
import { regenerateSlide } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";
import { findSlidePhotos, photosEnabled } from "@/lib/photos/unsplash";
import { trackSlidePhotos } from "@/lib/photos/track";

export const maxDuration = 60;

/** POST /api/generations/slide — rewrite one slide (optionally following an instruction). */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "slide", schema: RegenerateSlideRequest, burst: 30 }, async (body, { requestId, usage }) => {
    const slide = await regenerateSlide(getProvider(), body, getServerEnv().AI_TIMEOUT_MS, photosEnabled() ? findSlidePhotos : undefined);
    trackSlidePhotos([slide]);
    return NextResponse.json({ slide, requestId, usage });
  });
}
