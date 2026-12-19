import { NextResponse } from "next/server";
import { SlidesRequest } from "@/features/generation/schemas";
import { generateDeck } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";

export const maxDuration = 180;

/** POST /api/generations/slides — approved outline → canonical PresentationDocument. */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "deck", schema: SlidesRequest, burst: 10 }, async (body, { requestId, usage }) => {
    const deck = await generateDeck(getProvider(), body.request, body.outline, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ deck, requestId, usage });
  });
}
