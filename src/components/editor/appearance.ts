"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { APPEARANCE_KEY } from "@/features/settings/boot";

/**
 * Appearance: Light / Dark / System. Started in the editor (v3 Sprint 12) and covers
 * the whole site since the v3 redesign (ADR-039): <html data-ed-theme="dark"> switches
 * every --ed-* colour. Slides always keep their own theme colours.
 */
export type Appearance = "light" | "dark" | "system";

export { APPEARANCE_KEY };
const EVENT = "decko-appearance";

function read(): Appearance {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY);
    return v === "light" || v === "dark" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function subscribeScheme(onChange: () => void) {
  const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
  mq?.addEventListener?.("change", onChange);
  return () => mq?.removeEventListener?.("change", onChange);
}
const systemDark = () => Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);

/** The chosen appearance, the resolved light/dark, and a setter. Applies it to <html> while mounted. */
export function useAppearance(): { appearance: Appearance; resolved: "light" | "dark"; setAppearance: (a: Appearance) => void } {
  const appearance = useSyncExternalStore(subscribe, read, () => "light" as const);
  const dark = useSyncExternalStore(subscribeScheme, systemDark, () => false);
  const resolved = appearance === "system" ? (dark ? "dark" : "light") : appearance;

  useEffect(() => {
    const root = document.documentElement;
    if (resolved === "dark") root.dataset.edTheme = "dark";
    else delete root.dataset.edTheme;
  }, [resolved]);

  const setAppearance = useCallback((a: Appearance) => {
    try { localStorage.setItem(APPEARANCE_KEY, a); } catch { /* storage blocked: the choice is not remembered */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { appearance, resolved, setAppearance };
}

