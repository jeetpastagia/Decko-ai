import { NextResponse } from "next/server";
import { withUser } from "@/lib/api/with-user";
import { errorResponse } from "@/lib/api/respond";
import { GUEST_CONFIRM_WORD } from "@/features/auth/guest-words";

/**
 * DELETE /api/account — permanently deletes the signed-in user and everything
 * they own: uploaded 3D model files (Storage), then presentations, versions
 * and usage via the delete_my_account() database function. Needs no service-role key. Body must confirm the email.
 */
export async function DELETE(request: Request) {
  return withUser(request, async ({ supabase, requestId }) => {
    const body = (await request.json().catch(() => null)) as { confirmEmail?: unknown } | null;
    const { data } = await supabase.auth.getUser();
    // Guests (no email yet) confirm by typing "delete" instead of their email.
    const expected = data.user?.is_anonymous ? GUEST_CONFIRM_WORD : data.user?.email?.trim().toLowerCase();
    const typed = typeof body?.confirmEmail === "string" ? body.confirmEmail.trim().toLowerCase() : "";
    if (!expected || typed !== expected) return errorResponse("CONFIRMATION_MISMATCH", data.user?.is_anonymous ? `Type "${GUEST_CONFIRM_WORD}" to confirm.` : "Type your email address exactly to confirm.", requestId, 400);

    // Uploaded 3D models (0005) and photos (0008) live in Storage, which database cascades can't
    // reach: remove the user's own folders first (their session is allowed to, by the storage policies).
    const uid = data.user?.id;
    if (uid) {
      for (const [name, what] of [["models", "3D models"], ["photos", "photos"]] as const) {
        const bucket = supabase.storage.from(name);
        for (let round = 0; round < 10; round++) {
          const { data: files, error: listError } = await bucket.list(uid, { limit: 100 });
          if (listError || !files?.length) break; // no bucket yet (migration not run) or nothing left
          const { error: removeError } = await bucket.remove(files.map((f) => `${uid}/${f.name}`));
          if (removeError) {
            console.error(`[api] ${name} cleanup failed requestId=${requestId}`);
            return errorResponse("STORAGE_ERROR", `Couldn't delete your ${what}. Please try again.`, requestId, 503);
          }
        }
      }
    }

    const { error } = await supabase.rpc("delete_my_account");
    if (error) {
      console.error(`[api] account deletion failed requestId=${requestId} code=${error.code ?? "unknown"}`);
      return errorResponse("STORAGE_ERROR", "Couldn't delete the account. Please try again.", requestId, 503);
    }
    await supabase.auth.signOut().catch(() => undefined); // clears the session cookies
    return NextResponse.json({ deleted: true });
  });
}
