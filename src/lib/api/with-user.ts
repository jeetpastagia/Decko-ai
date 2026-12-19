import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorResponse } from "@/lib/api/respond";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { getServerSupabase, getUserId } from "@/lib/supabase/server";
import { RepositoryError } from "@/features/presentations/repository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

const repoStatus: Record<RepositoryError["code"], number> = { NOT_FOUND: 404, CONFLICT: 409, INVALID_DOCUMENT: 400, STORAGE_ERROR: 503 };

/** Blocks state-changing requests sent from other websites (defence in depth on top of SameSite cookies). */
export function crossSite(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true;
  }
}

type Ctx = { supabase: SupabaseClient; userId: string; requestId: string };

/**
 * Runs a presentation API handler for the signed-in user: checks accounts are
 * on, the request is same-site, the user is signed in, and a per-user rate
 * limit; turns repository errors into the standard error envelope.
 */
export async function withUser(request: Request, handler: (ctx: Ctx) => Promise<Response>): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (crossSite(request)) return errorResponse("FORBIDDEN", "Request blocked.", requestId, 403);
  const supabase = await getServerSupabase();
  if (!supabase) return errorResponse("ACCOUNTS_DISABLED", "Accounts aren't set up on this server yet.", requestId, 503);
  const userId = await getUserId(supabase);
  if (!userId) return errorResponse("UNAUTHENTICATED", "Please sign in.", requestId, 401);
  const limit = rateLimit(`decks:${userId}:${clientKey(request)}`, 240, 60_000);
  if (!limit.allowed) return errorResponse("RATE_LIMITED", "Too many requests. Please slow down.", requestId, 429, limit.retryAfterSeconds);
  try {
    return await handler({ supabase, userId, requestId });
  } catch (error) {
    if (error instanceof RepositoryError) return errorResponse(error.code, error.message, requestId, repoStatus[error.code]);
    console.error(`[api] unexpected error requestId=${requestId}`, error instanceof Error ? error.name : typeof error);
    return errorResponse("INTERNAL_ERROR", "Something went wrong on our side. Please try again.", requestId, 500);
  }
}
