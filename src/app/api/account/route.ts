import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/with-user";
import { errorResponse } from "@/lib/api/respond";

/**
 * DELETE /api/account — permanently deletes the signed-in user and everything
 * they own (presentations, versions, usage) via the delete_my_account()
 * database function. Needs no service-role key. Body must confirm the email.
 */
export async function DELETE(request: Request) {
  return withUser(request, async ({ supabase, requestId }) => {
    const body = (await request.json().catch(() => null)) as { confirmEmail?: unknown } | null;
    const { data } = await supabase.auth.getUser();
    const email = data.user?.email?.trim().toLowerCase();
    const typed = typeof body?.confirmEmail === "string" ? body.confirmEmail.trim().toLowerCase() : "";
    if (!email || typed !== email) return errorResponse("CONFIRMATION_MISMATCH", "Type your email address exactly to confirm.", requestId, 400);

    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      console.error(`[api] account deletion failed requestId=${requestId} code=${error.code ?? "unknown"}`);
      return errorResponse("STORAGE_ERROR", "Couldn't delete the account. Please try again.", requestId, 503);
    }
    await supabase.auth.signOut().catch(() => undefined); // clears the session cookies
    return NextResponse.json({ deleted: true });
  });
}
