"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHANNEL, isSyncMessage, presentReducer, type PresentAction, type PresentState } from "@/features/present/state";

/**
 * Presentation state for one window, mirrored to the other presentation
 * window (audience ↔ speaker) of the same browser via BroadcastChannel.
 * A newly opened window says "hello" and adopts the reply.
 */
export function usePresentation(steps: number[], initialIndex: number) {
  const total = steps.length;
  const [state, setState] = useState<PresentState>({ index: initialIndex, step: 0, black: false });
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
        const index = Math.max(0, Math.min(total, event.data.state.index));
        const next = { index, step: Math.min(event.data.state.step ?? 0, steps[index] ?? 0), black: event.data.state.black };
        stateRef.current = next;
        setState(next);
      }
    };
    channel.postMessage({ type: "hello" });
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [total, steps]);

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
