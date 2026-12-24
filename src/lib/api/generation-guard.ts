import "server-only";
import type { z } from "zod";
import { errorResponse, handleRouteError, readJson } from "@/lib/api/respond";
import { crossSite } from "@/lib/api/with-user";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { getServerSupabase, getUserId } from "@/lib/supabase/server";
import { consumeAiQuota, quotaMessage, QuotaUnavailableError, untilReset, type AiKind } from "@/features/usage/quota";

type Options<T> = {
  kind: AiKind;
  schema: z.ZodType<T>;
  /** Short burst limit per user (or per IP when accounts are off), per 10 minutes. */
  burst: number;
  maxBytes?: number;
};

export type Usage = { used: number; limit: number; resetsAt: string } | null;

/**
 * Every AI route runs through this (ADR-008):
 *  1. blocks requests from other websites;
 *  2. when accounts are on, requires a session: a real account or a guest (Supabase anonymous sign-in, smaller allowance: ADR-028);
 *  3. a short burst limit (stops scripts hammering the endpoint);
 *  4. validates the body (an invalid request never uses allowance);
 *  5. uses one unit of the daily allowance stored in the database (fails closed).
 * Without Supabase settings (local "this browser only" mode) steps 2 and 5 are
 * skipped and the burst limit is per IP, as before.
 */
export async function guardGeneration<T>(
  request: Request,
  { kind, schema, burst, maxBytes }: Options<T>,
  handler: (body: T, ctx: { requestId: string; usage: Usage }) => Promise<Response>
): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (crossSite(request)) return errorResponse("FORBIDDEN", "Request blocked.", requestId, 403);

  const supabase = await getServerSupabase();
  let userId: string | null = null;
  if (supabase) {
    userId = await getUserId(supabase);
    if (!userId) return errorResponse("UNAUTHENTICATED", "Please sign in to use AI features.", requestId, 401);
  }

  const limit = rateLimit(`${kind}:${userId ?? clientKey(request)}`, burst, 10 * 60_000);
  if (!limit.allowed) {
    return errorResponse("GENERATION_RATE_LIMITED", "That's a lot of requests in a short time. Please wait a few minutes.", requestId, 429, limit.retryAfterSeconds);
  }

  const body = await readJson(request, schema, maxBytes);
  if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);

  let usage: Usage = null;
  if (supabase) {
    try {
      const decision = await consumeAiQuota(supabase, kind);
      if (!decision.allowed) {
        const code = decision.reason === "site" ? "SITE_QUOTA_EXCEEDED" : decision.guest ? "GUEST_QUOTA_EXCEEDED" : "QUOTA_EXCEEDED";
        return errorResponse(code, quotaMessage(kind, decision), requestId, 429, untilReset(decision.resetsAt).seconds);
      }
      usage = { used: decision.used, limit: decision.limit, resetsAt: decision.resetsAt };
    } catch (error) {
      if (error instanceof QuotaUnavailableError) {
        console.error(`[api] usage check failed requestId=${requestId} missingMigration=${error.missingMigration}`);
        return errorResponse("USAGE_UNAVAILABLE", "AI is temporarily unavailable. Please try again shortly.", requestId, 503);
      }
      throw error;
    }
  }

  try {
    return await handler(body.data, { requestId, usage });
  } catch (error) {
    return handleRouteError(error, requestId);
  }
}
