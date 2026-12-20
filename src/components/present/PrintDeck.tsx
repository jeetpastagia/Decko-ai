"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { getTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";

/**
 * PDF export (ADR-004): every slide as one 16:9 page, printed by the browser
 * ("Save as PDF"). Uses the same renderer as the editor, so the PDF matches
 * the screen exactly, with real (selectable) text and embedded fonts.
 */
export function PrintDeck({ deck, autoPrint, backHref = "/editor" }: { deck: PresentationDocument; autoPrint: boolean; backHref?: string }) {
  const theme = getTheme(deck.themeId);

  useEffect(() => {
    if (!autoPrint) return;
    let cancelled = false;
    // Wait for web fonts and slide photos, then one frame for layout, so the PDF never
    // uses fallback fonts or blank photo frames. A slow photo gives up after 10 s.
    const fonts = document.fonts?.ready ?? Promise.resolve();
    const photos = Promise.race([
      Promise.all(
        Array.from(document.images).map((img) => {
          img.loading = "eager"; // off-screen pages would otherwise never load
          return img.complete ? Promise.resolve() : new Promise<void>((done) => { img.addEventListener("load", () => done(), { once: true }); img.addEventListener("error", () => done(), { once: true }); });
        })
      ),
      new Promise<void>((done) => setTimeout(done, 10_000))
    ]);
    // 3D models are drawn as still pictures after mount: wait until none is still pending.
    const models = new Promise<void>((done) => {
      const started = Date.now();
      const check = () => (!document.querySelector("[data-model-pending]") || Date.now() - started > 10_000 ? done() : setTimeout(check, 100));
      check();
    });
    Promise.all([fonts, photos, models]).then(() => requestAnimationFrame(() => { if (!cancelled) window.print(); })).catch(() => undefined);
    return () => { cancelled = true; };
  }, [autoPrint]);

  return (
    <>
      <style>{`
        @page { size: 13.333in 7.5in; margin: 0; }
        @media print {
          html, body { margin: 0 !important; background: none !important; }
          .print-toolbar { display: none !important; }
          .print-pages { padding: 0 !important; gap: 0 !important; max-width: none !important; }
          .print-page { width: 13.333in; height: 7.5in; break-after: page; box-shadow: none !important; border-radius: 0 !important; }
          .print-page:last-child { break-after: auto; }
        }
        .print-page { print-color-adjust: exact; -webkit-print-color-adjust: exact; overflow: hidden; }
      `}</style>
      <div className="print-toolbar sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-[#e9e6f2] bg-white px-5 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[15px] font-bold text-[#25233a]">{deck.title}</h1>
          <p className="m-0 text-[12px] text-[#6e6c80]">In the print window choose <strong>Save as PDF</strong> as the destination. {deck.slides.length} slides, one per page.</p>
        </div>
        <button type="button" onClick={() => window.print()} className="flex items-center gap-1.5 rounded-lg border-0 bg-[#6246dc] px-4 py-2 text-[13px] font-semibold text-white">
          <Printer size={15} /> Save as PDF
        </button>
        <a href={backHref} className="text-[13px] text-[#6246dc]">Back to editor</a>
      </div>
      <div className="print-pages mx-auto flex max-w-[1000px] flex-col gap-6 bg-[#f4f3f9] p-6">
        {deck.slides.map((slide, i) => (
          <div key={slide.id} className="print-page rounded-md shadow-[0_4px_18px_#1b173c1f]">
            <SlideRenderer slide={slide} theme={theme} label={`Slide ${i + 1} of ${deck.slides.length}`} />
          </div>
        ))}
      </div>
    </>
  );
}
