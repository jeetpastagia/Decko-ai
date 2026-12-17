/**
 * Demo deck built through the layout catalog, so it always matches the schema.
 * Used on the dashboard and as a test fixture. Clearly labelled as a demo in the UI.
 */
import { buildSlide } from "../layouts";
import { sequentialIds } from "../ids";
import type { PresentationDocument } from "../schema";

export function createDemoDeck(): PresentationDocument {
  const id = sequentialIds("demo_");
  const stamp = "2026-01-01T00:00:00.000Z";
  return {
    schemaVersion: 1,
    id: "demo_deck",
    title: "The Future of Better Ideas",
    aspectRatio: "16:9",
    themeId: "midnight-violet",
    locale: "en",
    createdAt: stamp,
    updatedAt: stamp,
    slides: [
      buildSlide("title", {
        eyebrow: "A Decko AI demo",
        title: "The Future of Better Ideas",
        subtitle: "Turn complex thoughts into clear, compelling stories."
      }, id, { speakerNotes: "Welcome everyone. This deck shows what Decko AI can build from one idea.", sources: [] }),
      buildSlide("bullets", {
        eyebrow: "01 / The challenge",
        title: "Good ideas deserve better slides",
        bullets: [
          "Too much time goes into formatting",
          "Too little time goes into the story",
          "Decko helps people focus on the message"
        ]
      }, id),
      buildSlide("section", { eyebrow: "02", title: "From blank page to clear story", subtitle: "A four-step approach that keeps the narrative first." }, id),
      buildSlide("two-column", {
        title: "Old way vs. Decko way",
        leftHeading: "Without Decko",
        leftBullets: ["Start from an empty slide", "Fight with alignment", "Rewrite for every audience"],
        rightHeading: "With Decko",
        rightBullets: ["Start from an outline", "Layouts handled for you", "Adapt tone in one step"]
      }, id),
      buildSlide("stat", {
        eyebrow: "03 / The payoff",
        stat: "4×",
        title: "Faster from idea to first draft",
        subtitle: "Illustrative target for the MVP, not a measured result."
      }, id),
      buildSlide("quote", { title: "Clarity is a design choice.", attribution: "Decko design principle" }, id),
      buildSlide("closing", { eyebrow: "Make something meaningful", title: "Your next great idea starts here.", subtitle: "Decko AI · Ideas, beautifully presented." }, id)
    ]
  };
}
