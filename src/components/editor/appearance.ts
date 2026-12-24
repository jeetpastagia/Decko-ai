"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Editor appearance (v3 Sprint 12, owner review page 4): Light / Dark / System
 * changes the workspace only. Slides keep their own theme colours.
 */
export type Appearance = "light" | "dark" | "system";
export const APPEARANCE_KEY = "decko:appearance:v1";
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
    return () => { delete root.dataset.edTheme; };
  }, [resolved]);

  const setAppearance = useCallback((a: Appearance) => {
    try { localStorage.setItem(APPEARANCE_KEY, a); } catch { /* storage blocked: the choice is not remembered */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { appearance, resolved, setAppearance };
}
