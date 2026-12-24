"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import type { Photo } from "@/slide-engine/schema";
import { searchPhotos, toPhoto, trackPhoto, type PhotoResult } from "@/features/photos/client";
import { unsplashLink } from "@/slide-engine/photos";

type Props = {
  initialQuery: string;
  onClose: () => void;
  /** Called with the chosen photo and words describing it (stored as alt text). */
  onPick: (photo: Photo, altText: string) => void;
};

/**
 * Search Unsplash and pick a photo for the selected frame. Mount it only while
 * open (`{open && <PhotoPicker … />}`): it opens itself as a native modal <dialog>
 * (focus handling) and searches for `initialQuery` straight away.
 */
export function PhotoPicker({ initialQuery, onClose, onPick }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [searched, setSearched] = useState("");
  const [results, setResults] = useState<PhotoResult[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [busy, setBusy] = useState(Boolean(initialQuery.trim()));
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  /** Fetch a page of results. State changes only after the network call, so it's safe to start from an effect. */
  async function load(words: string, nextPage: number, controller: AbortController) {
    try {
      const res = await searchPhotos(words, nextPage, controller.signal);
      setResults((prev) => (nextPage === 1 ? res.photos : [...prev, ...res.photos.filter((p) => !prev.some((x) => x.id === p.id))]));
      setTotalPages(res.totalPages);
      setPage(nextPage);
      setSearched(words);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Photo search isn't available right now.");
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }

  function start(words: string, nextPage: number) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    void load(words, nextPage, controller);
    return controller;
  }

  /** User-started search (form submit or "More photos"). */
  function run(q: string, nextPage: number) {
    const words = q.trim();
    if (!words) return;
    setBusy(true);
    setError(null);
    start(words, nextPage);
  }

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    const words = initialQuery.trim();
    const controller = words ? start(words, 1) : null; // eslint-disable-line react-hooks/set-state-in-effect -- state changes only after the fetch resolves
    return () => controller?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the picker mounts
  }, []);

  function pick(r: PhotoResult) {
    trackPhoto(r.id);
    onPick(toPhoto(r), (r.alt || searched || query).slice(0, 500));
    onClose();
  }

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="photo-picker-title"
      className="m-auto w-[min(760px,94vw)] rounded-xl border border-[var(--ed-line)] p-0 shadow-2xl backdrop:bg-[#1b173c]/40">
      <div className="flex max-h-[86vh] flex-col px-5 py-4">
        <div className="flex items-center justify-between">
          <h2 id="photo-picker-title" className="m-0 text-[15px] font-bold text-[var(--ed-ink)]">Choose a photo</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="border-0 bg-transparent text-[20px] leading-none text-[var(--ed-muted)]">×</button>
        </div>
        <form className="mt-3 flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); void run(query, 1); }}>
          <label className="flex flex-1 items-center gap-2 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 focus-within:border-[var(--ed-focus)]">
            <Search size={15} className="text-[var(--ed-faint)]" aria-hidden />
            <span className="sr-only">Search photos</span>
            <input autoFocus value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. mountain lake at sunrise"
              className="h-9 flex-1 border-0 bg-transparent text-[13px] text-[var(--ed-ink)] outline-none" />
          </label>
          <button type="submit" disabled={busy || !query.trim()} className="generate-button px-4">Search</button>
        </form>

        <div className="mt-3 min-h-[200px] flex-1 overflow-y-auto" aria-live="polite" aria-busy={busy}>
          {error && <p role="alert" className="m-0 rounded-lg bg-[var(--ed-bad-bg)] px-3 py-2 text-[12px] text-[var(--ed-bad)]">{error}</p>}
          {!error && !busy && searched && results.length === 0 && <p className="m-0 text-[12px] text-[var(--ed-muted)]">No photos for &ldquo;{searched}&rdquo;. Try simpler words, like &ldquo;forest&rdquo; or &ldquo;city at night&rdquo;.</p>}
          {!searched && !busy && !error && <p className="m-0 text-[12px] text-[var(--ed-muted)]">Describe what the photo should show, in English works best.</p>}
          <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3" aria-label="Photos">
            {results.map((r) => (
              <li key={r.id} className="relative">
                <button type="button" onClick={() => pick(r)} className="group block w-full overflow-hidden rounded-lg border-0 p-0 focus:outline focus:outline-2 focus:outline-[var(--ed-accent)]"
                  style={{ background: r.color ?? "#eee", aspectRatio: "4 / 3" }} aria-label={`Use photo${r.alt ? `: ${r.alt}` : ""} by ${r.author}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Unsplash CDN thumbnail */}
                  <img src={r.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                </button>
                <a href={`${r.authorUrl}?utm_source=decko_ai&utm_medium=referral`} target="_blank" rel="noopener noreferrer"
                  className="absolute bottom-1 left-1 max-w-[calc(100%-8px)] truncate rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white no-underline">{r.author}</a>
              </li>
            ))}
          </ul>
          {busy && <p className="m-0 mt-3 flex items-center gap-2 text-[12px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Searching…</p>}
          {!busy && results.length > 0 && page < totalPages && (
            <button type="button" onClick={() => run(searched, page + 1)} className="mx-auto mt-3 block rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-1.5 text-[12px] font-semibold">More photos</button>
          )}
        </div>
        <p className="mb-0 mt-3 text-[11px] text-[var(--ed-faint)]">Free photos from <a href={unsplashLink} target="_blank" rel="noopener noreferrer" className="text-[var(--ed-accent)]">Unsplash</a>. The photographer is credited on the slide.</p>
      </div>
    </dialog>
  );
}
