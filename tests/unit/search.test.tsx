import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { deckSearchEntry, highlight, searchDecks, slideSearchText, type SearchEntry } from "@/features/presentations/search";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));

const entries: SearchEntry[] = [
  { id: "a", title: "Quarterly report", slides: [{ text: "Revenue grew 12% · Costs fell", notes: "Mention the café partnership." }] },
  { id: "b", title: "Volcanoes for kids", slides: [{ text: "What is a volcano?", notes: "" }, { text: "The rigid lithosphere is broken into tectonic plates that float on the asthenosphere.", notes: "" }] },
  { id: "c", title: "Plate tectonics", slides: [{ text: "Intro", notes: "" }] }
];

describe("search matching", () => {
  it("finds words inside slides and says which slide, with the match cut out for highlighting", () => {
    const [r] = searchDecks(entries, "lithosphere");
    expect(r.id).toBe("b");
    expect(r.titleMatch).toBe(false);
    expect(r.hit).toMatchObject({ slideIndex: 1, where: "slide", match: "lithosphere" });
    expect(r.hit!.before).toBe("The rigid ");
    expect(r.hit!.after.startsWith(" is broken")).toBe(true);
  });

  it("ignores case and accents, and searches speaker notes", () => {
    const [r] = searchDecks(entries, "CAFE");
    expect(r).toMatchObject({ id: "a", hit: { where: "notes", slideIndex: 0, match: "café" } });
  });

  it("ranks title matches above slide text, and keeps the library order among equals", () => {
    const ids = searchDecks(entries, "plate").map((r) => r.id);
    expect(ids).toEqual(["c", "b"]); // "Plate tectonics" (title, starts with it) beats slide text
    expect(searchDecks(entries, "o", 2).length).toBe(2);
  });

  it("several words match when all appear anywhere in the deck", () => {
    expect(searchDecks(entries, "kids asthenosphere").map((r) => r.id)).toEqual(["b"]);
    expect(searchDecks(entries, "kids revenue")).toEqual([]);
    expect(searchDecks(entries, "   ")).toEqual([]);
  });

  it("long slide text gives a short snippet that doesn't cut words", () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const [r] = searchDecks([{ id: "x", title: "T", slides: [{ text: long, notes: "" }] }], "word30");
    expect(r.hit!.before.startsWith("…")).toBe(true);
    expect(r.hit!.after.endsWith("…")).toBe(true);
    expect(r.hit!.before.slice(1).split(" ")[0]).toMatch(/^word\d+$/);
  });

  it("indexes text boxes, charts, diagrams and image descriptions; notes kept apart", () => {
    const text = slideSearchText({
      speakerNotes: "  say hello  ",
      elements: [
        { type: "text", content: "Hello\nworld" },
        { type: "chart", title: "Sales", series: [{ key: "s", label: "Units" }] },
        { type: "diagram", nodes: [{ id: "n", label: "Start" }] },
        { type: "image", altText: "A red bridge" },
        { type: "shape" },
        null
      ]
    });
    expect(text).toEqual({ text: "Hello · world · Sales · Units · Start · A red bridge", notes: "say hello" });
    expect(slideSearchText(undefined)).toEqual({ text: "", notes: "" });
    expect(deckSearchEntry("d", "  Deck ", "not slides")).toEqual({ id: "d", title: "Deck", slides: [] });
  });

  it("highlight splits titles around the match", () => {
    expect(highlight("Über Strategy", "uber")).toEqual({ before: "", match: "Über", after: " Strategy" });
    expect(highlight("Report", "zzz")).toBeNull();
  });
});

describe("search box", () => {
  beforeEach(() => push.mockClear());

  it("shows results under the box, matching inside slides, and opens the matching slide", async () => {
    const { SearchBox } = await import("@/components/search/SearchBox");
    const deck = createDemoDeck();
    const slideIndex = deck.slides.findIndex((s, i) => i > 0 && s.elements.some((e) => e.type === "text" && e.content.length > 8));
    const el = deck.slides[slideIndex].elements.find((e) => e.type === "text" && e.content.length > 8);
    const word = (el as { content: string }).content.split(/\s+/).find((w) => /^[a-z]{6,}$/i.test(w) && !deck.title.toLowerCase().includes(w.toLowerCase()))!;
    render(<SearchBox source={{ kind: "local", deck }} />);

    // Always visible; the list only drops down once you use the box.
    const box = screen.getByRole("combobox", { name: "Search your presentations" });
    expect(screen.queryByRole("listbox")).toBeNull();
    act(() => { fireEvent.focus(box); });
    expect(screen.getByRole("listbox", { name: "Recent presentations" })).toBeTruthy();
    act(() => { fireEvent.change(box, { target: { value: word } }); });
    const option = screen.getAllByRole("option")[0];
    expect(option.textContent).toContain(deck.title);
    expect(option.querySelector("mark")?.textContent?.toLowerCase()).toBe(word.toLowerCase());
    expect(option.getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(box, { key: "Enter" });
    const hitSlide = searchDecks([deckSearchEntry("local", deck.title, deck.slides)], word)[0].hit!.slideIndex;
    expect(push).toHaveBeenCalledWith(`/editor?slide=${hitSlide + 1}`);

    act(() => { fireEvent.change(box, { target: { value: "zzz-nothing" } }); });
    expect(screen.getByText(/Nothing matches "zzz-nothing"/)).toBeTruthy();
    act(() => { fireEvent.click(screen.getByRole("button", { name: "Clear search" })); });
    expect((box as HTMLInputElement).value).toBe("");
    act(() => { fireEvent.change(box, { target: { value: "abc" } }); });
    act(() => { fireEvent.keyDown(box, { key: "Escape" }); });
    expect((box as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
