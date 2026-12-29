import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { FREE_DECKS_PER_DAY } from "./limits";

/**
 * Daily AI allowance (ADR-008). The limits and counters live in Supabase
 * (migration 0002): the app can only ask "use one", never set a number.
 */
export type AiKind = "outline" | "deck" | "slide";

const QuotaResult = z.object({
  allowed: z.boolean(),
  reason: z.enum(["user", "site", "guests"]).optional(),
  used: z.number().int(),
  limit: z.number().int(),
  resets_at: z.string(),
  guest: z.boolean().optional(), // migration 0006 (guest trial)
  ticket: z.string().uuid().optional() // migration 0009 (refund on Decko's own failures)
});

export type QuotaDecision =
  | { allowed: true; used: number; limit: number; resetsAt: string; guest: boolean; ticket?: string }
  | { allowed: false; reason: "user" | "site" | "guests"; used: number; limit: number; resetsAt: string; guest: boolean };

export class QuotaUnavailableError extends Error {
  constructor(public readonly missingMigration: boolean) {
    super(missingMigration ? "Usage limits aren't set up in the database yet." : "Couldn't check usage limits.");
  }
}

/** PostgREST "function not found" (migration 0002 not run yet). */
const isMissingFunction = (code: string | undefined) => code === "PGRST202" || code === "42883";

/** Set once migration 0009 is found missing, so each request doesn't ask twice. */
let ticketsMissing = false;

/**
 * Uses one unit of today's allowance for the signed-in user. Fails closed.
 * With migration 0009 the answer carries a ticket the server can use to give the
 * unit back when Decko fails (never sent to the browser).
 */
export async function consumeAiQuota(supabase: SupabaseClient, kind: AiKind): Promise<QuotaDecision> {
  let { data, error } = ticketsMissing ? { data: null, error: { code: "PGRST202" } } : await supabase.rpc("consume_ai_quota_ticket", { p_kind: kind });
  if (error && isMissingFunction(error.code)) {
    ticketsMissing = true;
    ({ data, error } = await supabase.rpc("consume_ai_quota", { p_kind: kind }));
  }
  if (error) throw new QuotaUnavailableError(isMissingFunction(error.code));
  const parsed = QuotaResult.safeParse(data);
  if (!parsed.success) throw new QuotaUnavailableError(false);
  const { allowed, reason, used, limit, resets_at: resetsAt, guest = false, ticket } = parsed.data;
  return allowed ? { allowed, used, limit, resetsAt, guest, ...(ticket ? { ticket } : {}) } : { allowed, reason: reason ?? "user", used, limit, resetsAt, guest };
}

/** Gives one unit back after Decko failed (migration 0009). False when it couldn't. Never throws. */
export async function refundAiQuota(supabase: SupabaseClient, ticket: string | undefined): Promise<boolean> {
  if (!ticket) return false;
  try {
    const { data, error } = await supabase.rpc("refund_ai_quota", { p_ticket: ticket });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Failures that are Decko's or the AI service's, not the user's: the try is given back. */
export function isPlatformFailure(code: string): boolean {
  return code !== "AI_BLOCKED" && code !== "INVALID_REQUEST";
}

const UsageEntry = z.object({ used: z.number().int(), limit: z.number().int() });
export const AiUsage = z.object({ outline: UsageEntry, deck: UsageEntry, slide: UsageEntry, resets_at: z.string(), guest: z.boolean().optional() });
export type AiUsage = z.infer<typeof AiUsage>;

/** Today's usage for the signed-in user (for display). */
export async function getAiUsage(supabase: SupabaseClient): Promise<AiUsage> {
  const { data, error } = await supabase.rpc("my_ai_usage");
  if (error) throw new QuotaUnavailableError(isMissingFunction(error.code));
  const parsed = AiUsage.safeParse(data);
  if (!parsed.success) throw new QuotaUnavailableError(false);
  return parsed.data;
}

const kindNames: Record<AiKind, [string, string]> = {
  outline: ["outline", "outlines"],
  deck: ["new deck", "new decks"],
  slide: ["slide rewrite", "slide rewrites"]
};

/** "in 5 h" / "in 40 min" until the reset time. */
export function untilReset(resetsAt: string, now = Date.now()): { seconds: number; text: string } {
  const seconds = Math.max(60, Math.ceil((Date.parse(resetsAt) - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  return { seconds, text: hours >= 1 ? `in about ${hours} h` : `in ${Math.max(1, Math.round(seconds / 60))} min` };
}

/** The message shown when the allowance is used up. */
export function quotaMessage(kind: AiKind, decision: Extract<QuotaDecision, { allowed: false }>, now = Date.now()): string {
  const when = untilReset(decision.resetsAt, now).text;
  if (decision.reason === "site") {
    return `Decko has reached today's limit for new decks across all users. Please try again ${when}.`;
  }
  if (decision.reason === "guests") {
    return `Today's free guest tries are all used up. Create a free account to keep going: it takes a minute and gives you ${FREE_DECKS_PER_DAY} new decks a day.`;
  }
  if (decision.guest) {
    const what = { outline: "outlines", deck: "deck", slide: "slide rewrites" }[kind];
    return `You've used today's free guest ${what}. Create a free account to keep going: you get ${FREE_DECKS_PER_DAY} new decks a day, and your work here is kept.`;
  }
  const [one, many] = kindNames[kind];
  return `You've used all ${decision.limit} ${decision.limit === 1 ? one : many} for today. Your allowance resets ${when}.`;
}
