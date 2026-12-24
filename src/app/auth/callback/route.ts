import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { safeNext } from "@/features/auth/safe-next";

/**
 * Email links (confirm sign-up, reset password) land here with a one-time
 * code; exchanging it signs the user in on this browser.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const supabase = await getServerSupabase();
  if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  const error = next.startsWith("/account/password") ? "reset" : "link";
  return NextResponse.redirect(new URL(`/login?error=${error}`, url.origin));
}
