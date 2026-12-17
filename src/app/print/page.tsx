"use client";

import { LocalDeckGate } from "@/components/present/LocalDeckGate";
import { PrintDeck } from "@/components/present/PrintDeck";

/** Print / "Save as PDF" view. `?auto=1` opens the print dialog once fonts load. */
export default function PrintPage() {
  return (
    <LocalDeckGate>
      {(deck) => <PrintDeck key={deck.id} deck={deck} autoPrint={new URLSearchParams(window.location.search).get("auto") === "1"} />}
    </LocalDeckGate>
  );
}
