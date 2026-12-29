import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/api/respond";
import { withUser } from "@/lib/api/with-user";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { FeedbackRequest } from "@/features/feedback/schema";

const answer = z.object({ ok: z.boolean(), reason: z.enum(["signed-out", "invalid", "limit", "site"]).optional() });

/**
 * POST /api/feedback — private feedback from the Help page (v4 Sprint 21 part 2, D15).
 * Stored by submit_feedback() (migration 0010), which only the owner can read.
 * The message is never logged; only its kind and length are.
 */
export async function POST(request: Request) {
  return withUser(request, async ({ supabase, userId, requestId }) => {
    const limit = rateLimit(`feedback:${userId}:${clientKey(request)}`, 5, 10 * 60_000);
    if (!limit.allowed) return NextResponse.json({ ok: false, reason: "limit" }, { status: 429 });
    const body = await readJson(request, FeedbackRequest, 8_000);
    if (!body.ok) return NextResponse.json({ ok: false, reason: "invalid" }, { status: 400 });
    const { kind, message, page, canReply } = body.data;
    const { data, error } = await supabase.rpc("submit_feedback", { p_kind: kind, p_message: message, p_page: page ?? null, p_can_reply: canReply });
    const parsed = answer.safeParse(data);
    if (error || !parsed.success) {
      console.error(`[api/feedback] unavailable requestId=${requestId} code=${error?.code ?? "bad-shape"}`);
      return errorResponse("FEEDBACK_UNAVAILABLE", "Feedback can't be sent right now.", requestId, 503);
    }
    console.info(`[api/feedback] requestId=${requestId} kind=${kind} chars=${message.length} ok=${parsed.data.ok}`);
    if (!parsed.data.ok) return NextResponse.json({ ok: false, reason: parsed.data.reason ?? "invalid" }, { status: parsed.data.reason === "limit" || parsed.data.reason === "site" ? 429 : 400 });
    return NextResponse.json({ ok: true });
  });
}
