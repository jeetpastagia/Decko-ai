"use client";

/**
 * Recovery for the Create page (v4 Sprint 21, ADR-050). The settings and the outline are
 * kept in this tab's sessionStorage while you work, so a reload, a sign-in detour or a
 * failed deck never loses an outline you already have (an outline uses allowance too).
 * Same privacy as the topic draft: this tab only, never the URL, gone when the tab closes.
 */
import { GenerationRequest, Outline } from "./schemas";

const KEY = "decko:create-draft";
const NOTICE = "decko:deck-notice";

export type CreateDraft = { form: GenerationRequest; outline: Outline | null };

export function saveCreateDraft(draft: CreateDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ v: 1, ...draft }));
  } catch {
    // Storage full or blocked: the page still works, it just can't recover after a reload.
  }
}

/** The saved draft, validated (anything malformed or from an older version is dropped). */
export function readCreateDraft(): CreateDraft | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { v?: number; form?: unknown; outline?: unknown } | null;
    if (!raw || raw.v !== 1) return null;
    const form = GenerationRequest.safeParse(raw.form);
    if (!form.success) return null;
    const outline = raw.outline ? Outline.safeParse(raw.outline) : null;
    return { form: form.data, outline: outline?.success ? outline.data : null };
  } catch {
    return null;
  }
}

export function clearCreateDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/** A note the editor shows once when it opens the new deck (e.g. slides written from the outline). */
export function saveDeckNotice(text: string) {
  try {
    sessionStorage.setItem(NOTICE, text.slice(0, 400));
  } catch {
    // ignore
  }
}

export function takeDeckNotice(): string | null {
  try {
    const text = sessionStorage.getItem(NOTICE);
    sessionStorage.removeItem(NOTICE);
    return text;
  } catch {
    return null;
  }
}

/** "3", "3 and 5", "3, 5 and 8". */
const join = (ns: number[]) => (ns.length <= 1 ? String(ns[0] ?? "") : `${ns.slice(0, -1).join(", ")} and ${ns.at(-1)}`);

/** The editor's note for slides written from the outline because the AI failed on them. */
export function fallbackNotice(slides: number[]): string | null {
  if (!slides.length) return null;
  const one = slides.length === 1;
  return `Slide${one ? "" : "s"} ${join(slides)} ${one ? "was" : "were"} written from your outline because the AI had a problem with ${one ? "it" : "them"}. Open ${one ? "it" : "each"} and use AI → "Rewrite slide from scratch" to have the AI write it again.`;
}
