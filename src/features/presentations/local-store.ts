/**
 * Browser-only persistence until accounts/cloud save arrive in Sprint 5.
 * Stored data is treated as untrusted and re-validated on load.
 */
import { useMemo, useSyncExternalStore } from "react";
import { parsePresentation, type PresentationDocument } from "@/slide-engine/schema";

const KEY = "decko:last-deck:v1";

export function saveLocalDeck(deck: PresentationDocument): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(deck));
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  } catch {
    return false; // storage full or disabled
  }
}

export function loadLocalDeck(): PresentationDocument | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = parsePresentation(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearLocalDeck() {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    /* ignore */
  }
}

// --- React binding -------------------------------------------------------
const CHANGE_EVENT = "decko:local-deck-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Latest locally saved deck. `undefined` during server render / before
 * hydration, `null` when nothing valid is stored.
 */
export function useLocalDeck(): PresentationDocument | null | undefined {
  const raw = useSyncExternalStore(subscribe, readRaw, () => undefined);
  return useMemo(() => {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    try {
      const parsed = parsePresentation(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }, [raw]);
}
