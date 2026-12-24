"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, FileText, Loader2, Presentation } from "lucide-react";
import type { PresentationDocument } from "@/slide-engine/schema";

type Format = "pptx" | "pdf";

type Props = {
  doc: PresentationDocument;
  /** Number of health-check problems (e.g. text that doesn't fit). */
  problemCount: number;
  onReview: () => void;
  /** Saves pending changes (the print view loads the saved deck). Defaults to a no-op. */
  prepare?: () => Promise<boolean>;
  /** Extra query for the print view, e.g. "&id=…" for a cloud deck. */
  printQuery?: string;
};

/** Export button + menu: PowerPoint (built in the browser) or PDF (print view). */
export function ExportMenu({ doc, problemCount, onReview, prepare = async () => true, printQuery = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Format | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  function close() {
    setOpen(false);
    setPending(null);
    setError(null);
  }

  async function run(format: Format) {
    setError(null);
    if (format === "pdf") {
      // Open the tab right away (inside the click, so it isn't popup-blocked), then point it at the print view once saved.
      const tab = window.open("", "_blank");
      const saved = await prepare();
      const url = `/print?auto=1${printQuery}`;
      if (tab) { tab.opener = null; tab.location.href = url; } else window.open(url, "_blank", "noopener");
      if (!saved) setError("Your latest changes aren't saved yet, so the PDF may be missing them.");
      else close();
      return;
    }
    setBusy(true);
    try {
      const { downloadPptx } = await import("@/features/export/pptx");
      await downloadPptx(doc);
      close();
    } catch {
      setError("Couldn't create the PowerPoint file. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const choose = (format: Format) => (problemCount > 0 ? setPending(format) : void run(format));
  const item = "flex w-full items-start gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left hover:bg-[var(--ed-accent-soft)] disabled:opacity-50";

  return (
    <div ref={rootRef} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}
        className="flex h-8 items-center gap-1 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 text-[12px] hover:border-[var(--ed-accent-line)] hover:text-[var(--ed-accent)]">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} <span className="max-sm:sr-only">Export</span>
      </button>
      {open && (
        <div role="menu" aria-label="Export" className="absolute top-full right-0 z-30 mt-1 w-72 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1.5 shadow-xl">
          {pending ? (
            <div className="p-2" role="alertdialog" aria-label="Export with problems?">
              <p className="m-0 flex gap-2 text-[12px] text-[var(--ed-bad-ink)]">
                <AlertTriangle size={15} className="shrink-0 text-[var(--ed-bad)]" />
                {problemCount === 1 ? "1 problem was" : `${problemCount} problems were`} found, such as text that doesn&apos;t fit its box. It will look the same in the exported file.
              </p>
              <div className="mt-2.5 flex justify-end gap-2">
                <button type="button" onClick={() => { close(); onReview(); }} className="rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 py-1 text-[12px]">Review issues</button>
                <button type="button" disabled={busy} onClick={() => void run(pending)} className="rounded-md border-0 bg-[var(--ed-accent)] px-2.5 py-1 text-[12px] font-semibold text-white">
                  {busy ? "Exporting…" : "Export anyway"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button type="button" role="menuitem" className={item} disabled={busy} onClick={() => choose("pptx")}>
                <Presentation size={16} className="mt-0.5 text-[var(--ed-warn)]" />
                <span><span className="block text-[13px] font-semibold text-[var(--ed-ink)]">PowerPoint (.pptx)</span><span className="block text-[11px] text-[var(--ed-muted)]">Editable slides with speaker notes. Opens in PowerPoint, Keynote and Google Slides.</span></span>
              </button>
              <button type="button" role="menuitem" className={item} disabled={busy} onClick={() => choose("pdf")}>
                <FileText size={16} className="mt-0.5 text-[var(--ed-bad)]" />
                <span><span className="block text-[13px] font-semibold text-[var(--ed-ink)]">PDF</span><span className="block text-[11px] text-[var(--ed-muted)]">Exactly as on screen, one slide per page. Opens your browser&apos;s print window — choose &quot;Save as PDF&quot;.</span></span>
              </button>
            </>
          )}
          {error && <p role="alert" className="m-0 px-2.5 py-1.5 text-[12px] text-[var(--ed-bad)]">{error}</p>}
        </div>
      )}
    </div>
  );
}
