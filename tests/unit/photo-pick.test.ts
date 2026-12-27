import { describe, expect, it, vi } from "vitest";
import { choosePhotoSlides, generateDeck, shorterSearch, type PhotoFinder } from "@/lib/ai/orchestrator";
import { frameAspect, isAbstractSlide, photoQueries, photoScore, rankPhotos, type PhotoCandidate } from "@/lib/ai/photo-pick";
import { createMockProvider } from "@/lib/ai/providers/mock";
import type { DeckoAIProvider, StructuredRequest } from "@/lib/ai/types";
import { GenerationRequest, type Outline } from "@/features/generation/schemas";
import { slidePhoto, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { previewPhoto, toPhotoResult } from "@/lib/photos/unsplash";
import { photoLookSystemPrompt, slidesSystemPrompt } from "@/lib/ai/prompts";

const cand = (id: string, alt: string, extra: Partial<PhotoCandidate> = {}): PhotoCandidate => ({
  provider: "unsplash",
  id,
  url: `https://images.unsplash.com/photo-${id}`,
  author: `Author ${id}`,
  authorUrl: `https://unsplash.com/@a${id}`,
  alt,
  ...extra
});

const deckTitle = "History of the Internet: From ARPANET to the Modern Web";
const early: SlideContent = { title: "The Dawn of Connected Computing in 1969", bullets: ["ARPANET linked university computers", "The first message crashed after two letters"], imageQuery: "vintage mainframe computer room" };

describe("photo ranking (v4 Sprint 20A)", () => {
  it("prefers the photo of the slide's idea over a sign that spells the deck's subject", () => {
    const sign = cand("sign", "Internet neon sign on a building");
    const room = cand("room", "old mainframe computer room with tape drives");
    const ctx = { slide: early, layoutId: "photo" as LayoutId, deckTitle, aspect: 0.8 };
    expect(photoScore(room, ctx)).toBeGreaterThan(photoScore(sign, ctx));
    expect(rankPhotos([sign, room], ctx).map((c) => c.id)).toEqual(["room", "sign"]);
  });

  it("allows a sign when the slide asks for one", () => {
    const slide = { title: "Neon signs of Tokyo", bullets: ["a", "b"], imageQuery: "neon signs at night" };
    const ctx = { slide, layoutId: "photo" as LayoutId, aspect: 0.8 };
    expect(photoScore(cand("s", "neon signs at night in Tokyo"), ctx)).toBeGreaterThan(photoScore(cand("c", "a cup of coffee"), ctx));
  });

  it("marks down black-and-white photos, the wrong shape, small photos for large frames and repeats", () => {
    const ctx = { slide: early, layoutId: "photo-banner" as LayoutId, deckTitle, aspect: 4.5 };
    const base = cand("a", "mainframe computer room", { width: 4000, height: 2000 });
    expect(photoScore(cand("b", "black and white mainframe computer room", { width: 4000, height: 2000 }), ctx)).toBeLessThan(photoScore(base, ctx));
    expect(photoScore(cand("c", "mainframe computer room", { width: 2000, height: 3000 }), ctx)).toBeLessThan(photoScore(base, ctx));
    expect(photoScore(cand("d", "mainframe computer room", { width: 1200, height: 600 }), ctx)).toBeLessThan(photoScore(base, ctx));
    const again = { ...ctx, chosen: [cand("x", "computer room with a mainframe")] };
    expect(photoScore(base, again)).toBeLessThan(photoScore(base, ctx));
  });

  it("reads popularity, and never offers a photo already used", () => {
    const ctx = { slide: early, layoutId: "photo" as LayoutId, aspect: 0.8 };
    expect(photoScore(cand("a", "computer", { likes: 900 }), ctx)).toBeGreaterThan(photoScore(cand("b", "computer", { likes: 0 }), ctx));
    expect(rankPhotos([cand("a", "x"), cand("b", "y")], ctx, new Set(["a"])).map((c) => c.id)).toEqual(["b"]);
  });

  it("knows each frame's shape", () => {
    expect(frameAspect({ layoutId: "photo-banner", content: { title: "T", bullets: ["a", "b"] } })).toBeGreaterThan(2.5);
    expect(frameAspect({ layoutId: "photo", content: { title: "T", bullets: ["a", "b"] } })).toBeLessThan(1.3);
    expect(frameAspect({ layoutId: "cover-photo", content: { title: "T" } })).toBeCloseTo(16 / 9, 1);
  });
});

describe("photo search words", () => {
  const photoSlide = (title: string, imageQuery: string) => ({ layoutId: "photo" as LayoutId, content: { title, bullets: ["a", "b"], imageQuery } });

  it("adds the slide's own words when the words only name the deck's subject or repeat another slide", () => {
    const planned = [
      { layoutId: "cover-photo" as LayoutId, content: { title: deckTitle, imageQuery: "internet" } },
      photoSlide("The Mobile Revolution", "internet"),
      photoSlide("Cloud Computing Arrives", "data center servers"),
      photoSlide("Streaming Video Takes Over", "data center servers")
    ];
    const q = photoQueries(planned, deckTitle, () => true);
    expect(q[0]).toBe("internet");
    expect(q[1]).toBe("internet mobile revolution");
    expect(q[2]).toBe("data center servers");
    expect(q[3]).toMatch(/^data center servers streaming video/);
  });

  it("asks the AI for the slide's own scene, never the subject word or a sign", () => {
    expect(slidesSystemPrompt).toMatch(/THIS slide's own idea/);
    expect(slidesSystemPrompt).toMatch(/never signs/);
    expect(photoLookSystemPrompt).toMatch(/betterSearch/);
  });
});

describe("slides that sum up get no stock photo", () => {
  const p = (title: string, layoutId: LayoutId = "photo") => ({ layoutId, content: { title, bullets: ["a", "b"], imageQuery: "words here" } });

  it("finds agenda, recap and conclusion slides", () => {
    expect(isAbstractSlide({ title: "Summary of Internet Evolution" })).toBe(true);
    expect(isAbstractSlide({ title: "Key takeaways" })).toBe(true);
    expect(isAbstractSlide({ title: "The road ahead", eyebrow: "Conclusion" })).toBe(true);
    expect(isAbstractSlide({ title: "The Mobile Revolution" })).toBe(false);
  });

  it("turns a recap photo slide into a text slide and never adds one", () => {
    const out = choosePhotoSlides([p("Cover", "title"), p("Origins", "bullets"), p("Summary of the story"), p("Thanks", "closing")]);
    expect(out[2].layoutId).toBe("bullets");
    expect(out[2].content.imageQuery).toBeUndefined();
    const added = choosePhotoSlides([p("Cover", "title"), p("Key takeaways", "bullets"), p("Recap", "bullets"), p("Thanks", "closing")]);
    expect(added.some((x) => x.layoutId === "photo")).toBe(false);
  });
});

describe("the look step", () => {
  const request = GenerationRequest.parse({ topic: "Volcanoes", slideCount: 4, language: "English" });
  const outline: Outline = { title: "Volcanoes", slides: ["Intro", "Eruptions", "Lava", "End"].map((title) => ({ title, purpose: "p", keyPoints: ["a point", "another point"] })) };
  const writer = (input: StructuredRequest) => {
    const user = input.user as { writeSlides: { slideNumber: number }[] };
    return {
      slides: user.writeSlides.map((w) =>
        w.slideNumber === 2 ? { layoutId: "photo", content: { title: "Eruptions", bullets: ["x", "y"], imageQuery: "volcano eruption at night" } }
        : w.slideNumber === 3 ? { layoutId: "photo", content: { title: "Lava", bullets: ["x", "y"], imageQuery: "lava flow on rocks" } }
        : { layoutId: w.slideNumber === 1 ? "title" : "closing", content: { title: `S${w.slideNumber}`, subtitle: "sub" } }
      )
    };
  };
  /** A provider that can see images; `look` answers the photo_look task. */
  const seeing = (look: (input: StructuredRequest) => unknown): DeckoAIProvider & { calls: StructuredRequest[] } => {
    const inner = createMockProvider(writer);
    const calls: StructuredRequest[] = [];
    return {
      ...inner,
      calls,
      getCapabilities: () => ({ structuredOutput: true, vision: true, toolCalling: false }),
      async generateStructured(input) {
        calls.push(input);
        return input.task === "photo_look" ? { data: look(input), provider: "mock", model: "mock-1" } : inner.generateStructured(input);
      }
    };
  };
  const finderWith = (results: Record<string, PhotoCandidate[]>) => {
    const find = vi.fn(async (q: string) => results[q] ?? []);
    const preview = vi.fn(async () => ({ mediaType: "image/jpeg", data: "AAAA" }));
    return { finder: Object.assign(find, { preview }) as PhotoFinder, find, preview };
  };

  it("shows the top candidates, cropped like the frame, and uses the photo the AI picks", async () => {
    const { finder, preview } = finderWith({
      "volcano eruption at night": [cand("e1", "volcano eruption at night"), cand("e2", "erupting volcano with lava at night")],
      "lava flow on rocks": [cand("l1", "lava flow on rocks"), cand("l2", "glowing lava")]
    });
    const provider = seeing(() => ({ picks: [{ slide: 2, photo: "S2-B" }, { slide: 3, photo: "S3-A" }] }));
    const deck = await generateDeck(provider, request, outline, 5000, finder);
    expect(slidePhoto(deck.slides[1])?.id).toBe("e2");
    expect(slidePhoto(deck.slides[2])?.id).toBe("l1");
    const look = provider.calls.find((c) => c.task === "photo_look")!;
    expect(look.attachments?.map((a) => a.name)).toEqual(["S2-A", "S2-B", "S3-A", "S3-B"]);
    expect(preview).toHaveBeenCalledWith(expect.stringMatching(/fit=crop/));
  });

  it("searches again with the AI's better words when it rejects every candidate", async () => {
    const { finder, find } = finderWith({
      "volcano eruption at night": [cand("e1", "volcano eruption at night")],
      "lava flow on rocks": [cand("l1", "lava flow sign")],
      "molten lava river close up": [cand("l9", "molten lava river close up")]
    });
    const provider = seeing((input) => {
      const asked = (input.user as { slides: { slide: number }[] }).slides.map((x) => x.slide);
      // First look: rejects slide 3; second look (slide 3's new candidates): accepts.
      return asked.length > 1 ? { picks: [{ slide: 2, photo: "S2-A" }, { slide: 3, photo: null, betterSearch: "molten lava river close up" }] } : { picks: [{ slide: 3, photo: "S3-A" }] };
    });
    const deck = await generateDeck(provider, request, outline, 5000, finder);
    expect(find).toHaveBeenCalledWith("molten lava river close up", expect.anything());
    expect(provider.calls.filter((c) => c.task === "photo_look")).toHaveLength(2);
    expect(slidePhoto(deck.slides[2])?.id).toBe("l9");
  });

  it("drops the new photo when the second look rejects it too", async () => {
    const { finder } = finderWith({
      "volcano eruption at night": [cand("e1", "volcano eruption at night")],
      "lava flow on rocks": [cand("l1", "lava flow sign")],
      "molten lava river close up": [cand("l9", "molten lava river close up")]
    });
    const provider = seeing(() => ({ picks: [{ slide: 2, photo: "S2-A" }, { slide: 3, photo: null, betterSearch: "molten lava river close up" }] }));
    const deck = await generateDeck(provider, request, outline, 5000, finder);
    expect(deck.slides[2].layoutId).not.toMatch(/photo/);
  });

  it("searches with fewer words when long, specific words find nothing", async () => {
    expect(shorterSearch("volcano eruption at night")).toBe("volcano eruption night");
    expect(shorterSearch("people using early laptops and mobile devices")).toBe("people using early");
    expect(shorterSearch("lava flow")).toBeUndefined();
    const { finder, find } = finderWith({ "volcano eruption night": [cand("e1", "volcano eruption")], "lava flow on rocks": [cand("l1", "lava flow on rocks")] });
    const deck = await generateDeck(createMockProvider(writer), request, outline, 5000, finder);
    expect(find).toHaveBeenCalledWith("volcano eruption night", expect.anything());
    expect(slidePhoto(deck.slides[1])?.id).toBe("e1");
  });

  it("drops the photo when the AI rejects all and gives no better words", async () => {
    const { finder } = finderWith({ "volcano eruption at night": [cand("e1", "volcano")], "lava flow on rocks": [cand("l1", "lava")] });
    const provider = seeing(() => ({ picks: [{ slide: 2, photo: "S2-A" }, { slide: 3, photo: null }] }));
    const deck = await generateDeck(provider, request, outline, 5000, finder);
    expect(slidePhoto(deck.slides[1])?.id).toBe("e1");
    expect(deck.slides[2].layoutId).not.toMatch(/photo/);
  });

  it("keeps the code ranking when the look call fails, and skips it for providers that can't see", async () => {
    const { finder } = finderWith({ "volcano eruption at night": [cand("e1", "a road sign"), cand("e2", "volcano eruption at night")], "lava flow on rocks": [cand("l1", "lava flow on rocks")] });
    const failing = seeing(() => ({ nonsense: true }));
    const deck = await generateDeck(failing, request, outline, 5000, finder);
    expect(slidePhoto(deck.slides[1])?.id).toBe("e2");
    const blind = createMockProvider(writer);
    const spy = vi.spyOn(blind, "generateStructured");
    await generateDeck(blind, request, outline, 5000, finder);
    expect(spy.mock.calls.some(([input]) => input.task === "photo_look")).toBe(false);
  });
});

describe("Unsplash details for ranking", () => {
  it("keeps likes, size, tags and both descriptions", () => {
    const r = toPhotoResult({
      id: "f1", alt_description: "a red fox", description: "Fox in snow", likes: 120, width: 4000, height: 3000,
      tags: [{ title: "fox" }, { title: "winter" }],
      urls: { raw: "https://images.unsplash.com/photo-f1", small: "https://images.unsplash.com/photo-f1?w=400" },
      user: { name: "Jo", links: { html: "https://unsplash.com/@jo" } }
    });
    expect(r).toMatchObject({ alt: "a red fox. Fox in snow", likes: 120, width: 4000, height: 3000, tags: ["fox", "winter"] });
  });

  it("downloads previews only from the Unsplash image host", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect(await previewPhoto("https://evil.example/x.jpg")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    spy.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }));
    expect(await previewPhoto("https://images.unsplash.com/photo-1?w=320")).toEqual({ mediaType: "image/jpeg", data: "AQID" });
    spy.mockResolvedValueOnce(new Response("<html>", { headers: { "content-type": "text/html" } }));
    expect(await previewPhoto("https://images.unsplash.com/photo-2")).toBeNull();
    spy.mockRestore();
  });
});
