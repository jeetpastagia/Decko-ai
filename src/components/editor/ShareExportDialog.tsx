"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, Download, ExternalLink, FileImage, FileText, Link2, Loader2, Presentation, Share2, X } from "lucide-react";
import type { PresentationDocument } from "@/slide-engine/schema";
import { parseSlideRange } from "@/features/export/pdf";
import { getTheme } from "@/slide-engine/themes";
import { createShare, getShare, shareUrl, stopShare } from "@/features/presentations/sharing";

/**
 * Share & export (v3 Sprint 13, UI design PDF page 9). One dialog with two tabs:
 * Export (PowerPoint, PDF, PNG, JPG; all or current slide; speaker notes) and
 * Share (a read-only link that plays the motion and 3D).
 */
export type DialogTab = "export" | "share";
type Format = "pptx" | "pdf" | "png" | "jpg";

type Props = {
  open: boolean;
  tab: DialogTab;
  onTab: (tab: DialogTab) => void;
  onClose: () => void;
  doc: PresentationDocument;
  slideIndex: number;
  /** Health-check problems (e.g. text that doesn't fit). */
  problemCount: number;
  onReview: () => void;
  /** Saves pending changes first. */
  prepare: () => Promise<boolean>;
  printQuery: string;
  /** Only decks saved to an account can be shared. */
  cloudId: string | null;
  saveToAccount?: (deck: PresentationDocument) => Promise<void>;
  /** Signed out on a site with accounts: offer sign-in. */
  canSignIn?: boolean;
};

const formats: { id: Format; label: string; note: string; Icon: typeof Presentation }[] = [
  { id: "pptx", label: "PowerPoint (.pptx)", note: "Editable: text, charts and tables stay editable", Icon: Presentation },
  { id: "pdf", label: "PDF", note: "To print or send. Downloads one page per slide", Icon: FileText },
  { id: "png", label: "Images (.png)", note: "Sharp picture per slide, 1920 × 1080", Icon: FileImage },
  { id: "jpg", label: "Images (.jpg)", note: "Smaller picture per slide, 1920 × 1080", Icon: FileImage }
];

const tabBtn = (on: boolean) => `flex items-center gap-1.5 rounded-lg border-0 px-3 py-1.5 text-[12px] font-semibold ${on ? "bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]" : "bg-transparent text-[var(--ed-muted)] hover:text-[var(--ed-ink)]"}`;
const primary = "flex w-full items-center justify-center gap-2 rounded-lg border-0 bg-[var(--ed-accent)] px-4 py-2.5 text-[13px] font-semibold text-[var(--ed-on-accent)] hover:bg-[var(--ed-accent-hover)] disabled:opacity-60";

export function ShareExportDialog(props: Props) {
  const { open, tab, onTab, onClose } = props;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close?.();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="share-export-title"
      className="m-auto w-[min(460px,94vw)] rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-0 text-[var(--ed-ink)] shadow-2xl backdrop:bg-[#1b173c]/50">
      {open && (
        <div className="p-4">
          <div className="flex items-center gap-1">
            <h2 id="share-export-title" className="sr-only">{tab === "export" ? "Export presentation" : "Share presentation"}</h2>
            <div role="tablist" aria-label="Share or export" className="flex gap-1">
              <button type="button" role="tab" aria-selected={tab === "export"} className={tabBtn(tab === "export")} onClick={() => onTab("export")}><Download size={14} /> Export</button>
              <button type="button" role="tab" aria-selected={tab === "share"} className={tabBtn(tab === "share")} onClick={() => onTab("share")}><Share2 size={14} /> Share</button>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="ml-auto grid h-8 w-8 place-items-center rounded-lg border-0 bg-transparent text-[var(--ed-muted)] hover:bg-[var(--ed-hover)]"><X size={16} /></button>
          </div>
          <div role="tabpanel" className="mt-3">{tab === "export" ? <ExportTab {...props} /> : <ShareTab {...props} />}</div>
        </div>
      )}
    </dialog>
  );
}

/** Fonts PowerPoint has on almost every computer; others must be installed for the exact look. */
const SYSTEM_FONTS = new Set(["Arial", "Calibri", "Georgia", "Consolas", "Segoe UI", "Segoe Print", "Times New Roman", "Verdana"]);

/** The deck's fonts that PowerPoint will replace unless they are installed (v4 Sprint 19C). */
export function fontsToInstall(doc: PresentationDocument): string[] {
  const used = new Set<string>();
  const theme = getTheme(doc.themeId);
  used.add(theme.fonts.heading.pptx);
  used.add(theme.fonts.body.pptx);
  return [...used].filter((f) => !SYSTEM_FONTS.has(f));
}

function ExportTab({ doc, slideIndex, problemCount, onReview, prepare, printQuery, onClose }: Props) {
  const [format, setFormat] = useState<Format>("pptx");
  const [range, setRange] = useState<"all" | "current" | "custom">("all");
  const [custom, setCustom] = useState("");
  const [notes, setNotes] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const total = doc.slides.length;
  const customIndexes = range === "custom" ? parseSlideRange(custom, total) : null;
  const indexes = range === "current" ? [slideIndex] : range === "custom" ? customIndexes ?? [] : doc.slides.map((_, i) => i);
  const rangeBad = range === "custom" && customIndexes === null;

  /** The print view: real text you can select and search, through the browser's own PDF printer. */
  async function openPrint() {
    setError(null);
    // Open the tab inside the click (so it isn't blocked), then point it at the print view once saved.
    const tabWin = window.open("", "_blank");
    const saved = await prepare();
    const url = `/print?auto=1${printQuery}`;
    if (tabWin) { tabWin.opener = null; tabWin.location.href = url; } else window.open(url, "_blank", "noopener");
    if (!saved) setError("Your latest changes aren't saved yet, so the PDF may be missing them.");
    else onClose();
  }

  async function run() {
    setError(null);
    if (rangeBad || indexes.length === 0) { setError(`Type slide numbers from 1 to ${total}, like 1-3, 5.`); return; }
    const progress = (done: number, all: number) => all > 1 && setBusy(`Drawing slide ${done} of ${all}…`);
    setBusy(format === "pptx" ? "Creating PowerPoint…" : "Drawing slides…");
    try {
      if (format === "pptx") {
        const { downloadPptx } = await import("@/features/export/pptx");
        await downloadPptx(doc, { indexes, notes });
      } else if (format === "pdf") {
        const { downloadPdf } = await import("@/features/export/images");
        await downloadPdf(doc, indexes, progress);
      } else {
        const { downloadSlideImages } = await import("@/features/export/images");
        await downloadSlideImages(doc, format, indexes, progress);
      }
      onClose();
    } catch {
      setError(format === "pptx" ? "Couldn't create the PowerPoint file. Please try again." : format === "pdf" ? "Couldn't create the PDF. Please try again, or use the print view." : "Couldn't create the pictures. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <h3 className="m-0 text-[15px] font-extrabold">Export presentation</h3>
        <p className="m-0 text-[12px] text-[var(--ed-muted)]">Choose a format to download.</p>
      </div>
      <div role="radiogroup" aria-label="Format" className="space-y-1.5">
        {formats.map(({ id, label, note, Icon }) => (
          <label key={id} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 ${format === id ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)] hover:border-[var(--ed-accent-line)]"}`}>
            <Icon size={20} className={format === id ? "text-[var(--ed-accent)]" : "text-[var(--ed-muted)]"} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold">{label}</span>
              <span className="block text-[11px] text-[var(--ed-muted)]">{note}</span>
            </span>
            <input type="radio" name="export-format" value={id} checked={format === id} onChange={() => setFormat(id)} className="h-4 w-4 accent-[var(--ed-accent)]" />
          </label>
        ))}
      </div>
      <div role="radiogroup" aria-labelledby="export-range-label" className="border-t border-[var(--ed-line-soft)] pt-3">
        <span id="export-range-label" className="mb-1.5 block text-[12px] font-bold">Slides</span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
          <label className="flex items-center gap-1.5"><input type="radio" name="export-range" checked={range === "all"} onChange={() => setRange("all")} className="accent-[var(--ed-accent)]" /> All slides ({total})</label>
          <label className="flex items-center gap-1.5"><input type="radio" name="export-range" checked={range === "current"} onChange={() => setRange("current")} className="accent-[var(--ed-accent)]" /> Current slide ({slideIndex + 1})</label>
          <label className="flex items-center gap-1.5"><input type="radio" name="export-range" checked={range === "custom"} onChange={() => setRange("custom")} className="accent-[var(--ed-accent)]" /> Slides</label>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Slide numbers to export"
            aria-invalid={rangeBad && custom.trim() !== "" ? true : undefined}
            placeholder={`e.g. 1-3, ${Math.min(5, total)}`}
            value={custom}
            onFocus={() => setRange("custom")}
            onChange={(e) => { setCustom(e.target.value); setRange("custom"); }}
            className={`w-28 rounded-md border bg-[var(--ed-surface)] px-2 py-1 text-[12px] ${rangeBad && custom.trim() !== "" ? "border-[var(--ed-bad)]" : "border-[var(--ed-line)]"}`}
          />
        </div>
      </div>
      {format === "pdf" && (
        <p className="m-0 text-[11px] text-[var(--ed-muted)]">
          Each page is a picture of the slide, so it looks exactly like the editor. Need text you can select or search?{" "}
          <button type="button" onClick={() => void openPrint()} className="border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)] underline">Open the print view</button> and save as PDF there.
        </p>
      )}
      {format === "pptx" && fontsToInstall(doc).length > 0 && (
        <p className="m-0 text-[11px] text-[var(--ed-muted)]">
          This deck uses {fontsToInstall(doc).join(" and ")}. If PowerPoint doesn&apos;t have {fontsToInstall(doc).length > 1 ? "them" : "it"}, it swaps in another font and text can wrap differently.{" "}
          {fontsToInstall(doc).map((f, i) => (
            <span key={f}>{i > 0 && " · "}<a href={`https://fonts.google.com/specimen/${encodeURIComponent(f).replace(/%20/g, "+")}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--ed-accent)] underline">Get {f} free</a></span>
          ))}
        </p>
      )}
      {format === "pptx" && (
        <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} className="accent-[var(--ed-accent)]" /> Include speaker notes</label>
      )}
      {problemCount > 0 && (
        <div role="alert" className="flex gap-2 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[12px] text-[var(--ed-bad-ink)]">
          <AlertTriangle size={15} className="mt-px shrink-0 text-[var(--ed-bad)]" />
          <span>{problemCount === 1 ? "1 problem was" : `${problemCount} problems were`} found, such as text that doesn&apos;t fit its box. It will look the same in the file.{" "}
            <button type="button" onClick={() => { onClose(); onReview(); }} className="border-0 bg-transparent p-0 font-semibold text-[var(--ed-accent)] underline">Review issues</button></span>
        </div>
      )}
      {error && <p role="alert" className="m-0 text-[12px] text-[var(--ed-bad)]">{error}</p>}
      <button type="button" className={primary} disabled={busy !== null} onClick={() => void run()}>
        {busy ? <><Loader2 size={15} className="animate-spin" /> {busy}</> : <><Download size={15} /> {problemCount > 0 ? "Export anyway" : "Export presentation"}</>}
      </button>
    </div>
  );
}

function ShareTab({ doc, cloudId, saveToAccount, canSignIn = false }: Props) {
  const [state, setState] = useState<{ status: "loading" | "off" | "on" | "error"; token?: string; message?: string }>({ status: cloudId ? "loading" : "off" });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!cloudId) return;
    let live = true;
    getShare(cloudId)
      .then((token) => live && setState(token ? { status: "on", token } : { status: "off" }))
      .catch((e: unknown) => live && setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't check sharing." }));
    return () => { live = false; };
  }, [cloudId]);

  if (!cloudId) {
    return (
      <div className="space-y-3">
        <h3 className="m-0 text-[15px] font-extrabold">Share a link</h3>
        <p className="m-0 text-[12px] text-[var(--ed-muted)]">To share, this presentation needs to be saved to your account (right now it&apos;s only in this browser).</p>
        {!saveToAccount && !canSignIn
          ? <p role="note" className="m-0 rounded-lg bg-[var(--ed-subtle)] px-3 py-2 text-[12px] text-[var(--ed-muted)]">Sharing isn&apos;t available on this site, because accounts aren&apos;t turned on. You can still export the file.</p>
          : saveToAccount
          ? <button type="button" className={primary} disabled={busy} onClick={() => { setBusy(true); saveToAccount(doc).catch(() => setBusy(false)); }}>{busy ? <Loader2 size={15} className="animate-spin" /> : null} Save to my account</button>
          : <a href="/login?next=%2Feditor" className={`${primary} no-underline`}>Sign in to share</a>}
      </div>
    );
  }

  const url = state.token ? shareUrl(state.token) : "";
  async function turnOn() {
    setBusy(true);
    try { setState({ status: "on", token: await createShare(cloudId!) }); }
    catch (e) { setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't create the link." }); }
    finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true);
    try { await stopShare(cloudId!); setState({ status: "off" }); }
    catch (e) { setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't stop sharing." }); }
    finally { setBusy(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field is selectable as a fallback */ }
  }

  return (
    <div className="space-y-3">
      <div>
        <h3 className="m-0 text-[15px] font-extrabold">Share a link</h3>
        <p className="m-0 text-[12px] text-[var(--ed-muted)]">Anyone with the link can view and present it, with its motion, 3D world and 3D models. They can&apos;t edit it, and your speaker notes stay private. Your changes show up for them automatically.</p>
      </div>
      {state.status === "loading" && <p role="status" className="m-0 flex items-center gap-1.5 text-[12px] text-[var(--ed-muted)]"><Loader2 size={13} className="animate-spin" /> Checking…</p>}
      {state.status === "error" && <p role="alert" className="m-0 text-[12px] text-[var(--ed-bad)]">{state.message}</p>}
      {(state.status === "off" || state.status === "error") && (
        <button type="button" className={primary} disabled={busy} onClick={() => void turnOn()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} Create link</button>
      )}
      {state.status === "on" && (
        <>
          <div className="flex gap-1.5">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Share link</span>
              <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-subtle)] px-2.5 py-2 font-mono text-[11px]" />
            </label>
            <button type="button" onClick={() => void copy()} className="flex shrink-0 items-center gap-1 rounded-lg border-0 bg-[var(--ed-accent)] px-3 text-[12px] font-semibold text-[var(--ed-on-accent)]">
              {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
            </button>
          </div>
          <div className="flex items-center justify-between text-[12px]">
            <a href={url} target="_blank" rel="noopener" className="flex items-center gap-1 font-semibold text-[var(--ed-accent)] no-underline">Open as a viewer <ExternalLink size={12} /></a>
            <button type="button" disabled={busy} onClick={() => void turnOff()} className="rounded-md border border-[var(--ed-bad-line)] bg-transparent px-2.5 py-1 text-[11px] font-semibold text-[var(--ed-bad)]">Stop sharing</button>
          </div>
          <p className="m-0 text-[10px] text-[var(--ed-faint)]">Stopping turns this link off for everyone. Sharing again makes a new link.</p>
        </>
      )}
    </div>
  );
}
