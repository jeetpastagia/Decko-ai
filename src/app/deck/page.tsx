"use client";

import Link from "next/link";
import { ArrowLeft, PencilLine, Plus } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { DeckPreview } from "@/components/slides/DeckPreview";
import { saveLocalDeck, useLocalDeck } from "@/features/presentations/local-store";
import { aiWrote, originBadge } from "@/features/presentations/origin";

/** Shows the most recent generated deck (stored in this browser until Sprint 5). */
export default function DeckPage() {
  const deck = useLocalDeck();

  function changeTheme(themeId: string) {
    if (!deck) return;
    saveLocalDeck({ ...deck, themeId, updatedAt: new Date().toISOString() });
  }

  return (
    <AppShell active="library" crumb="Latest deck">
      <div>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/presentations" className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ed-muted)] no-underline hover:text-[var(--ed-accent)]"><ArrowLeft size={14} /> My presentations</Link>
          <div className="flex gap-2">
            {deck && <Link href="/editor" className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ed-accent-line)] bg-[var(--ed-surface)] px-3 py-2 text-[12px] font-semibold text-[var(--ed-accent)] no-underline"><PencilLine size={14} /> Edit deck</Link>}
            <Link href="/create" className="generate-button whitespace-nowrap no-underline"><Plus size={15} /> New<span className="max-[420px]:hidden">&nbsp;presentation</span></Link>
          </div>
        </div>
        {deck === undefined && <p role="status" className="text-[13px] text-[var(--ed-muted)]">Loading your deck…</p>}
        {deck === null && (
          <section className="rounded-2xl border border-dashed border-[var(--ed-line)] bg-[var(--ed-surface)] p-10 text-center">
            <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[20px] font-extrabold">No deck yet</h1>
            <p className="text-[13px] text-[var(--ed-muted)]">Create your first AI presentation and it will appear here.</p>
            <Link href="/create" className="generate-button mx-auto mt-2 inline-flex no-underline">Create with AI</Link>
          </section>
        )}
        {deck && (
          <>
            <DeckPreview deck={deck} badge={originBadge(deck)} onThemeChange={changeTheme} />
            <p className="mt-3 text-[11px] text-[var(--ed-muted)]">This is the latest deck saved in this browser. Open it in the editor to export, present, or save it to your account.{aiWrote(deck) ? " AI-generated content may contain mistakes — review facts before presenting." : ""}</p>
          </>
        )}
      </div>
    </AppShell>
  );
}
