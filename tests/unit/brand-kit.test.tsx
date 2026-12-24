import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { brandTheme, deckTheme, getTheme, textOn } from "@/slide-engine/themes";
import { Brand, ImageElement, PHOTO_PATH, parsePresentation, type PresentationDocument } from "@/slide-engine/schema";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { applyOperation, newImageElement } from "@/features/editing/operations";
import { planDeck } from "@/features/export/pptx";
import { brandFromKit, tidyKit, withBrandKit } from "@/features/brand/kit";
import { photoSize } from "@/features/photos/uploads";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { BrandKitPage } from "@/components/brand/BrandKitPage";
import { BrandPanel } from "@/components/editor/BrandPanel";
import { PhotoPicker } from "@/components/editor/PhotoPicker";

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

const LOGO = "data:image/png;base64,iVBORw0KGgo=";
const uid = "11111111-1111-4111-8111-111111111111";
const photoPath = `${uid}/22222222-2222-4222-8222-222222222222_1600x900.jpg`;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("brand on a theme", () => {
  it("swaps accents and fonts, picks readable text on the accent, and carries logo and footer", () => {
    const base = getTheme("midnight-violet");
    const t = brandTheme(base, { accent: "#ffd400", accent2: "#00aa55", headingFont: "playfair", bodyFont: "lora", logo: LOGO, logoWidth: 300, logoHeight: 100, footer: "Acme · Confidential" });
    expect(t.colors.accent).toBe("#ffd400");
    expect(t.colors.onAccent).toBe("#111111");
    expect(textOn("#1a237e")).toBe("#ffffff");
    expect(t.colors.background).toBe(base.colors.background);
    expect(t.fonts.heading.pptx).toBe("Playfair Display");
    expect(t.brand).toEqual({ logo: LOGO, logoAspect: 3, footer: "Acme · Confidential" });
    expect(brandTheme(base, { logo: LOGO, showLogo: false, footer: "x", showFooter: false }).brand).toBeUndefined();
    expect(brandTheme(base, undefined)).toBe(base);
  });

  it("only accepts PNG data URLs as logos", () => {
    expect(Brand.safeParse({ logo: LOGO }).success).toBe(true);
    expect(Brand.safeParse({ logo: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
    expect(Brand.safeParse({ logo: "https://example.com/logo.png" }).success).toBe(false);
  });

  it("draws the footer and logo on every slide", () => {
    const deck: PresentationDocument = { ...createDemoDeck(), brand: { footer: "Acme · Confidential", logo: LOGO } };
    const { container } = render(<SlideRenderer slide={deck.slides[1]} theme={deckTheme(deck)} />);
    expect(screen.getByText("Acme · Confidential")).toBeInTheDocument();
    expect(container.querySelector("img[data-brand=logo]")).toHaveAttribute("src", LOGO);
  });

  it("puts the brand into the PowerPoint plan", () => {
    const deck: PresentationDocument = { ...createDemoDeck(), brand: { footer: "Acme", logo: LOGO, logoWidth: 200, logoHeight: 100, headingFont: "montserrat", accent: "#ff0000" } };
    const plan = planDeck(deck);
    expect(plan.headingFont).toBe("Montserrat");
    expect(plan.slides[0].brand?.footer?.text).toBe("Acme");
    const logo = plan.slides[0].brand!.logo!;
    expect(logo.w / logo.h).toBeCloseTo(2, 1);
    expect(logo.x + logo.w).toBeLessThanOrEqual(13.34);
  });
});

describe("Brand Kit → deck", () => {
  it("copies only the brand part, and respects 'put it on new decks'", () => {
    expect(brandFromKit({})).toBeUndefined();
    expect(brandFromKit({ footer: "  " })).toBeUndefined();
    expect(brandFromKit({ footer: "Acme", defaultTemplateId: "lesson", applyToNew: true })).toEqual({ footer: "Acme" });
    expect(tidyKit({ logoWidth: 10, logoHeight: 10 })).toEqual({});
    const deck = createDemoDeck();
    expect(withBrandKit(deck, { footer: "Acme" }).brand).toEqual({ footer: "Acme" });
    expect(withBrandKit(deck, { footer: "Acme", applyToNew: false }).brand).toBeUndefined();
  });

  it("set_brand puts the brand on, validates it, and takes it off", () => {
    const deck = createDemoDeck();
    const on = applyOperation(deck, { type: "set_brand", brand: { footer: "Acme" } });
    expect(on.brand).toEqual({ footer: "Acme" });
    expect(parsePresentation(on).success).toBe(true);
    expect(() => applyOperation(deck, { type: "set_brand", brand: { logo: "javascript:alert(1)" } })).toThrow(/can't be used/);
    expect(applyOperation(on, { type: "set_brand", brand: null }).brand).toBeUndefined();
  });
});

describe("your own photos", () => {
  it("validates paths and reads the size from the name", () => {
    expect(PHOTO_PATH.test(photoPath)).toBe(true);
    expect(PHOTO_PATH.test(`${uid}/../x_1x1.jpg`)).toBe(false);
    expect(PHOTO_PATH.test(`${uid}/22222222-2222-4222-8222-222222222222_1600x900.svg`)).toBe(false);
    expect(photoSize(photoPath)).toEqual({ width: 1600, height: 900 });
  });

  it("adds an uploaded photo in its own shape and swaps it with set_photo", () => {
    const el = newImageElement({ upload: { path: photoPath, width: 1600, height: 900 } }, "Team photo");
    expect(ImageElement.safeParse(el).success).toBe(true);
    expect(el.width).toBe(el.height); // equal % of a 16:9 slide = a 16:9 frame, the photo's own shape
    expect(el.photo).toBeUndefined();
    const deck = createDemoDeck();
    const withEl = applyOperation(deck, { type: "add_element", slideId: deck.slides[0].id, element: newImageElement() });
    const frame = withEl.slides[0].elements.at(-1)!;
    const next = applyOperation(withEl, { type: "set_photo", slideId: deck.slides[0].id, elementId: frame.id, photo: null, upload: { path: photoPath, width: 1600, height: 900 } });
    expect((next.slides[0].elements.at(-1) as ImageElement).upload?.path).toBe(photoPath);
    expect(() => applyOperation(withEl, { type: "set_photo", slideId: deck.slides[0].id, elementId: frame.id, photo: null, upload: { path: "../../etc", width: 1, height: 1 } })).toThrow();
  });

  it("plans uploaded photos for PowerPoint without a stock-photo credit", () => {
    const deck = createDemoDeck();
    const el = newImageElement({ upload: { path: photoPath, width: 1600, height: 900 } }, "Team");
    const doc = applyOperation(deck, { type: "add_element", slideId: deck.slides[0].id, element: el });
    const item = planDeck(doc).slides[0].items.find((i) => i.kind === "image");
    expect(item).toMatchObject({ url: `upload:${photoPath}`, upload: { path: photoPath, fit: "cover" } });
    expect(item && "credit" in item ? item.credit : undefined).toBeUndefined();
  });

  it("the photo picker explains that uploads need accounts when they're off", () => {
    render(<PhotoPicker initialQuery="" onClose={vi.fn()} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Your photos" }));
    expect(screen.getByText(/needs accounts, which aren't turned on/)).toBeInTheDocument();
  });
});

describe("Brand Kit page and editor panel", () => {
  it("edits the footer and colour with a live preview, then saves in this browser", async () => {
    render(<BrandKitPage />);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Saved in this browser/));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Slide footer"), { target: { value: "Acme · Confidential" } });
    fireEvent.change(screen.getByLabelText("Main colour hex code"), { target: { value: "#ff0000" } });
    fireEvent.change(screen.getByLabelText("Heading font"), { target: { value: "playfair" } });
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes");
    expect(screen.getAllByText("Acme · Confidential").length).toBeGreaterThan(0); // on the preview slide
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Saved in this browser/));
    expect(JSON.parse(localStorage.getItem("decko:brand-kit:v1")!)).toMatchObject({ footer: "Acme · Confidential", accent: "#ff0000", headingFont: "playfair" });
  });

  it("the Design tab applies, toggles and removes the brand", async () => {
    localStorage.setItem("decko:brand-kit:v1", JSON.stringify({ footer: "Acme" }));
    const dispatch = vi.fn();
    const { rerender } = render(<BrandPanel brand={undefined} dispatch={dispatch} />);
    fireEvent.click(await screen.findByRole("button", { name: /Apply my brand kit/ }));
    expect(dispatch).toHaveBeenCalledWith({ type: "set_brand", brand: { footer: "Acme" } });
    rerender(<BrandPanel brand={{ footer: "Acme" }} dispatch={dispatch} />);
    fireEvent.click(screen.getByLabelText(/Show footer/));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_brand", brand: { footer: "Acme", showFooter: false } });
    fireEvent.click(screen.getByRole("button", { name: "Remove brand" }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_brand", brand: null });
  });

  it("an empty Brand Kit links to set it up", async () => {
    render(<BrandPanel brand={undefined} dispatch={vi.fn()} />);
    expect(await screen.findByRole("link", { name: "Set it up" })).toHaveAttribute("href", "/brand");
  });
});
