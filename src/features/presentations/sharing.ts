/**
 * Read-only share links (v3 Sprint 13, ADR-031, migration 0007).
 * The owner creates or stops a link; anyone with it can view and present.
 */
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { parsePresentation, type PresentationDocument } from "@/slide-engine/schema";

export const SHARE_TOKEN = /^[0-9a-f]{64}$/;

export class ShareError extends Error {
  constructor(message: string, readonly code: "unavailable" | "not-found" | "failed" = "failed") {
    super(message);
  }
}

export function shareUrl(token: string, origin = typeof window === "undefined" ? "" : window.location.origin): string {
  return `${origin}/s/${token}`;
}

function client() {
  const supabase = getBrowserSupabase();
  if (!supabase) throw new ShareError("Sharing needs an account. Sign in to share this presentation.", "unavailable");
  return supabase;
}

/** The deck's current link token, or null if it isn't shared. */
export async function getShare(presentationId: string): Promise<string | null> {
  const { data, error } = await client().from("presentation_shares").select("token").eq("presentation_id", presentationId).maybeSingle();
  if (error) throw new ShareError(error.code === "42P01" ? "Sharing isn't set up yet (database migration 0007)." : "Couldn't check the share link. Please try again.");
  return (data?.token as string | undefined) ?? null;
}

/** Turns sharing on (or returns the existing link). */
export async function createShare(presentationId: string): Promise<string> {
  const existing = await getShare(presentationId);
  if (existing) return existing;
  const { data, error } = await client().from("presentation_shares").insert({ presentation_id: presentationId }).select("token").single();
  if (error || !data) throw new ShareError("Couldn't create the link. Please try again.");
  return data.token as string;
}

/** Turns sharing off: the old link stops working. */
export async function stopShare(presentationId: string): Promise<void> {
  const { error } = await client().from("presentation_shares").delete().eq("presentation_id", presentationId);
  if (error) throw new ShareError("Couldn't stop sharing. Please try again.");
}

/** A shared deck for viewers (no account needed). Validated like any saved deck. */
export async function loadSharedDeck(token: string): Promise<{ deck: PresentationDocument; updatedAt: string }> {
  if (!SHARE_TOKEN.test(token)) throw new ShareError("This link isn't valid.", "not-found");
  const supabase = getBrowserSupabase();
  if (!supabase) throw new ShareError("Shared links aren't available on this site.", "unavailable");
  const { data, error } = await supabase.rpc("get_shared_presentation", { p_token: token });
  if (error) throw new ShareError("Couldn't open this presentation. Please try again.");
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) throw new ShareError("This link was turned off or never existed.", "not-found");
  const parsed = parsePresentation(row.document);
  if (!parsed.success) throw new ShareError("This presentation couldn't be opened.");
  return { deck: parsed.data, updatedAt: String(row.updated_at) };
}
