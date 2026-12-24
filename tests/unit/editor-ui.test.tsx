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
    const layout = screen.getByRole("radiogroup", { name: "Layout" });
    fireEvent.click(within(layout).getByRole("radio", { name: "Quote / key message" }));
    expect(within(layout).getByRole("radio", { name: "Quote / key message" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("Editor redesign (v3 Sprint 12)", () => {
  afterEach(() => { delete document.documentElement.dataset.edTheme; });
  const selectTitle = () => fireEvent.focus(screen.getByRole("button", { name: /Select title: The Future of Better Ideas/ }));

  it("switches the workspace to dark and back, without touching the deck", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "More options" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(document.documentElement.dataset.edTheme).toBe("dark");
    expect(localStorage.getItem("decko:appearance:v1")).toBe("dark");
    expect(screen.getByLabelText("Theme")).toHaveValue(createDemoDeck().themeId);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(document.documentElement.dataset.edTheme).toBeUndefined();
  });

  it("Refine with AI opens the AI tab with a suggestion for the selected text", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    selectTitle();
    fireEvent.click(screen.getByRole("button", { name: "Refine with AI" }));
    expect(screen.getByRole("tab", { name: "AI" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/What should change/i)).toHaveValue('Improve the text "The Future of Better Ideas": clearer and more specific');
    fireEvent.click(screen.getByRole("button", { name: "Make it shorter" }));
    expect(screen.getByLabelText(/What should change/i)).toHaveValue("Make it shorter");
  });

  it("locks, duplicates and deletes from the selection menu", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    selectTitle();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Lock position" }));
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: "Unlock" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(screen.getAllByRole("button", { name: /Select title: The Future of Better Ideas/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(screen.getAllByRole("button", { name: /Select title: The Future of Better Ideas/ })).toHaveLength(1);
  });

  it("Insert menu adds any chart or diagram type", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Insert/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Donut" }));
    expect(screen.getByLabelText("CHART TYPE")).toHaveValue("donut");
    fireEvent.click(screen.getByRole("button", { name: /^Insert/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "SWOT" }));
    expect(screen.getByLabelText("DIAGRAM TYPE")).toHaveValue("swot");
  });

  it("Bold toggles the text weight", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    selectTitle();
    const bold = screen.getByRole("button", { name: "Bold" });
    const was = bold.getAttribute("aria-pressed");
    fireEvent.click(bold);
    expect(screen.getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).not.toBe(was);
  });
});

describe("Pro editor tools (v3 Sprint 13)", () => {
  const canvasEls = () => screen.getAllByRole("button", { name: /^Select / });

  it("shift-click builds a selection, then groups, aligns and ungroups it", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    const [a, b] = canvasEls();
    fireEvent.focus(a);
    fireEvent.pointerDown(b, { button: 0, shiftKey: true });
    expect(screen.getByRole("button", { name: "Delete 2 elements" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Group" }));
    expect(screen.getByText(/\(a group\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Align left" }));
    const lefts = canvasEls().slice(0, 2).map((el) => (el as HTMLElement).style.left);
    expect(lefts[0]).toBe(lefts[1]);
    fireEvent.click(screen.getByRole("button", { name: "Ungroup" }));
    expect(screen.queryByText(/\(a group\)/)).toBeNull();
  });

  it("Ctrl+A selects everything and Ctrl+G groups it", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    const n = canvasEls().length;
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.getByRole("button", { name: `Delete ${n} elements` })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "g", ctrlKey: true });
    expect(screen.getByText(/\(a group\)/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.queryAllByRole("button", { name: /^Select / })).toHaveLength(0);
  });

  it("rotates and straightens one element from the panel", () => {
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.focus(canvasEls()[0]);
    const field = screen.getByRole("textbox", { name: "Rotation °" });
    fireEvent.change(field, { target: { value: "30" } });
    fireEvent.blur(field);
    expect((canvasEls()[0] as HTMLElement).style.transform).toContain("rotate(30deg)");
    fireEvent.click(screen.getByRole("button", { name: /Straighten/ }));
    expect((canvasEls()[0] as HTMLElement).style.transform ?? "").not.toContain("rotate(30deg)");
  });

  it("opens Share & export from the top bar", () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
    render(<Editor initialDeck={createDemoDeck()} />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.getByRole("tab", { name: "Share" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("note")).toHaveTextContent(/Sharing isn.t available/);
    fireEvent.click(screen.getByRole("tab", { name: "Export" }));
    expect(screen.getByRole("radio", { name: /PowerPoint/ })).toBeChecked();
  });
});
