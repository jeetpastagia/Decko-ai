"use client";

import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/supabase/config";
import { getBrowserSupabase } from "@/lib/supabase/browser";

/** Where reset emails land (any page is allowed by Redirect URLs `https://…/**`). */
export const RESET_PAGE = "/account/password";

/**
 * Sends the "reset password" email so its link works in ANY browser (ADR-027).
 *
 * Our main browser client is PKCE-only (@supabase/ssr forces it): its links
 * work only in the browser that asked, which fails when Gmail opens links in
 * its own browser. Supabase's default email (templates can't be edited without
 * custom SMTP) then can't be fixed from the email side. A throwaway client
 * using the implicit flow asks for a link that carries the sign-in in the URL
 * fragment instead, which the reset page reads (see readRecoveryHash). The
 * fragment never reaches a server and the page removes it at once.
 */
export async function sendResetEmail(email: string): Promise<{ error: { message: string } | null }> {
  const config = supabaseConfig();
  if (!config) return { error: { message: "network" } };
  const oneOff = createClient(config.url, config.key, {
    auth: { flowType: "implicit", storageKey: "decko-reset-request", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const { error } = await oneOff.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${RESET_PAGE}` });
  return { error: error ? { message: error.message } : null };
}

export type RecoveryHash =
  | { kind: "session"; accessToken: string; refreshToken: string }
  | { kind: "error"; code: string }
  | { kind: "none" };

/** Reads `#access_token=…&refresh_token=…&type=recovery` or `#error=…&error_code=otp_expired`. */
export function readRecoveryHash(hash: string): RecoveryHash {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.get("error") || params.get("error_code")) return { kind: "error", code: params.get("error_code") ?? params.get("error") ?? "unknown" };
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (accessToken && refreshToken) return { kind: "session", accessToken, refreshToken };
  return { kind: "none" };
}

export type RecoveryResult = { kind: "none" } | { kind: "failed" } | { kind: "signed-in"; email: string };
let applying: Promise<RecoveryResult> | null = null;

/**
 * On the reset page: signs in from the link's fragment (if any) and removes it
 * from the address bar at once. Runs once per page load, so a second call
 * (React Strict Mode runs effects twice) gets the same result.
 */
export function applyRecoveryLink(): Promise<RecoveryResult> {
  const found = readRecoveryHash(window.location.hash);
  if (found.kind === "none") return applying ?? Promise.resolve({ kind: "none" });
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  applying = (async (): Promise<RecoveryResult> => {
    const supabase = getBrowserSupabase();
    if (found.kind === "error" || !supabase) return { kind: "failed" };
    try {
      const { data, error } = await supabase.auth.setSession({ access_token: found.accessToken, refresh_token: found.refreshToken });
      return error || !data.session ? { kind: "failed" } : { kind: "signed-in", email: data.session.user.email ?? "" };
    } catch {
      return { kind: "failed" };
    }
  })();
  return applying;
}

/** Tests only. */
export const resetRecoveryForTests = () => { applying = null; };
