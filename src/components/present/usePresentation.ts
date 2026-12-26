"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHANNEL, isSyncMessage, presentReducer, type PresentAction, type PresentState } from "@/features/present/state";

/**
 * Presentation state for one window, mirrored to the other presentation
 * window (audience ↔ speaker) of the same deck in this browser via BroadcastChannel.
 * The audience window leads: it announces its own start (so `?slide=N` wins, D04).
 * A speaker window says "hello" and adopts the audience window's reply.
 */
export function usePresentation(steps: number[], initialIndex: number, { syncKey = "local", follow = false }: { syncKey?: string; follow?: boolean } = {}) {
  const total = steps.length;
  const [state, setState] = useState<PresentState>({ index: initialIndex, step: 0, black: false });
  const stateRef = useRef(state);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    // One channel per deck, so a window left open for another deck never takes over.
    const channel = new BroadcastChannel(`${CHANNEL}:${syncKey}`);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent) => {
      if (!isSyncMessage(event.data)) return;
      if (event.data.type === "hello") channel.postMessage({ type: "state", state: stateRef.current });
      else {
        const index = Math.max(0, Math.min(total, event.data.state.index));
        const next = { index, step: Math.min(event.data.state.step ?? 0, steps[index] ?? 0), black: event.data.state.black };
        stateRef.current = next;
        setState(next);
      }
    };
    if (follow) channel.postMessage({ type: "hello" });
    else channel.postMessage({ type: "state", state: stateRef.current });
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [total, steps, syncKey, follow]);

  const dispatch = useCallback((action: PresentAction) => {
    const next = presentReducer(stateRef.current, action, steps);
    const prev = stateRef.current;
    if (next.index === prev.index && next.step === prev.step && next.black === prev.black) return;
    stateRef.current = next;
    setState(next);
    channelRef.current?.postMessage({ type: "state", state: next });
  }, [steps]);

  return [state, dispatch] as const;
}
