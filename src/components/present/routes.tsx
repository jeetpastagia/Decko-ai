"use client";

import { DeckGate } from "./DeckGate";
import { Presenter } from "./Presenter";
import { SpeakerView } from "./SpeakerView";
import { PrintDeck } from "./PrintDeck";

/** Client wrappers for the /present, /present/notes and /print pages. */
export function PresentRoute({ id }: { id?: string }) {
  return <DeckGate id={id} dark>{(deck) => <Presenter key={deck.id} deck={deck} cloudId={id} />}</DeckGate>;
}

export function SpeakerRoute({ id }: { id?: string }) {
  return <DeckGate id={id} dark>{(deck) => <SpeakerView key={deck.id} deck={deck} />}</DeckGate>;
}

export function PrintRoute({ id, autoPrint }: { id?: string; autoPrint: boolean }) {
  return <DeckGate id={id}>{(deck) => <PrintDeck key={deck.id} deck={deck} autoPrint={autoPrint} backHref={id ? `/editor?id=${id}` : "/editor"} />}</DeckGate>;
}
