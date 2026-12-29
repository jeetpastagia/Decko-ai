import { NextResponse } from "next/server";
import { OutlineRequest } from "@/features/generation/schemas";
import { MAX_ATTACHMENT_CHARS } from "@/features/attachments/schema";
import { generateOutline } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { streamResponse, wantsStream } from "@/lib/api/stream";
import { getServerEnv } from "@/lib/config/server-env";

export const maxDuration = 120;

/**
 * POST /api/generations/outline — topic + preferences (+ optional attached files) → editable outline.
 * With `accept: application/x-ndjson` it streams each step first (v4 Sprint 21).
 */
export async function POST(request: Request) {
  // Room for the attachments plus the rest of the request; still under Vercel's 4.5 MB body limit.
  const maxBytes = MAX_ATTACHMENT_CHARS + 64_000;
  return guardGeneration(request, { kind: "outline", schema: OutlineRequest, burst: 15, maxBytes }, async ({ attachments, ...body }, { requestId, usage, refund }) => {
    const make = async (onStage?: (s: Record<string, unknown>) => void) => {
      const outline = await generateOutline(getProvider(), body, getServerEnv().AI_TIMEOUT_MS, attachments ?? [], onStage);
      return { outline, requestId, usage };
    };
    if (wantsStream(request)) return streamResponse(requestId, (send) => make(send), refund);
    return NextResponse.json(await make());
  });
}
