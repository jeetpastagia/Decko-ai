import "server-only";
import { errorResponse } from "@/lib/api/respond";
import { crossSite } from "@/lib/api/with-user";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { getServerSupabase, getUserId } from "@/lib/supabase/server";
import { photosEnabled } from "./unsplash";

/**
 * Checks shared by the photo routes: same-site, signed in when accounts are on
 * (our Unsplash allowance is shared by everyone), photos configured, and a
 * per-user burst limit. Returns an error response, or null to go ahead.
 */
export async function guardPhotos(request: Request, kind: "search" | "track", burst: number): Promise<Response | null> {
  const requestId = crypto.randomUUID();
  if (crossSite(request)) return errorResponse("FORBIDDEN", "Request blocked.", requestId, 403);
  const supabase = await getServerSupabase();
  let userId: string | null = null;
  if (supabase) {
    userId = await getUserId(supabase);
    if (!userId) return errorResponse("UNAUTHENTICATED", "Please sign in to search photos.", requestId, 401);
  }
  if (!photosEnabled()) return errorResponse("PHOTOS_NOT_CONFIGURED", "Photo search isn't set up on this server yet.", requestId, 503);
  const limit = rateLimit(`photos-${kind}:${userId ?? clientKey(request)}`, burst, 10 * 60_000);
  if (!limit.allowed) return errorResponse("RATE_LIMITED", "That's a lot of photo searches. Please wait a few minutes.", requestId, 429, limit.retryAfterSeconds);
  return null;
}
