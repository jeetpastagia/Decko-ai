/**
 * "Fix with Copilot" for Check-tab items (v4 Sprint 21): a tip or warning that needs new
 * wording becomes a ready Copilot request for that one slide. The user still sees the
 * preview and applies it. Problems only code or the user can fix (contrast, overlap,
 * fonts, photo size) get no Copilot button; they keep their own fix buttons.
 * The owner's rule holds: a fix never asks the AI to drop points or facts to save space.
 */
import type { Issue, IssueKind } from "./health-check";

const KEEP = "Keep every point, fact and number.";

const fixes: Partial<Record<IssueKind, (issue: Issue) => string>> = {
  overflow: () => `Make the text on this slide fit its boxes by saying the same thing in tighter words or a roomier layout. ${KEEP}`,
  too_many_words: () => `Tighten the wording on this slide so it reads in under 90 words, or move it to a roomier layout. ${KEEP}`,
  too_many_bullets: () => `Rebuild this slide as a clearer layout for its points (numbered list, cards or two columns). ${KEEP}`,
  thin_slide: () => "This slide has very little on it. Add 2–3 specific points that explain its title, using only facts already in the deck.",
  filler_phrase: (i) => `Replace the generic wording on this slide (${quoted(i.message)}) with the specific thing it means. ${KEEP}`,
  overclaim: (i) => `Reword ${quoted(i.message)} on this slide so it doesn't overstate the point. ${KEEP}`,
  repeated_sentence: (i) => `${i.message.replace(/ Cut one, or make this slide add something new\.$/, "")} Rewrite this slide so it adds something new to the story instead of repeating it. Don't change the other slide.`,
  duplicate_title: (i) => `${i.message.replace(/ — consider making each title unique\.$/, ".")} Give this slide a title that says what is different about it.`,
  out_of_order: () => "Check the order of the dates on this slide and put them in time order. Keep every date and point.",
  missing_notes: () => "Write speaker notes for this slide (60–110 words): an opening line, the explanation, an example not on the slide and a link to the next slide.",
  notes_short: () => "Expand this slide's speaker notes to 60–110 words: an opening line, the explanation, an example not on the slide and a link to the next slide.",
  notes_long: () => "Shorten this slide's speaker notes to about 100 words the presenter can say, keeping the example and the link to the next slide.",
  notes_repeat: () => "Rewrite this slide's speaker notes so they add an example, a reason or a short story instead of repeating the slide's text.",
  unsourced_claim: (i) => `${quoted(i.message)} has no source. If the deck doesn't support it, reword it as an example or an estimate instead of a fact. Never invent a source.`,
  unverified_fact: (i) => `${i.message.split(" wasn't found")[0].split(" weren't found")[0]} couldn't be checked against the deck's sources. Reword ${/weren't/.test(i.message) ? "them" : "it"} carefully so nothing is stated as certain without a source. Never invent a source.`
};

/** The first "quoted" phrase in a message, with its quotes. */
function quoted(message: string): string {
  return /"[^"]+"/.exec(message)?.[0] ?? "the flagged wording";
}

/** The Copilot request for this item, or null when the Copilot can't fix it. */
export function copilotFixFor(issue: Issue): string | null {
  const make = fixes[issue.kind];
  // A chart without a note: the Copilot edits text, not a chart's source note.
  if (!make || (issue.kind === "unsourced_claim" && !/"[^"]+"/.test(issue.message))) return null;
  return make(issue).slice(0, 480);
}
