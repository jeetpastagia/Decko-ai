"use client";

import { getBrowserSupabase } from "@/lib/supabase/browser";

/**
 * Guest trial (ADR-028): try Decko without an account. A guest is a Supabase
 * anonymous user, so saving, limits and security work as usual; migration 0006
 * gives guests a smaller allowance. "Save your work" adds an email and password
 * to the same account, so nothing made as a guest is lost.
 */
export async function startGuest(): Promise<{ ok: true } | { ok: false; reason: "off" | "failed" }> {
  const supabase = getBrowserSupabase();
  if (!supabase) return { ok: false, reason: "off" };
  try {
    const { error } = await supabase.auth.signInAnonymously();
    if (!error) return { ok: true };
    // "Anonymous sign-ins are disabled" until the owner turns them on in Supabase.
    return { ok: false, reason: /disabled|not enabled/i.test(error.message) ? "off" : "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Turns the guest account into a normal one. Returns "confirm" when Supabase first sends a confirmation email. */
export async function saveGuestAccount(email: string, password: string): Promise<{ ok: true; confirm: boolean } | { ok: false; message: string }> {
  const supabase = getBrowserSupabase();
  if (!supabase) return { ok: false, message: "network" };
  const { data, error } = await supabase.auth.updateUser({ email, password });
  if (error) return { ok: false, message: error.message };
  // With "Confirm email" on, the address only becomes the account's email after the link is opened.
  return { ok: true, confirm: data.user?.email !== email };
}
