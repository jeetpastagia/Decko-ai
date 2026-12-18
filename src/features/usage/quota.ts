import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

/**
 * Daily AI allowance (ADR-008). The limits and counters live in Supabase
 * (migration 0002): the app can only ask "use one", never set a number.
 */
export type AiKind = "outline" | "deck" | "slide";

const QuotaResult = z.object({
  allowed: z.boolean(),
  reason: z.enum(["user", "site"]).optional(),
  used: z.number().int(),
  limit: z.number().int(),
  resets_at: z.string()
});

export type QuotaDecision =
  | { allowed: true; used: number; limit: number; resetsAt: string }
  | { allowed: false; reason: "user" | "site"; used: number; limit: number; resetsAt: string };

export class QuotaUnavailableError extends Error {
  constructor(public readonly missingMigration: boolean) {
    super(missingMigration ? "Usage limits aren't set up in the database yet." : "Couldn't check usage limits.");
  }
}

/** PostgREST "function not found" (migration 0002 not run yet). */
const isMissingFunction = (code: string | undefined) => code === "PGRST202" || code === "42883";

/** Uses one unit of today's allowance for the signed-in user. Fails closed. */
export async function consumeAiQuota(supabase: SupabaseClient, kind: AiKind): Promise<QuotaDecision> {
  const { data, error } = await supabase.rpc("consume_ai_quota", { p_kind: kind });
  if (error) throw new QuotaUnavailableError(isMissingFunction(error.code));
  const parsed = QuotaResult.safeParse(data);
  if (!parsed.success) throw new QuotaUnavailableError(false);
  const { allowed, reason, used, limit, resets_at: resetsAt } = parsed.data;
  return allowed ? { allowed, used, limit, resetsAt } : { allowed, reason: reason ?? "user", used, limit, resetsAt };
}

const UsageEntry = z.object({ used: z.number().int(), limit: z.number().int() });
export const AiUsage = z.object({ outline: UsageEntry, deck: UsageEntry, slide: UsageEntry, resets_at: z.string() });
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
  const [one, many] = kindNames[kind];
  return `You've used all ${decision.limit} ${decision.limit === 1 ? one : many} for today. Your allowance resets ${when}.`;
}
