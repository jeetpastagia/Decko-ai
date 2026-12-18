"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import type { PresentationDocument } from "@/slide-engine/schema";
import { useLocalDeck } from "@/features/presentations/local-store";
import { cloud, CloudError } from "@/features/presentations/cloud-client";

type Props = { id?: string; dark?: boolean; children: (deck: PresentationDocument) => ReactNode };

/**
 * Loads a deck — from the user's account when `id` is given, otherwise the
 * one saved in this browser — and renders `children(deck)`. The render
 * function only runs in the browser, so it may read `window`.
 */
export function DeckGate({ id, dark = false, children }: Props) {
  return id ? <CloudDeck id={id} dark={dark}>{children}</CloudDeck> : <LocalDeck dark={dark}>{children}</LocalDeck>;
}

function Message({ dark, title, text, action }: { dark: boolean; title?: string; text: string; action?: ReactNode }) {
  return (
    <main className={`grid h-screen place-items-center p-6 text-center ${dark ? "bg-black text-white/70" : "bg-[#f4f3f9] text-[#6e6c80]"}`}>
      <section className="max-w-md">
        {title && <h1 className={`m-0 text-[20px] font-extrabold ${dark ? "text-white" : "text-[#25233a]"}`}>{title}</h1>}
        <p role="status" className="text-[13px]">{text}</p>
        {action}
      </section>
    </main>
  );
}

const linkCls = "text-[13px] font-semibold text-[#8c72ff]";

function LocalDeck({ dark, children }: Omit<Props, "id">) {
  const deck = useLocalDeck();
  if (deck === undefined) return <Message dark={Boolean(dark)} text="Loading your deck…" />;
  if (deck === null) return <Message dark={Boolean(dark)} title="No presentation found" text="Create a presentation first, then present or export it from the editor." action={<Link href="/create" className={linkCls}>Create with AI</Link>} />;
  return <>{children(deck)}</>;
}

function CloudDeck({ id, dark, children }: Props & { id: string }) {
  const [deck, setDeck] = useState<PresentationDocument | null>(null);
  const [error, setError] = useState<CloudError | null>(null);

  useEffect(() => {
    let cancelled = false;
    cloud.get(id)
      .then((r) => { if (!cancelled) setDeck(r.document); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof CloudError ? e : new CloudError("UNKNOWN", "Couldn't load this presentation.")); });
    return () => { cancelled = true; };
  }, [id]);

  if (error?.code === "UNAUTHENTICATED") {
    return <Message dark={Boolean(dark)} title="Please sign in" text="This presentation is saved in an account." action={<Link href={`/login?next=${encodeURIComponent(`/editor?id=${id}`)}`} className={linkCls}>Sign in</Link>} />;
  }
  if (error) return <Message dark={Boolean(dark)} title={error.code === "NOT_FOUND" ? "Presentation not found" : "Couldn't load the presentation"} text={error.message} action={<Link href="/" className={linkCls}>Go home</Link>} />;
  if (!deck) return <Message dark={Boolean(dark)} text="Loading your deck…" />;
  return <>{children(deck)}</>;
}
