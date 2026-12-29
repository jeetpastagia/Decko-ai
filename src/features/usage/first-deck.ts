import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * First-deck success metric (v4 Sprint 21 part 2, ADR-052): did this person's tries end in
 * a first deck, how many tries did it take, and which error code stopped them. The database
 * keeps counts and error codes only (migration 0010); nothing the person wrote is sent.
 * Never blocks or fails a request: until 0010 is run, nothing is recorded.
 */
let missing = false;

export async function recordDeckOutcome(supabase: SupabaseClient, outcome: { ok: true; fallback: number } | { ok: false; code: string }): Promise<void> {
  if (missing) return;
  const code = outcome.ok ? null : /^[A-Z_]{1,40}$/.test(outcome.code) ? outcome.code : "INTERNAL_ERROR";
  try {
    const { error } = await supabase.rpc("record_deck_outcome", { p_ok: outcome.ok, p_code: code, p_fallback: outcome.ok ? outcome.fallback : null });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883") missing = true; // function not found: migration 0010 not run
      console.error(`[metric] first-deck record failed code=${error.code ?? "unknown"}`);
    }
  } catch {
    console.error("[metric] first-deck record failed code=network");
  }
}
