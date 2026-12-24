"use client";

import { useEffect, useState } from "react";
import type { ImageElement } from "../schema";
import { photoUrl } from "@/features/photos/uploads";

/** Your own photo (v3 Sprint 14): downloaded from the private bucket, then drawn like a stock photo. */
export function UploadedPhotoBox({ element }: { element: ImageElement }) {
  const path = element.upload!.path;
  const [state, setState] = useState<{ path: string; url?: string; failed?: boolean }>({ path });
  useEffect(() => {
    let live = true;
    photoUrl(path).then((url) => live && setState({ path, url }), () => live && setState({ path, failed: true }));
    return () => { live = false; };
  }, [path]);
  const current = state.path === path ? state : { path };
  return (
    <div data-model-pending={current.url || current.failed ? undefined : ""} style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: "var(--deck-surface)" }}>
      {current.url && (
        // eslint-disable-next-line @next/next/no-img-element -- a private blob URL, not a static asset
        <img src={current.url} alt={element.altText} decoding="async" draggable={false}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: element.fit, display: "block" }} />
      )}
      {current.failed && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "var(--deck-muted)", fontSize: "1.4cqw", fontFamily: "var(--deck-font-body)", textAlign: "center", padding: "1cqw" }}>
          Photo not available
        </div>
      )}
    </div>
  );
}
