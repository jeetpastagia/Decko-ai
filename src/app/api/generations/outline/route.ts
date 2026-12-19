import { NextResponse } from "next/server";
import { GenerationRequest } from "@/features/generation/schemas";
import { generateOutline } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";

export const maxDuration = 120;

/** POST /api/generations/outline — topic + preferences → editable outline. */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "outline", schema: GenerationRequest, burst: 15 }, async (body, { requestId, usage }) => {
    const outline = await generateOutline(getProvider(), body, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ outline, requestId, usage });
  });
}
