"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CloudUpload, Loader2, Play, Plus, Trash2 } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { getTheme } from "@/slide-engine/themes";
import { Slide, type PresentationDocument } from "@/slide-engine/schema";
import { cloud, CloudError, type CloudSummary } from "@/features/presentations/cloud-client";
import { clearLocalDeck } from "@/features/presentations/local-store";

/** Relative time like "5 minutes ago" / "yesterday". */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((now - Date.parse(iso)) / 1000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, "second"], [60, "minute"], [24, "hour"], [7, "day"], [4.35, "week"], [12, "month"]];
  let value = seconds;
  for (const [size, unit] of steps) {
    if (Math.abs(value) < size) return rtf.format(-Math.round(value), unit);
    value /= size;
  }
  return rtf.format(-Math.round(value), "year");
}

function Thumbnail({ summary }: { summary: CloudSummary }) {
  const parsed = Slide.safeParse(summary.cover);
  if (!parsed.success) return <div className="aspect-video bg-[var(--ed-subtle)]" />;
  return <div className="pointer-events-none" aria-hidden><SlideRenderer slide={parsed.data} theme={getTheme(summary.themeId)} /></div>;
}

/**
 * "Your presentations" for a signed-in user: thumbnails, open, present,
 * delete. Offers to move a deck that is only saved in this browser into the
 * account.
 */
export function Library({ localDeck }: { localDeck: PresentationDocument | null | undefined }) {
  const [items, setItems] = useState<CloudSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(() => {
    cloud.list()
      .then((list) => { setItems(list); setError(null); })
      .catch((e) => { setItems([]); setError(e instanceof CloudError ? e.message : "Couldn't load your presentations."); });
  }, []);

  useEffect(() => { load(); }, [load]);


  async function remove(item: CloudSummary) {
    if (!window.confirm(`Delete "${item.title}"? This also deletes its version history and can't be undone.`)) return;
    setBusyId(item.id);
    try {
      await cloud.remove(item.id);
      setItems((list) => (list ?? []).filter((i) => i.id !== item.id));
    } catch (e) {
      setError(e instanceof CloudError ? e.message : "Couldn't delete it. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function importLocal() {
    if (!localDeck) return;
    setImporting(true);
    try {
      await cloud.create(localDeck);
      clearLocalDeck();
      load();
    } catch (e) {
      setError(e instanceof CloudError ? e.message : "Couldn't save it to your account.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <section aria-labelledby="library-heading">
      <div className="projects-heading">
        <div><h2 id="library-heading">Your presentations</h2><p>Saved to your account — open them on any device.</p></div>
        <Link className="view-all no-underline" href="/create"><Plus size={14} /> New</Link>
      </div>

      {localDeck && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-4 py-3 text-[12px] text-[var(--ed-ink2)]">
          <CloudUpload size={16} className="text-[var(--ed-accent)]" />
          <span className="min-w-0 flex-1">&quot;{localDeck.title}&quot; is only saved in this browser.</span>
          <button type="button" disabled={importing} onClick={() => void importLocal()} className="rounded-md border-0 bg-[var(--ed-accent)] px-3 py-1 text-[12px] font-semibold text-white disabled:opacity-60">
            {importing ? "Saving…" : "Save to my account"}
          </button>
        </div>
      )}

      {error && <p role="alert" className="mb-3 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[12px] text-[var(--ed-bad-ink)]">{error} <button type="button" onClick={load} className="ml-1 border-0 bg-transparent p-0 font-semibold underline">Retry</button></p>}

      {items === null ? (
        <p role="status" className="flex items-center gap-2 text-[12px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Loading your presentations…</p>
      ) : items.length === 0 && !error ? (
        <Link href="/create" className="new-project-card lift no-underline">
          <span className="new-project-icon"><Plus size={18} /></span>
          <b>No presentations yet</b>
          <span>Create your first one with AI</span>
        </Link>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-4" aria-label="Presentations">
          {items.map((item) => (
            <li key={item.id} className="lift group overflow-hidden rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)]">
              <Link href={`/editor?id=${item.id}`} className="block no-underline" aria-label={`Open ${item.title}`}>
                <div className="zoom-media border-b border-[var(--ed-line-soft)]"><Thumbnail summary={item} /></div>
              </Link>
              <div className="flex items-center gap-2 px-3.5 py-2.5">
                <Link href={`/editor?id=${item.id}`} className="min-w-0 flex-1 no-underline">
                  <b className="block truncate text-[12px] text-[var(--ed-ink)]">{item.title}</b>
                  <small className="block text-[10px] text-[var(--ed-faint)]">{item.slideCount} slides · edited {timeAgo(item.updatedAt)}</small>
                </Link>
                <a href={`/present?id=${item.id}`} aria-label={`Present ${item.title}`} title="Present" className="grid h-7 w-7 place-items-center rounded-md text-[var(--ed-muted)] hover:bg-[var(--ed-accent-soft)] hover:text-[var(--ed-accent)]"><Play size={14} /></a>
                <button type="button" aria-label={`Delete ${item.title}`} title="Delete" disabled={busyId === item.id} onClick={() => void remove(item)}
                  className="grid h-7 w-7 place-items-center rounded-md border-0 bg-transparent text-[var(--ed-muted)] hover:bg-[var(--ed-bad-bg)] hover:text-[var(--ed-bad)] disabled:opacity-40">
                  {busyId === item.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
