import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import JSZip from "jszip";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { getTheme } from "@/slide-engine/themes";
import { formatElapsed, isSyncMessage, keyToAction, presentReducer, startIndexFromSearch } from "@/features/present/state";
import { applyTextCase, buildPptx, exportFileName, planDeck, planSlide, SLIDE_W_IN, type PlannedText } from "@/features/export/pptx";
import { newShapeElement, newTextElement } from "@/features/editing/operations";
import type { Slide } from "@/slide-engine/schema";
import { Presenter } from "@/components/present/Presenter";
import { SpeakerView } from "@/components/present/SpeakerView";
import { PrintDeck } from "@/components/present/PrintDeck";
import { ExportMenu } from "@/components/editor/ExportMenu";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("presentation state", () => {
  const s0 = { index: 0, step: 0, black: false };
  it("moves forward and back within the deck, with an end screen after the last slide", () => {
    let s = presentReducer(s0, { type: "prev" }, 3);
    expect(s.index).toBe(0);
    s = presentReducer(presentReducer(presentReducer(s, { type: "next" }, 3), { type: "next" }, 3), { type: "next" }, 3);
    expect(s.index).toBe(3); // end screen
    expect(presentReducer(s, { type: "next" }, 3).index).toBe(3);
    expect(presentReducer(s, { type: "first" }, 3).index).toBe(0);
    expect(presentReducer(s0, { type: "last" }, 3).index).toBe(2);
    expect(presentReducer(s0, { type: "goto", index: 99 }, 3).index).toBe(2);
  });
  it("first key press on a black screen only un-blacks it", () => {
    const black = presentReducer({ index: 1, step: 0, black: false }, { type: "toggle_black" }, 3);
    expect(black).toEqual({ index: 1, step: 0, black: true });
    expect(presentReducer(black, { type: "next" }, 3)).toEqual({ index: 1, step: 0, black: false });
  });
  it("maps keys like PowerPoint", () => {
    expect(keyToAction("ArrowRight")).toEqual({ type: "next" });
    expect(keyToAction(" ")).toEqual({ type: "next" });
    expect(keyToAction("PageUp")).toEqual({ type: "prev" });
    expect(keyToAction("End")).toEqual({ type: "last" });
    expect(keyToAction("b")).toEqual({ type: "toggle_black" });
    expect(keyToAction("x")).toBeNull();
  });
  it("reads the start slide from the URL and validates sync messages", () => {
    expect(startIndexFromSearch("?slide=3", 7)).toBe(2);
    expect(startIndexFromSearch("?slide=99", 7)).toBe(6);
    expect(startIndexFromSearch("?slide=abc", 7)).toBe(0);
    expect(isSyncMessage({ type: "state", state: { index: 2, black: false } })).toBe(true);
    expect(isSyncMessage({ type: "state", state: { index: "2" } })).toBe(false);
    expect(isSyncMessage(null)).toBe(false);
  });
  it("formats the timer", () => {
    expect(formatElapsed(65_000)).toBe("01:05");
    expect(formatElapsed(3_725_000)).toBe("1:02:05");
  });
});

describe("PowerPoint export plan", () => {
  const theme = getTheme("aurora");
  const slideWith = (...elements: Slide["elements"]): Slide => ({ id: "s", layoutId: "title", elements, speakerNotes: "Say hi" }) as Slide;

  it("converts geometry to inches and font size to points", () => {
    const el = newTextElement({ x: 10, y: 20, width: 50, height: 10, style: { ...newTextElement().style, fontSize: 50, fontWeight: 700, lineHeight: 1.2 } });
    const t = planSlide(slideWith(el), theme).items[0] as PlannedText;
    expect(t).toMatchObject({ kind: "text", x: 1.333, y: 1.5, w: 6.667, h: 0.75, fontSize: 48, bold: true, lineSpacingMultiple: 1 });
    expect(t.fontFace).toBe(theme.fonts.body.pptx);
  });

  it("maps bullet characters, numbering styles, custom fonts and letter case", () => {
    const base = newTextElement().style;
    const check = planSlide(slideWith(newTextElement({ content: "a\n\nb", style: { ...base, listStyle: "check" } })), theme).items[0] as PlannedText;
    expect(check.runs).toHaveLength(2);
    expect(check.runs[0].bullet).toMatchObject({ characterCode: "2713" });
    const roman = planSlide(slideWith(newTextElement({ content: "a\nb", style: { ...base, listStyle: "roman", customFont: "playfair", textCase: "uppercase" } })), theme).items[0] as PlannedText;
    expect(roman.runs[0]).toMatchObject({ text: "A", bullet: { type: "number", numberType: "romanLcPeriod" } });
    expect(roman.fontFace).toBe("Playfair Display");
    expect(applyTextCase("hello big world", "capitalize")).toBe("Hello Big World");
  });

  it("maps shapes, lines and stacking order, and keeps speaker notes", () => {
    const star = { ...newShapeElement("star"), zIndex: 5, customFill: "#ff8800" };
    const arrow = { ...newShapeElement("arrow"), zIndex: 1 };
    const rounded = { ...newShapeElement("roundedRectangle"), zIndex: 2 };
    const planned = planSlide(slideWith(star, arrow, rounded), theme);
    expect(planned.items.map((i) => i.kind)).toEqual(["line", "shape", "shape"]);
    expect(planned.items[0]).toMatchObject({ kind: "line", arrow: true, h: 0 });
    expect(planned.items[1]).toMatchObject({ shape: "roundRect", rectRadius: Math.round(0.016 * SLIDE_W_IN * 1000) / 1000 });
    expect(planned.items[2]).toMatchObject({ shape: "star5", fill: "FF8800" });
    expect(planned.notes).toBe("Say hi");
  });

  it("plans every slide of the demo deck with the theme background", () => {
    const deck = createDemoDeck();
    const plan = planDeck(deck);
    expect(plan.slides).toHaveLength(deck.slides.length);
    expect(plan.slides[0].background).toBe(getTheme(deck.themeId).colors.background.replace("#", "").toUpperCase());
  });

  it("makes safe file names", () => {
    expect(exportFileName("Solar: Energy / Schools?", "pptx")).toBe("Solar-Energy-Schools.pptx");
    expect(exportFileName("???", "pdf")).toBe("presentation.pdf");
  });

  it("writes a real .pptx with every slide, its text and its notes", async () => {
    const deck = createDemoDeck();
    const pptx = await buildPptx(deck);
    const data = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
    const zip = await JSZip.loadAsync(data);
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides).toHaveLength(deck.slides.length);
    const firstTitle = deck.slides[0].elements.find((e) => e.type === "text")!;
    const xml1 = await zip.file("ppt/slides/slide1.xml")!.async("string");
    expect(xml1).toContain((firstTitle as { content: string }).content.split("\n")[0].replace(/&/g, "&amp;"));
    const notes = await zip.file("ppt/notesSlides/notesSlide1.xml")!.async("string");
    expect(notes).toContain(deck.slides[0].speakerNotes.slice(0, 20));
  }, 20_000);
});

describe("Presenter (audience view)", () => {
  it("moves through slides with the keyboard and shows the end screen", () => {
    const deck = createDemoDeck();
    render(<Presenter deck={deck} />);
    expect(screen.getByRole("group", { name: `Slide 1 of ${deck.slides.length}` })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("group", { name: `Slide 2 of ${deck.slides.length}` })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.getByLabelText(/Screen paused/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: " " });
    expect(screen.queryByLabelText(/Screen paused/)).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "End" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("Click or press Esc to exit")).toBeInTheDocument();
  });

  it("opens the speaker view with S", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<Presenter deck={createDemoDeck()} />);
    fireEvent.keyDown(window, { key: "s" });
    expect(open).toHaveBeenCalledWith("/present/notes", "decko-speaker-view", expect.any(String));
  });

  it("follows the speaker view when both are open", async () => {
    const deck = createDemoDeck();
    deck.slides[1].speakerNotes = "Talk about the second slide";
    render(<><Presenter deck={deck} /><SpeakerView deck={deck} /></>);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    fireEvent.click(screen.getByRole("button", { name: /^Next$/ }));
    await waitFor(() => expect(screen.getByRole("group", { name: `Slide 2 of ${deck.slides.length}` })).toBeInTheDocument());
    expect(screen.getByLabelText("Speaker notes")).toHaveTextContent("Talk about the second slide");
  });
});

describe("PrintDeck (PDF)", () => {
  it("renders one page per slide", () => {
    const deck = createDemoDeck();
    const { container } = render(<PrintDeck deck={deck} autoPrint={false} />);
    expect(container.querySelectorAll(".print-page")).toHaveLength(deck.slides.length);
    expect(container.querySelector("style")?.textContent).toContain("size: 13.333in 7.5in");
  });
});

describe("ExportMenu", () => {
  it("warns about problems, saves first, then points a new tab at the PDF view", async () => {
    const tab = { opener: {}, location: { href: "" } };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const prepare = vi.fn(async () => true);
    render(<ExportMenu doc={createDemoDeck()} problemCount={2} onReview={vi.fn()} prepare={prepare} printQuery="&id=abc" />);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /PDF/ }));
    expect(screen.getByText(/2 problems were/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Export anyway" }));
    expect(open).toHaveBeenCalledWith("", "_blank"); // opened inside the click: not popup-blocked
    await waitFor(() => expect(tab.location.href).toBe("/print?auto=1&id=abc"));
    expect(prepare).toHaveBeenCalled();
    expect(tab.opener).toBeNull();
  });

  it("goes straight to export when there are no problems, and can send you to review", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const onReview = vi.fn();
    const { unmount } = render(<ExportMenu doc={createDemoDeck()} problemCount={0} onReview={onReview} />);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /PDF/ }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("/print?auto=1", "_blank", "noopener")); // popup blocked → fallback
    unmount();
    render(<ExportMenu doc={createDemoDeck()} problemCount={1} onReview={onReview} />);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /PowerPoint/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review issues" }));
    expect(onReview).toHaveBeenCalled();
  });
});
