/**
 * Canonical presentation document — the single source of truth consumed by the
 * editor, renderer, AI pipeline and exporters. See docs/blueprint/04_SLIDE_SCHEMA.md.
 *
 * Coordinates are percentages (0..100) of a 16:9 canvas.
 * Font sizes are in canvas units where the slide is 1000 units wide
 * (so fontSize 40 = 4% of the slide width).
 */
import { codeLanguages } from "../code";
import { iconNames, type IconName } from "../icons";
import { z } from "zod";
import { fontIds } from "../fonts";
import { listStyles } from "../lists";

export const SCHEMA_VERSION = 1 as const;

/** Colour tokens resolved by the active theme. */
export const colorTokens = ["background", "surface", "text", "muted", "accent", "accent2", "onAccent"] as const;
export const ColorToken = z.enum(colorTokens);
export type ColorToken = z.infer<typeof ColorToken>;

/** Font tokens resolved by the active theme. */
export const fontTokens = ["heading", "body"] as const;
export const FontToken = z.enum(fontTokens);
export type FontToken = z.infer<typeof FontToken>;

const id = z.string().min(1).max(64);
/** Custom colour, used only when the user picks one; overrides the theme token. */
export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colour must be #rrggbb");
const percent = z.number().finite().min(0).max(100);

export const shapeKinds = ["rectangle", "roundedRectangle", "ellipse", "line", "arrow", "triangle", "diamond", "pentagon", "hexagon", "star"] as const;

// --- Motion (v2, ADR-020). All optional: decks without them still validate. ---
export const motionStyles = ["off", "subtle", "smooth", "cinematic"] as const;
export const MotionStyle = z.enum(motionStyles);
export type MotionStyle = z.infer<typeof MotionStyle>;
/** "auto" lets the deck's style decide (Smart Morph when elements are linked). */
export const transitionKinds = ["auto", "none", "fade", "slide", "push", "zoom", "morph"] as const;
export const buildEffects = ["fade", "rise", "scale", "wipe"] as const;

export const SlideTransition = z.object({
  kind: z.enum(transitionKinds),
  /** Omitted = the style's default speed. */
  durationMs: z.number().int().min(150).max(2500).optional()
});
export type SlideTransition = z.infer<typeof SlideTransition>;

/** When an element appears while presenting: on click number `step` (1 = first click). */
export const ElementBuild = z.object({
  step: z.number().int().min(1).max(30),
  effect: z.enum(buildEffects),
  /** Lists only: each line appears on its own click, starting at `step`. */
  byItem: z.boolean().optional()
});
export type ElementBuild = z.infer<typeof ElementBuild>;

/** Living backgrounds (Sprint 8): slow, theme-coloured movement behind the slide while presenting. */
export const ambientKinds = ["none", "aurora", "glow", "drift"] as const;
export const AmbientKind = z.enum(ambientKinds);
export type AmbientKind = z.infer<typeof AmbientKind>;

/** 3D world mode (Sprint 9): slides float in a 3D space and the camera flies between them. */
export const worldKinds = ["off", "path", "orbit", "space"] as const;
export const WorldKind = z.enum(worldKinds);
export type WorldKind = z.infer<typeof WorldKind>;

/** How fast the camera travels in the 3D world. Omitted = "normal". */
export const worldSpeeds = ["slow", "normal", "fast"] as const;
export const WorldSpeed = z.enum(worldSpeeds);
export type WorldSpeed = z.infer<typeof WorldSpeed>;

export const DeckMotion = z.object({
  style: MotionStyle,
  /** Set when the plan came from the motion director or the AI (not hand-made). */
  plannedBy: z.enum(["director", "ai", "user"]).optional(),
  /** Living background while presenting. Omitted = "none". */
  ambient: AmbientKind.optional(),
  /** 3D world while presenting. Omitted = "off" (flat slides). */
  world: WorldKind.optional(),
  /** Camera speed in the 3D world. Omitted = "normal". */
  worldSpeed: WorldSpeed.optional()
});
export type DeckMotion = z.infer<typeof DeckMotion>;

const BaseElement = z.object({
  id,
  x: percent,
  y: percent,
  width: percent,
  height: percent,
  rotation: z.number().finite().min(-360).max(360).optional(),
  zIndex: z.number().int().min(0).max(1000).optional(),
  locked: z.boolean().optional(),
  /** v3 Sprint 13: elements with the same group id are selected and moved together. */
  groupId: z.string().min(1).max(64).optional(),
  /** Motion: build-in while presenting. */
  build: ElementBuild.optional(),
  /** Motion: elements with the same key on neighbouring slides glide into each other (Smart Morph). */
  morphKey: z.string().min(1).max(64).optional()
});

export const TextStyle = z.object({
  fontFamilyToken: FontToken,
  fontSize: z.number().finite().min(8).max(200),
  fontWeight: z.union([z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(700), z.literal(800), z.literal(900)]),
  colorToken: ColorToken,
  /** Decko addition (ADR-013): custom colour overriding colorToken. */
  customColor: HexColor.optional(),
  align: z.enum(["left", "center", "right"]),
  verticalAlign: z.enum(["top", "middle", "bottom"]),
  lineHeight: z.number().finite().min(0.8).max(3).optional(),
  /** Decko addition (ADR-001/015): render each line as a list item with this marker. */
  listStyle: z.enum(listStyles).optional(),
  /** Decko additions (ADR-015), all optional. */
  listAccent: z.boolean().optional(),
  customFont: z.enum(fontIds).optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  textCase: z.enum(["none", "uppercase", "capitalize", "lowercase"]).optional(),
  /** Extra space between letters, in em. */
  letterSpacing: z.number().finite().min(-0.1).max(0.5).optional()
});
export type TextStyle = z.infer<typeof TextStyle>;

export const TextElement = BaseElement.extend({
  type: z.literal("text"),
  content: z.string().max(5000),
  role: z.enum(["title", "subtitle", "body", "caption", "label"]).optional(),
  style: TextStyle,
  /** Link opened when the text is clicked while presenting or in exports (v3 Sprint 16, e.g. a source). */
  href: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  /** v4 Sprint 20C (ADR-048): the text is code — monospace, syntax colours, kept as written. */
  code: z.object({ language: z.enum(codeLanguages) }).optional()
});

export const ShapeElement = BaseElement.extend({
  type: z.literal("shape"),
  shape: z.enum(shapeKinds),
  fillToken: ColorToken.optional(),
  strokeToken: ColorToken.optional(),
  strokeWidth: z.number().finite().min(0).max(50).optional(),
  /** Decko addition (ADR-013): custom colours overriding fillToken/strokeToken. */
  customFill: HexColor.optional(),
  customStroke: HexColor.optional(),
  /** v4 Sprint 19B: 0 = invisible, 1 = solid (default). Used for the dark wash over cover photos. */
  opacity: z.number().finite().min(0).max(1).optional(),
  /** v4 Sprint 20C (ADR-048): an outline icon drawn in the middle of the shape (e.g. a card's badge). */
  icon: z.enum(iconNames as [IconName, ...IconName[]]).optional(),
  /** The icon's colour (default "onAccent", readable on the accent fill). */
  iconToken: ColorToken.optional()
});

/** True when `value` is an https URL on exactly `host`. */
const onHost = (value: string, host: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === host;
  } catch {
    return false;
  }
};

/**
 * A stock photo (ADR-022). Only Unsplash for now: the image is hotlinked from
 * Unsplash's CDN (their API terms) and the photographer is always credited.
 * URLs are locked to Unsplash hosts so a deck can't point images anywhere else.
 */
export const Photo = z.object({
  provider: z.literal("unsplash"),
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  /** Unsplash "raw" URL; size/crop parameters are added when drawing. */
  url: z.string().max(1000).refine((v) => onHost(v, "images.unsplash.com"), "Photo must come from images.unsplash.com"),
  author: z.string().trim().min(1).max(120),
  authorUrl: z.string().max(300).refine((v) => onHost(v, "unsplash.com"), "Author link must be on unsplash.com"),
  /** Average colour, shown while the photo loads. */
  color: HexColor.optional()
});
export type Photo = z.infer<typeof Photo>;

/** Your own photo (v3 Sprint 14, ADR-033): "<user id>/<random id>_<w>x<h>.jpg|png" in the private "photos" bucket (migration 0008). */
export const PHOTO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}_\d{1,5}x\d{1,5}\.(jpg|png)$/;
export const UploadedPhoto = z.object({
  path: z.string().max(120).regex(PHOTO_PATH),
  width: z.number().int().min(1).max(10000),
  height: z.number().int().min(1).max(10000)
});
export type UploadedPhoto = z.infer<typeof UploadedPhoto>;

export const ImageElement = BaseElement.extend({
  type: z.literal("image"),
  assetId: id,
  altText: z.string().max(500),
  fit: z.enum(["contain", "cover"]),
  crop: z.object({ x: percent, y: percent, width: percent, height: percent }).optional(),
  /** Decko addition (ADR-022): the stock photo shown. Omitted = empty photo frame. */
  photo: Photo.optional(),
  /** Your own uploaded photo (v3 Sprint 14). Used instead of `photo`. */
  upload: UploadedPhoto.optional()
});

/** v3 Sprint 12 (ADR-029): drawn as SVG, exported as native PowerPoint charts. */
export const chartTypes = ["bar", "column", "line", "area", "pie", "donut"] as const;
export const ChartElement = BaseElement.extend({
  type: z.literal("chart"),
  chartType: z.enum(chartTypes),
  title: z.string().max(200),
  data: z.array(z.record(z.string().max(64), z.union([z.string().max(200), z.number().finite()]))).max(200),
  categoryKey: z.string().max(64),
  series: z.array(z.object({ key: z.string().max(64), label: z.string().max(100) })).max(12),
  /**
   * Where the numbers come from, shown under the chart: "Your data", a source,
   * or "Example data: replace with yours". The AI never invents numbers
   * without this note (owner review, page 6).
   */
  dataNote: z.string().max(200).optional(),
  /** Value labels on bars/points/slices. Omitted = true. */
  showValues: z.boolean().optional(),
  /** Legend for 2+ series (or pie slices). Omitted = true. */
  showLegend: z.boolean().optional(),
  /** Added to every value label, e.g. "%" or " k". */
  valueSuffix: z.string().max(8).optional()
});

export const diagramTypes = ["flowchart", "timeline", "process", "comparison", "swot", "org", "cycle"] as const;
export const DiagramElement = BaseElement.extend({
  type: z.literal("diagram"),
  diagramType: z.enum(diagramTypes),
  nodes: z.array(z.object({
    id,
    label: z.string().max(200),
    /** Second line (dates on a timeline, roles in an org chart, details in SWOT). */
    detail: z.string().max(500).optional(),
    kind: z.string().max(32).optional()
  })).max(50),
  edges: z.array(z.object({ from: id, to: id, label: z.string().max(100).optional() })).max(100)
});

/** A simple table: first row is the header unless headerRow is false. */
export const TableElement = BaseElement.extend({
  type: z.literal("table"),
  rows: z.array(z.array(z.string().max(300)).min(1).max(8)).min(1).max(15),
  headerRow: z.boolean().optional(),
  /** Text size in 1/1000 of slide width, like text. Omitted = fits automatically. */
  fontSize: z.number().finite().min(8).max(60).optional()
});

/** Built-in 3D models (Sprint 10, ADR-026): made in code, coloured by the theme. */
export const libraryModels = ["globe", "planet", "dna", "atom", "rocket", "gear", "crystal", "bars", "knot", "bulb"] as const;
export const LibraryModel = z.enum(libraryModels);
export type LibraryModel = z.infer<typeof LibraryModel>;

/**
 * An uploaded .glb in the owner's private storage folder: "<user id>/<file id>__<name>.glb".
 * Locked to that shape so a deck can't point the loader anywhere else.
 */
export const MODEL_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}(__[a-z0-9-]{1,60})?\.glb$/;

export const ModelSource = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("library"), model: LibraryModel }),
  z.object({ kind: z.literal("upload"), path: z.string().max(200).regex(MODEL_PATH), name: z.string().trim().min(1).max(120) })
]);
export type ModelSource = z.infer<typeof ModelSource>;

export const ModelElement = BaseElement.extend({
  type: z.literal("model"),
  source: ModelSource,
  altText: z.string().max(500),
  /** Turns slowly on its own. Omitted = true. */
  autoSpin: z.boolean().optional(),
  /** Main colour of a library model. Omitted = accent. Uploads keep their own colours. */
  colorToken: ColorToken.optional()
});

export const SlideElement = z.discriminatedUnion("type", [
  TextElement,
  TableElement,
  ShapeElement,
  ImageElement,
  ChartElement,
  DiagramElement,
  ModelElement
]);

export const SourceReference = z.object({
  id,
  title: z.string().max(300),
  url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  publisher: z.string().max(200).optional(),
  accessedAt: z.iso.datetime().optional(),
  supportsElementIds: z.array(id).max(100).optional(),
  /** Where it came from (v3 Sprint 16): a web page or the user's own file. */
  kind: z.enum(["web", "document"]).optional()
});

export const Slide = z.object({
  id,
  layoutId: z.string().min(1).max(64),
  elements: z.array(SlideElement).max(100),
  speakerNotes: z.string().max(10000),
  sources: z.array(SourceReference).max(50),
  /** Motion: how this slide arrives. */
  transition: SlideTransition.optional(),
  /** v4 Sprint 20B (ADR-047): a small "Source: …" line at the bottom of the slide, from `sources`. */
  showSources: z.boolean().optional(),
  /**
   * v4 Sprint 20B: facts on the slide (numbers, dates, names) that generation could not find in
   * what it checked them against — the research, the user's files and prompt ("research"), or,
   * without research, the approved outline too ("outline"). Shown in the Check tab while the
   * slide still says them; the text itself is never changed.
   */
  unverified: z.array(z.object({ text: z.string().min(1).max(80), against: z.enum(["research", "outline"]) })).max(20).optional()
});

/**
 * Brand applied to a deck (v3 Sprint 14, ADR-033): a copy of the Brand Kit, kept
 * in the deck so presenting, share links and every export look the same.
 * Colours replace the theme's accents; fonts replace its heading/body fonts.
 */
export const LOGO_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_LOGO_CHARS = 200_000;
export const Brand = z.object({
  /** PNG, resized in the browser (at most 600 × 300). */
  logo: z.string().max(MAX_LOGO_CHARS).regex(LOGO_DATA_URL).optional(),
  /** The logo's size in pixels (for its shape in exports). */
  logoWidth: z.number().int().min(1).max(4000).optional(),
  logoHeight: z.number().int().min(1).max(4000).optional(),
  accent: HexColor.optional(),
  accent2: HexColor.optional(),
  headingFont: z.enum(fontIds).optional(),
  bodyFont: z.enum(fontIds).optional(),
  footer: z.string().trim().max(80).optional(),
  /** Omitted = shown. */
  showLogo: z.boolean().optional(),
  showFooter: z.boolean().optional()
});
export type Brand = z.infer<typeof Brand>;

export const PresentationDocument = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id,
  title: z.string().min(1).max(200),
  aspectRatio: z.literal("16:9"),
  themeId: z.string().min(1).max(64),
  locale: z.string().min(2).max(35),
  slides: z.array(Slide).min(1).max(100),
  /** Motion: deck style. Omitted = "smooth" (owner decision 2026-12-19). */
  motion: DeckMotion.optional(),
  /** Brand Kit copy (v3 Sprint 14). Omitted = the theme as it is. */
  brand: Brand.optional(),
  /** How the deck was made (v4, D11): drives the "AI generated" label. Omitted = unknown (older decks). */
  origin: z.enum(["ai", "template", "redesign"]).optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});

export type TextElement = z.infer<typeof TextElement>;
export type ShapeElement = z.infer<typeof ShapeElement>;
export type ImageElement = z.infer<typeof ImageElement>;
export type ChartElement = z.infer<typeof ChartElement>;
export type DiagramElement = z.infer<typeof DiagramElement>;
export type TableElement = z.infer<typeof TableElement>;
export type ModelElement = z.infer<typeof ModelElement>;
export type SlideElement = z.infer<typeof SlideElement>;
export type SourceReference = z.infer<typeof SourceReference>;
export type Slide = z.infer<typeof Slide>;
export type PresentationDocument = z.infer<typeof PresentationDocument>;

/** Validate untrusted input (API body, model output, stored JSON). */
export function parsePresentation(input: unknown) {
  return PresentationDocument.safeParse(input);
}
