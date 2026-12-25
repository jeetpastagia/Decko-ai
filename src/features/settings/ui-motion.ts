"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { UI_MOTION_KEY } from "./boot";

/**
 * Interface animations (Settings, ADR-039): "full" or "reduced". Reduced switches off
 * hover lifts, slides and sweeps in the app's chrome via <html data-ui-motion="reduced">.
 * Presenting keeps the deck's own motion style; the OS "reduce motion" setting always wins.
 */
export type UiMotion = "full" | "reduced";

export { UI_MOTION_KEY };
const EVENT = "decko-ui-motion";

function read(): UiMotion {
  try {
    return localStorage.getItem(UI_MOTION_KEY) === "reduced" ? "reduced" : "full";
  } catch {
    return "full";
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

export function useUiMotion(): { motion: UiMotion; setMotion: (m: UiMotion) => void } {
  const motion = useSyncExternalStore(subscribe, read, () => "full" as const);
  useEffect(() => {
    const root = document.documentElement;
    if (motion === "reduced") root.dataset.uiMotion = "reduced";
    else delete root.dataset.uiMotion;
  }, [motion]);
  const setMotion = useCallback((m: UiMotion) => {
    try { localStorage.setItem(UI_MOTION_KEY, m); } catch { /* storage blocked */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { motion, setMotion };
}

