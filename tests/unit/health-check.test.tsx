import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { backgroundBehind, checkDeck, inkBox, insideSlide, LIMITS, matchingFont, rotatedBounds, shrunkFontSize, upscaleOf, worstBySlide } from "@/features/quality/health-check";
import { templateDeck, templates } from "@/features/templates/catalog";
import { deckTheme } from "@/slide-engine/themes";
import type { ImageElement } from "@/slide-engine/schema";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { getTheme } from "@/slide-engine/themes";
import { newShapeElement, newTextElement } from "@/features/editing/operations";
import type { PresentationDocument, TextElement } from "@/slide-engine/schema";
import { HealthPanel } from "@/components/editor/HealthPanel";

afterEach(cleanup);

function deckWithNotes(): PresentationDocument {
  const deck = createDemoDeck();
  deck.slides.forEach((s) => (s.speakerNotes ||= "Notes"));
  return deck;
}

describe("checkDeck", () => {
  it("finds no problems or warnings in the demo deck", () => {
    const deck = deckWithNotes();
    const issues = checkDeck(deck, getTheme(deck.themeId));
    expect(issues.filter((i) => i.severity !== "tip")).toEqual([]);
  });

  it("reports overflow as an error with a shrink fix", () => {
    const deck = deckWithNotes();
    const el = deck.slides[1].elements.find((e) => e.type === "text")!;
    const issues = checkDeck(deck, getTheme(deck.themeId), new Map([[el.id, 1.3]]));
    const overflow = issues.find((i) => i.kind === "overflow");
    expect(overflow).toMatchObject({ severity: "error", slideIndex: 1, elementId: el.id, fix: "shrink_text" });
    expect(overflow?.message).toMatch(/30%/);
  });

  it("flags low contrast, tiny text, long lists, wordy slides, empty boxes and repeat titles", () => {
    const deck = deckWithNotes();
    const theme = getTheme(deck.themeId);
    const s = deck.slides[2];
    const base = newTextElement().style;
    s.elements.push(
      newTextElement({ id: "faint", content: "Hard to see", style: { ...base, customColor: theme.colors.background } }),
      newTextElement({ id: "tiny", content: "Fine print", style: { ...base, fontSize: 10 } }),
      newTextElement({ id: "list", content: "a\nb\nc\nd\ne\nf\ng", style: { ...base, listStyle: "bullet" } }),
      newTextElement({ id: "wordy", content: "word ".repeat(LIMITS.maxWordsPerSlide + 5) }),
      newTextElement({ id: "empty", content: "  " })
    );
    const t0 = deck.slides[1].elements.find((e) => e.type === "text" && e.role === "title") as TextElement;
    const t1 = deck.slides[3].elements.find((e) => e.type === "text" && e.role === "title") as TextElement;
    t1.content = t0.content.toUpperCase();
    deck.slides[4].speakerNotes = "";

    const kinds = checkDeck(deck, theme).map((i) => `${i.kind}:${i.elementId ?? i.slideIndex}`);
    expect(kinds).toEqual(expect.arrayContaining([
      "contrast:faint", "tiny_text:tiny", "too_many_bullets:list", "too_many_words:2", "empty_text:empty", "duplicate_title:3", "missing_notes:4"
    ]));
  });

  it("checks text contrast against a shape behind it", () => {
    const deck = deckWithNotes();
    const theme = getTheme(deck.themeId);
    const slide = deck.slides[2];
    const card = { ...newShapeElement("rectangle"), id: "card", x: 10, y: 10, width: 50, height: 50, fillToken: "accent" as const };
    const label = newTextElement({ id: "lbl", x: 15, y: 15, width: 30, height: 10, content: "On accent", style: { ...newTextElement().style, colorToken: "onAccent" } });
    slide.elements.push(card, label);
    expect(backgroundBehind(slide, label, theme)).toBe(theme.colors.accent);
    expect(checkDeck(deck, theme).some((i) => i.elementId === "lbl" && i.kind === "contrast")).toBe(false);
  });

  it("finds no overlap, off-slide, font or photo warnings in the templates", () => {
    for (const t of templates) {
      const deck = templateDeck(t);
      const found = checkDeck(deck, deckTheme(deck)).filter((i) => ["overlap", "off_slide", "too_many_fonts", "low_resolution", "contrast"].includes(i.kind));
      expect(found, `${t.id}: ${found.map((f) => f.message).join("; ")}`).toEqual([]);
    }
  });

  it("flags text covering a chart or another text, but not text on a full-slide photo or a short label in a wide box", () => {
    const deck = deckWithNotes();
    const theme = getTheme(deck.themeId);
    const s = deck.slides[2];
    const base = newTextElement().style;
    s.elements = [
      newTextElement({ id: "a", x: 10, y: 10, width: 40, height: 20, content: "A long line of words that fills the box", style: { ...base, fontSize: 30 } }),
      newTextElement({ id: "b", x: 12, y: 12, width: 40, height: 20, content: "Another long line of words on top", style: { ...base, fontSize: 30 } }),
      newTextElement({ id: "short", x: 55, y: 60, width: 44, height: 6, content: "01 / INTRO", style: { ...base, fontSize: 14 } }),
      { id: "pic", type: "image", x: 80, y: 50, width: 20, height: 50, assetId: "p", altText: "x", fit: "cover", photo: { provider: "unsplash", id: "p1", url: "https://images.unsplash.com/p", author: "A", authorUrl: "https://unsplash.com/@a" } } as ImageElement
    ];
    const kinds = checkDeck(deck, theme).filter((i) => i.slideIndex === 2 && i.kind === "overlap").map((i) => i.elementId);
    expect(kinds).toEqual(["b"]);
    // The label's letters sit at the left of its box, nowhere near the photo.
    expect(inkBox(s.elements[2] as TextElement).width).toBeLessThan(10);
    // A photo filling the slide is a backdrop.
    s.elements = [{ ...(s.elements[3] as ImageElement), x: 0, y: 0, width: 100, height: 100 }, s.elements[0]];
    expect(checkDeck(deck, theme).some((i) => i.slideIndex === 2 && i.kind === "overlap")).toBe(false);
  });

  it("flags rotated elements poking off the slide and moves them back", () => {
    const box = { x: 75, y: 30, width: 25, height: 40, rotation: 30 };
    const b = rotatedBounds(box);
    expect(b.x + b.width).toBeGreaterThan(101);
    const to = insideSlide(box);
    const after = rotatedBounds({ ...box, ...to });
    expect(after.x + after.width).toBeCloseTo(100, 5);
    const deck = deckWithNotes();
    deck.slides[2].elements.push({ ...newShapeElement("rectangle"), id: "tilt", ...box });
    expect(checkDeck(deck, getTheme(deck.themeId)).find((i) => i.elementId === "tilt")).toMatchObject({ kind: "off_slide", fix: "move_inside" });
  });

  it("flags blurry uploads, empty frames and missing alt text; checks contrast on stock photos", () => {
    const deck = deckWithNotes();
    const theme = getTheme(deck.themeId);
    const small: ImageElement = { id: "small", type: "image", x: 0, y: 0, width: 50, height: 50, assetId: "u", altText: "", fit: "cover", upload: { path: "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000001_400x300.jpg", width: 400, height: 300 } };
    expect(upscaleOf(small)).toBeCloseTo(2.4, 1);
    expect(upscaleOf({ ...small, upload: { ...small.upload!, width: 4000, height: 3000 } })).toBeLessThan(1);
    const frame: ImageElement = { id: "frame", type: "image", x: 60, y: 0, width: 30, height: 30, assetId: "pending", altText: "x", fit: "cover" };
    const photo: ImageElement = { id: "photo", type: "image", x: 0, y: 60, width: 40, height: 40, assetId: "p", altText: "Sea", fit: "cover", photo: { provider: "unsplash", id: "p1", url: "https://images.unsplash.com/p", author: "A", authorUrl: "https://unsplash.com/@a", color: "#ffffff" } };
    const onPhoto = newTextElement({ id: "onphoto", x: 5, y: 70, width: 20, height: 10, content: "Hi", style: { ...newTextElement().style, customColor: "#eeeeee" } });
    deck.slides[2].elements = [small, frame, photo, onPhoto];
    const found = checkDeck(deck, theme).filter((i) => i.slideIndex === 2).map((i) => `${i.kind}:${i.elementId}`);
    expect(found).toEqual(expect.arrayContaining(["low_resolution:small", "missing_alt:small", "empty_photo:frame", "contrast:onphoto"]));
    // Text on your own photo: colour unknown, so no contrast guess.
    const onUpload = { ...onPhoto, id: "onupload", y: 10 };
    expect(backgroundBehind({ ...deck.slides[2], elements: [small, onUpload] }, onUpload, theme)).toBeNull();
  });

  it("warns about too many fonts and offers to match an odd title", () => {
    const deck = deckWithNotes();
    const theme = getTheme(deck.themeId);
    const titles = deck.slides.flatMap((s) => s.elements.filter((e): e is TextElement => e.type === "text" && e.role === "title"));
    expect(titles.length).toBeGreaterThanOrEqual(3);
    titles[1].style.customFont = "caveat";
    const odd = checkDeck(deck, theme).find((i) => i.kind === "odd_font");
    expect(odd).toMatchObject({ elementId: titles[1].id, fix: "match_font" });
    expect(matchingFont(deck, theme, titles[1])).toEqual({ customFont: undefined });
    const body = deck.slides.flatMap((s) => s.elements.filter((e): e is TextElement => e.type === "text" && e.role !== "title"));
    body[0].style.customFont = "playfair";
    body[1].style.customFont = "jetbrains-mono";
    body[2].style.customFont = "lora";
    expect(checkDeck(deck, theme).filter((i) => i.kind === "too_many_fonts")).toHaveLength(1);
  });

  it("summarises the worst severity per slide", () => {
    const flags = worstBySlide([
      { id: "1", kind: "missing_notes", severity: "tip", slideId: "a", slideIndex: 0, message: "" },
      { id: "2", kind: "overflow", severity: "error", slideId: "a", slideIndex: 0, message: "" },
      { id: "3", kind: "tiny_text", severity: "warning", slideId: "b", slideIndex: 1, message: "" }
    ]);
    expect(flags.get("a")).toBe("error");
    expect(flags.get("b")).toBe("warning");
  });

  it("shrinks overflowing text by enough to fit, but never below 8", () => {
    expect(shrunkFontSize(40, 1.44)).toBe(32);
    expect(shrunkFontSize(40, 1.01)).toBe(38);
    expect(shrunkFontSize(9, 4)).toBe(8);
  });
});

describe("HealthPanel", () => {
  const issues = [
    { id: "a", kind: "overflow" as const, severity: "error" as const, slideId: "s2", slideIndex: 1, elementId: "e1", message: "Too long", fix: "shrink_text" as const },
    { id: "b", kind: "missing_notes" as const, severity: "tip" as const, slideId: "s3", slideIndex: 2, message: "No speaker notes yet." }
  ];

  it("lists problems, hides tips until asked, and calls go/fix", () => {
    const onGo = vi.fn();
    const onFix = vi.fn();
    render(<HealthPanel issues={issues} activeSlideId="s1" onGo={onGo} onFix={onFix} />);
    expect(screen.queryByText("No speaker notes yet.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Too long"));
    expect(onGo).toHaveBeenCalledWith(issues[0]);
    fireEvent.click(screen.getByRole("button", { name: "Shrink text to fit" }));
    expect(onFix).toHaveBeenCalledWith(issues[0]);
    fireEvent.click(screen.getByLabelText("Show tips"));
    expect(screen.getByText("No speaker notes yet.")).toBeInTheDocument();
  });

  it("celebrates a clean deck", () => {
    render(<HealthPanel issues={[]} activeSlideId="s1" onGo={vi.fn()} onFix={vi.fn()} />);
    expect(screen.getByText(/no issues found/)).toBeInTheDocument();
  });
});
