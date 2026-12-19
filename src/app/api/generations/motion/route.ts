import { NextResponse } from "next/server";
import { MotionPlanRequest } from "@/features/motion/ai-plan";
import { planMotion } from "@/lib/ai/orchestrator";
import { getProvider } from "@/lib/ai/providers";
import { guardGeneration } from "@/lib/api/generation-guard";
import { getServerEnv } from "@/lib/config/server-env";

export const maxDuration = 60;

/**
 * POST /api/generations/motion — "ask in words" motion plan (v2, Sprint 8).
 * Counts as one AI slide edit in the daily allowance (no new quota kind, so no migration).
 */
export async function POST(request: Request) {
  return guardGeneration(request, { kind: "slide", schema: MotionPlanRequest, burst: 20, maxBytes: 200_000 }, async (body, { requestId, usage }) => {
    const plan = await planMotion(getProvider(), body, getServerEnv().AI_TIMEOUT_MS);
    return NextResponse.json({ plan, requestId, usage });
  });
}
