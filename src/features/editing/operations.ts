/**
 * Typed editing operations (docs/blueprint/04_SLIDE_SCHEMA.md, "Editing operations").
 * `applyOperation` is pure: it never mutates its input, verifies that every
 * referenced ID exists in the document, and keeps elements inside the canvas.
 * The same operations will later be sent to the server (Sprint 5) and proposed
 * by AI chat editing (P1), so they must stay serialisable.
 */
import { buildSlide, carryVisuals, slidePhoto, slideToContent, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { newId } from "@/slide-engine/ids";
import { normalizeElement } from "@/slide-engine/schema/normalize";
import { ChartElement as ChartElementSchema, DiagramElement as DiagramElementSchema, ModelElement as ModelElementSchema, Photo, TableElement as TableElementSchema, UploadedPhoto } from "@/slide-engine/schema";
import { Brand as BrandSchema, Slide as SlideSchema, SourceReference as SourceSchema, TextElement as TextElementSchema } from "@/slide-engine/schema";
import type { SourceReference } from "@/slide-engine/schema";
import type { AmbientKind, Brand, ChartElement, ColorToken, DiagramElement, TableElement, ElementBuild, ImageElement, ModelElement, ModelSource, MotionStyle, PresentationDocument, ShapeElement, Slide, SlideElement, SlideTransition, TextElement, TextStyle, WorldKind, WorldSpeed } from "@/slide-engine/schema";
import { directMotion, directSlide } from "@/features/motion/director";
import { deckStyle } from "@/features/motion/engine";
import { syncBuildsToNotes } from "@/features/motion/notes-sync";
import type { ResolvedMotionPlan } from "@/features/motion/ai-plan";

export const MAX_SLIDES = 100;

export type ChartPatch = Partial<Pick<ChartElement, "chartType" | "title" | "data" | "categoryKey" | "series" | "dataNote" | "showValues" | "showLegend" | "valueSuffix">>;

export type Operation =
  | { type: "rename_deck"; title: string }
  | { type: "change_theme"; themeId: string }
  | { type: "update_text"; slideId: string; elementId: string; content: string }
  | { type: "update_text_style"; slideId: string; elementId: string; style: Partial<TextStyle> }
  | { type: "update_shape"; slideId: string; elementId: string; patch: Partial<Pick<ShapeElement, "shape" | "fillToken" | "strokeToken" | "strokeWidth" | "customFill" | "customStroke">> }
  | { type: "set_brand"; brand: Brand | null }
  | { type: "set_photo"; slideId: string; elementId: string; photo: Photo | null; altText?: string; /** Your own photo instead (v3 Sprint 14). */ upload?: UploadedPhoto }
  | { type: "update_model"; slideId: string; elementId: string; patch: Partial<Pick<ModelElement, "source" | "altText" | "autoSpin" | "colorToken">> }
  | { type: "update_chart"; slideId: string; elementId: string; patch: ChartPatch }
  | { type: "update_table"; slideId: string; elementId: string; patch: Partial<Pick<TableElement, "rows" | "headerRow" | "fontSize">> }
  | { type: "update_diagram"; slideId: string; elementId: string; patch: Partial<Pick<DiagramElement, "diagramType" | "nodes" | "edges">> }
  | { type: "set_rotation"; slideId: string; elementId: string; rotation: number }
  | { type: "move_elements"; slideId: string; moves: { elementId: string; x: number; y: number }[] }
  | { type: "delete_elements"; slideId: string; elementIds: string[] }
  | { type: "group_elements"; slideId: string; elementIds: string[] }
  | { type: "ungroup_elements"; slideId: string; elementIds: string[] }
  | { type: "set_locked"; slideId: string; elementId: string; locked: boolean }
  | { type: "move_element"; slideId: string; elementId: string; x: number; y: number }
  | { type: "resize_element"; slideId: string; elementId: string; width: number; height: number }
  | { type: "add_element"; slideId: string; element: SlideElement }
  | { type: "delete_element"; slideId: string; elementId: string }
  | { type: "reorder_element"; slideId: string; elementId: string; direction: "forward" | "backward" }
  | { type: "insert_slide"; index: number; layoutId: LayoutId; content?: SlideContent }
  | { type: "duplicate_slide"; slideId: string }
  | { type: "delete_slide"; slideId: string }
  | { type: "reorder_slide"; slideId: string; targetIndex: number }
  | { type: "change_layout"; slideId: string; layoutId: LayoutId; /** A photo found for a new photo frame (the slide had none). */ photo?: Photo }
  | { type: "replace_slide"; slideId: string; slide: Slide }
  | { type: "update_notes"; slideId: string; speakerNotes: string }
  /** The slide's sources (v3 Sprint 16 part 2). */
  | { type: "set_sources"; slideId: string; sources: SourceReference[] }
  /** Show or hide the slide's "Source: …" line (v4 Sprint 20B). */
  | { type: "set_show_sources"; slideId: string; show: boolean }
  /** Link a text box to a web page (http/https), or remove its link with null. */
  | { type: "set_text_link"; slideId: string; elementId: string; href: string | null }
  // AI Copilot (v3 Sprint 15)
  | { type: "insert_built_slide"; /** null = at the start. */ afterSlideId: string | null; slide: Slide }
  | { type: "set_locale"; locale: string }
  | { type: "batch"; ops: Operation[] }
  // Motion (v2)
  | { type: "set_motion_style"; style: MotionStyle }
  | { type: "plan_motion"; style: MotionStyle }
  | { type: "set_slide_transition"; slideId: string; transition: SlideTransition | null }
  | { type: "set_element_build"; slideId: string; elementId: string; build: ElementBuild | null }
  | { type: "set_ambient"; ambient: AmbientKind }
  | { type: "set_world"; world: WorldKind }
  | { type: "set_world_speed"; speed: WorldSpeed }
  | { type: "sync_builds_to_notes"; slideId: string }
  | { type: "apply_motion_plan"; plan: ResolvedMotionPlan };

export class OperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationError";
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function findSlideIndex(doc: PresentationDocument, slideId: string) {
  const index = doc.slides.findIndex((s) => s.id === slideId);
  if (index === -1) throw new OperationError(`Slide ${slideId} not found`);
  return index;
}

function withSlide(doc: PresentationDocument, slideId: string, update: (slide: Slide) => Slide): PresentationDocument {
  const index = findSlideIndex(doc, slideId);
  const slides = [...doc.slides];
  slides[index] = update(doc.slides[index]);
  return { ...doc, slides };
}

function withElement(doc: PresentationDocument, slideId: string, elementId: string, update: (el: SlideElement) => SlideElement) {
  return withSlide(doc, slideId, (slide) => {
    const i = slide.elements.findIndex((e) => e.id === elementId);
    if (i === -1) throw new OperationError(`Element ${elementId} not found on slide ${slideId}`);
    const elements = [...slide.elements];
    elements[i] = update(slide.elements[i]);
    return { ...slide, elements };
  });
}

function asText(el: SlideElement): TextElement {
  if (el.type !== "text") throw new OperationError(`Element ${el.id} is not a text element`);
  return el;
}

/** Gives elements without a morph link one, derived from their id. */
function linkForMorph(slide: Slide): Slide {
  return { ...slide, elements: slide.elements.map((e) => (e.morphKey ? e : { ...e, morphKey: `m-${e.id}`.slice(0, 64) })) };
}

/** Fresh IDs for a copied slide so duplicates never share element IDs. */
function cloneSlide(slide: Slide): Slide {
  return { ...structuredClone(slide), id: newId("sl"), elements: slide.elements.map((e) => ({ ...structuredClone(e), id: newId("el") })) };
}

function applyInner(doc: PresentationDocument, op: Operation): PresentationDocument {
  switch (op.type) {
    case "rename_deck":
      return { ...doc, title: op.title.slice(0, 200) || "Untitled presentation" };

    case "change_theme":
      return { ...doc, themeId: op.themeId };

    case "update_text":
      return withElement(doc, op.slideId, op.elementId, (el) => ({ ...asText(el), content: op.content.slice(0, 5000) }));

    case "update_text_style":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        const text = asText(el);
        const style = { ...text.style, ...op.style };
        style.fontSize = clamp(style.fontSize, 8, 200);
        return { ...text, style };
      });

    case "update_shape":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.type !== "shape") throw new OperationError(`Element ${el.id} is not a shape`);
        return { ...el, ...op.patch };
      });

    case "set_brand": {
      // Brand Kit on or off for this deck (v3 Sprint 14).
      if (!op.brand) { const next = { ...doc }; delete next.brand; return next; }
      const parsed = BrandSchema.safeParse(op.brand);
      if (!parsed.success) throw new OperationError("That brand can't be used");
      return { ...doc, brand: parsed.data };
    }

    case "set_photo":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.type !== "image") throw new OperationError(`Element ${el.id} is not an image`);
        const next: ImageElement = { ...el, altText: (op.altText ?? el.altText).slice(0, 500) };
        if (op.upload) {
          const upload = UploadedPhoto.safeParse(op.upload);
          if (!upload.success) throw new OperationError("That photo can't be used");
          delete next.photo;
          next.upload = upload.data;
          next.assetId = upload.data.path.split("/")[1].slice(0, 36);
          return next;
        }
        delete next.upload;
        if (op.photo) {
          // Same rules as a saved deck: Unsplash hosts only.
          const photo = Photo.safeParse(op.photo);
          if (!photo.success) throw new OperationError("That photo can't be used");
          next.photo = photo.data;
          next.assetId = photo.data.id;
        } else {
          delete next.photo;
          next.assetId = "pending";
        }
        return next;
      });

    case "update_model":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.type !== "model") throw new OperationError(`Element ${el.id} is not a 3D model`);
        const next: ModelElement = { ...el, ...op.patch };
        if (next.autoSpin !== false) delete next.autoSpin; // stored only when off
        if (next.colorToken === undefined || next.colorToken === "accent") delete next.colorToken;
        if (typeof next.altText === "string") next.altText = next.altText.slice(0, 500);
        // Same rules as a saved deck (e.g. uploads only from the storage folder shape).
        const parsed = ModelElementSchema.safeParse(next);
        if (!parsed.success) throw new OperationError("That 3D model can't be used");
        return parsed.data;
      });

    case "update_chart":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.type !== "chart") throw new OperationError(`Element ${el.id} is not a chart`);
        const next: ChartElement = { ...el, ...op.patch };
        for (const k of ["dataNote", "valueSuffix"] as const) if (!next[k]) delete next[k];
        for (const k of ["showValues", "showLegend"] as const) if (next[k] !== false) delete next[k]; // stored only when off
        const parsed = ChartElementSchema.safeParse(next);
        if (!parsed.success) throw new OperationError("That chart data can't be used");
        return parsed.data;
      });

    case "update_table":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.type !== "table") throw new OperationError(`Element ${el.id} is not a table`);
        const next: TableElement = { ...el, ...op.patch };
        if (next.headerRow !== false) delete next.headerRow;
        if (next.fontSize === undefined) delete next.fontSize;
        const parsed = TableElementSchema.safeParse(next);
        if (!parsed.success) throw new OperationError("That table can't be used");
        return parsed.data;
      });

    case "update_diagram":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.type !== "diagram") throw new OperationError(`Element ${el.id} is not a diagram`);
        const next: DiagramElement = { ...el, ...op.patch };
        const ids = new Set(next.nodes.map((n) => n.id));
        next.edges = next.edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
        const parsed = DiagramElementSchema.safeParse(next);
        if (!parsed.success) throw new OperationError("That diagram can't be used");
        return parsed.data;
      });

    case "set_rotation":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        if (el.locked) return el;
        // Store in (-180, 180]; 0 is not stored.
        let r = Math.round((((op.rotation % 360) + 540) % 360 - 180) * 10) / 10;
        if (r === -180) r = 180;
        const next = { ...el };
        if (r === 0) delete next.rotation;
        else next.rotation = r;
        return next;
      });

    case "move_elements":
      return withSlide(doc, op.slideId, (slide) => {
        const moves = new Map(op.moves.map((m) => [m.elementId, m]));
        for (const id of moves.keys()) if (!slide.elements.some((e) => e.id === id)) throw new OperationError(`Element ${id} not found on slide ${op.slideId}`);
        return { ...slide, elements: slide.elements.map((e) => { const m = moves.get(e.id); return m && !e.locked ? normalizeElement({ ...e, x: m.x, y: m.y }) : e; }) };
      });

    case "delete_elements":
      return withSlide(doc, op.slideId, (slide) => ({ ...slide, elements: slide.elements.filter((e) => !op.elementIds.includes(e.id)) }));

    case "group_elements": {
      if (op.elementIds.length < 2) throw new OperationError("Select two or more elements to group");
      const groupId = newId("grp");
      return withSlide(doc, op.slideId, (slide) => {
        for (const id of op.elementIds) if (!slide.elements.some((e) => e.id === id)) throw new OperationError(`Element ${id} not found on slide ${op.slideId}`);
        return { ...slide, elements: slide.elements.map((e) => (op.elementIds.includes(e.id) ? { ...e, groupId } : e)) };
      });
    }

    case "ungroup_elements":
      return withSlide(doc, op.slideId, (slide) => ({ ...slide, elements: slide.elements.map((e) => { if (!op.elementIds.includes(e.id) || !e.groupId) return e; const next = { ...e }; delete next.groupId; return next; }) }));

    case "set_locked":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        const next = { ...el };
        if (op.locked) next.locked = true;
        else delete next.locked;
        return next;
      });

    case "move_element":
      return withElement(doc, op.slideId, op.elementId, (el) => (el.locked ? el : normalizeElement({ ...el, x: op.x, y: op.y })));

    case "resize_element":
      return withElement(doc, op.slideId, op.elementId, (el) => (el.locked ? el : normalizeElement({ ...el, width: op.width, height: op.height })));

    case "add_element":
      return withSlide(doc, op.slideId, (slide) => {
        if (slide.elements.some((e) => e.id === op.element.id)) throw new OperationError(`Element ${op.element.id} already exists`);
        if (slide.elements.length >= 100) throw new OperationError("A slide can hold at most 100 elements");
        return { ...slide, elements: [...slide.elements, normalizeElement(op.element)] };
      });

    case "delete_element":
      return withSlide(doc, op.slideId, (slide) => {
        if (!slide.elements.some((e) => e.id === op.elementId)) throw new OperationError(`Element ${op.elementId} not found`);
        return { ...slide, elements: slide.elements.filter((e) => e.id !== op.elementId) };
      });

    case "reorder_element": {
      const current = doc.slides[findSlideIndex(doc, op.slideId)];
      const at = current.elements.findIndex((e) => e.id === op.elementId);
      if (at === -1) throw new OperationError(`Element ${op.elementId} not found`);
      const to = op.direction === "forward" ? at + 1 : at - 1;
      if (to < 0 || to >= current.elements.length) return doc; // already at the edge: no-op
      return withSlide(doc, op.slideId, (slide) => {
        const i = at;
        const target = to;
        const elements = [...slide.elements];
        [elements[i], elements[target]] = [elements[target], elements[i]];
        // Paint order follows array order; drop explicit zIndex so it can't fight it.
        return {
          ...slide,
          elements: elements.map((e) => {
            const copy = { ...e };
            delete copy.zIndex;
            return copy;
          })
        };
      });
    }

    case "insert_slide": {
      if (doc.slides.length >= MAX_SLIDES) throw new OperationError(`A deck can have at most ${MAX_SLIDES} slides`);
      const slide = buildSlide(op.layoutId, op.content ?? { title: "New slide" }, () => newId("el"));
      slide.id = newId("sl");
      const slides = [...doc.slides];
      slides.splice(clamp(op.index, 0, slides.length), 0, slide);
      return { ...doc, slides };
    }

    case "duplicate_slide": {
      if (doc.slides.length >= MAX_SLIDES) throw new OperationError(`A deck can have at most ${MAX_SLIDES} slides`);
      const index = findSlideIndex(doc, op.slideId);
      // Link every element to its copy, so moving things on the copy morphs smoothly ("Magic Move").
      const original = linkForMorph(doc.slides[index]);
      const slides = [...doc.slides];
      slides[index] = original;
      slides.splice(index + 1, 0, cloneSlide(original));
      return { ...doc, slides };
    }

    case "delete_slide": {
      findSlideIndex(doc, op.slideId);
      if (doc.slides.length <= 1) throw new OperationError("A deck needs at least one slide");
      return { ...doc, slides: doc.slides.filter((s) => s.id !== op.slideId) };
    }

    case "reorder_slide": {
      const from = findSlideIndex(doc, op.slideId);
      const to = clamp(Math.round(op.targetIndex), 0, doc.slides.length - 1);
      if (from === to) return doc;
      const slides = [...doc.slides];
      const [moved] = slides.splice(from, 1);
      slides.splice(to, 0, moved);
      return { ...doc, slides };
    }

    case "change_layout":
      return withSlide(doc, op.slideId, (slide) => {
        if (slide.layoutId === op.layoutId) return slide;
        // A photo travels with the slide into a photo layout; a slide without one takes the photo found for it.
        const given = op.photo ? Photo.safeParse(op.photo) : undefined;
        const photo = slidePhoto(slide) ?? (given?.success ? given.data : undefined);
        const rebuilt = buildSlide(op.layoutId, slideToContent(slide), () => newId("el"), undefined, photo ? { photo } : undefined);
        // Keep identity, notes and sources; only geometry/text boxes change.
        return { ...rebuilt, elements: carryVisuals(slide, rebuilt.elements), id: slide.id, speakerNotes: slide.speakerNotes, sources: slide.sources };
      });

    case "replace_slide":
      return withSlide(doc, op.slideId, (old) => {
        // A rewrite that kept the photo's subject comes back with an empty frame: keep the old photo.
        const oldImage = old.elements.find((e): e is ImageElement => e.type === "image" && Boolean(e.photo));
        const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
        const elements = op.slide.elements.map((e) =>
          e.type === "image" && !e.photo && oldImage?.photo && same(e.altText, oldImage.altText) ? { ...e, photo: oldImage.photo, assetId: oldImage.photo.id } : e
        );
        const slide: Slide = { ...op.slide, id: op.slideId, elements: elements.map(normalizeElement), transition: old.transition };
        if (!slide.transition) delete slide.transition;
        // Keep the deck's motion plan when the AI rewrites a slide.
        return doc.motion?.plannedBy === "director" || doc.motion?.plannedBy === "ai" ? directSlide(slide, deckStyle(doc)) : slide;
      });

    case "update_notes":
      return withSlide(doc, op.slideId, (slide) => ({ ...slide, speakerNotes: op.speakerNotes.slice(0, 10000) }));

    case "set_sources": {
      const sources = SourceSchema.array().max(50).safeParse(op.sources);
      if (!sources.success) throw new OperationError("Invalid sources");
      return withSlide(doc, op.slideId, (slide) => ({ ...slide, sources: sources.data }));
    }

    case "set_show_sources":
      return withSlide(doc, op.slideId, (slide) => ({ ...slide, showSources: Boolean(op.show) }));

    case "set_text_link":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        const { href: _old, ...text } = asText(el); // eslint-disable-line @typescript-eslint/no-unused-vars
        if (op.href === null) return text;
        const href = TextElementSchema.shape.href.safeParse(op.href.trim());
        if (!href.success || !href.data) throw new OperationError("Links must start with http:// or https://");
        return { ...text, href: href.data };
      });

    case "insert_built_slide": {
      // A slide the AI wrote (v3 Sprint 15). Validated like a saved deck; keeps its id unless taken.
      if (doc.slides.length >= MAX_SLIDES) throw new OperationError(`A deck can have at most ${MAX_SLIDES} slides`);
      const parsed = SlideSchema.safeParse(op.slide);
      if (!parsed.success) throw new OperationError("That slide can't be added");
      const taken = new Set(doc.slides.map((s) => s.id));
      const slide: Slide = { ...parsed.data, id: taken.has(parsed.data.id) ? newId("sl") : parsed.data.id, elements: parsed.data.elements.map(normalizeElement) };
      const at = op.afterSlideId === null ? 0 : findSlideIndex(doc, op.afterSlideId) + 1;
      const slides = [...doc.slides];
      slides.splice(at, 0, doc.motion?.plannedBy === "director" || doc.motion?.plannedBy === "ai" ? directSlide(slide, deckStyle(doc)) : slide);
      return { ...doc, slides };
    }

    case "set_locale":
      return op.locale.trim().length >= 2 ? { ...doc, locale: op.locale.trim().slice(0, 35) } : doc;

    case "batch":
      // Several changes as one undo step (AI Copilot). All or nothing.
      return op.ops.reduce(applyInner, doc);

    case "set_motion_style":
      return { ...doc, motion: { ...doc.motion, style: op.style } };

    case "plan_motion":
      return directMotion(doc, op.style);

    case "set_slide_transition":
      return withSlide(doc, op.slideId, (slide) => {
        const copy = { ...slide };
        if (op.transition && op.transition.kind !== "auto") copy.transition = op.transition;
        else if (op.transition?.durationMs) copy.transition = op.transition;
        else delete copy.transition;
        return copy;
      });

    case "set_ambient": {
      const motion = { ...doc.motion, style: deckStyle(doc) };
      if (op.ambient === "none") delete motion.ambient;
      else motion.ambient = op.ambient;
      return { ...doc, motion };
    }

    case "set_world_speed": {
      const motion = { ...doc.motion, style: deckStyle(doc) };
      if (op.speed === "normal") delete motion.worldSpeed;
      else motion.worldSpeed = op.speed;
      return { ...doc, motion };
    }

    case "set_world": {
      const motion = { ...doc.motion, style: deckStyle(doc) };
      if (op.world === "off") delete motion.world;
      else motion.world = op.world;
      return { ...doc, motion };
    }

    case "sync_builds_to_notes":
      return withSlide(doc, op.slideId, syncBuildsToNotes);

    case "apply_motion_plan": {
      // Start from the director's plan (morph links, sensible builds), then let the AI's choices win.
      const base = directMotion(doc, op.plan.style);
      const bySlide = new Map(op.plan.slides.map((s) => [s.slideId, s]));
      return {
        ...base,
        motion: {
          style: op.plan.style,
          plannedBy: "ai",
          ...(op.plan.ambient !== "none" ? { ambient: op.plan.ambient } : {}),
          // The AI may switch 3D on or off; an older plan without the field keeps the deck's setting.
          ...((op.plan.world ?? doc.motion?.world ?? "off") !== "off" ? { world: op.plan.world ?? doc.motion?.world } : {}),
          ...(doc.motion?.worldSpeed ? { worldSpeed: doc.motion.worldSpeed } : {})
        },
        slides: base.slides.map((slide) => {
          const entry = bySlide.get(slide.id);
          if (!entry) return slide;
          const copy: Slide = {
            ...slide,
            elements: slide.elements.map((el) => {
              const next = { ...el };
              delete next.build;
              const build = op.plan.style === "off" ? undefined : entry.builds[el.id];
              if (build) next.build = { ...build, step: clamp(Math.round(build.step), 1, 30) };
              return next;
            })
          };
          if (entry.transition) copy.transition = entry.transition;
          else delete copy.transition;
          return copy;
        })
      };
    }

    case "set_element_build":
      return withElement(doc, op.slideId, op.elementId, (el) => {
        const copy = { ...el };
        if (op.build) copy.build = { ...op.build, step: clamp(Math.round(op.build.step), 1, 30) };
        else delete copy.build;
        return copy;
      });
  }
}

export function applyOperation(doc: PresentationDocument, op: Operation): PresentationDocument {
  const next = applyInner(doc, op);
  return next === doc ? doc : { ...next, updatedAt: new Date().toISOString() };
}

// --- Element factories for the editor toolbar ---------------------------------

export function newTextElement(overrides: Partial<TextElement> = {}): TextElement {
  return {
    id: newId("el"),
    type: "text",
    role: "body",
    content: "New text",
    x: 30,
    y: 40,
    width: 40,
    height: 14,
    style: { fontFamilyToken: "body", fontSize: 24, fontWeight: 400, colorToken: "text", align: "left", verticalAlign: "top", lineHeight: 1.35 },
    ...overrides
  };
}

/** An empty photo frame in the middle of the slide; "Change photo" fills it. */
/** What the photo picker returns: a stock photo or one of your own. */
export type PhotoChoice = { photo: Photo } | { upload: UploadedPhoto };

export function newImageElement(choice?: Photo | PhotoChoice, altText = ""): ImageElement {
  const c: PhotoChoice | undefined = !choice ? undefined : "upload" in choice || "photo" in choice ? choice : { photo: choice };
  const base: ImageElement = { id: newId("el"), type: "image", x: 30, y: 22, width: 40, height: 56, assetId: "pending", altText: altText.slice(0, 500), fit: "cover" };
  if (c && "upload" in c) {
    // Keep the photo's own shape, within the usual frame.
    const ratio = (c.upload.width / c.upload.height) * (9 / 16);
    const width = ratio >= 40 / 56 ? 40 : Math.round(56 * ratio);
    const height = ratio >= 40 / 56 ? Math.round(40 / ratio) : 56;
    return { ...base, width, height, x: Math.round(50 - width / 2), y: Math.round(50 - height / 2), assetId: c.upload.path.split("/")[1].slice(0, 36), upload: c.upload };
  }
  return c ? { ...base, assetId: c.photo.id, photo: c.photo } : base;
}

/** A 3D model in the middle-right of the slide, square-ish on screen. */
export function newModelElement(source: ModelSource, altText = ""): ModelElement {
  return { id: newId("el"), type: "model", source, x: 52, y: 14, width: 40, height: 72, altText: altText.slice(0, 500) };
}

export function newShapeElement(shape: ShapeElement["shape"], fillToken: ColorToken = "accent"): ShapeElement {
  const line = shape === "line" || shape === "arrow";
  return {
    id: newId("el"),
    type: "shape",
    shape,
    x: 35,
    y: line ? 48 : 30,
    width: 30,
    height: line ? 4 : 40,
    fillToken: line ? undefined : fillToken,
    strokeToken: line ? fillToken : undefined,
    strokeWidth: line ? 3 : undefined
  };
}

/**
 * A new chart in the middle of the slide. The numbers are clearly marked as
 * an example so nobody presents them as real (owner review, page 6).
 */
export function newChartElement(chartType: ChartElement["chartType"] = "column"): ChartElement {
  return {
    id: newId("el"), type: "chart", chartType, x: 15, y: 20, width: 70, height: 64, title: "",
    categoryKey: "label",
    series: [{ key: "s1", label: "Series 1" }],
    data: [{ label: "Q1", s1: 12 }, { label: "Q2", s1: 18 }, { label: "Q3", s1: 15 }, { label: "Q4", s1: 24 }],
    dataNote: EXAMPLE_DATA_NOTE
  };
}

export const EXAMPLE_DATA_NOTE = "Example data: replace with yours";

export function newTableElement(): TableElement {
  return {
    id: newId("el"), type: "table", x: 12, y: 22, width: 76, height: 56,
    rows: [["Item", "Detail", "Owner"], ["", "", ""], ["", "", ""], ["", "", ""]]
  };
}

const diagramStarters: Record<DiagramElement["diagramType"], [string, string?][]> = {
  process: [["Plan"], ["Build"], ["Launch"]],
  flowchart: [["Start"], ["Step"], ["Finish"]],
  timeline: [["Phase 1", "Q1"], ["Phase 2", "Q2"], ["Phase 3", "Q3"], ["Phase 4", "Q4"]],
  comparison: [["Option A", "What makes it good"], ["Option B", "What makes it good"]],
  swot: [["Strengths", ""], ["Weaknesses", ""], ["Opportunities", ""], ["Threats", ""]],
  org: [["Lead", "Role"], ["Team A", "Role"], ["Team B", "Role"]],
  cycle: [["Plan"], ["Do"], ["Check"], ["Act"]]
};

/** Default edges for a diagram type: a chain, a tree from the first node, or none. */
export function diagramEdges(diagramType: DiagramElement["diagramType"], nodes: DiagramElement["nodes"]): DiagramElement["edges"] {
  if (diagramType === "flowchart") return nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }));
  if (diagramType === "org") return nodes.slice(1).map((n) => ({ from: nodes[0].id, to: n.id }));
  return [];
}

export function newDiagramElement(diagramType: DiagramElement["diagramType"] = "process"): DiagramElement {
  const nodes = diagramStarters[diagramType].map(([label, detail]) => ({ id: newId("nd"), label, ...(detail !== undefined ? { detail } : {}) }));
  return { id: newId("el"), type: "diagram", diagramType, x: 8, y: 24, width: 84, height: 56, nodes, edges: diagramEdges(diagramType, nodes) };
}

/** Copy of an element with a fresh id, nudged by `offset`% so it doesn't sit exactly on the original. */
export function cloneElement<T extends SlideElement>(el: T, offset = 2): T {
  const copy = structuredClone(el);
  copy.id = newId("el");
  copy.x = Math.min(Math.max(0, 100 - copy.width), copy.x + offset);
  copy.y = Math.min(Math.max(0, 100 - copy.height), copy.y + offset);
  delete copy.locked;
  delete copy.groupId;
  return copy;
}
