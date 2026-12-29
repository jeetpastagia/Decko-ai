"use client";

/**
 * PNG / JPG per slide (v3 Sprint 13, owner review page 6). Each slide is drawn
 * off screen at 1920×1080 with the real renderer (3D models as still pictures,
 * like the PDF), then saved as a picture. Several slides come as one .zip.
 */
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import { deckTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { exportFileName } from "./pptx";

export type ImageFormat = "png" | "jpg";
export const IMAGE_WIDTH = 1920;
export const IMAGE_HEIGHT = 1080;

/** File name for one slide's picture, e.g. "Bees-slide-03.png". */
export function slideImageName(title: string, slideNumber: number, total: number, format: ImageFormat): string {
  const base = exportFileName(title, format).replace(/\.\w+$/, "");
  return `${base}-slide-${String(slideNumber).padStart(Math.max(2, String(total).length), "0")}.${format}`;
}

/** Waits until web fonts, photos and 3D stills inside `node` are ready (or `timeoutMs` passes). */
async function settle(node: HTMLElement, timeoutMs = 12000): Promise<void> {
  const end = Date.now() + timeoutMs;
  await document.fonts?.ready;
  while (Date.now() < end) {
    const pending = node.querySelector("[data-model-pending]");
    const images = [...node.querySelectorAll("img")];
    if (!pending && images.every((img) => img.complete)) break;
    await new Promise((r) => setTimeout(r, 120));
  }
  // One more frame so late layout (fitted text) is painted.
  await new Promise((r) => requestAnimationFrame(() => r(null)));
}

function save(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Draws the chosen slides (0-based indexes) off screen, one picture each, in order. */
async function renderSlides(doc: PresentationDocument, format: ImageFormat, indexes: number[], onProgress?: (done: number, total: number) => void): Promise<{ index: number; blob: Blob }[]> {
  const { toCanvas } = await import("html-to-image");
  const theme = deckTheme(doc);
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-12000px", top: "0", width: `${IMAGE_WIDTH}px`, height: `${IMAGE_HEIGHT}px`, overflow: "hidden", pointerEvents: "none" });
  document.body.appendChild(host);
  const root = createRoot(host);
  const files: { index: number; blob: Blob }[] = [];
  try {
    for (const [n, i] of indexes.entries()) {
      const slide = doc.slides[i];
      if (!slide) continue;
      flushSync(() => root.render(<ModelMode mode="poster"><SlideRenderer slide={slide} theme={theme} /></ModelMode>));
      const node = host.firstElementChild as HTMLElement;
      await settle(node);
      // html-to-image's toBlob ignores `type` (always PNG), so encode the canvas here:
      // a real JPEG for .jpg files and PDF pages (Sprint 21 part 2 fix).
      const canvas = await toCanvas(node, { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, pixelRatio: 1, backgroundColor: theme.colors.background });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, format === "jpg" ? "image/jpeg" : "image/png", format === "jpg" ? 0.92 : undefined));
      if (!blob) throw new Error("Couldn't draw slide " + (i + 1));
      files.push({ index: i, blob });
      onProgress?.(n + 1, indexes.length);
    }
  } finally {
    root.unmount();
    host.remove();
  }
  return files;
}

/** Renders the chosen slides (0-based indexes) to pictures and downloads them. */
export async function downloadSlideImages(doc: PresentationDocument, format: ImageFormat, indexes: number[], onProgress?: (done: number, total: number) => void): Promise<void> {
  const files = (await renderSlides(doc, format, indexes, onProgress)).map((f) => ({ name: slideImageName(doc.title, f.index + 1, doc.slides.length, format), blob: f.blob }));
  if (files.length === 1) return save(files[0].blob, files[0].name);
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.blob);
  save(await zip.generateAsync({ type: "blob" }), exportFileName(`${doc.title} ${format.toUpperCase()}`, "zip"));
}

/**
 * Direct PDF download (v4 Sprint 21 part 2, D10): the chosen slides as pages of one PDF,
 * drawn like the JPG export. Speaker notes and animations aren't in it; text is part of
 * each page's picture (the print view gives selectable text).
 */
export async function downloadPdf(doc: PresentationDocument, indexes: number[], onProgress?: (done: number, total: number) => void): Promise<void> {
  const { buildPdf } = await import("./pdf");
  const files = await renderSlides(doc, "jpg", indexes, onProgress);
  const pages = await Promise.all(files.map(async (f) => ({ jpeg: new Uint8Array(await f.blob.arrayBuffer()), width: IMAGE_WIDTH, height: IMAGE_HEIGHT })));
  const bytes = buildPdf(pages, doc.title);
  save(new Blob([bytes as BlobPart], { type: "application/pdf" }), exportFileName(doc.title, "pdf"));
}
