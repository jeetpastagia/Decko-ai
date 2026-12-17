import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { listMarker, listStyles, bulletChars, isNumbered } from "@/slide-engine/lists";
import { fontIds, fonts } from "@/slide-engine/fonts";
import { parsePresentation, shapeKinds, type Slide, type TextElement } from "@/slide-engine/schema";
import { SlideRenderer, textCss } from "@/slide-engine/renderer/SlideRenderer";
import { getTheme } from "@/slide-engine/themes";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { applyOperation, cloneElement, newShapeElement, newTextElement } from "@/features/editing/operations";
import { snapMove, snapResize } from "@/features/editing/snapping";
import { Editor } from "@/components/editor/Editor";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

const theme = getTheme("aurora");

function slideWith(...elements: Slide["elements"]): Slide {
  return { id: "s1", layoutId: "title", elements, speakerNotes: "" } as Slide;
}

describe("list markers", () => {
  it("produces bullet characters and numbering styles", () => {
    expect(listMarker("check", 0)).toBe("✓");
    expect(listMarker("star", 4)).toBe("★");
    expect(listMarker("number", 2)).toBe("3.");
    expect(listMarker("number-paren", 0)).toBe("1)");
    expect(listMarker("letter", 1)).toBe("b.");
    expect(listMarker("letter", 26)).toBe("aa.");
    expect(listMarker("letter-upper", 2)).toBe("C.");
    expect(listMarker("roman", 3)).toBe("iv.");
    expect(listMarker("roman", 8)).toBe("ix.");
    expect(isNumbered("roman")).toBe(true);
    expect(isNumbered("dash")).toBe(false);
    expect(Object.keys(bulletChars)).toHaveLength(8);
    expect(listStyles).toContain("none");
  });

  it("renders the chosen marker for every non-empty line, in accent colour when asked", () => {
    const el = newTextElement({ id: "t1", content: "One\n\nTwo\nThree", style: { ...newTextElement().style, listStyle: "roman", listAccent: true } });
    const { container } = render(<SlideRenderer slide={slideWith(el)} theme={theme} />);
    const items = container.querySelectorAll("li");
    expect(items).toHaveLength(3);
    expect(Array.from(items, (li) => li.firstElementChild?.textContent)).toEqual(["i.", "ii.", "iii."]);
    expect((items[0].firstElementChild as HTMLElement).style.color).toBe("var(--deck-accent)");
  });
});

describe("new text style fields", () => {
  it("are accepted by the schema and reach the CSS", () => {
    const deck = createDemoDeck();
    const el = deck.slides[0].elements.find((e) => e.type === "text") as TextElement;
    el.style = { ...el.style, customFont: "playfair", italic: true, underline: true, textCase: "uppercase", letterSpacing: 0.05, fontWeight: 900, listStyle: "check" };
    expect(parsePresentation(deck).success).toBe(true);
    const css = textCss(el.style);
    expect(css.fontFamily).toBe(fonts.playfair.css);
    expect(css).toMatchObject({ fontStyle: "italic", textDecoration: "underline", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 900 });
  });

  it("rejects unknown fonts, list styles and out-of-range spacing", () => {
    for (const bad of [{ customFont: "comic-sans" }, { listStyle: "emoji" }, { letterSpacing: 2 }, { fontWeight: 450 }]) {
      const deck = createDemoDeck();
      const el = deck.slides[0].elements.find((e) => e.type === "text") as TextElement;
      Object.assign(el.style, bad);
      expect(parsePresentation(deck).success).toBe(false);
    }
  });

  it("every font has a CSS stack and a PowerPoint name", () => {
    for (const id of fontIds) {
      expect(fonts[id].css).toMatch(/var\(--font-/);
      expect(fonts[id].pptx.length).toBeGreaterThan(0);
    }
  });
});

describe("shapes", () => {
  it("renders the new polygon shapes as SVG", () => {
    const shapes = (["triangle", "diamond", "pentagon", "hexagon", "star"] as const).map((k, i) => ({ ...newShapeElement(k), id: `sh${i}` }));
    const { container } = render(<SlideRenderer slide={slideWith(...shapes)} theme={theme} />);
    expect(container.querySelectorAll("polygon")).toHaveLength(5);
    expect(shapeKinds).toHaveLength(10);
  });
});

describe("cloneElement", () => {
  it("gives a new id, offsets, and stays on the slide", () => {
    const el = { ...newShapeElement("star"), x: 69, y: 59, width: 30, height: 40, locked: true };
    const copy = cloneElement(el);
    expect(copy.id).not.toBe(el.id);
    expect(copy.x).toBe(70); // clamped so x + width <= 100
    expect(copy.y).toBe(60);
    expect(copy.locked).toBeUndefined();
  });
});

describe("snapping", () => {
  const other = { x: 10, y: 10, width: 20, height: 20 };
  it("snaps a moved element's edge onto another element's edge", () => {
    const r = snapMove({ x: 30.6, y: 70, width: 10, height: 10 }, [other]);
    expect(r.x).toBeCloseTo(30);
    expect(r.guides).toContainEqual({ axis: "x", position: 30 });
  });
  it("snaps centres to the slide centre", () => {
    const r = snapMove({ x: 40.5, y: 44.6, width: 20, height: 10 }, []);
    expect(r.x).toBeCloseTo(40);
    expect(r.y).toBeCloseTo(45);
    expect(r.guides).toHaveLength(2);
  });
  it("leaves far-away positions alone and can be disabled", () => {
    expect(snapMove({ x: 33, y: 63, width: 10, height: 10 }, [other])).toEqual({ x: 33, y: 63, guides: [] });
    expect(snapMove({ x: 30.4, y: 70, width: 10, height: 10 }, [other], 0).x).toBe(30.4);
  });
  it("snaps resize edges", () => {
    const r = snapResize({ x: 50, y: 50, width: 49.3, height: 20 }, []);
    expect(r.width).toBeCloseTo(50);
  });
});

describe("properties panel options", () => {
  beforeEach(() => localStorage.clear());

  function selectFirstText() {
    render(<Editor initialDeck={createDemoDeck()} />);
    const canvas = screen.getByRole("group", { name: /\(editing\)/ }).parentElement!;
    fireEvent.focus(within(canvas).getAllByRole("button", { name: /^Select title/ })[0]);
  }

  it("offers bullet and number varieties and applies them", () => {
    selectFirstText();
    const list = screen.getByRole("combobox", { name: "LIST" });
    const options = within(list).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(["✓ Check", "★ Star", "→ Arrow", "a. b. c.", "i. ii. iii."]));
    fireEvent.change(list, { target: { value: "check" } });
    expect(list).toHaveValue("check");
    expect(screen.getByLabelText(/accent colour/i)).toBeInTheDocument();
  });

  it("switches to an extra font and back to a theme font", () => {
    selectFirstText();
    const font = screen.getByRole("combobox", { name: "FONT" });
    fireEvent.change(font, { target: { value: "font:caveat" } });
    expect(font).toHaveValue("font:caveat");
    fireEvent.change(font, { target: { value: "body" } });
    expect(font).toHaveValue("body");
  });

  it("toggles italic and offers light/black weights", () => {
    selectFirstText();
    const italic = screen.getByRole("button", { name: "Italic" });
    expect(italic).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(italic);
    expect(italic).toHaveAttribute("aria-pressed", "true");
    const weights = within(screen.getByRole("combobox", { name: "WEIGHT" })).getAllByRole("option").map((o) => o.textContent);
    expect(weights).toEqual(["Light", "Regular", "Medium", "Semibold", "Bold", "Extra bold", "Black"]);
  });
});

describe("editor clipboard and shortcuts", () => {
  beforeEach(() => localStorage.clear());

  it("copies and pastes the selected element, and Ctrl+D duplicates it", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    const canvas = screen.getByRole("group", { name: /\(editing\)/ }).parentElement!;
    const before = within(canvas).getAllByRole("button", { name: /^Select / }).length;
    fireEvent.focus(within(canvas).getAllByRole("button", { name: /^Select title/ })[0]);
    fireEvent.keyDown(window, { key: "c", ctrlKey: true });
    fireEvent.keyDown(window, { key: "v", ctrlKey: true });
    expect(within(canvas).getAllByRole("button", { name: /^Select / })).toHaveLength(before + 1);
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    expect(within(canvas).getAllByRole("button", { name: /^Select / })).toHaveLength(before + 2);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(within(canvas).getAllByRole("button", { name: /^Select / })).toHaveLength(before + 1);
  });

  it("opens the shortcuts list with ?", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    act(() => { fireEvent.keyDown(window, { key: "?" }); });
    expect(screen.getByText("Keyboard shortcuts", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByText("Copy, cut, paste the selected element")).toBeInTheDocument();
  });

  it("keeps operations valid for the new style fields", () => {
    const deck = createDemoDeck();
    const slide = deck.slides[0];
    const el = slide.elements.find((e) => e.type === "text")!;
    const next = applyOperation(deck, { type: "update_text_style", slideId: slide.id, elementId: el.id, style: { listStyle: "diamond", textCase: "capitalize", lineHeight: 1.75 } });
    expect(parsePresentation(next).success).toBe(true);
  });
});
