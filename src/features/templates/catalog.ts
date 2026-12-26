/**
 * Purpose templates (v3 Sprint 14, UI design PDF page 6). Each is a ready slide
 * structure with its own theme, motion style and 3D world or living background,
 * so Decko's motion identity comes with it. Text on the slides says what to put
 * there; numbers are clearly marked as example data. Built through the layout
 * catalog, so templates always match the schema.
 */
import { buildSlide, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { newId, sequentialIds } from "@/slide-engine/ids";
import { EXAMPLE_DATA_NOTE } from "@/features/editing/operations";
import { directMotion } from "@/features/motion/director";
import { normalizePresentation } from "@/slide-engine/schema/normalize";
import { SCHEMA_VERSION, type DeckMotion, type PresentationDocument } from "@/slide-engine/schema";

export const templateIds = ["startup-pitch", "company-profile", "corporate-report", "sales-proposal", "lesson", "project-status"] as const;
export type TemplateId = (typeof templateIds)[number];

export const templateCategories = ["Business", "Pitch decks", "Education", "Reports"] as const;
export type TemplateCategory = (typeof templateCategories)[number];

type TemplateSlide = { layout: LayoutId; content: SlideContent; notes?: string };

export type Template = {
  id: TemplateId;
  name: string;
  category: TemplateCategory;
  /** One line for the gallery card. */
  blurb: string;
  /** Shown on the card: the motion that comes with it. */
  motionLabel: string;
  themeId: string;
  motion: DeckMotion;
  slides: TemplateSlide[];
};


export const templates: Template[] = [
  {
    id: "startup-pitch",
    name: "Startup pitch",
    category: "Pitch decks",
    blurb: "Problem, solution, traction and the ask: the story investors expect.",
    motionLabel: "Cinematic · Warp world",
    themeId: "midnight-violet",
    motion: { style: "cinematic", world: "space" },
    slides: [
      { layout: "title", content: { eyebrow: "Pitch deck", title: "Your company name", subtitle: "One sentence: what you do, and for whom." }, notes: "Open with the mission in one sentence." },
      { layout: "bullets", content: { eyebrow: "01 / Problem", title: "The problem you solve", bullets: ["Who has this problem", "How they deal with it today", "Why that isn't good enough"] } },
      { layout: "two-column", content: { eyebrow: "02 / Solution", title: "Your solution", leftHeading: "What it does", leftBullets: ["The main thing it does", "What makes it different"], rightHeading: "Why now", rightBullets: ["What changed in the market", "Why you can win"] } },
      { layout: "stat", content: { eyebrow: "03 / Market", stat: "$0B", title: "Size of your market", subtitle: "Replace with your figure and say where it comes from." } },
      { layout: "chart", content: { eyebrow: "04 / Traction", title: "Growth so far", chart: { type: "column", categories: ["Q1", "Q2", "Q3", "Q4"], series: [{ label: "Customers", values: [40, 75, 130, 210] }], note: EXAMPLE_DATA_NOTE } } },
      { layout: "bullets", content: { eyebrow: "05 / Business model", title: "How you make money", bullets: ["Who pays, and for what", "Price and how it's charged", "What keeps customers coming back"] } },
      { layout: "diagram", content: { eyebrow: "06 / Team", title: "The team", diagram: { type: "org", items: [{ label: "Founder", detail: "Name · background" }, { label: "Co-founder", detail: "Name · background" }, { label: "First hire", detail: "Name · background" }] } } },
      { layout: "closing", content: { eyebrow: "The ask", title: "What you're raising, and what it unlocks.", subtitle: "Your name · your email or website" } }
    ]
  },
  {
    id: "company-profile",
    name: "Company profile",
    category: "Business",
    blurb: "Who you are, what you do and the value you create.",
    motionLabel: "Smooth · Aurora background",
    themeId: "paper-light",
    motion: { style: "smooth", ambient: "aurora" },
    slides: [
      { layout: "title", content: { eyebrow: "Company profile", title: "Your company name", subtitle: "Who you are, what you do, and the value you create." } },
      { layout: "bullets", content: { eyebrow: "01 / About us", title: "Who we are", bullets: ["When and where you started", "What you do today", "Who you work with"] } },
      { layout: "photo", content: { eyebrow: "02 / What we do", title: "Our work", bullets: ["Your main service or product", "A second one", "What customers value most"], imageQuery: "modern office team" } },
      { layout: "diagram", content: { eyebrow: "03 / How we work", title: "Our process", diagram: { type: "process", items: [{ label: "Listen", detail: "Understand the need" }, { label: "Plan", detail: "Agree the approach" }, { label: "Deliver", detail: "Do the work" }, { label: "Support", detail: "Stay with the client" }] } } },
      { layout: "stat", content: { eyebrow: "04 / Impact", stat: "000+", title: "Clients served", subtitle: "Replace with your own number." } },
      { layout: "quote", content: { title: "Add a short quote from a happy client here.", attribution: "Client name, company" } },
      { layout: "closing", content: { eyebrow: "Let's talk", title: "How we can work together.", subtitle: "Your website · your email · your phone" } }
    ]
  },
  {
    id: "corporate-report",
    name: "Quarterly report",
    category: "Reports",
    blurb: "Results, highlights, risks and the outlook in one clear story.",
    motionLabel: "Subtle · Path world",
    themeId: "graphite",
    motion: { style: "subtle", world: "path" },
    slides: [
      { layout: "title", content: { eyebrow: "Quarterly report", title: "Q_ results and business update", subtitle: "Performance, highlights and the outlook for next quarter." } },
      { layout: "stat", content: { eyebrow: "01 / Headline", stat: "+0%", title: "Your headline result", subtitle: "Replace with your main number and what it means." } },
      { layout: "chart", content: { eyebrow: "02 / Financial performance", title: "Revenue by month", chart: { type: "line", categories: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"], series: [{ label: "Revenue", values: [120, 132, 128, 150, 162, 175] }, { label: "Target", values: [125, 130, 135, 140, 145, 150] }], valueSuffix: "k", note: EXAMPLE_DATA_NOTE } } },
      { layout: "bullets", content: { eyebrow: "03 / Highlights", title: "What went well", bullets: ["Your biggest win this quarter", "A second highlight", "A third highlight"] } },
      { layout: "table", content: { eyebrow: "04 / Key numbers", title: "Results against plan", table: [["Measure", "Plan", "Actual", "Change"], ["Revenue", "—", "—", "—"], ["New customers", "—", "—", "—"], ["Costs", "—", "—", "—"]] } },
      { layout: "two-column", content: { eyebrow: "05 / Risks", title: "Risks and actions", leftHeading: "Risks", leftBullets: ["What could slow you down", "A second risk"], rightHeading: "Actions", rightBullets: ["What you'll do about it", "Who owns it"] } },
      { layout: "closing", content: { eyebrow: "Next quarter", title: "Your focus for the quarter ahead.", subtitle: "Team or department · date" } }
    ]
  },
  {
    id: "sales-proposal",
    name: "Sales proposal",
    category: "Business",
    blurb: "A tailored offer: their goals, your solution and the results to expect.",
    motionLabel: "Smooth · Orbit world",
    themeId: "ocean",
    motion: { style: "smooth", world: "orbit" },
    slides: [
      { layout: "title", content: { eyebrow: "Proposal", title: "A proposal for your client's name", subtitle: "A tailored solution to meet their goals." } },
      { layout: "bullets", content: { eyebrow: "01 / Your goals", title: "What we heard", bullets: ["The client's main goal", "What's in the way today", "What success looks like for them"] } },
      { layout: "two-column", content: { eyebrow: "02 / Our solution", title: "How we'll help", leftHeading: "What we'll do", leftBullets: ["First part of the work", "Second part of the work"], rightHeading: "What you get", rightBullets: ["The main result", "A second benefit"] } },
      { layout: "diagram", content: { eyebrow: "03 / Plan", title: "How it will run", diagram: { type: "timeline", items: [{ label: "Week 1", detail: "Kick-off" }, { label: "Week 2–4", detail: "Set-up" }, { label: "Week 5", detail: "Launch" }, { label: "Ongoing", detail: "Support" }] } } },
      { layout: "table", content: { eyebrow: "04 / Investment", title: "Options and pricing", table: [["Option", "Includes", "Price"], ["Starter", "—", "—"], ["Standard", "—", "—"], ["Premium", "—", "—"]] } },
      { layout: "stat", content: { eyebrow: "05 / Expected results", stat: "0×", title: "The result to expect", subtitle: "A target to agree together." } },
      { layout: "closing", content: { eyebrow: "Next step", title: "Agree the next step together.", subtitle: "Your name · your email · your phone" } }
    ]
  },
  {
    id: "lesson",
    name: "Lesson",
    category: "Education",
    blurb: "Core ideas, real-world examples and key takeaways for any class.",
    motionLabel: "Smooth · Drift background",
    themeId: "sunrise",
    motion: { style: "smooth", ambient: "drift" },
    slides: [
      { layout: "title", content: { eyebrow: "Lesson", title: "Your lesson title", subtitle: "Core ideas, real-world examples and key takeaways." } },
      { layout: "bullets", content: { eyebrow: "Today", title: "What we'll learn", bullets: ["First learning goal", "Second learning goal", "Third learning goal"] } },
      { layout: "section", content: { eyebrow: "01", title: "The key idea", subtitle: "Explain it in one sentence." } },
      { layout: "two-column", content: { title: "Key concept", leftHeading: "What it is", leftBullets: ["A simple definition", "A detail that matters"], rightHeading: "Why it matters", rightBullets: ["Where it shows up", "Why it's useful to know"] } },
      { layout: "photo", content: { eyebrow: "02 / In practice", title: "A real-world example", bullets: ["Where you can see it", "What happens, step by step"], imageQuery: "students classroom" } },
      { layout: "diagram", content: { eyebrow: "03 / Step by step", title: "How it works", diagram: { type: "cycle", items: [{ label: "Step one" }, { label: "Step two" }, { label: "Step three" }, { label: "Step four" }] } } },
      { layout: "quote", content: { title: "One sentence to remember from today.", attribution: "Key takeaway" } },
      { layout: "closing", content: { eyebrow: "Recap", title: "Three things to remember.", subtitle: "Homework or next lesson" } }
    ]
  },
  {
    id: "project-status",
    name: "Project roadmap",
    category: "Reports",
    blurb: "Plan, milestones, status and next steps for your team.",
    motionLabel: "Subtle · Glow background",
    themeId: "forest",
    motion: { style: "subtle", ambient: "glow" },
    slides: [
      { layout: "title", content: { eyebrow: "Project update", title: "Your project name", subtitle: "Plan, milestones and next steps." } },
      { layout: "stat", content: { eyebrow: "01 / Status", stat: "0%", title: "Complete so far", subtitle: "On track, at risk or late: say which, and why." } },
      { layout: "diagram", content: { eyebrow: "02 / Timeline", title: "Key milestones", diagram: { type: "timeline", items: [{ label: "Kick-off", detail: "Date" }, { label: "Design", detail: "Date" }, { label: "Build", detail: "Date" }, { label: "Launch", detail: "Date" }] } } },
      { layout: "table", content: { eyebrow: "03 / Workstreams", title: "Who's doing what", table: [["Workstream", "Owner", "Status"], ["—", "—", "—"], ["—", "—", "—"], ["—", "—", "—"]] } },
      { layout: "two-column", content: { eyebrow: "04 / Risks", title: "Risks and help needed", leftHeading: "Risks", leftBullets: ["What could delay the project", "A second risk"], rightHeading: "Help needed", rightBullets: ["Decisions you need", "People or budget you need"] } },
      { layout: "bullets", content: { eyebrow: "05 / Next steps", title: "Next steps", bullets: ["What happens next", "Who does it", "By when"] } },
      { layout: "closing", content: { eyebrow: "Questions", title: "Thank you. Questions?", subtitle: "Project lead · team" } }
    ]
  }
];

export function getTemplate(id: string | null | undefined): Template | undefined {
  return templates.find((t) => t.id === id);
}

/**
 * The template as a deck, ready to present or edit. `fresh` gives new unique ids
 * (for a deck the user keeps); otherwise ids are stable (previews).
 */
export function templateDeck(template: Template, { fresh = false }: { fresh?: boolean } = {}): PresentationDocument {
  const id = fresh ? () => newId("el") : sequentialIds(`${template.id}_`);
  const stamp = fresh ? new Date().toISOString() : "2026-01-01T00:00:00.000Z";
  const slides = template.slides.map((s) => {
    const slide = buildSlide(s.layout, s.content, id, { speakerNotes: s.notes ?? "", sources: [] });
    if (fresh) slide.id = newId("sl");
    return slide;
  });
  const doc = normalizePresentation({
    schemaVersion: SCHEMA_VERSION,
    id: fresh ? newId("deck") : `template_${template.id}`,
    title: template.name,
    origin: "template",
    aspectRatio: "16:9",
    themeId: template.themeId,
    locale: "en",
    slides,
    createdAt: stamp,
    updatedAt: stamp,
    motion: template.motion
  });
  return directMotion(doc, template.motion.style);
}

/** Slide-by-slide structure for the AI outline, so a deck made with AI follows the template. */
export function templateStructure(template: Template): { position: number; role: string; layout: LayoutId }[] {
  return template.slides.map((s, i) => ({
    position: i + 1,
    role: [s.content.eyebrow?.replace(/^\d+\s*\/\s*/, ""), s.content.title].filter(Boolean).join(": "),
    layout: s.layout
  }));
}
