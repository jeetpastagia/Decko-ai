/**
 * AI Copilot (v3 Sprint 15, ADR-034): "say what should change" for the whole deck,
 * one slide or the selected object. Same pattern as the AI motion plan:
 *  1. the browser describes the deck in plain text (refs like "t3", never ids);
 *  2. the AI answers with a list of proposed changes (`AICopilotPlan`);
 *  3. `cleanCopilotPlan` (server) keeps only changes that fit the request and scope;
 *  4. the server builds any new or rewritten slides (`CopilotPlan`);
 *  5. `resolveCopilot` (browser) turns the changes the user ticked into editing
 *     operations, shown as a preview and applied as ONE undo step.
 * Text edits keep the slide's design (positions, fonts, colours, motion).
 */
import { z } from "zod";
import { AISlide } from "@/features/generation/schemas";
import { slideToContent, SlideContent } from "@/slide-engine/layouts";
import { libraryModels, Slide as SlideSchema, WorldKind, type PresentationDocument, type SlideElement, type TextElement } from "@/slide-engine/schema";
import { applyOperation, OperationError, type Operation } from "@/features/editing/operations";
import { modelName } from "@/features/models/catalog";

export const MAX_COPILOT_SLIDES = 100;
export const MAX_COPILOT_TEXTS = 16;
/** New slides one request may add (next-slide ideas, "add a competitor slide"). */
export const MAX_ADDED_SLIDES = 8;
export const MAX_COPILOT_CHANGES = 120;

export const copilotScopes = ["deck", "slide", "selection"] as const;
export type CopilotScope = (typeof copilotScopes)[number];
export const copilotActions = ["edit", "rewrite", "add", "delete", "model"] as const;
export type CopilotAction = (typeof copilotActions)[number];
const textRoles = ["title", "subtitle", "body", "list", "label", "caption"] as const;

const Ref = z.string().regex(/^t\d{1,2}$/);

/** The deck's topic, audience, tone and language (from the create form). Shared with the Critic. */
export const DeckContext = z.object({
  topic: z.string().trim().max(1000).default(""),
  audience: z.string().trim().max(100).default("General audience"),
  tone: z.string().trim().max(60).default("Clear and professional"),
  language: z.string().trim().min(2).max(40).default("English")
});

/** One slide described in plain text for the AI (refs, never ids). Shared with the Critic. */
export const DeckSlide = z.object({
  layout: z.string().max(30),
  notes: z.string().max(2000).default(""),
  texts: z.array(z.object({ ref: Ref, role: z.enum(textRoles), text: z.string().max(1200) })).max(MAX_COPILOT_TEXTS),
  /** Non-text things on the slide, described in words (photos, charts, 3D models). */
  visuals: z.array(z.string().max(200)).max(10).default([]),
  /** The slide's chart, diagram or table data, so a rewrite can keep it. */
  data: z.object({ chart: SlideContent.shape.chart, diagram: SlideContent.shape.diagram, table: SlideContent.shape.table }).optional(),
  /** How many sources the slide cites (the Critic checks claims against this). */
  sources: z.number().int().min(0).max(50).default(0)
});

/** Body of POST /api/generations/copilot. */
export const CopilotRequest = z
  .object({
    instruction: z.string().trim().min(2, "Say what should change.").max(500),
    scope: z.enum(copilotScopes).default("deck"),
    /** 1-based slide the user is looking at ("this slide"). */
    currentSlide: z.number().int().min(1),
    /** Text box selected on the current slide (scope "selection"). */
    selection: Ref.optional(),
    context: DeckContext,
    deckTitle: z.string().trim().max(200).default(""),
    slides: z.array(DeckSlide).min(1).max(MAX_COPILOT_SLIDES)
  })
  .refine((r) => r.currentSlide <= r.slides.length, { message: "currentSlide must point into slides", path: ["currentSlide"] })
  .refine((r) => r.scope !== "selection" || Boolean(r.selection), { message: "selection is needed for this scope", path: ["selection"] });
export type CopilotRequest = z.infer<typeof CopilotRequest>;

/** What the model answers. Lenient; `cleanCopilotPlan` decides what is kept. */
export const AICopilotPlan = z.object({
  summary: z.string(),
  /** 3D world for the deck when the user asks for one ("keep" = unchanged). */
  world: z.enum([...WorldKind.options, "keep"]).optional(),
  /** Set when the whole deck was translated: the new language's English name. */
  language: z.string().optional(),
  changes: z.array(
    z.object({
      action: z.enum(copilotActions),
      /** 1-based slide; for "add", the slide the new one goes after (0 = at the start). */
      slide: z.number(),
      why: z.string().optional(),
      texts: z.array(z.object({ ref: z.string(), text: z.string() })).optional(),
      notes: z.string().optional(),
      newSlide: AISlide.optional(),
      model: z.enum(libraryModels).optional()
    })
  )
});
export type AICopilotPlan = z.infer<typeof AICopilotPlan>;
type AIChange = AICopilotPlan["changes"][number];

/** A change after cleaning: still AI content (the server builds slides from it). */
export type CleanChange = {
  action: CopilotAction;
  slide: number;
  why: string;
  texts?: { ref: string; text: string }[];
  notes?: string;
  newSlide?: AISlide;
  model?: (typeof libraryModels)[number];
};
export type CleanPlan = { summary: string; world?: z.infer<typeof WorldKind>; language?: string; changes: CleanChange[] };

/** What the browser gets: rewritten, added and 3D slides already built. */
export const CopilotChange = z.object({
  action: z.enum(copilotActions),
  slide: z.number().int().min(0),
  why: z.string().max(240),
  texts: z.array(z.object({ ref: Ref, text: z.string().max(2000) })).max(MAX_COPILOT_TEXTS).optional(),
  notes: z.string().max(2000).optional(),
  newSlide: SlideSchema.optional(),
  /** Safety notes (Sprint 21): numbers the change adds or drops. */
  warnings: z.array(z.string().max(200)).max(4).optional(),
  /** True = the change starts unticked: it has numbers that aren't in the deck. */
  review: z.boolean().optional()
});
export type CopilotChange = z.infer<typeof CopilotChange>;
export const CopilotPlan = z.object({
  summary: z.string().max(240),
  world: WorldKind.optional(),
  language: z.string().max(40).optional(),
  changes: z.array(CopilotChange).max(MAX_COPILOT_CHANGES)
});
export type CopilotPlan = z.infer<typeof CopilotPlan>;

const clip = (value: string | undefined, max: number) => {
  const v = (value ?? "").replace(/\r\n/g, "\n").trim();
  return v ? v.slice(0, max) : undefined;
};

/**
 * Keeps only changes that make sense for this deck and scope:
 * slides and refs must exist; one change per slide (plus added slides);
 * at least one slide stays; "this slide" and "selected object" never touch anything else.
 */
export function cleanCopilotPlan(input: CopilotRequest, plan: AICopilotPlan): CleanPlan {
  const total = input.slides.length;
  const current = input.currentSlide;
  const touched = new Set<number>();
  const changes: CleanChange[] = [];
  let adds = 0;
  let deletes = 0;

  for (const raw of plan.changes as AIChange[]) {
    if (changes.length >= MAX_COPILOT_CHANGES) break;
    const n = Math.round(raw.slide);
    const why = clip(raw.why, 240) ?? "";

    if (raw.action === "add") {
      if (n < 0 || n > total || !raw.newSlide || adds >= MAX_ADDED_SLIDES) continue;
      if (input.scope === "selection" || (input.scope === "slide" && n !== current)) continue;
      changes.push({ action: "add", slide: n, why, newSlide: raw.newSlide });
      adds++;
      continue;
    }

    if (n < 1 || n > total || touched.has(n)) continue;
    if (input.scope !== "deck" && n !== current) continue;
    const described = input.slides[n - 1];

    if (raw.action === "edit") {
      const allowed = new Map(described.texts.map((t) => [t.ref, t.text]));
      const seen = new Set<string>();
      const texts = (raw.texts ?? [])
        .map((t) => ({ ref: t.ref.trim(), text: clip(t.text, 2000) ?? "" }))
        .filter((t) => {
          if (!t.text || !allowed.has(t.ref) || seen.has(t.ref) || allowed.get(t.ref) === t.text) return false;
          if (input.scope === "selection" && t.ref !== input.selection) return false;
          seen.add(t.ref);
          return true;
        });
      const notes = input.scope === "selection" ? undefined : clip(raw.notes, 2000);
      const notesChanged = notes !== undefined && notes !== described.notes.trim();
      if (!texts.length && !notesChanged) continue;
      changes.push({ action: "edit", slide: n, why, ...(texts.length ? { texts } : {}), ...(notesChanged ? { notes } : {}) });
    } else if (input.scope === "selection") {
      continue; // a selected object is only ever edited in place
    } else if (raw.action === "rewrite") {
      if (!raw.newSlide) continue;
      changes.push({ action: "rewrite", slide: n, why, newSlide: raw.newSlide });
    } else if (raw.action === "model") {
      if (!raw.model) continue;
      changes.push({ action: "model", slide: n, why, model: raw.model, ...(raw.newSlide ? { newSlide: raw.newSlide } : {}) });
    } else if (raw.action === "delete") {
      if (input.scope !== "deck" || deletes >= total - 1) continue;
      changes.push({ action: "delete", slide: n, why });
      deletes++;
    }
    touched.add(n);
  }

  // Deck order: by slide, an added slide after the change to the slide it follows.
  changes.sort((a, b) => a.slide - b.slide || Number(a.action === "add") - Number(b.action === "add"));
  const deckWide = input.scope === "deck";
  const world = deckWide && plan.world && plan.world !== "keep" ? plan.world : undefined;
  const language = deckWide ? clip(plan.language, 40) : undefined;
  return {
    summary: clip(plan.summary, 240) ?? "Here are the suggested changes.",
    ...(world ? { world } : {}),
    ...(language ? { language } : {}),
    changes
  };
}

/** Text a slide's model change keeps when the AI didn't rewrite it: title and up to 4 points. */
export function contentFromTexts(texts: CopilotRequest["slides"][number]["texts"]): z.input<typeof SlideContent> {
  const title = texts.find((t) => t.role === "title")?.text ?? texts[0]?.text ?? "";
  // Subtitles count as points too, so a slide's tagline isn't lost when it becomes a 3D scene.
  const bullets = texts
    .filter((t) => t.role === "subtitle" || t.role === "body" || t.role === "list")
    .flatMap((t) => t.text.split("\n"))
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((l) => l.slice(0, 160));
  const eyebrow = texts.find((t) => t.role === "label")?.text.trim().slice(0, 60);
  return { title: title.slice(0, 120) || "Slide", ...(eyebrow ? { eyebrow } : {}), ...(bullets.length ? { bullets } : {}) };
}

// --- Browser side: describe the deck --------------------------------------------

export type CopilotRefs = { slideId: string; ids: Map<string, string> }[];

function roleOf(el: TextElement): (typeof textRoles)[number] {
  if (el.style.listStyle && el.style.listStyle !== "none") return "list";
  return el.role ?? "body";
}

function visualOf(el: SlideElement): string | null {
  switch (el.type) {
    case "image": return `photo: ${el.altText || "a photo"}`.slice(0, 200);
    case "model": return `3D model: ${modelName(el.source)}`.slice(0, 200);
    case "chart": return `${el.chartType} chart${el.title ? `: ${el.title}` : ""}`.slice(0, 200);
    case "diagram": return `${el.diagramType} diagram: ${el.nodes.map((n) => n.label).join(", ")}`.slice(0, 200);
    case "table": return `table: ${(el.rows[0] ?? []).join(" | ")}`.slice(0, 200);
    default: return null;
  }
}

export type CopilotOptions = {
  scope: CopilotScope;
  slideIndex: number;
  /** Selected element on the current slide (for scope "selection"). */
  selectedId?: string | null;
  context: Partial<CopilotRequest["context"]>;
};

/** Compact deck description for the AI, plus the ref → element id map per slide. */
export function copilotInput(doc: PresentationDocument, instruction: string, options: CopilotOptions): { body: CopilotRequest; refs: CopilotRefs } {
  const refs: CopilotRefs = [];
  let selection: string | undefined;
  const slides = doc.slides.slice(0, MAX_COPILOT_SLIDES).map((slide, index) => {
    const ids = new Map<string, string>();
    const texts: CopilotRequest["slides"][number]["texts"] = [];
    const visuals: string[] = [];
    for (const el of slide.elements) {
      if (el.type === "text") {
        if (!el.content.trim() || texts.length >= MAX_COPILOT_TEXTS) continue;
        const ref = `t${texts.length + 1}`;
        ids.set(ref, el.id);
        if (index === options.slideIndex && el.id === options.selectedId) selection = ref;
        texts.push({ ref, role: roleOf(el), text: el.content.trim().slice(0, 1200) });
      } else {
        const visual = visualOf(el);
        if (visual && visuals.length < 10) visuals.push(visual);
      }
    }
    refs.push({ slideId: slide.id, ids });
    let data: CopilotRequest["slides"][number]["data"];
    try {
      const c = slideToContent(slide);
      if (c.chart || c.diagram || c.table) data = { chart: c.chart, diagram: c.diagram, table: c.table };
    } catch {
      data = undefined; // unusual slide: describe it without data
    }
    return { layout: slide.layoutId ?? "custom", notes: slide.speakerNotes.slice(0, 2000), texts, visuals, ...(data ? { data } : {}), sources: Math.min(50, slide.sources.length) };
  });
  const scope = options.scope === "selection" && !selection ? "slide" : options.scope;
  const c = options.context;
  return {
    body: {
      instruction: instruction.trim().slice(0, 500),
      scope,
      currentSlide: Math.min(slides.length, options.slideIndex + 1),
      ...(scope === "selection" ? { selection } : {}),
      context: {
        topic: (c.topic ?? doc.title).slice(0, 1000),
        audience: (c.audience || "General audience").slice(0, 100),
        tone: (c.tone || "Clear and professional").slice(0, 60),
        language: (c.language || "English").slice(0, 40)
      },
      deckTitle: doc.title.slice(0, 200),
      slides
    },
    refs
  };
}

// --- Browser side: preview and apply ---------------------------------------------

/**
 * Longer text (translations often are) gets a smaller font so it still fits:
 * size × √(old length / new length), never below 70% or 8.
 */
export function reflowFontSize(fontSize: number, oldText: string, newText: string): number {
  const before = oldText.trim().length;
  const after = newText.trim().length;
  if (!before || after <= before * 1.1) return fontSize;
  return Math.max(8, Math.round(fontSize * Math.max(0.7, Math.sqrt(before / after))));
}

/** The operations for one change, against the deck as it is now. Empty when it no longer applies. */
function opsFor(doc: PresentationDocument, refs: CopilotRefs, change: CopilotChange, anchors: Map<string, string>): Operation[] {
  if (change.action === "add") {
    if (!change.newSlide) return [];
    const anchor = change.slide === 0 ? "start" : refs[change.slide - 1]?.slideId;
    if (!anchor) return [];
    // Several slides after the same one keep their order: each goes after the previous one.
    const after = anchors.get(anchor) ?? (anchor === "start" ? null : anchor);
    anchors.set(anchor, change.newSlide.id);
    return [{ type: "insert_built_slide", afterSlideId: after, slide: change.newSlide }];
  }
  const ref = refs[change.slide - 1];
  const slide = ref && doc.slides.find((s) => s.id === ref.slideId);
  if (!slide) return [];
  switch (change.action) {
    case "delete":
      return [{ type: "delete_slide", slideId: slide.id }];
    case "rewrite":
    case "model":
      return change.newSlide ? [{ type: "replace_slide", slideId: slide.id, slide: change.newSlide }] : [];
    case "edit": {
      const ops: Operation[] = [];
      for (const t of change.texts ?? []) {
        const id = ref.ids.get(t.ref);
        const el = slide.elements.find((e): e is TextElement => e.id === id && e.type === "text");
        if (!el) continue;
        ops.push({ type: "update_text", slideId: slide.id, elementId: el.id, content: t.text });
        const fontSize = reflowFontSize(el.style.fontSize, el.content, t.text);
        if (fontSize !== el.style.fontSize) ops.push({ type: "update_text_style", slideId: slide.id, elementId: el.id, style: { fontSize } });
      }
      if (change.notes !== undefined) ops.push({ type: "update_notes", slideId: slide.id, speakerNotes: change.notes });
      return ops;
    }
  }
}

export type CopilotPreview = {
  /** The deck with the chosen changes, for before/after pictures. */
  doc: PresentationDocument;
  /** Apply these as one `batch` operation (one undo step). */
  ops: Operation[];
  /** Indexes (into plan.changes) that could be applied. */
  applied: number[];
};

/**
 * Turns the changes the user kept into operations and a preview deck.
 * Deletions run last so slide numbers in the plan still point at the right slides.
 * A change whose slide or text box was removed meanwhile is skipped.
 */
export function resolveCopilot(doc: PresentationDocument, refs: CopilotRefs, plan: CopilotPlan, chosen: ReadonlySet<number>): CopilotPreview {
  const order = plan.changes.map((c, i) => ({ c, i })).filter(({ i }) => chosen.has(i));
  order.sort((a, b) => Number(a.c.action === "delete") - Number(b.c.action === "delete"));
  const anchors = new Map<string, string>();
  const ops: Operation[] = [];
  const applied: number[] = [];
  let next = doc;
  for (const { c, i } of order) {
    const changeOps = opsFor(next, refs, c, anchors);
    if (!changeOps.length) continue;
    try {
      next = changeOps.reduce(applyOperation, next);
      ops.push(...changeOps);
      applied.push(i);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
    }
  }
  if (plan.world && plan.world !== (doc.motion?.world ?? "off")) {
    const op: Operation = { type: "set_world", world: plan.world };
    next = applyOperation(next, op);
    ops.push(op);
  }
  if (plan.language && plan.language !== doc.locale && applied.length) {
    const locale = plan.language.toLowerCase().startsWith("en") ? "en" : plan.language.slice(0, 35);
    const op: Operation = { type: "set_locale", locale };
    next = applyOperation(next, op);
    ops.push(op);
  }
  return { doc: next, ops, applied: applied.sort((a, b) => a - b) };
}
