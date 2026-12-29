"use client";

import type { FeedbackRequest, FeedbackResult } from "./schema";

/** Sends feedback to /api/feedback; never throws. */
export async function sendFeedback(input: FeedbackRequest): Promise<FeedbackResult> {
  try {
    const res = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
    if (res.status === 401) return { ok: false, reason: "signed-out" };
    if (res.status === 503) return { ok: false, reason: "unavailable" };
    const json = (await res.json().catch(() => null)) as { ok?: boolean; reason?: string } | null;
    if (res.ok && json?.ok) return { ok: true };
    const reason = json?.reason;
    return { ok: false, reason: reason === "limit" || reason === "site" || reason === "invalid" ? reason : "unavailable" };
  } catch {
    return { ok: false, reason: "network" };
  }
}
