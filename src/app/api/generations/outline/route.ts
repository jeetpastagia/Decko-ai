import { NextResponse } from "next/server";
import { OutlineRequest } from "@/features/generation/schemas";
import { MAX_ATTACHMENT_CHARS } from "@/features/attachments/schema";
import { generateOutline } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";

export const maxDuration = 120;

/** POST /api/generations/outline — topic + preferences (+ optional attached files) → editable outline. */
export async function POST(request: Request) {
  // Room for the attachments plus the rest of the request; still under Vercel's 4.5 MB body limit.
  const maxBytes = MAX_ATTACHMENT_CHARS + 64_000;
  return guardGeneration(request, { kind: "outline", schema: OutlineRequest, burst: 15, maxBytes }, async ({ attachments, ...body }, { requestId, usage }) => {
    const outline = await generateOutline(getProvider(), body, getServerEnv().AI_TIMEOUT_MS, attachments ?? []);
    return NextResponse.json({ outline, requestId, usage });
  });
}
