"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Library preferences kept in this browser: favourite decks and grid/list view (v3 redesign part 3). */
export const FAVOURITES_KEY = "decko:favourites:v1";
export const LIBRARY_VIEW_KEY = "decko:library-view:v1";
const EVENT = "decko:library-prefs";

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* storage full or blocked: keep it for this page only */ }
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener("storage", onChange); };
}

/** Ids from storage; anything that isn't a list of strings counts as empty. */
export function parseFavourites(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, 500) : [];
  } catch { return []; }
}

export function useFavourites() {
  const raw = useSyncExternalStore(subscribe, () => read(FAVOURITES_KEY), () => null);
  const ids = parseFavourites(raw);
  const toggle = useCallback((id: string) => {
    const now = parseFavourites(read(FAVOURITES_KEY));
    write(FAVOURITES_KEY, JSON.stringify(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  }, []);
  return { ids, has: (id: string) => ids.includes(id), toggle };
}

export type LibraryView = "grid" | "list";

export function useLibraryView() {
  const raw = useSyncExternalStore(subscribe, () => read(LIBRARY_VIEW_KEY), () => null);
  const view: LibraryView = raw === "list" ? "list" : "grid";
  const setView = useCallback((v: LibraryView) => write(LIBRARY_VIEW_KEY, v), []);
  return { view, setView };
}
