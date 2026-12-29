"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Loader2, Trash2, Upload } from "lucide-react";
import { libraryModels, type ModelSource } from "@/slide-engine/schema";
import type { Theme } from "@/slide-engine/themes";
import { modelCatalog, modelPalette } from "@/features/models/catalog";
import { MAX_MODEL_BYTES } from "@/features/models/glb";
import { deleteMyModel, listMyModels, MAX_MODELS_PER_USER, uploadModel, type MyModel } from "@/features/models/uploads";
import { useAuth } from "@/features/auth/useAuth";

type Props = {
  theme: Theme;
  onClose: () => void;
  /** Called with the chosen model and a description of it (stored as alt text). */
  onPick: (source: ModelSource, altText: string) => void;
};

function LibraryTile({ model, theme, onPick }: { model: (typeof libraryModels)[number]; theme: Theme; onPick: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    import("@/features/models/stage")
      .then((stage) => stage.posterUrl({ kind: "library", model }, modelPalette(theme.colors), 320, 240))
      .then((url) => { if (live) setSrc(url); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [model, theme]);
  return (
    <button type="button" onClick={onPick} aria-label={`Add ${modelCatalog[model].name}`}
      className="group flex w-full flex-col items-center gap-1 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-1.5 text-[11px] font-semibold text-[var(--ed-ink2)] hover:border-[var(--ed-focus)] focus:outline focus:outline-2 focus:outline-[var(--ed-accent)]">
      <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-md" style={{ background: theme.colors.background }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated preview */}
        {src ? <img src={src} alt="" className="h-full w-full object-contain transition-transform group-hover:scale-105" />
          : failed ? <Box size={22} style={{ color: theme.colors.muted }} aria-hidden /> : <Loader2 size={16} className="animate-spin" style={{ color: theme.colors.muted }} aria-hidden />}
      </span>
      {modelCatalog[model].name}
    </button>
  );
}

function Uploads({ onPick, onClose }: { onPick: Props["onPick"]; onClose: () => void }) {
  const auth = useAuth();
  const [items, setItems] = useState<MyModel[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const signedIn = auth.status === "signed-in" && !auth.guest; // guests can't upload (migration 0006)

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    listMyModels().then((list) => { if (live) setItems(list); }).catch((e: Error) => { if (live) { setItems([]); setError(e.message); } });
    return () => { live = false; };
  }, [signedIn]);

  if (auth.status === "loading") return <p className="m-0 flex items-center gap-2 text-[12px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Checking your account…</p>;
  if (!signedIn) {
    return (
      <div className="rounded-lg bg-[var(--ed-subtle)] p-4 text-[12.5px] text-[var(--ed-ink2)]">
        <p className="m-0 font-semibold text-[var(--ed-ink)]">Upload your own 3D models</p>
        <p className="m-0 mt-1">Your models are kept privately in your account, so you need {auth.status === "signed-in" ? "a free account. Save your work to upload." : "to be signed in."}</p>
        {auth.status === "signed-in" && <a href="/login?mode=sign-up&next=%2Feditor" className="mt-2 inline-block font-semibold text-[var(--ed-accent)] underline">Save your work</a>}
        {auth.status === "signed-out" && <a href="/login?next=%2Feditor" className="mt-2 inline-block font-semibold text-[var(--ed-accent)] underline">Sign in</a>}
        {auth.status === "disabled" && <p className="m-0 mt-2 text-[var(--ed-faint)]">Accounts aren&apos;t switched on for this site.</p>}
      </div>
    );
  }

  async function upload(file: File) {
    setBusy("upload");
    setError(null);
    try {
      const source = await uploadModel(file);
      onPick(source, source.name);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The upload didn't go through. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(m: MyModel) {
    if (!window.confirm(`Delete “${m.name}” from your account? Slides that use it will show an empty 3D frame.`)) return;
    setBusy(m.path);
    setError(null);
    try {
      await deleteMyModel(m.path);
      setItems((list) => (list ?? []).filter((x) => x.path !== m.path));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete it. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const full = (items?.length ?? 0) >= MAX_MODELS_PER_USER;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy !== null || full} onClick={() => input.current?.click()} className="generate-button px-4">
          {busy === "upload" ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {busy === "upload" ? "Checking and uploading…" : "Upload a .glb file"}
        </button>
        <span className="text-[11px] text-[var(--ed-faint)]">Up to {MAX_MODEL_BYTES / 1048576} MB · {items ? `${items.length} of ${MAX_MODELS_PER_USER} used` : "…"}</span>
        <input ref={input} type="file" accept=".glb,model/gltf-binary" className="sr-only" aria-label="Choose a .glb file" tabIndex={-1}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      </div>
      {error && <p role="alert" className="m-0 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[12px] text-[var(--ed-bad)]">{error}</p>}
      {items === null ? (
        <p className="m-0 flex items-center gap-2 text-[12px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Loading your models…</p>
      ) : items.length === 0 ? (
        <p className="m-0 text-[12px] text-[var(--ed-muted)]">No models yet. Export one from Blender (File → Export → glTF 2.0 → “glTF Binary (.glb)”) or download a free .glb, then upload it here.</p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0" aria-label="Your 3D models">
          {items.map((m) => (
            <li key={m.path} className="flex items-center gap-2 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2.5 py-1.5">
              <Box size={15} className="shrink-0 text-[var(--ed-accent)]" aria-hidden />
              <button type="button" disabled={busy !== null} onClick={() => { onPick({ kind: "upload", path: m.path, name: m.name }, m.name); onClose(); }}
                className="min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[12.5px] font-semibold text-[var(--ed-ink)] hover:text-[var(--ed-accent)]">
                {m.name}
              </button>
              <span className="text-[10.5px] text-[var(--ed-faint)]">{(m.size / 1048576).toFixed(1)} MB</span>
              <button type="button" disabled={busy !== null} onClick={() => void remove(m)} aria-label={`Delete ${m.name}`} className="grid h-7 w-7 place-items-center rounded-md border-0 bg-transparent text-[var(--ed-bad)] hover:bg-[var(--ed-bad-bg)]">
                {busy === m.path ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Add or change a 3D model: the built-in library (coloured by the deck's theme)
 * or the person's own uploads. Mount only while open; opens as a modal <dialog>.
 */
export function ModelPicker({ theme, onClose, onPick }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"library" | "uploads">("library");
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
  }, []);
  const tabCls = (on: boolean) => `rounded-md border-0 px-3 py-1.5 text-[12px] font-semibold ${on ? "bg-[var(--ed-accent)] text-[var(--ed-on-accent)]" : "bg-[var(--ed-line-soft)] text-[var(--ed-ink2)]"}`;
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="model-picker-title"
      className="m-auto w-[min(720px,94vw)] rounded-xl border border-[var(--ed-line)] p-0 shadow-2xl backdrop:bg-[#1b173c]/40">
      <div className="flex max-h-[86vh] flex-col px-5 py-4">
        <div className="flex items-center justify-between">
          <h2 id="model-picker-title" className="m-0 text-[15px] font-bold text-[var(--ed-ink)]">Add a 3D model</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="border-0 bg-transparent text-[20px] leading-none text-[var(--ed-muted)]">×</button>
        </div>
        <div className="mt-3 flex gap-1.5" role="tablist" aria-label="Model source">
          <button type="button" role="tab" aria-selected={tab === "library"} className={tabCls(tab === "library")} onClick={() => setTab("library")}>Library</button>
          <button type="button" role="tab" aria-selected={tab === "uploads"} className={tabCls(tab === "uploads")} onClick={() => setTab("uploads")}>My uploads</button>
        </div>
        <div className="mt-3 min-h-[220px] flex-1 overflow-y-auto" role="tabpanel">
          {tab === "library" ? (
            <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-5" aria-label="Built-in 3D models">
              {libraryModels.map((m) => (
                <li key={m}><LibraryTile model={m} theme={theme} onPick={() => { onPick({ kind: "library", model: m }, modelCatalog[m].alt); onClose(); }} /></li>
              ))}
            </ul>
          ) : (
            <Uploads onPick={onPick} onClose={onClose} />
          )}
        </div>
        <p className="mb-0 mt-3 text-[11px] text-[var(--ed-faint)]">Models turn slowly on the slide; while presenting you can drag them to turn them. Exports show a still picture.</p>
      </div>
    </dialog>
  );
}
