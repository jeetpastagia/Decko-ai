import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { backgroundBehind, checkDeck, LIMITS, shrunkFontSize, worstBySlide } from "@/features/quality/health-check";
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
