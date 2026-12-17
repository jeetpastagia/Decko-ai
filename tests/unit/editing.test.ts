import { describe, expect, it } from "vitest";
import { applyOperation, newShapeElement, newTextElement, OperationError, type Operation } from "@/features/editing/operations";
import { historyReducer, initHistory, HISTORY_LIMIT } from "@/features/editing/history";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { buildSlide, layoutIds, slideToContent } from "@/slide-engine/layouts";
import { parsePresentation, type TextElement } from "@/slide-engine/schema";
import { sequentialIds } from "@/slide-engine/ids";

const deck = createDemoDeck();
const s0 = deck.slides[0];
const titleEl = s0.elements.find((e) => e.type === "text" && e.role === "title")!;
const apply = (op: Operation, doc = deck) => applyOperation(doc, op);
const valid = (doc: unknown) => expect(parsePresentation(doc).success).toBe(true);

describe("applyOperation", () => {
  it("updates text without mutating the input", () => {
    const next = apply({ type: "update_text", slideId: s0.id, elementId: titleEl.id, content: "Hello" });
    expect((next.slides[0].elements.find((e) => e.id === titleEl.id) as TextElement).content).toBe("Hello");
    expect((titleEl as TextElement).content).toBe("The Future of Better Ideas");
    expect(next.updatedAt).not.toBe(deck.updatedAt);
    valid(next);
  });

  it("rejects unknown slide and element IDs", () => {
    expect(() => apply({ type: "update_text", slideId: "nope", elementId: titleEl.id, content: "x" })).toThrow(OperationError);
    expect(() => apply({ type: "delete_element", slideId: s0.id, elementId: "nope" })).toThrow(OperationError);
    expect(() => apply({ type: "reorder_slide", slideId: "nope", targetIndex: 0 })).toThrow(OperationError);
  });

  it("rejects text edits on non-text elements", () => {
    const shape = s0.elements.find((e) => e.type === "shape")!;
    expect(() => apply({ type: "update_text", slideId: s0.id, elementId: shape.id, content: "x" })).toThrow(/not a text/);
  });

  it("keeps moved and resized elements inside the canvas", () => {
    const moved = apply({ type: "move_element", slideId: s0.id, elementId: titleEl.id, x: 99, y: -20 });
    const el = moved.slides[0].elements.find((e) => e.id === titleEl.id)!;
    expect(el.x + el.width).toBeLessThanOrEqual(100);
    expect(el.y).toBe(0);
    const resized = apply({ type: "resize_element", slideId: s0.id, elementId: titleEl.id, width: 500, height: 0 });
    const r = resized.slides[0].elements.find((e) => e.id === titleEl.id)!;
    expect(r.width).toBeLessThanOrEqual(100);
    expect(r.height).toBeGreaterThanOrEqual(1);
    valid(resized);
  });

  it("does not move locked elements", () => {
    const locked = { ...deck, slides: [{ ...s0, elements: s0.elements.map((e) => (e.id === titleEl.id ? { ...e, locked: true } : e)) }, ...deck.slides.slice(1)] };
    const after = apply({ type: "move_element", slideId: s0.id, elementId: titleEl.id, x: 50, y: 50 }, locked);
    expect(after.slides[0].elements.find((e) => e.id === titleEl.id)!.x).toBe(titleEl.x);
  });

  it("clamps font size", () => {
    const next = apply({ type: "update_text_style", slideId: s0.id, elementId: titleEl.id, style: { fontSize: 999 } });
    expect((next.slides[0].elements.find((e) => e.id === titleEl.id) as TextElement).style.fontSize).toBe(200);
  });

  it("adds and deletes elements", () => {
    const text = newTextElement();
    const added = apply({ type: "add_element", slideId: s0.id, element: text });
    expect(added.slides[0].elements.at(-1)?.id).toBe(text.id);
    expect(() => apply({ type: "add_element", slideId: s0.id, element: text }, added)).toThrow(/already exists/);
    const removed = apply({ type: "delete_element", slideId: s0.id, elementId: text.id }, added);
    expect(removed.slides[0].elements).toHaveLength(s0.elements.length);
    valid(apply({ type: "add_element", slideId: s0.id, element: newShapeElement("arrow") }));
  });

  it("changes paint order", () => {
    const first = s0.elements[0].id;
    const next = apply({ type: "reorder_element", slideId: s0.id, elementId: first, direction: "forward" });
    expect(next.slides[0].elements[1].id).toBe(first);
    expect(apply({ type: "reorder_element", slideId: s0.id, elementId: first, direction: "backward" })).toBe(deck);
  });

  it("inserts, duplicates and deletes slides with unique IDs", () => {
    const inserted = apply({ type: "insert_slide", index: 1, layoutId: "bullets" });
    expect(inserted.slides).toHaveLength(deck.slides.length + 1);
    expect(inserted.slides[1].layoutId).toBe("bullets");

    const dup = apply({ type: "duplicate_slide", slideId: s0.id });
    expect(dup.slides[1].id).not.toBe(s0.id);
    const ids = dup.slides.flatMap((s) => [s.id, ...s.elements.map((e) => e.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    valid(dup);

    const deleted = apply({ type: "delete_slide", slideId: s0.id });
    expect(deleted.slides[0].id).toBe(deck.slides[1].id);
  });

  it("never deletes the last slide", () => {
    const single = { ...deck, slides: [s0] };
    expect(() => apply({ type: "delete_slide", slideId: s0.id }, single)).toThrow(/at least one/);
  });

  it("reorders slides and keeps their IDs", () => {
    const next = apply({ type: "reorder_slide", slideId: s0.id, targetIndex: 99 });
    expect(next.slides.at(-1)?.id).toBe(s0.id);
    expect(next.slides.map((s) => s.id).sort()).toEqual(deck.slides.map((s) => s.id).sort());
    expect(apply({ type: "reorder_slide", slideId: s0.id, targetIndex: 0 })).toBe(deck);
  });

  it("changes layout while keeping text, notes and slide identity", () => {
    const bullets = deck.slides[1];
    const next = apply({ type: "change_layout", slideId: bullets.id, layoutId: "two-column" });
    const changed = next.slides[1];
    expect(changed.id).toBe(bullets.id);
    expect(changed.layoutId).toBe("two-column");
    expect(changed.speakerNotes).toBe(bullets.speakerNotes);
    const text = changed.elements.filter((e) => e.type === "text").map((e) => (e as TextElement).content).join("\n");
    expect(text).toContain("Good ideas deserve better slides");
    valid(next);
  });

  it("replaces a slide (regeneration) but keeps its ID", () => {
    const fresh = buildSlide("quote", { title: "New words" }, sequentialIds("n"));
    const next = apply({ type: "replace_slide", slideId: s0.id, slide: fresh });
    expect(next.slides[0].id).toBe(s0.id);
    expect(next.slides[0].layoutId).toBe("quote");
    expect(next.slides[1]).toBe(deck.slides[1]); // unrelated slides untouched
  });

  it("updates notes and theme", () => {
    expect(apply({ type: "update_notes", slideId: s0.id, speakerNotes: "Say hi" }).slides[0].speakerNotes).toBe("Say hi");
    expect(apply({ type: "change_theme", themeId: "neon" }).themeId).toBe("neon");
    expect(apply({ type: "rename_deck", title: "" }).title).toBe("Untitled presentation");
  });
});

describe("slideToContent", () => {
  it.each(layoutIds)("round-trips the title through the %s layout", (layoutId) => {
    const slide = buildSlide(layoutId, { title: "Round trip", stat: "42%", bullets: ["a", "b"], leftBullets: ["l"], rightBullets: ["r"] }, sequentialIds());
    expect(slideToContent(slide).title).toBe("Round trip");
  });

  it("keeps bullets and two-column content", () => {
    const slide = buildSlide("two-column", { title: "T", leftHeading: "L", leftBullets: ["a", "b"], rightHeading: "R", rightBullets: ["c"] }, sequentialIds());
    expect(slideToContent(slide)).toMatchObject({ title: "T", leftHeading: "L", leftBullets: ["a", "b"], rightHeading: "R", rightBullets: ["c"] });
  });

  it("recovers the stat", () => {
    const slide = buildSlide("stat", { title: "Growth", stat: "3×", subtitle: "Context" }, sequentialIds());
    expect(slideToContent(slide)).toMatchObject({ title: "Growth", stat: "3×", subtitle: "Context" });
  });
});

describe("history", () => {
  const edit = (content: string, now: number) => ({ type: "apply" as const, op: { type: "update_text" as const, slideId: s0.id, elementId: titleEl.id, content }, now });

  it("undoes and redoes", () => {
    let h = initHistory(deck);
    h = historyReducer(h, { type: "apply", op: { type: "change_theme", themeId: "neon" } });
    expect(h.doc.themeId).toBe("neon");
    h = historyReducer(h, { type: "undo" });
    expect(h.doc).toBe(deck);
    h = historyReducer(h, { type: "redo" });
    expect(h.doc.themeId).toBe("neon");
  });

  it("merges rapid typing into one undo step", () => {
    let h = initHistory(deck);
    h = historyReducer(h, edit("H", 1000));
    h = historyReducer(h, edit("He", 1300));
    h = historyReducer(h, edit("Hey", 1600));
    expect(h.past).toHaveLength(1);
    h = historyReducer(h, edit("Hey!", 9000)); // after a pause → new step
    expect(h.past).toHaveLength(2);
  });

  it("clears redo after a new edit and reports rejected operations", () => {
    let h = initHistory(deck);
    h = historyReducer(h, { type: "apply", op: { type: "change_theme", themeId: "neon" } });
    h = historyReducer(h, { type: "undo" });
    h = historyReducer(h, { type: "apply", op: { type: "change_theme", themeId: "ocean" } });
    expect(h.future).toHaveLength(0);
    const bad = historyReducer(h, { type: "apply", op: { type: "delete_slide", slideId: "nope" } });
    expect(bad.doc).toBe(h.doc);
    expect(bad.error).toMatch(/not found/);
  });

  it("caps history length", () => {
    let h = initHistory(deck);
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = historyReducer(h, { type: "apply", op: { type: "change_theme", themeId: i % 2 ? "neon" : "ocean" } });
    expect(h.past.length).toBe(HISTORY_LIMIT);
  });
});
