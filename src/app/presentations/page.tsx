"use client";

import Link from "next/link";
import { CloudUpload, PencilLine, Play, Plus } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { Library, timeAgo } from "@/components/library/Library";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckTheme } from "@/slide-engine/themes";
import { useLocalDeck } from "@/features/presentations/local-store";
import { useAuth } from "@/features/auth/useAuth";

/** The deck saved in this browser, for people without an account (or with accounts off). */
function BrowserDeck() {
  const deck = useLocalDeck();
  const auth = useAuth();
  if (deck === undefined) return <p role="status" className="text-[13px] text-[var(--ed-muted)]">Loading…</p>;
  return (
    <div className="space-y-5">
      {auth.status === "signed-out" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] px-4 py-3 text-[13px] text-[var(--ed-ink2)]">
          <CloudUpload size={17} className="text-[var(--ed-accent)]" />
          <span className="min-w-0 flex-1">Without an account, only your latest deck is kept, in this browser. Sign in to keep every presentation and open them on any device.</span>
          <Link href="/login?next=%2Fpresentations" className="soft-button no-underline">Sign in</Link>
          <Link href="/login?mode=sign-up&next=%2Fpresentations" className="generate-button no-underline">Create a free account</Link>
        </div>
      )}
      {deck ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3" aria-label="Presentations">
          <li className="lift group rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)]">
            <Link href="/editor" className="block overflow-hidden rounded-t-xl no-underline" aria-label={`Open ${deck.title}`}>
              <div className="zoom-media pointer-events-none border-b border-[var(--ed-line-soft)]" aria-hidden><SlideRenderer slide={deck.slides[0]} theme={deckTheme(deck)} /></div>
            </Link>
            <div className="flex items-center gap-1 py-2 pl-3.5 pr-2">
              <Link href="/editor" className="min-w-0 flex-1 no-underline">
                <b className="block truncate text-[12.5px] text-[var(--ed-ink)]">{deck.title}</b>
                <small className="block text-[10.5px] text-[var(--ed-faint)]">{deck.slides.length} slides · edited {timeAgo(deck.updatedAt)} · this browser</small>
              </Link>
              <Link href="/editor" className="lib-icon-button" aria-label={`Edit ${deck.title}`} title="Edit"><PencilLine size={15} /></Link>
              <a href="/present" className="lib-icon-button" aria-label={`Present ${deck.title}`} title="Present"><Play size={15} /></a>
            </div>
          </li>
        </ul>
      ) : (
        <Link href="/create" className="new-project-card lift no-underline">
          <span className="new-project-icon"><Plus size={18} /></span>
          <b>No presentations yet</b>
          <span>Create your first one with AI</span>
        </Link>
      )}
    </div>
  );
}

/** My presentations (v3 redesign part 3, UI PDF p5): find, sort, favourite and reopen saved work. */
export default function PresentationsPage() {
  const auth = useAuth();
  const localDeck = useLocalDeck();
  return (
    <AppShell active="library" crumb="My presentations">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[28px] font-extrabold tracking-tight text-[var(--ed-ink)]">My presentations</h1>
          <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">
            {auth.status === "signed-in" ? "Everything saved to your account. Favourites and the view you pick are kept in this browser." : "Your work in Decko."}
          </p>
        </div>
        <Link href="/create" className="generate-button no-underline"><Plus size={16} /> New presentation</Link>
      </div>
      {auth.status === "loading" ? <p role="status" className="text-[13px] text-[var(--ed-muted)]">Loading…</p>
        : auth.status === "signed-in" ? <Library full localDeck={localDeck} />
        : <BrowserDeck />}
    </AppShell>
  );
}
