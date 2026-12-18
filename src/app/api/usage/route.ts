import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/with-user";
import { errorResponse } from "@/lib/api/respond";
import { getAiUsage, QuotaUnavailableError } from "@/features/usage/quota";

export const dynamic = "force-dynamic";

/** GET /api/usage — today's AI allowance for the signed-in user. */
export async function GET(request: Request) {
  return withUser(request, async ({ supabase, requestId }) => {
    try {
      return NextResponse.json({ usage: await getAiUsage(supabase) }, { headers: { "cache-control": "no-store" } });
    } catch (error) {
      if (error instanceof QuotaUnavailableError) return errorResponse("USAGE_UNAVAILABLE", "Usage isn't available right now.", requestId, 503);
      throw error;
    }
  });
}
