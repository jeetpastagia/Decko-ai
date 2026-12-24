"use client";

import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { accountsEnabled } from "@/lib/supabase/config";

export type AuthState =
  | { status: "disabled" } // accounts not configured on this deployment
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; userId: string; email: string; /** Guest trial (anonymous sign-in, ADR-028): no email yet. */ guest: boolean };

/**
 * Who is signed in, for the UI. (Servers never trust this: API routes verify
 * the session themselves with getClaims().)
 */
export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() => (accountsEnabled() ? { status: "loading" } : { status: "disabled" }));

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const apply = (user: { id: string; email?: string; is_anonymous?: boolean } | null | undefined) =>
      setState(user ? { status: "signed-in", userId: user.id, email: user.email ?? "", guest: user.is_anonymous === true } : { status: "signed-out" });
    supabase.auth.getSession().then(({ data }) => apply(data.session?.user)).catch(() => apply(null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => apply(session?.user));
    return () => data.subscription.unsubscribe();
  }, []);

  return state;
}

export async function signOut() {
  await getBrowserSupabase()?.auth.signOut();
}
