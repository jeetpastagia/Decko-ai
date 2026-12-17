"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { PresentationDocument } from "@/slide-engine/schema";
import { useLocalDeck } from "@/features/presentations/local-store";

/**
 * Loads the deck saved in this browser and renders `children(deck)`, with
 * loading and "nothing here yet" states. The render function only runs in the
 * browser, so it may read `window`.
 */
export function LocalDeckGate({ children, dark = false }: { children: (deck: PresentationDocument) => ReactNode; dark?: boolean }) {
  const deck = useLocalDeck();
  const shell = `grid h-screen place-items-center p-6 ${dark ? "bg-black text-white/70" : "bg-[#f4f3f9] text-[#6e6c80]"}`;
  if (deck === undefined) return <main className={shell}><p role="status" className="text-[13px]">Loading your deck…</p></main>;
  if (deck === null) {
    return (
      <main className={shell}>
        <section className="max-w-md text-center">
          <h1 className={`m-0 text-[20px] font-extrabold ${dark ? "text-white" : "text-[#25233a]"}`}>No presentation found</h1>
          <p className="text-[13px]">Create a presentation first, then present or export it from the editor.</p>
          <Link href="/create" className="text-[13px] font-semibold text-[#8c72ff]">Create with AI</Link>
        </section>
      </main>
    );
  }
  return <>{children(deck)}</>;
}
