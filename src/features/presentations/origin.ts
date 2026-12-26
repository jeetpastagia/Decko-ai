import type { PresentationDocument } from "@/slide-engine/schema";

/** Badge for a deck preview: only decks the AI wrote say "AI generated" (v4, D11). */
export function originBadge(deck: Pick<PresentationDocument, "origin">): string {
  switch (deck.origin) {
    case "ai": return "AI GENERATED";
    case "redesign": return "AI REDESIGN";
    case "template": return "FROM A TEMPLATE";
    default: return "YOUR DECK";
  }
}

/** The "check the facts" reminder only applies to text the AI wrote. */
export const aiWrote = (deck: Pick<PresentationDocument, "origin">) => deck.origin === "ai" || deck.origin === "redesign";
