# 04 — Canonical Slide Schema

## Design goals

- Versioned and migratable.
- Stable IDs for presentations, slides, and elements.
- Content separated from visual theme tokens.
- Percent-based positions on a canonical 16:9 coordinate system.
- Native/editable output where possible.
- Strict schema validation and element-type allowlists.

## Recommended model

```ts
type PresentationDocument = {
  schemaVersion: 1;
  id: string;
  title: string;
  aspectRatio: "16:9";
  themeId: string;
  locale: string;
  slides: Slide[];
  createdAt: string;
  updatedAt: string;
};

type Slide = {
  id: string;
  layoutId: string;
  elements: SlideElement[];
  speakerNotes: string;
  sources: SourceReference[];
};

type SlideElement =
  | TextElement
  | ShapeElement
  | ImageElement
  | ChartElement
  | DiagramElement;

type BaseElement = {
  id: string;
  x: number;       // 0..100 percent
  y: number;       // 0..100 percent
  width: number;   // 0..100 percent
  height: number;  // 0..100 percent
  rotation?: number;
  zIndex?: number;
  locked?: boolean;
};

type TextElement = BaseElement & {
  type: "text";
  content: string;
  role?: "title" | "subtitle" | "body" | "caption" | "label";
  style: {
    fontFamilyToken: string;
    fontSize: number;
    fontWeight: 400 | 500 | 600 | 700 | 800;
    colorToken: string;
    align: "left" | "center" | "right";
    verticalAlign: "top" | "middle" | "bottom";
    lineHeight?: number;
  };
};

type ShapeElement = BaseElement & {
  type: "shape";
  shape: "rectangle" | "roundedRectangle" | "ellipse" | "line" | "arrow";
  fillToken?: string;
  strokeToken?: string;
  strokeWidth?: number;
};

type ImageElement = BaseElement & {
  type: "image";
  assetId: string;
  altText: string;
  fit: "contain" | "cover";
  crop?: { x: number; y: number; width: number; height: number };
};

type ChartElement = BaseElement & {
  type: "chart";
  chartType: "bar" | "line" | "pie" | "area";
  title: string;
  data: Array<Record<string, string | number>>;
  categoryKey: string;
  series: Array<{ key: string; label: string }>;
};

type DiagramElement = BaseElement & {
  type: "diagram";
  diagramType: "flowchart" | "timeline" | "process" | "comparison";
  nodes: Array<{ id: string; label: string; kind?: string }>;
  edges: Array<{ from: string; to: string; label?: string }>;
};

type SourceReference = {
  id: string;
  title: string;
  url?: string;
  publisher?: string;
  accessedAt?: string;
  supportsElementIds?: string[];
};
```

## Coordinate rules

- Canonical canvas: 1000 × 562.5 logical units, represented as 0..100 percentages.
- Clamp positions to allowed ranges during normalization.
- Use font-size tokens mapped to the preview and exporter.
- Text-fit checks must use actual rendered measurements where possible, not just character count.
- Avoid content overflow by allowing a layout-specific maximum content budget and font scaling bounds.

## Editing operations

Represent changes as typed operations rather than opaque natural-language mutations:
- `update_text(elementId, content)`
- `move_element(elementId, x, y)`
- `resize_element(elementId, width, height)`
- `change_theme(themeId)`
- `reorder_slide(slideId, targetIndex)`
- `insert_slide(layoutId, content)`
- `delete_slide(slideId)`

AI-proposed operations must be validated, previewable, and reversible. The server must verify all referenced IDs belong to the target presentation.
