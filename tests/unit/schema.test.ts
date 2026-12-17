import { describe, expect, it } from "vitest";
import { parsePresentation, type PresentationDocument } from "@/slide-engine/schema";
import { normalizeElement } from "@/slide-engine/schema/normalize";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";

describe("canonical schema", () => {
  it("accepts the demo deck", () => {
    const result = parsePresentation(createDemoDeck());
    expect(result.success, JSON.stringify(!result.success && result.error.issues)).toBe(true);
  });

  it("rejects unknown element types (allowlist)", () => {
    const deck = createDemoDeck() as unknown as { slides: { elements: unknown[] }[] };
    deck.slides[0].elements.push({ id: "x", type: "html", x: 0, y: 0, width: 10, height: 10, html: "<script>" });
    expect(parsePresentation(deck).success).toBe(false);
  });

  it("rejects out-of-range coordinates", () => {
    const deck: PresentationDocument = createDemoDeck();
    deck.slides[0].elements[0] = { ...deck.slides[0].elements[0], x: 140 };
    expect(parsePresentation(deck).success).toBe(false);
  });

  it("rejects a deck with no slides and a wrong schemaVersion", () => {
    expect(parsePresentation({ ...createDemoDeck(), slides: [] }).success).toBe(false);
    expect(parsePresentation({ ...createDemoDeck(), schemaVersion: 2 }).success).toBe(false);
  });

  it("keeps slide and element IDs unique", () => {
    const deck = createDemoDeck();
    const ids = deck.slides.flatMap((s) => [s.id, ...s.elements.map((e) => e.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("normalizeElement", () => {
  const base = { id: "s", type: "shape" as const, shape: "rectangle" as const };

  it("pulls elements back inside the canvas", () => {
    const n = normalizeElement({ ...base, x: 95, y: 90, width: 20, height: 30 });
    expect(n.x + n.width).toBeLessThanOrEqual(100);
    expect(n.y + n.height).toBeLessThanOrEqual(100);
    expect(n).toMatchObject({ x: 80, y: 70, width: 20, height: 30 });
  });

  it("enforces a minimum size and clamps negatives", () => {
    expect(normalizeElement({ ...base, x: -5, y: -1, width: 0, height: 500 })).toMatchObject({ x: 0, y: 0, width: 1, height: 100 });
  });
});
