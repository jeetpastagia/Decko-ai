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
    blurb: "Problem, solution, market, traction and the ask: the story investors expect.",
    motionLabel: "Cinematic · Warp world",
    themeId: "midnight-violet",
    motion: { style: "cinematic", world: "space" },
    slides: [
      { layout: "title", content: { eyebrow: "Pitch deck", title: "Your company name", subtitle: "One sentence: what you do, and for whom." }, notes: "Open with the mission in one sentence." },
      { layout: "cards", content: { eyebrow: "01 / Problem", title: "The problem you solve", items: [
        { label: "Who has it", text: "Describe the people or businesses who feel this problem most.", icon: "users" },
        { label: "What it costs them", text: "The time, money or stress it causes them today.", icon: "clock" },
        { label: "Why fixes fail", text: "Why the ways they deal with it now aren't good enough.", icon: "alert" }] } },
      { layout: "two-column", content: { eyebrow: "02 / Solution", title: "Your solution", leftHeading: "What it does", leftBullets: ["The main thing it does", "What makes it different"], rightHeading: "Why now", rightBullets: ["What changed in the market", "Why you can win"] } },
      { layout: "numbers", content: { eyebrow: "03 / Market", title: "Size of the opportunity", items: [
        { value: "$0B", label: "Total market", text: "Everyone who could buy it. Say where the figure comes from." },
        { value: "$0M", label: "Reachable market", text: "The part your product and channels can serve." },
        { value: "$0M", label: "First target", text: "What you can win in the next few years." }] } },
      { layout: "chart", content: { eyebrow: "04 / Traction", title: "Growth so far", chart: { type: "column", categories: ["Q1", "Q2", "Q3", "Q4"], series: [{ label: "Customers", values: [40, 75, 130, 210] }], note: EXAMPLE_DATA_NOTE } } },
      { layout: "agenda", content: { eyebrow: "05 / Business model", title: "How you make money", items: [
        { label: "Who pays", text: "The customer who buys, and the person who decides." },
        { label: "What they pay", text: "Your price, and how it is charged." },
        { label: "Why they stay", text: "What keeps customers coming back and paying more." }] } },
      { layout: "diagram", content: { eyebrow: "06 / Team", title: "The team", diagram: { type: "org", items: [{ label: "Founder", detail: "Name · background" }, { label: "Co-founder", detail: "Name · background" }, { label: "First hire", detail: "Name · background" }] } } },
      { layout: "stat", content: { eyebrow: "07 / The ask", stat: "$0M", title: "What you're raising", subtitle: "What it unlocks: the milestones this money gets you to." } },
      { layout: "closing", content: { eyebrow: "Thank you", title: "Let's build this together.", subtitle: "Your name · your email or website" } }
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
      { layout: "columns", content: { eyebrow: "01 / About us", title: "Who we are", items: [
        { label: "Mission", text: "Why the company exists, in one or two sentences." },
        { label: "Vision", text: "Where you want to be in five to ten years." },
        { label: "Values", text: "The two or three things your team always stands for." }] } },
      { layout: "cards", content: { eyebrow: "02 / What we do", title: "Our services", items: [
        { label: "Your main service", text: "What it is, and who it is for.", icon: "briefcase" },
        { label: "A second service", text: "What it is, and the result it brings.", icon: "wrench" },
        { label: "Ongoing support", text: "How you stay with clients after the work is done.", icon: "handshake" }] } },
      { layout: "diagram", content: { eyebrow: "03 / How we work", title: "Our process", diagram: { type: "process", items: [{ label: "Listen", detail: "Understand the need" }, { label: "Plan", detail: "Agree the approach" }, { label: "Deliver", detail: "Do the work" }, { label: "Support", detail: "Stay with the client" }] } } },
      { layout: "numbers", content: { eyebrow: "04 / Impact", title: "Our track record", items: [
        { value: "000+", label: "Clients served", text: "Replace with your own number." },
        { value: "00", label: "Years in business", text: "Since the year you started." },
        { value: "00", label: "Team members", text: "The people behind the work." }] } },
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
      { layout: "numbers", content: { eyebrow: "01 / Headlines", title: "The quarter at a glance", items: [
        { value: "+0%", label: "Revenue", text: "Change on last quarter." },
        { value: "000", label: "New customers", text: "Won this quarter." },
        { value: "0%", label: "Margin", text: "After costs." }] } },
      { layout: "chart", content: { eyebrow: "02 / Financial performance", title: "Revenue by month", chart: { type: "line", categories: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"], series: [{ label: "Revenue", values: [120, 132, 128, 150, 162, 175] }, { label: "Target", values: [125, 130, 135, 140, 145, 150] }], valueSuffix: "k", note: EXAMPLE_DATA_NOTE } } },
      { layout: "cards", content: { eyebrow: "03 / Highlights", title: "What went well", items: [
        { label: "Main win", text: "Your most important result this quarter.", icon: "trophy" },
        { label: "Growth", text: "Where the business grew, and why.", icon: "trending-up" },
        { label: "Team", text: "A team achievement worth naming.", icon: "users" }] } },
      { layout: "table", content: { eyebrow: "04 / Key numbers", title: "Results against plan", table: [["Measure", "Plan", "Actual", "Change"], ["Revenue", "—", "—", "—"], ["New customers", "—", "—", "—"], ["Costs", "—", "—", "—"]] } },
      { layout: "two-column", content: { eyebrow: "05 / Risks", title: "Risks and actions", leftHeading: "Risks", leftBullets: ["What could slow you down", "A second risk"], rightHeading: "Actions", rightBullets: ["What you'll do about it", "Who owns it"] } },
      { layout: "agenda", content: { eyebrow: "06 / Next quarter", title: "Our priorities", items: [
        { label: "First priority", text: "What you will do, and how you'll know it worked." },
        { label: "Second priority", text: "What you will do, and who leads it." },
        { label: "Third priority", text: "What you will do, and by when." }] } },
      { layout: "closing", content: { eyebrow: "Questions", title: "Thank you. Questions?", subtitle: "Team or department · date" } }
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
      { layout: "agenda", content: { eyebrow: "01 / Your goals", title: "What we heard", items: [
        { label: "Your main goal", text: "What the client wants to achieve, in their words." },
        { label: "What's in the way", text: "The problem that stops them today." },
        { label: "What success looks like", text: "How they will measure the result." }] } },
      { layout: "columns", content: { eyebrow: "02 / Our solution", title: "How we'll help", items: [
        { label: "Discover", text: "What you'll learn about their needs in the first weeks." },
        { label: "Deliver", text: "The work you'll do, and what they receive." },
        { label: "Support", text: "How you'll help after launch so results last." }] } },
      { layout: "diagram", content: { eyebrow: "03 / Plan", title: "How it will run", diagram: { type: "timeline", items: [{ label: "Week 1", detail: "Kick-off" }, { label: "Week 2–4", detail: "Set-up" }, { label: "Week 5", detail: "Launch" }, { label: "Ongoing", detail: "Support" }] } } },
      { layout: "table", content: { eyebrow: "04 / Investment", title: "Options and pricing", table: [["Option", "Includes", "Price"], ["Starter", "—", "—"], ["Standard", "—", "—"], ["Premium", "—", "—"]] } },
      { layout: "stat", content: { eyebrow: "05 / Expected results", stat: "0×", title: "The result to expect", subtitle: "A target to agree together, and how you'll track it." } },
      { layout: "closing", content: { eyebrow: "Next step", title: "Agree the next step together.", subtitle: "Your name · your email · your phone" } }
    ]
  },
  {
    id: "lesson",
    name: "Lesson",
    category: "Education",
    blurb: "Learning goals, key words, the core idea and a recap for any class.",
    motionLabel: "Smooth · Drift background",
    themeId: "sunrise",
    motion: { style: "smooth", ambient: "drift" },
    slides: [
      { layout: "title", content: { eyebrow: "Lesson", title: "Your lesson title", subtitle: "Core ideas, real-world examples and key takeaways." } },
      { layout: "agenda", content: { eyebrow: "Today", title: "What we'll learn", items: [
        { label: "First learning goal", text: "What students will be able to explain or do." },
        { label: "Second learning goal", text: "What students will be able to explain or do." },
        { label: "Third learning goal", text: "What students will be able to explain or do." }] } },
      { layout: "terms", content: { eyebrow: "01 / Key words", title: "Words to know", items: [
        { label: "First term", text: "Its meaning in one clear sentence." },
        { label: "Second term", text: "Its meaning in one clear sentence." },
        { label: "Third term", text: "Its meaning in one clear sentence." }] } },
      { layout: "two-column", content: { eyebrow: "02 / The key idea", title: "Key concept", leftHeading: "What it is", leftBullets: ["A simple definition", "A detail that matters"], rightHeading: "Why it matters", rightBullets: ["Where it shows up in real life", "Why it's useful to know"] } },
      { layout: "diagram", content: { eyebrow: "03 / Step by step", title: "How it works", diagram: { type: "cycle", items: [{ label: "Step one", detail: "What happens first" }, { label: "Step two", detail: "What it leads to" }, { label: "Step three", detail: "What changes next" }, { label: "Step four", detail: "How it starts again" }] } } },
      { layout: "cards", content: { eyebrow: "04 / Try it", title: "Check your understanding", items: [
        { label: "Explain it", text: "A question that asks students to say it in their own words.", icon: "message" },
        { label: "Spot it", text: "A question about where they see it in everyday life.", icon: "search" },
        { label: "Use it", text: "A short task that puts the idea to work.", icon: "pen" }] } },
      { layout: "quote", content: { title: "One sentence to remember from today.", attribution: "Key takeaway" } },
      { layout: "closing", content: { eyebrow: "Recap", title: "Three things to remember.", subtitle: "Homework or next lesson" } }
    ]
  },
  {
    id: "project-status",
    name: "Project roadmap",
    category: "Reports",
    blurb: "Status, milestones, owners, risks and next steps for your team.",
    motionLabel: "Subtle · Glow background",
    themeId: "forest",
    motion: { style: "subtle", ambient: "glow" },
    slides: [
      { layout: "title", content: { eyebrow: "Project update", title: "Your project name", subtitle: "Plan, milestones and next steps." } },
      { layout: "numbers", content: { eyebrow: "01 / Status", title: "Where we are", items: [
        { value: "0%", label: "Complete", text: "On track, at risk or late: say which." },
        { value: "0 of 0", label: "Milestones met", text: "Name the next one due." },
        { value: "0", label: "Open risks", text: "The ones that need a decision." }] } },
      { layout: "diagram", content: { eyebrow: "02 / Timeline", title: "Key milestones", diagram: { type: "timeline", items: [{ label: "Kick-off", detail: "Date" }, { label: "Design", detail: "Date" }, { label: "Build", detail: "Date" }, { label: "Launch", detail: "Date" }] } } },
      { layout: "table", content: { eyebrow: "03 / Workstreams", title: "Who's doing what", table: [["Workstream", "Owner", "Status"], ["—", "—", "—"], ["—", "—", "—"], ["—", "—", "—"]] } },
      { layout: "two-column", content: { eyebrow: "04 / Risks", title: "Risks and help needed", leftHeading: "Risks", leftBullets: ["What could delay the project", "A second risk"], rightHeading: "Help needed", rightBullets: ["Decisions you need", "People or budget you need"] } },
      { layout: "agenda", content: { eyebrow: "05 / Next steps", title: "Next steps", items: [
        { label: "What happens next", text: "The next piece of work, and its owner." },
        { label: "Then", text: "What follows, and when it's due." },
        { label: "Decision needed", text: "What you need from this group, and by when." }] } },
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
