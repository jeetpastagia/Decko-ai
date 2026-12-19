import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/with-user";
import { listSearchIndex } from "@/features/presentations/repository";

/**
 * GET /api/presentations/search-index — the text of the signed-in user's
 * decks, so the home page search can match inside slides as you type.
 * Loaded once when the search box opens; never cached by the browser.
 */
export async function GET(request: Request) {
  return withUser(request, async ({ supabase, userId, requestId }) =>
    NextResponse.json({ decks: await listSearchIndex(supabase, userId), requestId }, { headers: { "cache-control": "no-store" } })
  );
}
