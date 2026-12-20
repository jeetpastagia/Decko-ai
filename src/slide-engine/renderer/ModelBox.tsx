"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Box } from "lucide-react";
import type { ColorToken, ModelElement } from "../schema";
import { modelName, modelPalette } from "@/features/models/catalog";

/**
 * How 3D models draw in this part of the page (Sprint 10, ADR-026):
 * - "poster" (default): a still picture. Thumbnails, print/PDF, speaker view.
 * - "live": a turning WebGL view. Only the editor canvas and the slide being
 *   presented, so a page never holds more than a few WebGL contexts.
 * - "off": a light placeholder, for offscreen measuring.
 * `interactive`: drag to turn (presenting).
 */
type ModelMode = { mode: "poster" | "live" | "off"; interactive?: boolean };
const ModelModeContext = createContext<ModelMode>({ mode: "poster" });

export function ModelMode({ mode, interactive, children }: ModelMode & { children: ReactNode }) {
  return <ModelModeContext.Provider value={{ mode, interactive }}>{children}</ModelModeContext.Provider>;
}

/** Poster size in pixels for a box (percent of a 16:9 slide); long side ≈ `long` px. */
export function posterSize(el: Pick<ModelElement, "width" | "height">, long = 900): { width: number; height: number } {
  const aspect = (el.width * 16) / Math.max(0.01, el.height * 9);
  return aspect >= 1 ? { width: long, height: Math.round(long / aspect) } : { width: Math.round(long * aspect), height: long };
}

function Placeholder({ label, problem }: { label: string; problem?: string }) {
  return (
    <div data-model-placeholder style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", alignContent: "center", gap: "0.6cqw", color: "var(--deck-muted)", fontFamily: "var(--deck-font-body)", fontSize: "1.3cqw", textAlign: "center", padding: "1cqw", border: problem ? "0.15cqw dashed var(--deck-muted)" : undefined, borderRadius: "1cqw" }}>
      <Box style={{ width: "3.4cqw", height: "3.4cqw", opacity: problem ? 0.8 : 0.45 }} aria-hidden />
      {problem && <span>{label}<br /><span style={{ fontSize: "1.05cqw", opacity: 0.85 }}>{problem}</span></span>}
    </div>
  );
}

function Poster({ element, colors }: { element: ModelElement; colors: Record<ColorToken, string> }) {
  const [state, setState] = useState<{ key: string; src?: string; problem?: string }>({ key: "" });
  const palette = modelPalette(colors, element.colorToken);
  const size = posterSize(element);
  const key = JSON.stringify([element.source, palette, size]);
  useEffect(() => {
    let live = true;
    import("@/features/models/stage")
      .then((stage) => stage.posterUrl(element.source, palette, size.width, size.height))
      .then((src) => { if (live) setState({ key, src }); })
      .catch((e: unknown) => { if (live) setState({ key, problem: e instanceof Error && e.name === "ModelUploadError" ? e.message : "3D preview isn't available here." }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` covers source, colours and size
  }, [key]);
  const current = state.key === key ? state : { key };
  if (current.problem) return <Placeholder label={modelName(element.source)} problem={current.problem} />;
  if (!current.src) return <div data-model-pending style={{ width: "100%", height: "100%" }}><Placeholder label={modelName(element.source)} /></div>;
  // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
  return <img src={current.src} alt={element.altText} draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />;
}

function Live({ element, colors, interactive }: { element: ModelElement; colors: Record<ColorToken, string>; interactive: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<{ update(o: { autoSpin: boolean; interactive: boolean }): void; dispose(): void } | null>(null);
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null);
  const [ready, setReady] = useState("");
  const palette = modelPalette(colors, element.colorToken);
  const key = JSON.stringify([element.source, element.source.kind === "library" ? palette : null]);
  const autoSpin = element.autoSpin !== false;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    import("@/features/models/stage")
      .then((stage) => stage.mountLive(el, { source: element.source, palette, autoSpin, interactive }))
      .then((h) => {
        if (cancelled) return h.dispose();
        handle.current = h;
        setReady(key);
      })
      .catch((e: unknown) => { if (!cancelled) setProblem({ key, text: e instanceof Error && e.name === "ModelUploadError" ? e.message : "3D isn't available on this device." }); });
    return () => {
      cancelled = true;
      handle.current?.dispose();
      handle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild only when the model or its colours change
  }, [key]);

  useEffect(() => { handle.current?.update({ autoSpin, interactive }); }, [autoSpin, interactive, ready]);

  if (problem?.key === key) return <Placeholder label={modelName(element.source)} problem={problem.text} />;
  return (
    <div ref={host} role="img" aria-label={element.altText || modelName(element.source)} title={interactive ? "Drag to turn" : undefined}
      style={{ position: "relative", width: "100%", height: "100%", cursor: interactive ? "grab" : undefined }}>
      {ready !== key && <div style={{ position: "absolute", inset: 0 }}><Placeholder label={modelName(element.source)} /></div>}
    </div>
  );
}

/** A 3D model on a slide. */
export function ModelBox({ element, colors }: { element: ModelElement; colors: Record<ColorToken, string> }) {
  const { mode, interactive } = useContext(ModelModeContext);
  if (mode === "off") return <Placeholder label={modelName(element.source)} />;
  if (mode === "live") return <Live element={element} colors={colors} interactive={Boolean(interactive)} />;
  return <Poster element={element} colors={colors} />;
}
