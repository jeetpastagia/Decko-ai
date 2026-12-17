import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Editor } from "@/components/editor/Editor";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { loadLocalDeck } from "@/features/presentations/local-store";
import { parsePresentation } from "@/slide-engine/schema";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const rail = () => screen.getByRole("navigation", { name: "Slides" });
const slideButtons = () => within(rail()).getAllByRole("button", { name: /^Slide \d+$/ });

describe("Editor", () => {
  it("renders the deck with thumbnails, canvas and notes", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    expect(slideButtons()).toHaveLength(7);
    expect(screen.getByRole("group", { name: "Slide 1 of 7 (editing)" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Speaker notes/i)).toHaveValue("Welcome everyone. This deck shows what Decko AI can build from one idea.");
  });

  it("edits the title through the properties panel, then undoes and redoes", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.focus(screen.getByRole("button", { name: /Select title: The Future of Better Ideas/ }));
    const textBox = screen.getByLabelText("TEXT");
    fireEvent.change(textBox, { target: { value: "Edited title" } });
    expect(screen.getAllByText("Edited title").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(screen.queryAllByText("Edited title")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Redo/ }));
    expect(screen.getAllByText("Edited title").length).toBeGreaterThan(0);
  });

  it("adds, duplicates, reorders and deletes slides", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "Add slide" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Quote/ }));
    expect(slideButtons()).toHaveLength(8);
    expect(slideButtons()[1]).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("button", { name: "Duplicate slide 2" }));
    expect(slideButtons()).toHaveLength(9);

    fireEvent.click(screen.getByRole("button", { name: "Delete slide 3" }));
    expect(slideButtons()).toHaveLength(8);

    fireEvent.click(screen.getByRole("button", { name: "Move slide 1 down" }));
    expect(slideButtons()[1]).toHaveAttribute("aria-current", "true");
  });

  it("adds a text box and deletes the selected element with the keyboard", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "Add text box" }));
    const box = screen.getByRole("button", { name: /Select body: New text/ });
    expect(box).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(box, { key: "Delete" });
    expect(screen.queryByRole("button", { name: /Select body: New text/ })).toBeNull();
  });

  it("nudges the selected element with arrow keys", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    const box = screen.getByRole("button", { name: /Select title/ });
    fireEvent.focus(box);
    const x = Number((screen.getByRole("textbox", { name: "X %" }) as HTMLInputElement).value);
    fireEvent.keyDown(box, { key: "ArrowRight", shiftKey: true });
    expect(Number((screen.getByRole("textbox", { name: "X %" }) as HTMLInputElement).value)).toBeCloseTo(x + 2, 1);
  });

  it("autosaves a valid deck to the browser after edits", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.change(screen.getByLabelText(/Speaker notes/i), { target: { value: "New notes" } });
    expect(screen.getByRole("status", { name: "" }).textContent ?? "").toMatch(/Saving/);
    act(() => vi.advanceTimersByTime(1000));
    const saved = loadLocalDeck();
    expect(saved?.slides[0].speakerNotes).toBe("New notes");
    expect(parsePresentation(saved).success).toBe(true);
    expect(screen.getByText("Saved in this browser")).toBeInTheDocument();
  });

  it("changes the theme and layout", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.change(screen.getByLabelText("Theme"), { target: { value: "neon" } });
    expect(screen.getByLabelText("Theme")).toHaveValue("neon");
    fireEvent.click(slideButtons()[1]);
    fireEvent.change(screen.getByLabelText("LAYOUT"), { target: { value: "quote" } });
    expect(screen.getByLabelText("LAYOUT")).toHaveValue("quote");
  });
});
