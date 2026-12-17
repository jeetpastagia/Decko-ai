"use client";

import { LocalDeckGate } from "@/components/present/LocalDeckGate";
import { Presenter } from "@/components/present/Presenter";

/** Full-screen audience view. `?slide=N` starts at slide N. */
export default function PresentPage() {
  return <LocalDeckGate dark>{(deck) => <Presenter key={deck.id} deck={deck} />}</LocalDeckGate>;
}
