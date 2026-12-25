"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { DeckGate } from "./DeckGate";
import { Presenter } from "./Presenter";
import { SpeakerView } from "./SpeakerView";
import { PrintDeck } from "./PrintDeck";
import { samples, type SampleId } from "@/slide-engine/fixtures/sample-decks";
import { getTemplate, templateDeck, type TemplateId } from "@/features/templates/catalog";

const subscribe = () => () => {};
/** Renders only in the browser (the presenter reads `window`), like DeckGate does for saved decks. */
function BrowserOnly({ children }: { children: () => ReactNode }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <>{children()}</> : <main className="h-screen bg-black" aria-busy="true" />;
}

/** Client wrappers for the /present, /present/notes and /print pages. */
export function PresentRoute({ id, sample, template }: { id?: string; sample?: SampleId; template?: TemplateId }) {
  const found = sample && samples.find((s) => s.id === sample);
  const tpl = getTemplate(template);
  if (tpl) return <BrowserOnly>{() => <Presenter deck={templateDeck(tpl)} exitTo="/templates" />}</BrowserOnly>;
  if (found) return <BrowserOnly>{() => <Presenter deck={found.deck()} exitTo="/" />}</BrowserOnly>;
  return <DeckGate id={id} dark>{(deck) => <Presenter key={deck.id} deck={deck} cloudId={id} />}</DeckGate>;
}

export function SpeakerRoute({ id }: { id?: string }) {
  return <DeckGate id={id} dark>{(deck) => <SpeakerView key={deck.id} deck={deck} exitHref={id ? `/editor?id=${encodeURIComponent(id)}` : "/editor"} />}</DeckGate>;
}

export function PrintRoute({ id, autoPrint }: { id?: string; autoPrint: boolean }) {
  return <DeckGate id={id}>{(deck) => <PrintDeck key={deck.id} deck={deck} autoPrint={autoPrint} backHref={id ? `/editor?id=${id}` : "/editor"} />}</DeckGate>;
}
