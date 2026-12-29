"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { deckSource, openSpeakerView } from "@/components/present/speaker-link";
import { ArrowRight, CloudUpload, Copy, LayoutGrid, List, Loader2, MonitorPlay, MoreHorizontal, PencilLine, Play, Plus, Search, Star, Trash2 } from "lucide-react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { getTheme } from "@/slide-engine/themes";
import { Slide, type PresentationDocument } from "@/slide-engine/schema";
import { cloud, CloudError, type CloudSummary } from "@/features/presentations/cloud-client";
import { clearLocalDeck } from "@/features/presentations/local-store";
import { useFavourites, useLibraryView, type LibraryView } from "@/features/presentations/library-prefs";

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

export type LibrarySort = "recent" | "oldest" | "name" | "slides";
export const sortLabels: Record<LibrarySort, string> = { recent: "Recently edited", oldest: "Oldest first", name: "Name A–Z", slides: "Most slides" };

/** Search, favourites filter and sort for the library (pure, so it is easy to test). */
export function arrangeLibrary(items: CloudSummary[], { query = "", sort = "recent", onlyIds }: { query?: string; sort?: LibrarySort; onlyIds?: string[] }): CloudSummary[] {
  const q = query.trim().toLocaleLowerCase();
  const list = items.filter((i) => (!q || i.title.toLocaleLowerCase().includes(q)) && (!onlyIds || onlyIds.includes(i.id)));
  const time = (i: CloudSummary) => Date.parse(i.updatedAt) || 0;
  const by: Record<LibrarySort, (a: CloudSummary, b: CloudSummary) => number> = {
    recent: (a, b) => time(b) - time(a),
    oldest: (a, b) => time(a) - time(b),
    name: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }),
    slides: (a, b) => b.slideCount - a.slideCount || time(b) - time(a)
  };
  return [...list].sort(by[sort]);
}

function Thumbnail({ summary }: { summary: CloudSummary }) {
  const parsed = Slide.safeParse(summary.cover);
  if (!parsed.success) return <div className="aspect-video bg-[var(--ed-subtle)]" />;
  return <div className="pointer-events-none" aria-hidden><SlideRenderer slide={parsed.data} theme={getTheme(summary.themeId)} /></div>;
}

const menuItem = "flex w-full items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-[13px] text-[var(--ed-ink2)] no-underline hover:bg-[var(--ed-hover)] hover:text-[var(--ed-ink)] disabled:opacity-50";

/** The "⋯" menu on a presentation: open, present, duplicate, delete. */
function CardMenu({ item, busy, onDuplicate, onDelete }: { item: CloudSummary; busy: boolean; onDuplicate: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);
  const onKey = (e: React.KeyboardEvent) => {
    const items = [...(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); button.current?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(at + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`More actions for ${item.title}`} title="More actions" disabled={busy}
        onClick={() => setOpen((o) => !o)} className="lib-icon-button">
        {busy ? <Loader2 size={15} className="animate-spin" /> : <MoreHorizontal size={16} />}
      </button>
      {open && (
        <div role="menu" aria-label={item.title} className="lib-menu">
          <Link role="menuitem" href={`/editor?id=${item.id}`} className={menuItem}><PencilLine size={15} /> Open in editor</Link>
          <a role="menuitem" href={`/present?id=${item.id}`} className={menuItem}><Play size={15} /> Present</a>
          <a role="menuitem" href={`/present?id=${item.id}`} className={menuItem} onClick={() => openSpeakerView(deckSource({ cloudId: item.id }))}><MonitorPlay size={15} /> Presenter view</a>
          <button role="menuitem" type="button" className={menuItem} onClick={() => { setOpen(false); onDuplicate(); }}><Copy size={15} /> Duplicate</button>
          <div className="my-1 h-px bg-[var(--ed-line-soft)]" />
          <button role="menuitem" type="button" className={`${menuItem} hover:text-[var(--ed-bad)]!`} onClick={() => { setOpen(false); onDelete(); }}><Trash2 size={15} /> Delete</button>
        </div>
      )}
    </div>
  );
}

function StarButton({ item, on, toggle }: { item: CloudSummary; on: boolean; toggle: () => void }) {
  return (
    <button type="button" aria-pressed={on} aria-label={`Favourite ${item.title}`} title={on ? "Remove from favourites" : "Add to favourites"} onClick={toggle}
      className={`lib-icon-button ${on ? "text-[#f5b301]!" : ""}`}>
      <Star size={15} fill={on ? "currentColor" : "none"} />
    </button>
  );
}

/**
 * Your presentations (signed in). `full` is the My presentations page (UI PDF p5): search, favourites,
 * sort and grid/list. Without it, Home's short "Recent presentations" list. Offers to move a deck
 * that is only saved in this browser into the account.
 */
export function Library({ localDeck, full = false }: { localDeck: PresentationDocument | null | undefined; full?: boolean }) {
  const [items, setItems] = useState<CloudSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<LibrarySort>("recent");
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const favourites = useFavourites();
  const { view: savedView, setView } = useLibraryView();
  const view: LibraryView = full ? savedView : "grid";

  const load = useCallback(() => {
    cloud.list()
      .then((list) => { setItems(list); setError(null); })
      .catch((e) => { setItems([]); setError(e instanceof CloudError ? e.message : "Couldn't load your presentations."); });
  }, []);

  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    if (!items) return [];
    if (!full) return arrangeLibrary(items, {}).slice(0, 4);
    return arrangeLibrary(items, { query, sort, onlyIds: onlyFavourites ? favourites.ids : undefined });
  }, [items, full, query, sort, onlyFavourites, favourites.ids]);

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

  async function duplicate(item: CloudSummary) {
    setBusyId(item.id);
    try {
      const { document } = await cloud.get(item.id);
      const title = `Copy of ${document.title}`.slice(0, 200);
      await cloud.create({ ...document, title, createdAt: new Date().toISOString() });
      load();
    } catch (e) {
      setError(e instanceof CloudError ? e.message : "Couldn't duplicate it. Please try again.");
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

  const meta = (item: CloudSummary) => `${item.slideCount} slides · edited ${timeAgo(item.updatedAt)}`;
  const actions = (item: CloudSummary) => (
    <>
      <StarButton item={item} on={favourites.has(item.id)} toggle={() => favourites.toggle(item.id)} />
      <CardMenu item={item} busy={busyId === item.id} onDuplicate={() => void duplicate(item)} onDelete={() => void remove(item)} />
    </>
  );

  return (
    <section aria-labelledby="library-heading">
      {full ? <h2 id="library-heading" className="sr-only">Your presentations</h2> : (
        <div className="projects-heading">
          <div><h2 id="library-heading">Recent presentations</h2><p>Saved to your account — open them on any device.</p></div>
          {items && items.length > 0
            ? <Link className="view-all no-underline" href="/presentations">View all <ArrowRight size={14} className="nudge" /></Link>
            : <Link className="view-all no-underline" href="/create"><Plus size={14} /> New</Link>}
        </div>
      )}

      {full && (
        <div className="lib-toolbar">
          <label className="lib-search">
            <Search size={15} aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search presentations…" aria-label="Search presentations" />
          </label>
          <div className="lib-chips" role="group" aria-label="Show">
            <button type="button" aria-pressed={!onlyFavourites} onClick={() => setOnlyFavourites(false)}>All presentations{items ? ` · ${items.length}` : ""}</button>
            <button type="button" aria-pressed={onlyFavourites} onClick={() => setOnlyFavourites(true)}><Star size={13} aria-hidden /> Favourites{items ? ` · ${items.filter((i) => favourites.has(i.id)).length}` : ""}</button>
          </div>
          <select className="lib-select" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)}>
            {(Object.keys(sortLabels) as LibrarySort[]).map((s) => <option key={s} value={s}>{sortLabels[s]}</option>)}
          </select>
          <div className="lib-views" role="radiogroup" aria-label="View">
            <button type="button" role="radio" aria-checked={view === "grid"} aria-label="Grid view" title="Grid view" onClick={() => setView("grid")}><LayoutGrid size={15} /></button>
            <button type="button" role="radio" aria-checked={view === "list"} aria-label="List view" title="List view" onClick={() => setView("list")}><List size={15} /></button>
          </div>
        </div>
      )}

      {localDeck && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-4 py-3 text-[12px] text-[var(--ed-ink2)]">
          <CloudUpload size={16} className="text-[var(--ed-accent)]" />
          <span className="min-w-0 flex-1">&quot;{localDeck.title}&quot; is only saved in this browser.</span>
          <button type="button" disabled={importing} onClick={() => void importLocal()} className="rounded-md border-0 bg-[var(--ed-accent)] px-3 py-1 text-[12px] font-semibold text-[var(--ed-on-accent)] disabled:opacity-60">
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
      ) : shown.length === 0 && items.length > 0 ? (
        <p role="status" className="rounded-xl border border-dashed border-[var(--ed-line)] px-4 py-10 text-center text-[13px] text-[var(--ed-muted)]">
          {onlyFavourites && !query ? "No favourites yet. Tap the star on a presentation to keep it here." : `Nothing matches "${query}".`}
        </p>
      ) : view === "list" ? (
        <ul className="lib-list" aria-label="Presentations">
          {shown.map((item) => (
            <li key={item.id} className="lib-row has-[.lib-menu]:z-20">
              <Link href={`/editor?id=${item.id}`} className="lib-row-thumb no-underline" aria-label={`Open ${item.title}`} tabIndex={-1}><Thumbnail summary={item} /></Link>
              <Link href={`/editor?id=${item.id}`} className="min-w-0 flex-1 no-underline">
                <b className="block truncate text-[13px] text-[var(--ed-ink)]">{item.title}</b>
                <small className="block text-[11px] text-[var(--ed-faint)]">{meta(item)}</small>
              </Link>
              <div className="flex items-center gap-1">{actions(item)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className={`m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 ${full ? "lg:grid-cols-3" : "xl:grid-cols-4"}`} aria-label="Presentations">
          {shown.map((item) => (
            <li key={item.id} className="lift group relative rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] has-[.lib-menu]:z-20">
              <Link href={`/editor?id=${item.id}`} className="block overflow-hidden rounded-t-xl no-underline" aria-label={`Open ${item.title}`}>
                <div className="zoom-media border-b border-[var(--ed-line-soft)]"><Thumbnail summary={item} /></div>
              </Link>
              <div className="flex items-center gap-1 py-2 pl-3.5 pr-2">
                <Link href={`/editor?id=${item.id}`} className="min-w-0 flex-1 no-underline">
                  <b className="block truncate text-[12.5px] text-[var(--ed-ink)]">{item.title}</b>
                  <small className="block text-[10.5px] text-[var(--ed-faint)]">{meta(item)}</small>
                </Link>
                {actions(item)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
