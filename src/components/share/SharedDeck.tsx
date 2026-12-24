"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Eye, Loader2, Play } from "lucide-react";
import { DeckoLogo } from "@/components/brand/DeckoLogo";
import { Presenter } from "@/components/present/Presenter";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode } from "@/slide-engine/renderer/ModelBox";
import { getTheme } from "@/slide-engine/themes";
import type { PresentationDocument } from "@/slide-engine/schema";
import { loadSharedDeck, ShareError } from "@/features/presentations/sharing";

type Loaded = { status: "loading" } | { status: "ready"; deck: PresentationDocument } | { status: "error"; message: string; missing: boolean };

const subscribe = () => () => {};

/**
 * A shared deck for anyone with the link (v3 Sprint 13). Styled like the
 * presenter view (UI design PDF page 10). Read only: no editing, no speaker notes.
 */
export function SharedDeckRoute({ token, play }: { token: string; play: boolean }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  const [state, setState] = useState<Loaded>({ status: "loading" });

  useEffect(() => {
    let live = true;
    loadSharedDeck(token)
      .then(({ deck }) => live && setState({ status: "ready", deck }))
      .catch((e: unknown) => live && setState({ status: "error", message: e instanceof Error ? e.message : "Couldn't open this presentation.", missing: e instanceof ShareError && e.code === "not-found" }));
    return () => { live = false; };
  }, [token]);

  if (!inBrowser || state.status === "loading") {
    return <main className="grid h-screen place-items-center bg-[#100e1c] text-white/70" aria-busy="true"><Loader2 className="animate-spin" aria-label="Opening presentation" /></main>;
  }
  if (state.status === "error") {
    return (
      <main className="grid min-h-screen place-items-center bg-[#100e1c] p-6 text-center text-white/75">
        <section className="max-w-md">
          <DeckoLogo size={44} className="mx-auto" />
          <h1 className="mt-4 mb-2 text-[22px] font-extrabold text-white">{state.missing ? "This link doesn't work" : "Couldn't open this presentation"}</h1>
          <p role="status" className="m-0 text-[14px]">{state.message}{state.missing ? " Ask the person who shared it for a new link." : ""}</p>
          <Link href="/" className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-[#7c5cff] px-4 py-2 text-[13px] font-semibold text-white no-underline">Make your own with Decko AI <ArrowRight size={14} /></Link>
        </section>
      </main>
    );
  }

  const deck = state.deck;
  const here = `/s/${token}`;
  if (play) return <Presenter deck={deck} exitTo={here} speakerView={false} />;

  const theme = getTheme(deck.themeId);
  const playFrom = (n: number) => `${here}?play=1&slide=${n}`;
  return (
    <main className="min-h-screen bg-[#100e1c] text-white">
      <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3 md:px-8">
        <Link href="/" aria-label="Decko AI home" className="shrink-0"><DeckoLogo size={32} /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[16px] font-extrabold">{deck.title}</h1>
          <p className="m-0 flex items-center gap-1 text-[11px] text-white/55"><Eye size={12} /> Shared with you · view only · {deck.slides.length} slides</p>
        </div>
        <a href={playFrom(1)} className="flex items-center gap-1.5 rounded-lg bg-[#7c5cff] px-4 py-2 text-[13px] font-semibold text-white no-underline hover:bg-[#8d71ff]"><Play size={14} /> Present</a>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        <a href={playFrom(1)} aria-label="Present from the start" className="group relative block overflow-hidden rounded-xl ring-1 ring-white/10">
          <ModelMode mode="poster"><SlideRenderer slide={deck.slides[0]} theme={theme} label={`Slide 1 of ${deck.slides.length}`} /></ModelMode>
          <span className="absolute inset-0 grid place-items-center bg-black/0 transition group-hover:bg-black/35">
            <span className="flex items-center gap-2 rounded-full bg-[#7c5cff] px-5 py-2.5 text-[14px] font-semibold opacity-90 shadow-xl group-hover:opacity-100"><Play size={16} /> Present with motion</span>
          </span>
        </a>

        <h2 className="mt-8 mb-3 text-[13px] font-bold tracking-wide text-white/60">ALL SLIDES</h2>
        <ol className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4">
          {deck.slides.map((slide, i) => (
            <li key={slide.id}>
              <a href={playFrom(i + 1)} aria-label={`Present from slide ${i + 1}`} className="block overflow-hidden rounded-lg ring-1 ring-white/10 hover:ring-2 hover:ring-[#7c5cff]">
                <span aria-hidden className="pointer-events-none block"><ModelMode mode="poster"><SlideRenderer slide={slide} theme={theme} /></ModelMode></span>
              </a>
              <span className="mt-1 block text-[11px] text-white/50">{i + 1}</span>
            </li>
          ))}
        </ol>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-[12px] text-white/55">
          <span>Made with Decko AI: prompt to motion-ready slides.</span>
          <Link href="/" className="inline-flex items-center gap-1 font-semibold text-[#b9a8ff] no-underline hover:text-white">Make your own <ArrowRight size={13} /></Link>
        </footer>
      </div>
    </main>
  );
}
