import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { getTheme } from "@/slide-engine/themes";
import { applyOperation, newShapeElement, newTextElement } from "@/features/editing/operations";
import { alignMoves, boundsOf, distributeMoves, withGroup } from "@/features/editing/arrange";
import { deckForExport, planSlide } from "@/features/export/pptx";
import { slideImageName } from "@/features/export/images";
import type { PresentationDocument, SlideElement } from "@/slide-engine/schema";

const supa = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/supabase/browser", () => ({ getBrowserSupabase: () => supa.value }));
const exporters = vi.hoisted(() => ({ pptx: vi.fn(async () => {}), images: vi.fn(async () => {}), pdf: vi.fn(async () => {}) }));
vi.mock("@/features/export/pptx", async (orig) => ({ ...(await orig<typeof import("@/features/export/pptx")>()), downloadPptx: exporters.pptx }));
vi.mock("@/features/export/images", async (orig) => ({ ...(await orig<typeof import("@/features/export/images")>()), downloadSlideImages: exporters.images, downloadPdf: exporters.pdf }));

import { loadSharedDeck, shareUrl, SHARE_TOKEN } from "@/features/presentations/sharing";
import { ShareExportDialog } from "@/components/editor/ShareExportDialog";

// jsdom has no <dialog> modal support: open/close by attribute.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  exporters.pptx.mockClear();
  exporters.images.mockClear();
  exporters.pdf.mockClear();
  supa.value = null;
});

function deckWith(els: SlideElement[]): PresentationDocument {
  const doc = createDemoDeck();
  return { ...doc, slides: [{ ...doc.slides[0], elements: els }, ...doc.slides.slice(1)] };
}
const box = (id: string, x: number, y: number, width = 10, height = 10) => ({ ...newShapeElement("rectangle"), id, x, y, width, height }) as SlideElement;

describe("rotate, move, group (operations)", () => {
  it("stores rotation in (-180, 180], drops 0 and ignores locked elements", () => {
    const doc = deckWith([box("a", 10, 10)]);
    const sid = doc.slides[0].id;
    const rot = (d: PresentationDocument, r: number) => applyOperation(d, { type: "set_rotation", slideId: sid, elementId: "a", rotation: r }).slides[0].elements[0];
    expect(rot(doc, 270).rotation).toBe(-90);
    expect(rot(doc, -180).rotation).toBe(180);
    expect(rot(doc, 360).rotation).toBeUndefined();
    const locked = deckWith([{ ...box("a", 10, 10), locked: true }]);
    expect(rot(locked, 45).rotation).toBeUndefined();
  });

  it("moves several elements at once, keeps them on the slide and skips locked ones", () => {
    const doc = deckWith([box("a", 10, 10), { ...box("b", 50, 50), locked: true }]);
    const sid = doc.slides[0].id;
    const next = applyOperation(doc, { type: "move_elements", slideId: sid, moves: [{ elementId: "a", x: 30, y: 40 }, { elementId: "b", x: 0, y: 0 }] });
    expect(next.slides[0].elements[0]).toMatchObject({ x: 30, y: 40 });
    expect(next.slides[0].elements[1]).toMatchObject({ x: 50, y: 50 });
    expect(() => applyOperation(doc, { type: "move_elements", slideId: sid, moves: [{ elementId: "zzz", x: 1, y: 1 }] })).toThrow(/not found/);
  });

  it("groups 2+ elements, ungroups them and deletes a selection", () => {
    const doc = deckWith([box("a", 0, 0), box("b", 20, 0), box("c", 40, 0)]);
    const sid = doc.slides[0].id;
    expect(() => applyOperation(doc, { type: "group_elements", slideId: sid, elementIds: ["a"] })).toThrow(/two or more/);
    const grouped = applyOperation(doc, { type: "group_elements", slideId: sid, elementIds: ["a", "b"] });
    const [a, b, c] = grouped.slides[0].elements;
    expect(a.groupId).toBeTruthy();
    expect(b.groupId).toBe(a.groupId);
    expect(c.groupId).toBeUndefined();
    expect(withGroup(grouped.slides[0].elements, "b")).toEqual(["a", "b"]);
    expect(withGroup(grouped.slides[0].elements, "c")).toEqual(["c"]);
    const ungrouped = applyOperation(grouped, { type: "ungroup_elements", slideId: sid, elementIds: ["a", "b"] });
    expect(ungrouped.slides[0].elements.every((e) => !e.groupId)).toBe(true);
    const deleted = applyOperation(doc, { type: "delete_elements", slideId: sid, elementIds: ["a", "c"] });
    expect(deleted.slides[0].elements.map((e) => e.id)).toEqual(["b"]);
  });
});

describe("align and distribute", () => {
  const els = [box("a", 10, 10, 10, 10), box("b", 40, 30, 20, 10), box("c", 70, 50, 10, 20)];
  it("aligns to the selection's box", () => {
    expect(boundsOf(els)).toEqual({ x: 10, y: 10, width: 70, height: 60 });
    expect(alignMoves(els, "left").map((m) => m.x)).toEqual([10, 10, 10]);
    expect(alignMoves(els, "right").map((m) => m.x)).toEqual([70, 60, 70]);
    expect(alignMoves(els, "middle").map((m) => m.y)).toEqual([35, 35, 30]);
  });
  it("aligns a single element to the slide", () => {
    expect(alignMoves([els[0]], "center")[0]).toMatchObject({ x: 45, y: 10 });
    expect(alignMoves([els[0]], "bottom")[0]).toMatchObject({ y: 90 });
  });
  it("spaces 3+ elements with equal gaps", () => {
    expect(distributeMoves(els.slice(0, 2), "horizontal")).toEqual([]);
    const moves = distributeMoves(els, "horizontal");
    // span 10..80 = 70, widths 40 → gap 15: a at 10, b at 35, c at 70
    expect(moves.map((m) => m.x)).toEqual([10, 35, 70]);
  });
});

describe("export options and pictures", () => {
  it("exports only chosen slides and can leave out speaker notes", () => {
    const doc = createDemoDeck();
    const out = deckForExport(doc, { indexes: [1], notes: false });
    expect(out.slides).toHaveLength(1);
    expect(out.slides[0].id).toBe(doc.slides[1].id);
    expect(out.slides[0].speakerNotes).toBe("");
    expect(deckForExport(doc).slides).toHaveLength(doc.slides.length);
  });
  it("passes rotation to PowerPoint (clockwise, 0..360)", () => {
    const el = { ...newTextElement({ content: "Hi" }), rotation: -90 } as SlideElement;
    const slide = { ...createDemoDeck().slides[0], elements: [el] };
    const item = planSlide(slide, getTheme("aurora")).items[0] as { rotate?: number };
    expect(item.rotate).toBe(270);
  });
  it("names slide pictures with padded numbers", () => {
    expect(slideImageName("Bees & honey", 3, 12, "png")).toMatch(/-slide-03\.png$/);
    expect(slideImageName("X", 7, 120, "jpg")).toMatch(/-slide-007\.jpg$/);
  });
});

describe("share links", () => {
  it("only accepts 64-hex tokens and builds /s/ links", async () => {
    expect(SHARE_TOKEN.test("a".repeat(64))).toBe(true);
    expect(SHARE_TOKEN.test("A".repeat(64))).toBe(false);
    expect(shareUrl("abc", "https://x.app")).toBe("https://x.app/s/abc");
    await expect(loadSharedDeck("nope")).rejects.toMatchObject({ code: "not-found" });
    await expect(loadSharedDeck("a".repeat(64))).rejects.toMatchObject({ code: "unavailable" });
  });
  it("loads and validates a shared deck", async () => {
    const deck = createDemoDeck();
    const rpc = vi.fn(async () => ({ data: [{ title: deck.title, document: deck, updated_at: "2026-01-01" }], error: null }));
    supa.value = { rpc };
    const res = await loadSharedDeck("b".repeat(64));
    expect(rpc).toHaveBeenCalledWith("get_shared_presentation", { p_token: "b".repeat(64) });
    expect(res.deck.slides).toHaveLength(deck.slides.length);
    rpc.mockResolvedValueOnce({ data: [], error: null });
    await expect(loadSharedDeck("b".repeat(64))).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("Share & export dialog", () => {
  const base = { open: true, onTab: vi.fn(), onClose: vi.fn(), doc: createDemoDeck(), slideIndex: 1, onReview: vi.fn(), prepare: async () => true, printQuery: "", cloudId: null };

  it("exports the current slide to PowerPoint without notes", async () => {
    const onClose = vi.fn();
    render(<ShareExportDialog {...base} tab="export" problemCount={0} onClose={onClose} />);
    fireEvent.click(screen.getByLabelText(/Current slide \(2\)/));
    fireEvent.click(screen.getByLabelText("Include speaker notes"));
    fireEvent.click(screen.getByRole("button", { name: "Export presentation" }));
    await waitFor(() => expect(exporters.pptx).toHaveBeenCalledWith(base.doc, { indexes: [1], notes: false }));
    expect(onClose).toHaveBeenCalled();
  });

  it("exports all slides as PNG pictures", async () => {
    render(<ShareExportDialog {...base} tab="export" problemCount={0} />);
    fireEvent.click(screen.getByRole("radio", { name: /Images \(\.png\)/ }));
    expect(screen.queryByLabelText("Include speaker notes")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Export presentation" }));
    await waitFor(() => expect(exporters.images).toHaveBeenCalled());
    expect(exporters.images.mock.calls[0].slice(1, 3)).toEqual(["png", base.doc.slides.map((_, i) => i)]);
  });

  it("downloads a PDF of the typed slides and rejects slides that don't exist", async () => {
    render(<ShareExportDialog {...base} tab="export" problemCount={0} />);
    fireEvent.click(screen.getByRole("radio", { name: /^PDF/ }));
    const field = screen.getByLabelText("Slide numbers to export");
    fireEvent.change(field, { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Export presentation" }));
    expect(await screen.findByText(/Type slide numbers from 1 to/)).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(exporters.pdf).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "2, 1 - 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Export presentation" }));
    await waitFor(() => expect(exporters.pdf).toHaveBeenCalled());
    expect(exporters.pdf.mock.calls[0].slice(0, 2)).toEqual([base.doc, [0, 1]]);
  });

  it("warns about problems, saves first, then opens the print view", async () => {
    const tab = { opener: {}, location: { href: "" } };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const prepare = vi.fn(async () => true);
    const onReview = vi.fn();
    render(<ShareExportDialog {...base} tab="export" problemCount={2} prepare={prepare} printQuery="&id=abc" onReview={onReview} />);
    expect(screen.getByText(/2 problems were/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^PDF/ }));
    expect(screen.getByLabelText(/Current slide/)).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Open the print view" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() => expect(tab.location.href).toBe("/print?auto=1&id=abc"));
    expect(prepare).toHaveBeenCalled();
    expect(tab.opener).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review issues" }));
    expect(onReview).toHaveBeenCalled();
  });

  it("asks to save to the account before sharing a browser-only deck", () => {
    const { rerender } = render(<ShareExportDialog {...base} tab="share" problemCount={0} />);
    expect(screen.getByRole("note")).toHaveTextContent(/accounts aren.t turned on/);
    rerender(<ShareExportDialog {...base} tab="share" problemCount={0} canSignIn />);
    expect(screen.getByRole("link", { name: "Sign in to share" })).toHaveAttribute("href", "/login?next=%2Feditor");
    const save = vi.fn(async () => {});
    rerender(<ShareExportDialog {...base} tab="share" problemCount={0} saveToAccount={save} />);
    fireEvent.click(screen.getByRole("button", { name: /Save to my account/ }));
    expect(save).toHaveBeenCalled();
  });

  it("creates, shows and stops a link for a saved deck", async () => {
    const token = "c".repeat(64);
    const rows: { token: string }[] = [];
    const query = {
      select: () => query, eq: () => query,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      insert: () => { rows.push({ token }); return { select: () => ({ single: async () => ({ data: rows[0], error: null }) }) }; },
      delete: () => ({ eq: async () => { rows.length = 0; return { error: null }; } })
    };
    supa.value = { from: () => query };
    render(<ShareExportDialog {...base} tab="share" problemCount={0} cloudId="p1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Create link" }));
    const field = await screen.findByLabelText("Share link");
    expect((field as HTMLInputElement).value).toMatch(new RegExp(`/s/${token}$`));
    expect(screen.getByText(/speaker notes stay private/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(await screen.findByRole("button", { name: "Create link" })).toBeInTheDocument();
  });
});
