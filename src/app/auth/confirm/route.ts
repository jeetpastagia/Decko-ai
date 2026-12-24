import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase/server";
import { safeNext } from "@/features/auth/safe-next";
import { crossSite } from "@/lib/api/with-user";

/** Link kinds our email templates send. Anything else is refused. */
const TYPES = new Set<EmailOtpType>(["recovery", "email", "signup", "email_change"]);

const redirect = (path: string, origin: string) => NextResponse.redirect(new URL(path, origin), 303);
const failPath = (recovery: boolean) => `/login?error=${recovery ? "reset" : "link"}`;
const isRecovery = (type: string | null, next: string | null) => type === "recovery" || (next ?? "").startsWith("/account/password");

/**
 * Email links (reset password, confirm sign-up) land here (ADR-027).
 *
 * Token-hash links work in any browser (e.g. Gmail's built-in one), but GET
 * never uses them up: email apps and safety scanners open links in the
 * background, which would spend the one-time token before the person taps it.
 * GET only shows /auth/continue, whose button POSTs back here to verify.
 * Old-style `code` links (Supabase's default templates) are still exchanged on GET.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const recovery = isRecovery(type, params.get("next"));
  const next = safeNext(params.get("next"), recovery ? "/account/password" : "/");

  if (tokenHash && type && TYPES.has(type as EmailOtpType)) {
    const keep = new URLSearchParams({ token_hash: tokenHash, type, next });
    return redirect(`/auth/continue?${keep}`, url.origin);
  }
  const code = params.get("code");
  const supabase = await getServerSupabase();
  if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirect(next, url.origin);
  }
  return redirect(failPath(recovery), url.origin);
}

/** The "Continue" button on /auth/continue: verify the token and sign in on this browser. */
export async function POST(request: Request) {
  const { origin } = new URL(request.url);
  if (crossSite(request)) return redirect("/login?error=link", origin);
  const form = await request.formData().catch(() => null);
  const field = (name: string) => { const v = form?.get(name); return typeof v === "string" ? v : null; };
  const tokenHash = field("token_hash");
  const type = field("type");
  const recovery = isRecovery(type, field("next"));
  const next = safeNext(field("next"), recovery ? "/account/password" : "/");
  const supabase = await getServerSupabase();
  if (supabase && tokenHash && type && TYPES.has(type as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash });
    if (!error) return redirect(next, origin);
  }
  return redirect(failPath(recovery), origin);
}
