"use client";

import { useEffect, useRef, useState } from "react";
import { History, Loader2, RotateCcw, Save } from "lucide-react";
import type { PresentationDocument } from "@/slide-engine/schema";
import { cloud, CloudError, type CloudVersion } from "@/features/presentations/cloud-client";

type Props = {
  presentationId: string;
  onClose: () => void;
  /** Saves pending edits first, so versions and restores start from the latest state. */
  beforeAction: () => Promise<boolean>;
  currentRevision: () => number;
  onRestored: (deck: PresentationDocument, revision: number) => void;
};

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/**
 * Version history for a cloud deck. Snapshots are taken automatically (at most
 * every 10 minutes while editing) and on demand. Restoring first saves the
 * current state as a version, so it can always be undone.
 */
export function VersionsDialog({ presentationId, onClose, beforeAction, currentRevision, onRestored }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [versions, setVersions] = useState<CloudVersion[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal?.();
    let cancelled = false;
    cloud.versions(presentationId)
      .then((list) => { if (!cancelled) setVersions(list); })
      .catch((e) => { if (!cancelled) { setVersions([]); setError(e instanceof CloudError ? e.message : "Couldn't load versions."); } });
    return () => { cancelled = true; };
  }, [presentationId]);

  async function saveVersion() {
    setBusy("save");
    setError(null);
    try {
      await beforeAction();
      const version = await cloud.saveVersion(presentationId, name.trim() || "Saved version");
      setVersions((list) => [version, ...(list ?? [])]);
      setName("");
    } catch (e) {
      setError(e instanceof CloudError ? e.message : "Couldn't save a version.");
    } finally {
      setBusy(null);
    }
  }

  async function restore(v: CloudVersion) {
    if (!window.confirm(`Restore version ${v.versionNumber}? Your current slides are saved as a version first, so you can switch back.`)) return;
    setBusy(v.id);
    setError(null);
    try {
      await beforeAction();
      const restored = await cloud.restore(presentationId, v.id, currentRevision());
      onRestored(restored.document, restored.revision);
    } catch (e) {
      setError(e instanceof CloudError ? e.message : "Couldn't restore that version.");
      setBusy(null);
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="versions-title"
      className="m-auto w-[min(520px,94vw)] rounded-xl border border-[#e4e1ee] p-0 shadow-2xl backdrop:bg-[#1b173c]/40">
      <div className="flex max-h-[80vh] flex-col px-5 py-4">
        <div className="flex items-center justify-between">
          <h2 id="versions-title" className="m-0 flex items-center gap-2 text-[15px] font-bold text-[#25233a]"><History size={16} /> Version history</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="border-0 bg-transparent text-[20px] leading-none text-[#6e6c80]">×</button>
        </div>
        <p className="m-0 mt-1 text-[12px] text-[#6e6c80]">Versions are saved automatically every 10 minutes while you edit. The newest 50 are kept.</p>

        <div className="mt-3 flex gap-2">
          <label className="flex-1"><span className="sr-only">Version name</span>
            <input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Name this version (e.g. Before client review)"
              className="w-full rounded-md border border-[#e4e1ee] px-2.5 py-1.5 text-[13px] focus:border-[#8c72ff] focus:outline-none" />
          </label>
          <button type="button" disabled={busy !== null} onClick={() => void saveVersion()} className="flex items-center gap-1.5 rounded-md border-0 bg-[#6246dc] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60">
            {busy === "save" ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save version
          </button>
        </div>

        {error && <p role="alert" className="m-0 mt-2 rounded-md bg-[#fff5f7] px-2.5 py-1.5 text-[12px] text-[#8a1f35]">{error}</p>}

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          {versions === null ? (
            <p role="status" className="flex items-center gap-2 text-[13px] text-[#6e6c80]"><Loader2 size={14} className="animate-spin" /> Loading…</p>
          ) : versions.length === 0 ? (
            <p className="text-[13px] text-[#6e6c80]">No versions yet.</p>
          ) : (
            <ul className="m-0 list-none space-y-1 p-0" aria-label="Versions">
              {versions.map((v, i) => (
                <li key={v.id} className="flex items-center gap-3 rounded-lg border border-[#eeecf4] px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-[#25233a]">{v.changeSummary || `Version ${v.versionNumber}`}</span>
                    <span className="block text-[11px] text-[#8a88a0]">Version {v.versionNumber} · {when(v.createdAt)}{i === 0 ? " · latest" : ""}</span>
                  </span>
                  <button type="button" disabled={busy !== null} onClick={() => void restore(v)} className="flex items-center gap-1 rounded-md border border-[#d8ceff] bg-white px-2 py-1 text-[12px] font-semibold text-[#6246dc] disabled:opacity-50">
                    {busy === v.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
