/** v2 Sprint 10: 3D models (schema, file checks, built-in library, editing, export, search, renderer). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Box3, Mesh, type Object3D } from "three";
import { buildSlide } from "@/slide-engine/layouts";
import { libraryModels, parsePresentation, SlideElement, type ModelElement, type PresentationDocument, type Slide } from "@/slide-engine/schema";
import { getTheme } from "@/slide-engine/themes";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ModelMode, posterSize } from "@/slide-engine/renderer/ModelBox";
import { checkGlb, MAX_MODEL_BYTES, modelDisplayName, modelSlug } from "@/features/models/glb";
import { modelCatalog, modelName, modelPalette } from "@/features/models/catalog";
import { buildLibraryModel } from "@/features/models/library";
import { applyOperation, newModelElement, OperationError } from "@/features/editing/operations";
import { planDeck } from "@/features/export/pptx";
import { slideSearchText } from "@/features/presentations/search";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const UID = "0b6f7c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";
const FILE = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const uploadPath = `${UID}/${FILE}__my-rocket.glb`;

const model = (over: Partial<ModelElement> = {}): ModelElement => ({ ...newModelElement({ kind: "library", model: "globe" }, "A globe"), id: "m1", ...over });
const slide = (elements: Slide["elements"]): Slide => ({ ...buildSlide("title", { title: "Models" }, (() => { let n = 0; return () => `e${++n}`; })()), id: "s1", elements });
const deck = (elements: Slide["elements"], themeId = "midnight-violet"): PresentationDocument => ({
  schemaVersion: 1, id: "d1", title: "Models", aspectRatio: "16:9", themeId, locale: "en",
  slides: [slide(elements)], createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z"
});

/** A minimal valid .glb: header + JSON chunk (+ optional tweaks to the JSON). */
function glb(json: Record<string, unknown> = { asset: { version: "2.0" }, meshes: [{ primitives: [] }] }, version = 2, magic = 0x46546c67): ArrayBuffer {
  let text = JSON.stringify(json);
  while (text.length % 4) text += " ";
  const bytes = new TextEncoder().encode(text);
  const buffer = new ArrayBuffer(20 + bytes.length);
  const view = new DataView(buffer);
  view.setUint32(0, magic, true);
  view.setUint32(4, version, true);
  view.setUint32(8, buffer.byteLength, true);
  view.setUint32(12, bytes.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buffer, 20).set(bytes);
  return buffer;
}

describe("3D model element schema", () => {
  it("accepts built-in models and uploads in the owner's folder", () => {
    expect(SlideElement.safeParse(model()).success).toBe(true);
    expect(SlideElement.safeParse(model({ source: { kind: "upload", path: uploadPath, name: "My rocket" } })).success).toBe(true);
    expect(parsePresentation(deck([model()])).success).toBe(true);
  });

  it("rejects uploads that point anywhere else, and unknown built-ins", () => {
    for (const path of ["https://evil.example/x.glb", `${UID}/../other/${FILE}.glb`, `${UID}/${FILE}.gltf`, `${UID}/${FILE}__Bad Name.glb`, `/${FILE}.glb`]) {
      expect(SlideElement.safeParse(model({ source: { kind: "upload", path, name: "x" } })).success, path).toBe(false);
    }
    expect(SlideElement.safeParse({ ...model(), source: { kind: "library", model: "dragon" } }).success).toBe(false);
  });

  it("has a name and a description for every built-in model", () => {
    for (const m of libraryModels) {
      expect(modelCatalog[m].name.length).toBeGreaterThan(1);
      expect(modelCatalog[m].alt.length).toBeGreaterThan(5);
    }
    expect(modelName({ kind: "upload", path: uploadPath, name: "My rocket" })).toBe("My rocket");
  });
});

describe(".glb file checks", () => {
  it("accepts a self-contained glTF 2.0 binary", () => {
    expect(checkGlb(glb()).ok).toBe(true);
  });

  it("explains every rejection in plain words", () => {
    const reason = (buffer: ArrayBuffer) => {
      const r = checkGlb(buffer);
      return r.ok ? "" : r.reason;
    };
    expect(reason(new TextEncoder().encode("solid cube\nendsolid").buffer as ArrayBuffer)).toMatch(/isn't a \.glb/);
    expect(reason(glb(undefined, 2, 0x12345678))).toMatch(/isn't a \.glb/);
    expect(reason(glb(undefined, 1))).toMatch(/old glTF version/);
    expect(reason(glb({ asset: { version: "2.0" }, meshes: [{}], extensionsRequired: ["KHR_draco_mesh_compression"] }))).toMatch(/Draco compression/);
    expect(reason(glb({ asset: { version: "2.0" }, meshes: [{}], extensionsUsed: ["EXT_meshopt_compression", "KHR_texture_basisu"] }))).toMatch(/meshopt compression and Basis/);
    expect(reason(glb({ asset: { version: "2.0" }, meshes: [{}], buffers: [{ uri: "https://example.com/data.bin" }] }))).toMatch(/links to separate files/);
    expect(reason(glb({ asset: { version: "2.0" }, meshes: [{}], images: [{ uri: "texture.png" }] }))).toMatch(/links to separate files/);
    expect(reason(glb({ asset: { version: "2.0" } }))).toMatch(/no 3D shapes/);
    expect(reason(new ArrayBuffer(MAX_MODEL_BYTES + 1))).toMatch(/up to 15 MB/);
  });

  it("turns file names into safe storage names and readable titles", () => {
    expect(modelSlug("My Rocket v2.GLB")).toBe("my-rocket-v2");
    expect(modelSlug("Ünïcode ✨ model.glb")).toBe("unicode-model");
    expect(modelSlug("!!!.glb")).toBe("model");
    expect(modelSlug(`${"a".repeat(80)}.glb`)).toHaveLength(60);
    expect(modelDisplayName("My Rocket v2.glb")).toBe("My Rocket v2");
  });
});

describe("built-in library", () => {
  it("builds every model with real geometry and a finite size", () => {
    const palette = modelPalette(getTheme("midnight-violet").colors);
    for (const m of libraryModels) {
      const object: Object3D = buildLibraryModel(m, palette);
      let meshes = 0;
      object.traverse((o) => { if (o instanceof Mesh) meshes++; });
      expect(meshes, m).toBeGreaterThan(0);
      const box = new Box3().setFromObject(object);
      expect(Number.isFinite(box.min.x) && Number.isFinite(box.max.y), m).toBe(true);
      expect(box.max.x - box.min.x, m).toBeGreaterThan(0.1);
    }
  });

  it("takes its colours from the theme, so lines show on dark and light themes", () => {
    const dark = modelPalette(getTheme("midnight-violet").colors);
    const light = modelPalette(getTheme("paper-light").colors);
    expect(dark.main).toBe(getTheme("midnight-violet").colors.accent);
    expect(dark.second).toBe(getTheme("midnight-violet").colors.accent2);
    expect(dark.neutral).not.toBe(light.neutral);
    const swapped = modelPalette(getTheme("midnight-violet").colors, "accent2");
    expect(swapped.main).toBe(getTheme("midnight-violet").colors.accent2);
    expect(swapped.second).toBe(getTheme("midnight-violet").colors.accent);
  });
});

describe("editing 3D models", () => {
  it("adds a model inside the slide", () => {
    const el = newModelElement({ kind: "library", model: "rocket" }, "A rocket");
    expect(el.x + el.width).toBeLessThanOrEqual(100);
    expect(el.y + el.height).toBeLessThanOrEqual(100);
    const next = applyOperation(deck([]), { type: "add_element", slideId: "s1", element: el });
    expect(next.slides[0].elements.at(-1)).toMatchObject({ type: "model", source: { model: "rocket" } });
  });

  it("changes the model, spin, colour and description; stores only what differs from the defaults", () => {
    let doc = deck([model()]);
    doc = applyOperation(doc, { type: "update_model", slideId: "s1", elementId: "m1", patch: { autoSpin: false, colorToken: "accent2", altText: "Spinning planet" } });
    expect(doc.slides[0].elements[0]).toMatchObject({ autoSpin: false, colorToken: "accent2", altText: "Spinning planet" });
    doc = applyOperation(doc, { type: "update_model", slideId: "s1", elementId: "m1", patch: { autoSpin: true, colorToken: "accent", source: { kind: "library", model: "planet" } } });
    const el = doc.slides[0].elements[0] as ModelElement;
    expect(el.source).toEqual({ kind: "library", model: "planet" });
    expect("autoSpin" in el).toBe(false);
    expect("colorToken" in el).toBe(false);
    expect(parsePresentation(doc).success).toBe(true);
  });

  it("refuses an upload path outside the storage folder shape, and non-model elements", () => {
    const doc = deck([model(), { ...buildSlide("title", { title: "T" }, () => "t1").elements[0], id: "t1" }]);
    expect(() => applyOperation(doc, { type: "update_model", slideId: "s1", elementId: "m1", patch: { source: { kind: "upload", path: "https://evil.example/x.glb", name: "x" } } })).toThrow(OperationError);
    expect(() => applyOperation(doc, { type: "update_model", slideId: "s1", elementId: "t1", patch: { autoSpin: false } })).toThrow(/not a 3D model/);
  });
});

describe("exports and search", () => {
  it("plans a still picture for PowerPoint, sized to the frame, with a labelled fallback", () => {
    const plan = planDeck(deck([model({ x: 10, y: 10, width: 40, height: 60 })]));
    const item = plan.slides[0].items.find((i) => i.kind === "model");
    expect(item).toBeDefined();
    if (item?.kind !== "model") return;
    expect(item.px.width / item.px.height).toBeCloseTo((40 * 16) / (60 * 9), 1);
    expect(Math.max(item.px.width, item.px.height)).toBeLessThanOrEqual(2048);
    expect(item.fallback.label).toBe("3D model: Globe");
    expect(item.altText).toBe("A globe");
    expect(item.palette.main).toBe(getTheme("midnight-violet").colors.accent);
  });

  it("finds slides by a model's description", () => {
    expect(slideSearchText(slide([model({ altText: "Turning globe of Europe" })])).text).toContain("Turning globe of Europe");
  });

  it("sizes posters to the frame's shape", () => {
    expect(posterSize({ width: 32, height: 56.89 }, 900)).toEqual({ width: 900, height: 900 });
    const tall = posterSize({ width: 20, height: 80 }, 900);
    expect(tall.height).toBe(900);
    expect(tall.width).toBeLessThan(900);
  });
});

describe("renderer", () => {
  it("draws a light placeholder offscreen and a pending still picture elsewhere (three.js loads lazily)", () => {
    const theme = getTheme("midnight-violet");
    const { container, unmount } = render(<ModelMode mode="off"><SlideRenderer slide={slide([model()])} theme={theme} /></ModelMode>);
    expect(container.querySelector("[data-model-placeholder]")).not.toBeNull();
    expect(container.querySelector("canvas")).toBeNull();
    unmount();
    const poster = render(<SlideRenderer slide={slide([model()])} theme={theme} />);
    expect(poster.container.querySelector("[data-model-pending]")).not.toBeNull();
  });

  it("labels a live model for screen readers", () => {
    render(<ModelMode mode="live"><SlideRenderer slide={slide([model({ altText: "A turning globe" })])} theme={getTheme("paper-light")} /></ModelMode>);
    expect(screen.getByRole("img", { name: "A turning globe" })).toBeTruthy();
  });
});
