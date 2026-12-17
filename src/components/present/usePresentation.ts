"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHANNEL, isSyncMessage, presentReducer, type PresentAction, type PresentState } from "@/features/present/state";

/**
 * Presentation state for one window, mirrored to the other presentation
 * window (audience ↔ speaker) of the same browser via BroadcastChannel.
 * A newly opened window says "hello" and adopts the reply.
 */
export function usePresentation(total: number, initialIndex: number) {
  const [state, setState] = useState<PresentState>({ index: initialIndex, black: false });
  const stateRef = useRef(state);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CHANNEL);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent) => {
      if (!isSyncMessage(event.data)) return;
      if (event.data.type === "hello") channel.postMessage({ type: "state", state: stateRef.current });
      else {
        const next = { index: Math.max(0, Math.min(total, event.data.state.index)), black: event.data.state.black };
        stateRef.current = next;
        setState(next);
      }
    };
    channel.postMessage({ type: "hello" });
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [total]);

  const dispatch = useCallback((action: PresentAction) => {
    const next = presentReducer(stateRef.current, action, total);
    if (next.index === stateRef.current.index && next.black === stateRef.current.black) return;
    stateRef.current = next;
    setState(next);
    channelRef.current?.postMessage({ type: "state", state: next });
  }, [total]);

  return [state, dispatch] as const;
}
