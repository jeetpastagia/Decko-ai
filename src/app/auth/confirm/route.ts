import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase/server";
import { safeNext } from "@/features/auth/safe-next";

/** Link kinds our email templates send. Anything else is refused. */
const TYPES = new Set<EmailOtpType>(["recovery", "email", "signup", "email_change"]);

/**
 * Email links (reset password, confirm sign-up) land here with a one-time
 * token hash. Unlike /auth/callback (PKCE code), it doesn't need anything saved
 * in the browser that asked for the email, so the link also works when the
 * phone opens it in another browser, e.g. Gmail's built-in one.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const recovery = type === "recovery" || (url.searchParams.get("next") ?? "").startsWith("/account/password");
  const next = safeNext(url.searchParams.get("next"), recovery ? "/account/password" : "/");
  const supabase = await getServerSupabase();
  const code = url.searchParams.get("code");
  if (supabase && tokenHash && type && TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  } else if (supabase && code) {
    // Supabase's default email templates still send a one-time code here (same-browser only).
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL(`/login?error=${recovery ? "reset" : "link"}`, url.origin));
}
