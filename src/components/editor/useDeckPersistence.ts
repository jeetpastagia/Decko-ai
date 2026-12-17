"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PresentationDocument } from "@/slide-engine/schema";
import { saveLocalDeck } from "@/features/presentations/local-store";
import { cloud, CloudError } from "@/features/presentations/cloud-client";

export type SaveTarget = { kind: "local" } | { kind: "cloud"; id: string; revision: number };
export type SaveState = "saved" | "saving" | "error" | "offline" | "conflict" | "signed-out";

const LOCAL_DELAY_MS = 600;
const CLOUD_DELAY_MS = 1200;

/**
 * Autosave for the editor.
 * - local: debounced write to this browser.
 * - cloud: debounced PUT with the last known revision. Only one request at a
 *   time; edits made meanwhile are sent right after. A 409 stops autosave and
 *   asks the user (reload theirs / keep mine) instead of overwriting.
 */
export function useDeckPersistence(doc: PresentationDocument, target: SaveTarget) {
  const [state, setState] = useState<SaveState>("saved");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const docRef = useRef(doc);
  const savedDocRef = useRef(doc); // last state the server/browser confirmed
  const revisionRef = useRef(target.kind === "cloud" ? target.revision : 0);
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const blockedRef = useRef(false); // conflict or signed out: stop autosaving
  const timerRef = useRef<number | undefined>(undefined);
  const kind = target.kind;
  const cloudId = target.kind === "cloud" ? target.id : null;

  useEffect(() => { docRef.current = doc; }, [doc]);

  const isDirty = () => docRef.current !== savedDocRef.current;

  const saveNow = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timerRef.current);
    if (kind === "local") {
      const ok = saveLocalDeck(docRef.current);
      if (ok) savedDocRef.current = docRef.current;
      setState(ok ? "saved" : "error");
      setErrorMessage(ok ? null : "This browser's storage is full or turned off.");
      return ok;
    }
    // Loop: wait for any request in flight, then send the latest state until nothing is left.
    for (;;) {
      if (inFlightRef.current) { await inFlightRef.current; continue; }
      if (blockedRef.current) return false;
      if (!isDirty()) { setState("saved"); return true; }

      const sending = docRef.current;
      setState("saving");
      const request = (async () => {
        try {
          const result = await cloud.save(cloudId!, sending, revisionRef.current);
          revisionRef.current = result.revision;
          savedDocRef.current = sending;
          setErrorMessage(null);
          return true;
        } catch (error) {
          const e = error instanceof CloudError ? error : new CloudError("UNKNOWN", "Couldn't save.");
          if (e.code === "CONFLICT") { blockedRef.current = true; setState("conflict"); }
          else if (e.code === "UNAUTHENTICATED") { blockedRef.current = true; setState("signed-out"); }
          else setState(e.code === "NETWORK" ? "offline" : "error");
          setErrorMessage(e.message);
          return false;
        }
      })();
      inFlightRef.current = request;
      const ok = await request;
      inFlightRef.current = null;
      if (!ok) return false;
    }
  }, [kind, cloudId]);

  // Debounced autosave after each change. Comparing with the last saved state
  // (not "skip the first run") stays correct when React runs effects twice in dev.
  useEffect(() => {
    if (blockedRef.current) return;
    if (doc === savedDocRef.current) { setState("saved"); return; } // e.g. undo back to the saved state
    setState("saving");
    timerRef.current = window.setTimeout(() => void saveNow(), kind === "local" ? LOCAL_DELAY_MS : CLOUD_DELAY_MS);
    return () => window.clearTimeout(timerRef.current);
  }, [doc, kind, saveNow]);

  // Retry automatically when the connection comes back.
  useEffect(() => {
    const onOnline = () => { if (isDirty() && !blockedRef.current) void saveNow(); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [saveNow]);

  // Warn before leaving with unsaved changes (local mode saves synchronously instead).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty() && !inFlightRef.current) return;
      if (kind === "local") { saveLocalDeck(docRef.current); return; }
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [kind]);

  /** Conflict: keep my version — save over the newer one. */
  const overwrite = useCallback(async () => {
    if (!cloudId) return;
    try {
      const latest = await cloud.get(cloudId);
      revisionRef.current = latest.revision;
      blockedRef.current = false;
      savedDocRef.current = latest.document;
      await saveNow();
    } catch (error) {
      setErrorMessage(error instanceof CloudError ? error.message : "Couldn't save.");
    }
  }, [cloudId, saveNow]);

  /** After restoring a version (or reloading), continue from the server's state. */
  const resetTo = useCallback((saved: PresentationDocument, revision: number) => {
    revisionRef.current = revision;
    savedDocRef.current = saved;
    docRef.current = saved;
    blockedRef.current = false;
    setState("saved");
  }, []);

  /** After signing in again: resume autosave and send pending changes. */
  const resume = useCallback(() => { blockedRef.current = false; void saveNow(); }, [saveNow]);

  /** Retry after a network/server error (conflicts use `overwrite` or a reload instead). */
  const retry = useCallback(() => void saveNow(), [saveNow]);

  return { state, errorMessage, saveNow, retry, resume, overwrite, resetTo, revision: () => revisionRef.current };
}
