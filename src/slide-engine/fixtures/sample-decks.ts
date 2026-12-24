/**
 * Sample decks for Home (owner review 2026-12-24, item 03): one per common use,
 * each showing Decko's motion identity (a motion style, background or 3D world).
 * Built through the layout catalog, so they always match the schema. Names are
 * made up and numbers are labelled as examples: samples never state facts.
 */
import { buildSlide } from "../layouts";
import { sequentialIds } from "../ids";
import type { DeckMotion, PresentationDocument } from "../schema";
import { createDemoDeck } from "./demo-deck";

export type SampleId = "demo" | "pitch" | "lesson" | "sales" | "report";
export type Sample = { id: SampleId; label: string; blurb: string; deck: () => PresentationDocument };

const stamp = "2026-01-01T00:00:00.000Z";
const base = (id: string, title: string, themeId: string, motion: DeckMotion) =>
  ({ schemaVersion: 1 as const, id, title, aspectRatio: "16:9" as const, themeId, locale: "en", createdAt: stamp, updatedAt: stamp, motion });

function pitchDeck(): PresentationDocument {
  const id = sequentialIds("pitch_");
  return {
    ...base("sample_pitch", "Brightleaf: Fresh Food, Zero Waste", "forest", { style: "cinematic", world: "space" }),
    slides: [
      buildSlide("title", { eyebrow: "Sample pitch deck", title: "Brightleaf", subtitle: "Fresh food from local farms, with zero packaging waste." }, id, { speakerNotes: "Open with the mission in one sentence.", sources: [] }),
      buildSlide("bullets", { eyebrow: "01 / Problem", title: "Fresh food creates a lot of waste", bullets: ["Single-use packaging on every order", "Produce spoils before it's sold", "Farmers lose margin to middlemen"] }, id),
      buildSlide("two-column", { title: "Our solution", leftHeading: "For shoppers", leftBullets: ["Weekly boxes in reusable crates", "Picked the day before delivery", "Return crates at the door"], rightHeading: "For farmers", rightBullets: ["Orders known in advance", "Fair, direct pricing", "Less unsold produce"] }, id),
      buildSlide("stat", { eyebrow: "02 / Traction (example figure)", stat: "1,200", title: "Boxes delivered in the pilot", subtitle: "Example number for this sample deck." }, id),
      buildSlide("bullets", { eyebrow: "03 / Business model", title: "How we make money", bullets: ["Subscription boxes, weekly or fortnightly", "Small crate deposit, fully refundable", "Partner shelf space for local brands"] }, id),
      buildSlide("closing", { eyebrow: "The ask", title: "Join us in growing a waste-free food system.", subtitle: "Sample deck made with Decko AI." }, id)
    ]
  };
}

function lessonDeck(): PresentationDocument {
  const id = sequentialIds("lesson_");
  return {
    ...base("sample_lesson", "How Photosynthesis Works", "sunrise", { style: "smooth", ambient: "drift" }),
    slides: [
      buildSlide("title", { eyebrow: "Sample lesson", title: "How Photosynthesis Works", subtitle: "How plants turn light into food, step by step." }, id),
      buildSlide("bullets", { eyebrow: "01 / The idea", title: "Plants make their own food", bullets: ["They take in light, water and carbon dioxide", "They make sugar for energy", "They release oxygen into the air"] }, id),
      buildSlide("section", { eyebrow: "02", title: "Inside the leaf", subtitle: "Where the work happens." }, id),
      buildSlide("two-column", { title: "Two stages", leftHeading: "Light reactions", leftBullets: ["Happen in the thylakoids", "Use light to split water", "Release oxygen"], rightHeading: "Calvin cycle", rightBullets: ["Happens in the stroma", "Uses carbon dioxide", "Builds sugar"] }, id),
      buildSlide("quote", { title: "Almost every meal you eat started as sunlight.", attribution: "A way to remember it" }, id),
      buildSlide("closing", { eyebrow: "Recap", title: "Light + water + CO₂ → sugar + oxygen", subtitle: "Sample lesson made with Decko AI." }, id)
    ]
  };
}

function salesDeck(): PresentationDocument {
  const id = sequentialIds("sales_");
  return {
    ...base("sample_sales", "Proposal: Faster Support for Northwind", "ocean", { style: "smooth", world: "orbit" }),
    slides: [
      buildSlide("title", { eyebrow: "Sample sales proposal", title: "Faster support for Northwind", subtitle: "A proposal to cut waiting times for your customers." }, id),
      buildSlide("bullets", { eyebrow: "01 / What we heard", title: "Your needs", bullets: ["Customers wait too long for answers", "The team repeats the same replies", "No clear view of busy times"] }, id),
      buildSlide("two-column", { title: "Our approach", leftHeading: "First 30 days", leftBullets: ["Set up a shared help centre", "Ready-made answers for top questions"], rightHeading: "Next 60 days", rightBullets: ["Smart routing to the right person", "Weekly reports on busy hours"] }, id),
      buildSlide("stat", { eyebrow: "02 / Goal (example target)", stat: "2×", title: "Faster first reply", subtitle: "Example target to agree together." }, id),
      buildSlide("closing", { eyebrow: "Next step", title: "A 30-minute call to plan the pilot.", subtitle: "Sample proposal made with Decko AI." }, id)
    ]
  };
}

function reportDeck(): PresentationDocument {
  const id = sequentialIds("report_");
  return {
    ...base("sample_report", "Quarterly Report: Q3 Review", "graphite", { style: "subtle", world: "path" }),
    slides: [
      buildSlide("title", { eyebrow: "Sample quarterly report", title: "Q3 Review", subtitle: "Performance, highlights and the outlook for Q4." }, id),
      buildSlide("stat", { eyebrow: "01 / Headline (example figure)", stat: "+18%", title: "Growth in active customers", subtitle: "Example number for this sample deck." }, id),
      buildSlide("bullets", { eyebrow: "02 / Highlights", title: "What went well", bullets: ["Launched the new mobile app", "Opened two regional offices", "Improved delivery times"] }, id),
      buildSlide("two-column", { title: "Risks and actions", leftHeading: "Risks", leftBullets: ["Rising supplier costs", "Hiring is slower than planned"], rightHeading: "Actions", rightBullets: ["Renegotiate two key contracts", "Add a referral programme"] }, id),
      buildSlide("closing", { eyebrow: "Q4 focus", title: "Grow steadily, spend wisely.", subtitle: "Sample report made with Decko AI." }, id)
    ]
  };
}

export const samples: Sample[] = [
  { id: "demo", label: "Decko demo", blurb: "What Decko can do", deck: createDemoDeck },
  { id: "pitch", label: "Pitch deck", blurb: "Startup story · Warp world", deck: pitchDeck },
  { id: "lesson", label: "Lesson", blurb: "Teach a topic · Drift background", deck: lessonDeck },
  { id: "sales", label: "Sales proposal", blurb: "Win the client · Carousel world", deck: salesDeck },
  { id: "report", label: "Report", blurb: "Quarter in review · Mosaic world", deck: reportDeck }
];
