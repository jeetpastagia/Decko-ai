"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { PresentationDocument } from "@/slide-engine/schema";
import { clearLocalDeck, useLocalDeck } from "@/features/presentations/local-store";
import { cloud, CloudError } from "@/features/presentations/cloud-client";
import { useAuth } from "@/features/auth/useAuth";
import { Editor } from "./Editor";

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="grid h-screen place-items-center bg-[var(--ed-app)] p-6 text-center">{children}</main>;
}

const card = "max-w-md rounded-2xl border border-dashed border-[var(--ed-line)] bg-[var(--ed-surface)] p-8";

/** /editor?id=… opens a deck from the user's account; /editor opens the one saved in this browser. */
export function EditorRoute({ id, initialSlide = 0 }: { id?: string; initialSlide?: number }) {
  return id ? <CloudEditor id={id} initialSlide={initialSlide} /> : <LocalEditor initialSlide={initialSlide} />;
}

type Loaded = { deck: PresentationDocument; revision: number; key: number };

function CloudEditor({ id, initialSlide }: { id: string; initialSlide: number }) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<CloudError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    cloud.get(id)
      .then((r) => { if (!cancelled) { setError(null); setLoaded({ deck: r.document, revision: r.revision, key: Date.now() }); } })
      .catch((e: unknown) => {
        if (cancelled) return;
        const err = e instanceof CloudError ? e : new CloudError("UNKNOWN", "Couldn't open this presentation.");
        if (err.code === "UNAUTHENTICATED") router.replace(`/login?next=${encodeURIComponent(`/editor?id=${id}`)}`);
        else setError(err);
      });
    return () => { cancelled = true; };
  }, [id, attempt, router]);

  if (error) {
    return (
      <Shell>
        <section className={card}>
          <h1 className="m-0 text-[20px] font-extrabold text-[var(--ed-ink)]">{error.code === "NOT_FOUND" ? "Presentation not found" : "Couldn't open this presentation"}</h1>
          <p className="text-[13px] text-[var(--ed-muted)]">{error.code === "NOT_FOUND" ? "It may have been deleted, or it belongs to another account." : error.message}</p>
          <div className="flex justify-center gap-3">
            {error.code !== "NOT_FOUND" && <button type="button" onClick={() => setAttempt((a) => a + 1)} className="generate-button">Try again</button>}
            <Link href="/" className="text-[13px] font-semibold text-[var(--ed-accent)]">Go to my presentations</Link>
          </div>
        </section>
      </Shell>
    );
  }
  if (!loaded) return <Shell><p role="status" className="flex items-center gap-2 text-[13px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Opening your presentation…</p></Shell>;

  return (
    <Editor
      key={loaded.key}
      initialDeck={loaded.deck}
      initialSlide={initialSlide}
      target={{ kind: "cloud", id, revision: loaded.revision }}
      onRestored={(deck, revision) => setLoaded({ deck, revision, key: Date.now() })}
    />
  );
}

function LocalEditor({ initialSlide }: { initialSlide: number }) {
  const router = useRouter();
  const deck = useLocalDeck();
  const auth = useAuth();
  const [moving, setMoving] = useState(false);

  if (moving) return <Shell><p role="status" className="flex items-center gap-2 text-[13px] text-[var(--ed-muted)]"><Loader2 size={14} className="animate-spin" /> Opening it from your account…</p></Shell>;

  if (deck === undefined) return <Shell><p role="status" className="text-[13px] text-[var(--ed-muted)]">Loading your deck…</p></Shell>;
  if (deck === null) {
    return (
      <Shell>
        <section className={card}>
          <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[20px] font-extrabold">Nothing to edit yet</h1>
          <p className="text-[13px] text-[var(--ed-muted)]">Create a presentation with AI first, or open one from your presentations.</p>
          <Link href="/create" className="generate-button mx-auto mt-2 inline-flex no-underline">Create with AI</Link>
        </section>
      </Shell>
    );
  }

  const saveToAccount = auth.status === "signed-in"
    ? async (doc: PresentationDocument) => {
      const created = await cloud.create(doc);
      setMoving(true);
      clearLocalDeck(); // it now lives in the account; avoid a duplicate on the home page
      router.push(`/editor?id=${created.id}`);
    }
    : undefined;

  // Keyed by deck id: autosaves of the same deck don't remount (and reset) the editor.
  return <Editor key={deck.id} initialDeck={deck} initialSlide={initialSlide} saveToAccount={saveToAccount} signInHint={auth.status === "signed-out"} />;
}
