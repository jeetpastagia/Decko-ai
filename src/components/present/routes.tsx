"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { DeckGate } from "./DeckGate";
import { Presenter } from "./Presenter";
import { SpeakerView } from "./SpeakerView";
import { PrintDeck } from "./PrintDeck";
import { samples, type SampleId } from "@/slide-engine/fixtures/sample-decks";

const subscribe = () => () => {};
/** Renders only in the browser (the presenter reads `window`), like DeckGate does for saved decks. */
function BrowserOnly({ children }: { children: () => ReactNode }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <>{children()}</> : <main className="h-screen bg-black" aria-busy="true" />;
}

/** Client wrappers for the /present, /present/notes and /print pages. */
export function PresentRoute({ id, sample }: { id?: string; sample?: SampleId }) {
  const found = sample && samples.find((s) => s.id === sample);
  if (found) return <BrowserOnly>{() => <Presenter deck={found.deck()} exitTo="/" />}</BrowserOnly>;
  return <DeckGate id={id} dark>{(deck) => <Presenter key={deck.id} deck={deck} cloudId={id} />}</DeckGate>;
}

export function SpeakerRoute({ id }: { id?: string }) {
  return <DeckGate id={id} dark>{(deck) => <SpeakerView key={deck.id} deck={deck} />}</DeckGate>;
}

export function PrintRoute({ id, autoPrint }: { id?: string; autoPrint: boolean }) {
  return <DeckGate id={id}>{(deck) => <PrintDeck key={deck.id} deck={deck} autoPrint={autoPrint} backHref={id ? `/editor?id=${id}` : "/editor"} />}</DeckGate>;
}
