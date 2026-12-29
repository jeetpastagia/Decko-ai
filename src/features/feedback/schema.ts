import { z } from "zod";

/** Private in-app feedback (v4 Sprint 21 part 2, D15). Mirrors the checks in migration 0010. */
export const FEEDBACK_KINDS = ["problem", "idea", "question", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_MIN = 3;
export const FEEDBACK_MAX = 2000;

export const FeedbackRequest = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(FEEDBACK_MIN).max(FEEDBACK_MAX),
  /** The page they came from (a path only, never a query string). */
  page: z.string().max(200).regex(/^\/[A-Za-z0-9/_-]*$/).optional(),
  canReply: z.boolean().default(false)
});
export type FeedbackRequest = z.infer<typeof FeedbackRequest>;

export type FeedbackResult = { ok: true } | { ok: false; reason: "signed-out" | "invalid" | "limit" | "site" | "unavailable" | "network" };

export const feedbackMessages: Record<Exclude<FeedbackResult, { ok: true }>["reason"], string> = {
  "signed-out": "Please sign in, or try Decko as a guest, to send feedback.",
  invalid: `Please write between ${FEEDBACK_MIN} and ${FEEDBACK_MAX} characters.`,
  limit: "You've sent 5 messages today, thank you! You can send more tomorrow.",
  site: "We've had a lot of messages today. Please try again tomorrow.",
  unavailable: "Feedback can't be sent on this site yet. Please try again later.",
  network: "Couldn't send it. Check your connection and try again."
};
