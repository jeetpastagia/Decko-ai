"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, CheckCircle2, FileUp, ImageIcon, Loader2, NotebookPen, ShieldCheck, Sparkles, Table2, TriangleAlert } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { importPptx, PptxImportError, type ImportedDeck } from "@/features/redesign/pptx-import";
import { contentPictures, MAX_REDESIGN_SLIDES, redesignBody, type RedesignReport, type RedesignRequest } from "@/features/redesign/schema";
import { GenerationClientError, requestRedesign } from "@/features/generation/client";
import { uploadPhoto, PhotoUploadError } from "@/features/photos/uploads";
import { useAuth } from "@/features/auth/useAuth";
import { cloud } from "@/features/presentations/cloud-client";
import { saveLocalDeck } from "@/features/presentations/local-store";
import { loadBrandKit, withBrandKit } from "@/features/brand/kit";
import { themes } from "@/slide-engine/themes";
import { motionStyles, worldKinds, type PresentationDocument, type UploadedPhoto } from "@/slide-engine/schema";

/** Pictures one redesign uploads at most (your photo library holds 200). */
export const MAX_REDESIGN_PHOTOS = 20;

const motionLabels: Record<(typeof motionStyles)[number], string> = { off: "No motion", subtle: "Subtle", smooth: "Smooth", cinematic: "Cinematic" };
const worldLabels: Record<(typeof worldKinds)[number], string> = { off: "No 3D world", path: "Mosaic", orbit: "Carousel", space: "Warp" };

const field = "w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[13px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";
const labelCls = "mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]";

type Phase = { kind: "idle" } | { kind: "reading" } | { kind: "ready"; deck: ImportedDeck; fileName: string } | { kind: "working"; deck: ImportedDeck; fileName: string; step: string } | { kind: "done"; report: RedesignReport; href: string; photoNote: string | null };

/**
 * /redesign (v3 Sprint 16 part 1, ADR-036): upload a PowerPoint and get it back as a
 * Decko deck — new layouts, theme, motion and 3D — with all of its content kept.
 * The file is read in the browser; only its text (and, when signed in, its pictures
 * as your own photos) leave the device.
 */
export function RedesignFlow() {
  const router = useRouter();
  const auth = useAuth();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [title, setTitle] = useState("");
  const [themeId, setThemeId] = useState(themes[0].id);
  const [motion, setMotion] = useState<RedesignRequest["motion"]>("smooth");
  const [world, setWorld] = useState<RedesignRequest["world"]>("off");
  const [wording, setWording] = useState<RedesignRequest["wording"]>("keep");
  const [audience, setAudience] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const canUpload = auth.status === "signed-in";

  async function open(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!/\.pptx$/i.test(file.name)) {
      setError(/\.ppt$/i.test(file.name) ? "Old .ppt files can't be read. Open it in PowerPoint and save it as .pptx first." : "Choose a PowerPoint file (.pptx).");
      return;
    }
    setPhase({ kind: "reading" });
    try {
      const deck = await importPptx(file);
      setTitle(deck.title);
      setPhase({ kind: "ready", deck, fileName: file.name });
    } catch (e) {
      setError(e instanceof PptxImportError ? e.message : "This file couldn't be read. Is it a real PowerPoint (.pptx) file?");
      setPhase({ kind: "idle" });
    }
  }

  async function redesign(deck: ImportedDeck, fileName: string) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    const slides = deck.slides.slice(0, MAX_REDESIGN_SLIDES);
    // 1. Pictures → your photos (one per slide, the biggest), when signed in.
    const photos = new Map<number, UploadedPhoto>();
    let photoNote: string | null = null;
    const wanted = slides.map((s, i) => ({ i, pic: contentPictures(s.pictures)[0] })).filter((x) => x.pic).slice(0, MAX_REDESIGN_PHOTOS);
    if (wanted.length && canUpload) {
      for (const [n, { i, pic }] of wanted.entries()) {
        if (controller.signal.aborted) return setPhase({ kind: "ready", deck, fileName });
        setPhase({ kind: "working", deck, fileName, step: `Saving your pictures… ${n + 1} of ${wanted.length}` });
        try {
          photos.set(i, await uploadPhoto(new File([pic.blob], pic.name, { type: pic.mediaType })));
        } catch (e) {
          photoNote = e instanceof PhotoUploadError ? `Some pictures weren't kept: ${e.message}` : "Some pictures couldn't be saved, so those slides use text only.";
          if (e instanceof PhotoUploadError && /migration|switched on|up to/.test(e.message)) break;
        }
      }
    } else if (wanted.length) {
      photoNote = `${wanted.length} picture${wanted.length === 1 ? " wasn't" : "s weren't"} kept: sign in to keep your pictures.`;
    }
    // 2. The AI arranges each slide's content; the server builds the deck.
    setPhase({ kind: "working", deck, fileName, step: `Redesigning ${slides.length} slide${slides.length === 1 ? "" : "s"}…` });
    try {
      const body = redesignBody(deck, { deckTitle: title, themeId, motion, world, audience, wording }, photos);
      const { deck: made, report } = await requestRedesign(body, controller.signal);
      const finished: PresentationDocument = withBrandKit(made, await loadBrandKit());
      let href = "/editor";
      if (canUpload) {
        try {
          const created = await cloud.create(finished);
          href = `/editor?id=${created.id}`;
        } catch {
          href = "";
        }
      }
      if (!href.includes("id=") && !saveLocalDeck(finished)) {
        throw new GenerationClientError("Your deck was redesigned but couldn't be saved in this browser (storage full or blocked).", "STORAGE", false);
      }
      if (!href) href = "/editor";
      setPhase({ kind: "done", report, href, photoNote });
    } catch (e) {
      if (e instanceof GenerationClientError && e.code === "CANCELLED") return setPhase({ kind: "ready", deck, fileName });
      setError(e instanceof Error ? e.message : "The redesign didn't finish. Please try again.");
      setPhase({ kind: "ready", deck, fileName });
    }
  }

  const ready = phase.kind === "ready" || phase.kind === "working" ? phase : null;
  const busy = phase.kind === "working";

  return (
    <AppShell active="redesign" crumb="Redesign a PowerPoint">
      <div className="mx-auto max-w-[860px] text-[var(--ed-ink)]">
        <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[30px] font-extrabold tracking-tight">Redesign a PowerPoint</h1>
        <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">Upload an existing deck. Decko gives it a clean new design, motion and an optional 3D world, and keeps every word, number, chart, table and speaker note.</p>

        {error && <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[13px] text-[var(--ed-bad-ink)]"><TriangleAlert size={15} className="mt-0.5 shrink-0" /> {error}</p>}

        {(phase.kind === "idle" || phase.kind === "reading") && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void open(e.dataTransfer.files[0]); }}
            className={`mt-6 grid place-items-center rounded-2xl border-2 border-dashed px-6 py-14 text-center ${drag ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)] bg-[var(--ed-surface)]"}`}>
            {phase.kind === "reading" ? (
              <p role="status" className="m-0 flex items-center gap-2 text-[14px] font-semibold"><Loader2 size={16} className="animate-spin" /> Reading your slides…</p>
            ) : (
              <>
                <FileUp size={30} className="text-[var(--ed-accent)]" aria-hidden />
                <p className="m-0 mt-3 text-[15px] font-bold">Drop your PowerPoint here</p>
                <p className="m-0 mt-1 text-[12px] text-[var(--ed-muted)]">.pptx from PowerPoint, Google Slides, Keynote or Canva · up to {MAX_REDESIGN_SLIDES} slides</p>
                <button type="button" onClick={() => inputRef.current?.click()} className="generate-button mt-4">Choose a file</button>
                <input ref={inputRef} type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" className="sr-only" aria-label="PowerPoint file"
                  onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
              </>
            )}
          </div>
        )}

        {ready && <ImportSummary deck={ready.deck} fileName={ready.fileName} canUpload={canUpload} onOther={() => { setPhase({ kind: "idle" }); setError(null); }} disabled={busy} />}

        {ready && (
          <section aria-labelledby="redesign-options" className="mt-5 rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-5">
            <h2 id="redesign-options" className="m-0 text-[15px] font-bold">Your new design</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2"><span className={labelCls}>DECK TITLE</span>
                <input className={field} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} /></label>
              <label className="block"><span className={labelCls}>THEME</span>
                <select className={field} value={themeId} onChange={(e) => setThemeId(e.target.value)} disabled={busy}>{themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
              <label className="block"><span className={labelCls}>AUDIENCE (OPTIONAL)</span>
                <input className={field} maxLength={100} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="e.g. Investors, my class" disabled={busy} /></label>
              <label className="block"><span className={labelCls}>MOTION</span>
                <select className={field} value={motion} onChange={(e) => setMotion(e.target.value as RedesignRequest["motion"])} disabled={busy}>{motionStyles.map((m) => <option key={m} value={m}>{motionLabels[m]}</option>)}</select></label>
              <label className="block"><span className={labelCls}>3D WORLD</span>
                <select className={field} value={world} onChange={(e) => setWorld(e.target.value as RedesignRequest["world"])} disabled={busy}>{worldKinds.map((w) => <option key={w} value={w}>{worldLabels[w]}</option>)}</select></label>
            </div>
            <fieldset className="m-0 mt-4 border-0 p-0" disabled={busy}>
              <legend className={labelCls}>WORDING</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {([["keep", "Keep my words", "Only the design and structure change."], ["tighten", "Tighten the wording", "Shorter, clearer sentences with the same facts."]] as const).map(([value, name, hint]) => (
                  <label key={value} className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 ${wording === value ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)]"}`}>
                    <input type="radio" name="wording" value={value} checked={wording === value} onChange={() => setWording(value)} className="mt-1" />
                    <span><b className="block text-[13px]">{name}</b><span className="text-[12px] text-[var(--ed-muted)]">{hint}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy || !title.trim()} onClick={() => void redesign(ready.deck, ready.fileName)} className="generate-button">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? "Working…" : "Redesign my deck"}
              </button>
              {busy && <button type="button" onClick={() => abortRef.current?.abort()} className="rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[12px] font-semibold">Cancel</button>}
              {phase.kind === "working" && <p role="status" className="m-0 text-[12px] text-[var(--ed-muted)]">{phase.step}</p>}
            </div>
            <p className="m-0 mt-4 flex items-start gap-1.5 text-[11px] text-[var(--ed-faint)]"><ShieldCheck size={13} className="mt-px shrink-0" /> Your file is read on this device. The slides&apos; text and notes are sent to Google Gemini to plan the new layouts{canUpload ? "; pictures are saved to your photos" : ""}. Your original file isn&apos;t changed. Counts as one AI deck.</p>
          </section>
        )}

        {phase.kind === "done" && (
          <section aria-labelledby="redesign-done" className="mt-6 rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-6">
            <h2 id="redesign-done" className="m-0 flex items-center gap-2 text-[18px] font-extrabold"><CheckCircle2 size={20} className="text-[var(--ed-good)]" /> Your deck is redesigned</h2>
            <ul className="m-0 mt-3 list-none space-y-1.5 p-0 text-[13px] text-[var(--ed-ink2)]" aria-label="What was kept">
              <li>{phase.report.slides} slide{phase.report.slides === 1 ? "" : "s"}, in the same order</li>
              {phase.report.charts > 0 && <li>{phase.report.charts} chart{phase.report.charts === 1 ? "" : "s"} with your exact numbers (editable)</li>}
              {phase.report.tables > 0 && <li>{phase.report.tables} table{phase.report.tables === 1 ? "" : "s"}</li>}
              {phase.report.photos > 0 && <li>{phase.report.photos} of your pictures</li>}
              <li>{phase.report.movedToNotes > 0 ? `${phase.report.movedToNotes} line${phase.report.movedToNotes === 1 ? "" : "s"} that didn't fit moved into the speaker notes (nothing deleted)` : "All your text is on the slides; your speaker notes are kept"}</li>
            </ul>
            {phase.photoNote && <p className="m-0 mt-3 text-[12px] text-[var(--ed-warn)]">{phase.photoNote}</p>}
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={() => router.push(phase.href)} className="generate-button">Open in the editor</button>
              <button type="button" onClick={() => setPhase({ kind: "idle" })} className="rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[12px] font-semibold">Redesign another</button>
            </div>
            <p className="m-0 mt-3 text-[12px] text-[var(--ed-muted)]">Tip: open the Check tab and run the AI Critic on it.</p>
          </section>
        )}
      </div>
    </AppShell>
  );
}

function ImportSummary({ deck, fileName, canUpload, onOther, disabled }: { deck: ImportedDeck; fileName: string; canUpload: boolean; onOther: () => void; disabled: boolean }) {
  const charts = deck.slides.filter((s) => s.chart).length;
  const tables = deck.slides.filter((s) => s.table).length;
  const pictures = deck.slides.filter((s) => contentPictures(s.pictures).length).length;
  const notes = deck.slides.filter((s) => s.notes).length;
  const over = deck.slides.length - MAX_REDESIGN_SLIDES;
  return (
    <section aria-labelledby="redesign-found" className="mt-6 rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="redesign-found" className="m-0 text-[15px] font-bold">Found in {fileName}</h2>
          <p className="m-0 mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--ed-muted)]">
            <span>{deck.slides.length} slides</span>
            {charts > 0 && <span className="flex items-center gap-1"><BarChart3 size={12} /> {charts} chart{charts === 1 ? "" : "s"}</span>}
            {tables > 0 && <span className="flex items-center gap-1"><Table2 size={12} /> {tables} table{tables === 1 ? "" : "s"}</span>}
            {pictures > 0 && <span className="flex items-center gap-1"><ImageIcon size={12} /> pictures on {pictures} slide{pictures === 1 ? "" : "s"}</span>}
            {notes > 0 && <span className="flex items-center gap-1"><NotebookPen size={12} /> notes on {notes}</span>}
          </p>
        </div>
        <button type="button" onClick={onOther} disabled={disabled} className="rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-1.5 text-[12px] font-semibold disabled:opacity-50">Choose another file</button>
      </div>
      {over > 0 && <p className="m-0 mt-2 text-[12px] text-[var(--ed-warn)]">Only the first {MAX_REDESIGN_SLIDES} slides are redesigned ({over} more in the file).</p>}
      {deck.hiddenSkipped > 0 && <p className="m-0 mt-2 text-[12px] text-[var(--ed-muted)]">{deck.hiddenSkipped} hidden slide{deck.hiddenSkipped === 1 ? " was" : "s were"} left out.</p>}
      {pictures > 0 && !canUpload && <p className="m-0 mt-2 text-[12px] text-[var(--ed-warn)]">Sign in to keep your pictures. Without it, those slides keep their text only.</p>}
      <ol className="m-0 mt-3 max-h-56 list-none space-y-1 overflow-y-auto p-0" aria-label="Slides found">
        {deck.slides.slice(0, MAX_REDESIGN_SLIDES).map((s, i) => (
          <li key={i} className="flex items-center gap-2 rounded-md bg-[var(--ed-subtle)] px-2.5 py-1.5 text-[12px]">
            <span className="w-5 shrink-0 text-right font-bold text-[var(--ed-faint)]">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate">{s.title || <i className="text-[var(--ed-muted)]">No title</i>}</span>
            {s.chart && <BarChart3 size={12} aria-label="chart" />}
            {s.table && <Table2 size={12} aria-label="table" />}
            {contentPictures(s.pictures).length > 0 && <ImageIcon size={12} aria-label="picture" />}
          </li>
        ))}
      </ol>
    </section>
  );
}
