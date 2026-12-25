"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckTheme } from "@/slide-engine/themes";
import { Slide, type PresentationDocument } from "@/slide-engine/schema";
import { cloud, CloudError } from "@/features/presentations/cloud-client";
import { deckSearchEntry, highlight, MAX_QUERY_LENGTH, searchDecks, type SearchEntry, type SearchHit } from "@/features/presentations/search";
import { timeAgo } from "@/components/library/Library";

/** A presentation the search can show: enough for a thumbnail and a link. */
type Deck = { id: string; title: string; themeId: string; slideCount: number; updatedAt: string; cover: unknown; href: (slideIndex?: number) => string };

type Source = { kind: "cloud" } | { kind: "local"; deck: PresentationDocument | null | undefined };

const MAX_SHOWN = 6;
const RECENT_SHOWN = 4;

function Thumb({ deck }: { deck: Deck }) {
  const parsed = Slide.safeParse(deck.cover);
  return (
    <span className="pointer-events-none block w-[84px] shrink-0 overflow-hidden rounded-md border border-[var(--ed-line)] bg-[var(--ed-subtle)]" aria-hidden>
      {parsed.success ? <SlideRenderer slide={parsed.data} theme={deckTheme(deck)} /> : <span className="block aspect-video" />}
    </span>
  );
}

function Marked({ parts }: { parts: { before: string; match: string; after: string } }) {
  return <>{parts.before}<mark className="rounded-[3px] bg-[var(--ed-accent-soft)] px-[1px] text-[var(--ed-accent-ink)]">{parts.match}</mark>{parts.after}</>;
}

function hitLabel(hit: SearchHit) {
  return hit.where === "notes" ? `Notes, slide ${hit.slideIndex + 1}` : `Slide ${hit.slideIndex + 1}`;
}

/**
 * The home page search: an always-visible box with a results list that drops
 * down under it as you type (focus it with "/" or Ctrl+K). Finds
 * words in titles, slide text and speaker notes as you type; each result
 * shows the first slide, when it was edited and the matching line. Opening a
 * result goes straight to the slide that matched.
 *
 * Keyboard: ↑/↓ choose, Enter opens, Esc clears and closes.
 */
export function SearchBox({ source }: { source: Source }) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  /** Signed in: the deck text is loaded the first time the box is used, not on every page visit. */
  const [used, setUsed] = useState(false);
  const [active, setActive] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [cloudData, setCloudData] = useState<{ decks: Deck[]; entries: SearchEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Signed in: load the list and the text index once, the first time the box is used.
  useEffect(() => {
    if (source.kind !== "cloud" || !used) return;
    let cancelled = false;
    Promise.all([cloud.list(), cloud.searchIndex()])
      .then(([list, entries]) => {
        if (cancelled) return;
        setError(null);
        setCloudData({ entries, decks: list.map((s) => ({ ...s, href: (i?: number) => `/editor?id=${encodeURIComponent(s.id)}${i ? `&slide=${i + 1}` : ""}` })) });
      })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof CloudError ? e.message : "Couldn't load your presentations."); });
    return () => { cancelled = true; };
  }, [source.kind, used, attempt]);

  // "/" or Ctrl/Cmd+K jumps to the box (unless typing somewhere already).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); inputRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const localDeck = source.kind === "local" ? source.deck : null;
  const data = useMemo(() => {
    if (source.kind === "cloud") return cloudData;
    if (!localDeck) return { decks: [], entries: [] };
    const deck: Deck = {
      id: "local", title: localDeck.title, themeId: localDeck.themeId, slideCount: localDeck.slides.length,
      updatedAt: localDeck.updatedAt, cover: localDeck.slides[0], href: (i?: number) => (i ? `/editor?slide=${i + 1}` : "/editor")
    };
    return { decks: [deck], entries: [deckSearchEntry("local", localDeck.title, localDeck.slides)] };
  }, [source.kind, cloudData, localDeck]);

  const q = query.trim();
  const results = useMemo(() => (data && q ? searchDecks(data.entries, q) : []), [data, q]);
  const byId = useMemo(() => new Map((data?.decks ?? []).map((d) => [d.id, d])), [data]);
  const rows = q
    ? results.flatMap((r) => { const deck = byId.get(r.id); return deck ? [{ deck, hit: r.hit }] : []; }).slice(0, MAX_SHOWN)
    : (data?.decks ?? []).slice(0, RECENT_SHOWN).map((deck) => ({ deck, hit: null as SearchHit | null }));
  const activeIndex = rows.length ? Math.min(active, rows.length - 1) : -1;

  // Click outside: hide the list (the box stays, so it's easy to go back).
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function go(row: { deck: Deck; hit: SearchHit | null }) {
    router.push(row.deck.href(row.hit?.slideIndex));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") { e.preventDefault(); setQuery(""); setOpen(false); inputRef.current?.blur(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (!rows.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + rows.length) % rows.length);
      return;
    }
    if (e.key === "Enter" && activeIndex >= 0 && open) { e.preventDefault(); go(rows[activeIndex]); }
  }

  const loading = source.kind === "cloud" && !cloudData && !error;
  const clear = () => { setQuery(""); setActive(0); inputRef.current?.focus(); };
  const optionId = (i: number) => `${listId}-option-${i}`;

  return (
    <div ref={rootRef} className="relative w-full">
      <div role="search" className="flex h-[40px] items-center gap-2.5 rounded-[12px] border border-[var(--ed-accent-line)] bg-[var(--ed-surface)] px-3 shadow-[0_0_0_3px_var(--ed-accent-soft)] transition-shadow focus-within:border-[var(--ed-accent-line)] focus-within:shadow-[0_0_0_4px_var(--ed-accent-soft)]">
        <Search size={17} className="shrink-0 text-[var(--ed-accent)]" />
        <input
          ref={inputRef} type="text" value={query} maxLength={MAX_QUERY_LENGTH}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); setUsed(true); }}
          onFocus={() => { setOpen(true); setUsed(true); }} onKeyDown={onKeyDown}
          placeholder="Search presentations…" aria-label="Search your presentations"
          role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-[var(--ed-ink)] outline-none placeholder:text-[var(--ed-faint)]"
        />
        {query && <button type="button" onClick={clear} aria-label="Clear search" className="grid h-6 w-6 shrink-0 place-items-center rounded-md border-0 bg-transparent p-0 text-[var(--ed-faint)] hover:bg-[var(--ed-app)] hover:text-[var(--ed-ink)]"><X size={15} /></button>}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 overflow-hidden md:left-auto md:w-[440px] rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] text-left shadow-[0_16px_48px_#1b173c26]">
          {loading ? (
            <p role="status" className="m-0 flex items-center gap-2 px-4 py-4 text-[12px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Loading your presentations…</p>
          ) : error ? (
            <p role="alert" className="m-0 px-4 py-4 text-[12px] text-[var(--ed-bad-ink)]">{error} <button type="button" onClick={() => { setError(null); setAttempt((a) => a + 1); }} className="ml-1 border-0 bg-transparent p-0 font-semibold underline">Retry</button></p>
          ) : (
            <>
              <div aria-live="polite" className="px-4 pb-1 pt-3 text-[10px] font-bold tracking-[0.08em] text-[var(--ed-faint)]">
                {q ? (results.length ? `${results.length} ${results.length === 1 ? "RESULT" : "RESULTS"}` : "NO RESULTS") : "RECENT"}
              </div>
              <ul id={listId} role="listbox" aria-label={q ? "Search results" : "Recent presentations"} className="m-0 max-h-[60vh] list-none overflow-y-auto p-1.5">
                {rows.map((row, i) => {
                  const title = q ? highlight(row.deck.title, q) : null;
                  return (
                    <li
                      key={row.deck.id} id={optionId(i)} role="option" aria-selected={i === activeIndex}
                      onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => go(row)}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 ${i === activeIndex ? "bg-[var(--ed-accent-soft)]" : ""}`}
                    >
                      <Thumb deck={row.deck} />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-[12.5px] text-[var(--ed-ink)]">{title ? <Marked parts={title} /> : row.deck.title}</b>
                        <small className="block text-[10.5px] text-[var(--ed-faint)]">{row.deck.slideCount} slides · edited {timeAgo(row.deck.updatedAt)}</small>
                        {row.hit && (
                          <span className="mt-0.5 block truncate text-[11px] text-[var(--ed-ink2)]">
                            <span className="font-semibold text-[var(--ed-accent)]">{hitLabel(row.hit)}:</span> <Marked parts={row.hit} />
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {q && !results.length && (
                <p role="status" className="m-0 px-4 pb-4 pt-1 text-[12px] text-[var(--ed-muted)]">Nothing matches &quot;{q}&quot; in your titles, slides or notes.</p>
              )}
              {!q && !rows.length && <p className="m-0 px-4 pb-4 pt-1 text-[12px] text-[var(--ed-muted)]">No presentations yet — create one and it will show up here.</p>}
              {q && results.length > MAX_SHOWN && <p className="m-0 border-t border-[var(--ed-line-soft)] px-4 py-2 text-[11px] text-[var(--ed-faint)]">Showing the best {MAX_SHOWN} of {results.length} — type more words to narrow it down.</p>}
              <p className="m-0 hidden border-t border-[var(--ed-line-soft)] px-4 py-2 text-[10.5px] text-[var(--ed-faint)] sm:block">↑ ↓ to choose · Enter to open · Esc to clear</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
