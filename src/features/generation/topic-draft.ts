"use client";

/**
 * The topic typed on Home travels to /create in this tab's sessionStorage, not
 * in the URL, so it never ends up in browser history, server logs or
 * referrers (owner review 2026-12-24, item 09). Kept across the sign-in detour
 * too. Old /create?topic=… links still work and are tidied from the address bar.
 */
const KEY = "decko:topic-draft";

export function saveTopicDraft(topic: string) {
  try {
    const t = topic.trim().slice(0, 1000);
    if (t) sessionStorage.setItem(KEY, t);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Private mode or blocked storage: the create page just starts empty.
  }
}

export function readTopicDraft(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function clearTopicDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
