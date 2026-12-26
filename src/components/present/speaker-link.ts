/**
 * Where a presented deck comes from, as a query string ("id=…", "sample=pitch",
 * "template=lesson", or "" for the deck saved in this browser). The speaker window
 * loads the same deck from it (D03), and both windows sync on it.
 */
export function deckSource({ cloudId, sample, template }: { cloudId?: string; sample?: string; template?: string }): string {
  if (cloudId) return `id=${encodeURIComponent(cloudId)}`;
  if (sample) return `sample=${encodeURIComponent(sample)}`;
  if (template) return `template=${encodeURIComponent(template)}`;
  return "";
}

/** Opens the speaker's window (notes, next slide, timer) for the same deck. */
export function openSpeakerView(source = ""): Window | null {
  return window.open(source ? `/present/notes?${source}` : "/present/notes", "decko-speaker-view", "popup,width=1200,height=760");
}
