"use client";

import { LocalDeckGate } from "@/components/present/LocalDeckGate";
import { SpeakerView } from "@/components/present/SpeakerView";

/** Speaker's window: notes, next slide and timer, synced with /present. */
export default function SpeakerNotesPage() {
  return <LocalDeckGate dark>{(deck) => <SpeakerView key={deck.id} deck={deck} />}</LocalDeckGate>;
}
