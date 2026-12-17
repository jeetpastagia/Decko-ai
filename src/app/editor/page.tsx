"use client";

import Link from "next/link";
import { Editor } from "@/components/editor/Editor";
import { useLocalDeck } from "@/features/presentations/local-store";

/** Editor for the deck saved in this browser (cloud projects arrive in Sprint 5). */
export default function EditorPage() {
  const deck = useLocalDeck();

  if (deck === undefined) {
    return <main className="grid h-screen place-items-center bg-[#f4f3f9]"><p role="status" className="text-[13px] text-[#6e6c80]">Loading your deck…</p></main>;
  }
  if (deck === null) {
    return (
      <main className="grid h-screen place-items-center bg-[#f4f3f9] p-6">
        <section className="max-w-md rounded-2xl border border-dashed border-[#d8d3ea] bg-white p-8 text-center">
          <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[20px] font-extrabold">Nothing to edit yet</h1>
          <p className="text-[13px] text-[#6e6c80]">Create a presentation with AI first, then edit it here.</p>
          <Link href="/create" className="generate-button mx-auto mt-2 inline-flex no-underline">Create with AI</Link>
        </section>
      </main>
    );
  }
  // Keyed by deck id: autosaves of the same deck don't remount (and reset) the editor.
  return <Editor key={deck.id} initialDeck={deck} />;
}
