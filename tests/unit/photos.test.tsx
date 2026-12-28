import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { choosePhotoSlides, generateDeck, regenerateSlide, type PhotoFinder } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { fitLayout } from "@/lib/ai/fit-content";
import { GenerationRequest, RegenerateSlideRequest, type Outline } from "@/features/generation/schemas";
import { buildSlide, slidePhoto, slideToContent, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { Photo, PresentationDocument, SCHEMA_VERSION, type ImageElement, type Slide } from "@/slide-engine/schema";
import { sequentialIds } from "@/slide-engine/ids";
import { applyOperation, newImageElement } from "@/features/editing/operations";
import { planSlide, type PlannedImage } from "@/features/export/pptx";
import { getTheme } from "@/slide-engine/themes";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { photoSrc } from "@/slide-engine/photos";
import { cleanQuery, searchPhotos, toPhotoResult } from "@/lib/photos/unsplash";

const photo = (id: string): Photo => ({
  provider: "unsplash",
  id,
  url: `https://images.unsplash.com/photo-${id}?ixid=abc`,
  author: `Author ${id}`,
  authorUrl: `https://unsplash.com/@author${id}`,
  color: "#336699"
});

const imageOf = (slide: Slide) => slide.elements.find((e): e is ImageElement => e.type === "image");

const deckOf = (slides: Slide[]) =>
  PresentationDocument.parse({ schemaVersion: SCHEMA_VERSION, id: "d1", title: "T", aspectRatio: "16:9", themeId: "ocean", locale: "en", slides, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("photo data rules", () => {
  it("accepts Unsplash photos and rejects any other host", () => {
    expect(Photo.safeParse(photo("a1")).success).toBe(true);
    expect(Photo.safeParse({ ...photo("a1"), url: "https://evil.example/x.jpg" }).success).toBe(false);
    expect(Photo.safeParse({ ...photo("a1"), url: "http://images.unsplash.com/x" }).success).toBe(false);
    expect(Photo.safeParse({ ...photo("a1"), authorUrl: "https://unsplash.com.evil.example/@x" }).success).toBe(false);
    expect(Photo.safeParse({ ...photo("../x"), url: photo("a").url }).success).toBe(false);
  });

  it("builds sized and cropped CDN URLs", () => {
    const url = new URL(photoSrc(photo("a1"), 800, 600));
    expect(url.hostname).toBe("images.unsplash.com");
    expect(url.searchParams.get("w")).toBe("800");
    expect(url.searchParams.get("h")).toBe("600");
    expect(url.searchParams.get("fit")).toBe("crop");
    expect(url.searchParams.get("ixid")).toBe("abc");
  });
});

describe("photo layout", () => {
  const content = { title: "Volcanoes", bullets: ["Hot", "Tall"], imageQuery: "volcano eruption night" };

  it("puts text on the left and the photo on the right half", () => {
    const slide = buildSlide("photo", content, sequentialIds("e"), undefined, { photo: photo("v1") });
    const image = imageOf(slide)!;
    expect(image).toMatchObject({ x: 57, width: 43, height: 100, fit: "cover", altText: "volcano eruption night", assetId: "v1" });
    expect(image.photo?.id).toBe("v1");
    for (const el of slide.elements.filter((e) => e.type === "text")) expect(el.x + el.width).toBeLessThanOrEqual(57);
  });

  it("without a photo leaves an empty frame, and the search words survive a round trip", () => {
    const slide = buildSlide("photo", content, sequentialIds("e"));
    expect(imageOf(slide)).toMatchObject({ assetId: "pending" });
    expect(imageOf(slide)!.photo).toBeUndefined();
    expect(slideToContent(slide)).toMatchObject({ title: "Volcanoes", bullets: ["Hot", "Tall"], imageQuery: "volcano eruption night" });
  });

  it("falls back to bullets when the model gives no search words or no points", () => {
    expect(fitLayout("photo", { title: "x", bullets: ["a"] }, 2).layoutId).toBe("bullets");
    expect(fitLayout("photo", { title: "x", imageQuery: "forest" }, 2).layoutId).toBe("bullets");
    // 5 points beside a photo don't fit: the banner photo shows all of them (never cut, Sprint 20C).
    expect(fitLayout("photo", { title: "x", bullets: ["a", "b", "c", "d", "e"], imageQuery: "forest" }, 2)).toMatchObject({ layoutId: "photo-banner", content: { bullets: ["a", "b", "c", "d", "e"] } });
  });
});

describe("AI decks with photos", () => {
  const request = GenerationRequest.parse({ topic: "Volcanoes", slideCount: 4, thankYouSlide: false });
  const outline: Outline = {
    title: "Volcanoes",
    slides: ["Intro", "Eruptions", "Lava", "Summary"].map((title) => ({ title, purpose: "p", keyPoints: ["a point", "another point"] }))
  };
  // Slides 2 and 3 ask for photos with the same words; the deck should not repeat a photo.
  const provider = createMockProvider((input) => {
    const user = input.user as { writeSlides: { slideNumber: number }[] };
    return {
      slides: user.writeSlides.map((w) =>
        w.slideNumber === 2 || w.slideNumber === 3
          ? { layoutId: "photo", content: { title: `S${w.slideNumber}`, bullets: ["x", "y"], imageQuery: "lava flow" } }
          : { layoutId: w.slideNumber === 1 ? "title" : "closing", content: { title: `S${w.slideNumber}`, subtitle: "sub" } }
      )
    };
  });

  it("places a different photo on each photo slide", async () => {
    const finder: PhotoFinder = vi.fn(async () => [photo("p1"), photo("p2")]);
    const deck = await generateDeck(provider, request, outline, 1000, finder);
    expect(deck.slides[1].layoutId).toBe("photo");
    expect(slidePhoto(deck.slides[1])?.id).toBe("p1");
    expect(slidePhoto(deck.slides[2])?.id).toBe("p2");
    expect(finder).toHaveBeenCalledWith("lava flow", expect.objectContaining({ orientation: expect.any(String) }));
  });

  it("uses a text layout when photos are off or nothing is found", async () => {
    const off = await generateDeck(provider, request, outline, 1000);
    expect(off.slides[1].layoutId).toBe("bullets");
    expect(off.slides[1].elements.some((e) => e.type === "image")).toBe(false);
    const none = await generateDeck(provider, request, outline, 1000, async () => []);
    expect(none.slides[2].layoutId).toBe("bullets");
    const failing = await generateDeck(provider, request, outline, 1000, async () => { throw new Error("down"); });
    expect(failing.slides[2].layoutId).toBe("bullets");
  });

  it("a rewrite that keeps the subject keeps the old photo without searching again", async () => {
    const old = buildSlide("photo", { title: "Lava", bullets: ["a", "b"], imageQuery: "lava flow" }, sequentialIds("o"), undefined, { photo: photo("keep") });
    old.id = "s1";
    const rewrite = createMockProvider(() => ({ slide: { layoutId: "photo", content: { title: "Lava, rewritten", bullets: ["c", "d"], imageQuery: "Lava flow" } } }));
    const finder = vi.fn(async () => [photo("new")]);
    const input = RegenerateSlideRequest.parse({ context: {}, deckTitle: "D", storyline: ["Intro", "Lava", "End"], index: 1, current: slideToContent(old), keepPhoto: true });
    const fresh = await regenerateSlide(rewrite, input, 1000, finder);
    expect(finder).not.toHaveBeenCalled();
    expect(imageOf(fresh)!.photo).toBeUndefined();
    const doc = applyOperation(deckOf([old]), { type: "replace_slide", slideId: "s1", slide: fresh });
    expect(slidePhoto(doc.slides[0])?.id).toBe("keep");

    const other = createMockProvider(() => ({ slide: { layoutId: "photo", content: { title: "Ash", bullets: ["c", "d"], imageQuery: "ash cloud" } } }));
    const changed = await regenerateSlide(other, input, 1000, finder);
    expect(slidePhoto(changed)?.id).toBe("new");
  });
});

describe("choosing photo slides", () => {
  type Planned = { layoutId: LayoutId; content: SlideContent };
  const b = (n: number, q = "forest trail"): Planned => ({ layoutId: "bullets", content: { title: "t", bullets: Array(n).fill("x"), imageQuery: q } });
  const end: Planned = { layoutId: "closing", content: { title: "end" } };
  const start: Planned = { layoutId: "title", content: { title: "start" } };

  it("turns about one content slide in four into a photo slide, never two in a row", () => {
    const deck = [start, b(3), b(3), b(3), b(3), b(3), b(3), b(3), b(3), end];
    const out = choosePhotoSlides(deck);
    const photos = out.map((p, i) => (p.layoutId === "photo" ? i : -1)).filter((i) => i >= 0);
    expect(photos).toHaveLength(2);
    expect(photos[1] - photos[0]).toBeGreaterThan(1);
    expect(out[0].layoutId).toBe("title");
    expect(out.at(-1)!.layoutId).toBe("closing");
  });

  it("keeps the model's own photo slides and never converts slides that would lose points", () => {
    expect(choosePhotoSlides([start, { ...b(3), layoutId: "photo" }, b(3), b(3), end]).filter((p) => p.layoutId === "photo")).toHaveLength(1);
    expect(choosePhotoSlides([start, b(5), b(6), b(5), end]).some((p) => p.layoutId === "photo")).toBe(false);
    expect(choosePhotoSlides([start, b(3, ""), end]).some((p) => p.layoutId === "photo")).toBe(false);
  });
});

describe("editing photos", () => {
  const base = () => {
    const slide = buildSlide("bullets", { title: "Hi", bullets: ["a"] }, sequentialIds("b"));
    slide.id = "s1";
    return deckOf([slide]);
  };

  it("adds, changes and removes a photo, and never accepts another host", () => {
    const frame = newImageElement();
    let doc = applyOperation(base(), { type: "add_element", slideId: "s1", element: frame });
    doc = applyOperation(doc, { type: "set_photo", slideId: "s1", elementId: frame.id, photo: photo("z9"), altText: "a forest" });
    expect(imageOf(doc.slides[0])).toMatchObject({ assetId: "z9", altText: "a forest" });
    expect(() => applyOperation(doc, { type: "set_photo", slideId: "s1", elementId: frame.id, photo: { ...photo("z9"), url: "https://evil.example/x.jpg" } })).toThrow();
    doc = applyOperation(doc, { type: "set_photo", slideId: "s1", elementId: frame.id, photo: null });
    expect(imageOf(doc.slides[0])!.photo).toBeUndefined();
    expect(PresentationDocument.safeParse(doc).success).toBe(true);
  });

  it("switching a slide to the photo layout keeps its photo", () => {
    let doc = applyOperation(base(), { type: "add_element", slideId: "s1", element: newImageElement(photo("k1"), "beach") });
    doc = applyOperation(doc, { type: "change_layout", slideId: "s1", layoutId: "photo" });
    expect(doc.slides[0].layoutId).toBe("photo");
    expect(imageOf(doc.slides[0])).toMatchObject({ x: 57, altText: "beach" });
    expect(slidePhoto(doc.slides[0])?.id).toBe("k1");
  });

  it("a slide without a photo switched to a photo cover takes the photo found for it (never an empty frame)", () => {
    let doc = applyOperation(base(), { type: "change_layout", slideId: "s1", layoutId: "cover-photo", photo: photo("c1") });
    expect(doc.slides[0].layoutId).toBe("cover-photo");
    expect(slidePhoto(doc.slides[0])?.id).toBe("c1");
    // The slide's own photo wins over a found one; a photo from outside Unsplash is ignored.
    doc = applyOperation(doc, { type: "change_layout", slideId: "s1", layoutId: "cover-split", photo: photo("c2") });
    expect(slidePhoto(doc.slides[0])?.id).toBe("c1");
    const bad = applyOperation(base(), { type: "change_layout", slideId: "s1", layoutId: "cover-photo", photo: { ...photo("x"), url: "https://evil.example/x.jpg" } });
    expect(slidePhoto(bad.slides[0])).toBeUndefined();
    expect(PresentationDocument.safeParse(doc).success).toBe(true);
  });
});

describe("drawing and exporting photos", () => {
  const slide = buildSlide("photo", { title: "Sea", bullets: ["a", "b"], imageQuery: "ocean waves" }, sequentialIds("r"), undefined, { photo: photo("w1") });

  it("shows the photo with the photographer credit linking back to Unsplash", () => {
    render(<SlideRenderer slide={slide} theme={getTheme("ocean")} />);
    const img = screen.getByRole("img", { name: "ocean waves" });
    expect(img.getAttribute("src")).toContain("images.unsplash.com");
    expect(screen.getByRole("link", { name: "Author w1" }).getAttribute("href")).toContain("utm_source=decko_ai");
    expect(screen.getByRole("link", { name: "Unsplash" })).toBeInTheDocument();
  });

  it("an empty frame is a labelled placeholder", () => {
    render(<SlideRenderer slide={buildSlide("photo", { title: "Sea", bullets: ["a"], imageQuery: "ocean" }, sequentialIds("q"))} theme={getTheme("ocean")} />);
    expect(screen.getByText("Empty photo frame")).toBeInTheDocument();
  });

  it("PowerPoint gets a CDN-cropped photo of the frame's exact shape, plus the credit", () => {
    const item = planSlide(slide, getTheme("ocean")).items.find((i) => i.kind === "image") as PlannedImage;
    const url = new URL(item.url);
    const ratio = Number(url.searchParams.get("w")) / Number(url.searchParams.get("h"));
    expect(ratio).toBeCloseTo(item.w / item.h, 1);
    expect(item.credit!.text).toBe("Photo: Author w1 / Unsplash");
    expect(item.fallback.kind).toBe("placeholder");
  });
});

describe("Unsplash client", () => {
  const apiPhoto = (id: string, raw = `https://images.unsplash.com/photo-${id}?ixid=1`) => ({
    id, color: "#112233", alt_description: "a red fox", urls: { raw, small: `https://images.unsplash.com/photo-${id}?w=400` },
    user: { name: "Jo", links: { html: "https://unsplash.com/@jo" } }
  });

  it("maps results and drops anything not hosted on Unsplash", () => {
    expect(toPhotoResult(apiPhoto("f1"))).toMatchObject({ id: "f1", author: "Jo", alt: "a red fox", color: "#112233" });
    expect(toPhotoResult(apiPhoto("f2", "https://evil.example/x.jpg"))).toBeNull();
  });

  it("cleans search words", () => {
    expect(cleanQuery("  see https://x.y/z <b>volcano</b>!! ")).toBe("see b volcano b");
    expect(cleanQuery("x".repeat(300))).toHaveLength(100);
  });

  it("sends the access key only in the header, and caches repeat searches", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ results: [apiPhoto("c1")], total_pages: 3 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await searchPhotos("red fox cache test", { perPage: 5 });
    const again = await searchPhotos("red fox cache test", { perPage: 5 });
    expect(first.photos[0].id).toBe("c1");
    expect(again).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("https://api.unsplash.com/search/photos?");
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>).Authorization).toBe("Client-ID test-key");
  });

  it("reports a busy API as rate-limited", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Rate Limit Exceeded", { status: 403 })));
    await expect(searchPhotos("busy words")).rejects.toMatchObject({ reason: "rate-limited" });
  });

  it("is off without a key", async () => {
    vi.stubEnv("UNSPLASH_ACCESS_KEY", "");
    await expect(searchPhotos("anything new")).rejects.toMatchObject({ reason: "not-configured" });
  });
});
