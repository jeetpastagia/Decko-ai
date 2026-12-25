import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { citedSources, generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { REDIRECT_HOST, resolveSourceUrl, toResearch } from "@/lib/ai/research";
import { AIError, type DeckoAIProvider } from "@/lib/ai/types";
import { GenerationRequest, Outline } from "@/features/generation/schemas";
import { citeText, documentSources, sourceLine, type GroundedAnswer } from "@/features/research/sources";
import { buildSourcesSlides, isSourcesSlide, SOURCES_PER_SLIDE } from "@/features/research/slide";
import { applyOperation, OperationError } from "@/features/editing/operations";
import { checkDeck, findClaim } from "@/features/quality/health-check";
import { planSlide } from "@/features/export/pptx";
import { parsePresentation, type PresentationDocument, type SourceReference, type TextElement } from "@/slide-engine/schema";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { getTheme } from "@/slide-engine/themes";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { ResearchSources } from "@/components/create-flow/ResearchSources";
import { SourcesSection } from "@/components/editor/SourcesSection";
import { cleanOutline } from "@/components/create-flow/OutlineEditor";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const researched = GenerationRequest.parse({ topic: "Solar energy for schools", slideCount: 5, thankYouSlide: true, research: true });
const ids = () => { let n = 0; return () => `id${++n}`; };

const answer = (over: Partial<GroundedAnswer> = {}): GroundedAnswer => ({
  text: "Solar panels got 90% cheaper since 2010. Schools save money.",
  chunks: [
    { uri: "https://example.org/a", title: "Report A" },
    { uri: "https://example.org/b", title: "example.org" },
    { uri: "https://example.org/a", title: "Report A again" }
  ],
  supports: [
    { text: "Solar panels got 90% cheaper since 2010.", chunks: [0, 2] },
    { text: "Schools save money.", chunks: [1] }
  ],
  queries: ["solar schools"],
  ...over
});

describe("citations in the research brief", () => {
  it("adds [n] after each supported passage", () => {
    const text = citeText(answer(), (c) => [1, 2, 1][c]);
    expect(text).toBe("Solar panels got 90% cheaper since 2010. [1] Schools save money. [2]");
  });

  it("numbers pages in order, keeps one number per page and never fetches other hosts", async () => {
    const fetcher = vi.fn();
    const { sources, research } = await toResearch(answer(), fetcher as unknown as typeof fetch);
    expect(fetcher).not.toHaveBeenCalled();
    expect(sources.map((s) => [s.n, s.title, s.url])).toEqual([[1, "Report A", "https://example.org/a"], [2, "example.org", "https://example.org/b"]]);
    expect(sources[0].publisher).toBe("example.org");
    expect(sources[1].publisher).toBeUndefined(); // the title is already the site
    expect(research.brief).toContain("2010. [1]");
    expect(research.queries).toEqual(["solar schools"]);
  });

  it("reads Gemini's redirect without following it, and keeps the redirect when that fails", async () => {
    const redirect = `https://${REDIRECT_HOST}/grounding-api-redirect/abc`;
    const fetcher = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://www.who.int/page" } }));
    expect(await resolveSourceUrl(redirect, fetcher as unknown as typeof fetch)).toBe("https://www.who.int/page");
    expect(fetcher).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ redirect: "manual" }));
    const bad = vi.fn(async () => new Response(null, { status: 302, headers: { location: "javascript:alert(1)" } }));
    expect(await resolveSourceUrl(redirect, bad as unknown as typeof fetch)).toBe(redirect);
    const down = vi.fn(async () => { throw new Error("offline"); });
    expect(await resolveSourceUrl(redirect, down as unknown as typeof fetch)).toBe(redirect);
    expect(await resolveSourceUrl("http://169.254.169.254/latest", fetcher as unknown as typeof fetch)).toBe("http://169.254.169.254/latest");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("drops non-web links from the search", async () => {
    const { sources } = await toResearch(answer({ chunks: [{ uri: "javascript:alert(1)", title: "x" }], supports: [] }), vi.fn() as unknown as typeof fetch);
    expect(sources).toEqual([]);
  });

  it("lists sources readably", () => {
    expect(sourceLine({ title: "Report A", url: "https://www.example.org/a", kind: "web" }, 1)).toBe("1. Report A — example.org · Web");
    expect(sourceLine({ title: "notes.pdf", kind: "document" }, 3)).toBe("3. notes.pdf · Your file");
    expect(documentSources(["a.pdf", "b.docx"], 3).map((s) => [s.n, s.kind])).toEqual([[3, "document"], [4, "document"]]);
  });
});

describe("researched outline and deck", () => {
  it("searches first, gives the outline numbered sources and the web findings", async () => {
    const outline = await generateOutline(createMockProvider(), researched, 2000);
    expect(Outline.safeParse(outline).success).toBe(true);
    expect(outline.sources?.map((s) => [s.n, s.kind])).toEqual([[1, "web"], [2, "web"]]);
    expect(outline.research?.brief).toMatch(/\[1\]/);
    expect(outline.research?.suggestionsHtml).toContain("Google Search suggestions");
  });

  it("does not search unless asked", async () => {
    const research = vi.fn();
    const provider: DeckoAIProvider = { ...createMockProvider(), research };
    const outline = await generateOutline(provider, { ...researched, research: false }, 2000);
    expect(research).not.toHaveBeenCalled();
    expect(outline.sources).toBeUndefined();
  });

  it("lists attached files as sources after the web pages", async () => {
    const outline = await generateOutline(createMockProvider(), researched, 2000, [{ name: "budget.txt", mediaType: "text/plain", kind: "text", data: "Budget is 10k" }]);
    expect(outline.sources?.at(-1)).toMatchObject({ n: 3, kind: "document", title: "budget.txt" });
  });

  it("still makes the outline when the web search fails", async () => {
    const provider: DeckoAIProvider = { ...createMockProvider(), research: async () => { throw new AIError("AI_UNAVAILABLE", "down", true); } };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const outline = await generateOutline(provider, researched, 2000);
    expect(outline.researchUnavailable).toBe(true);
    expect(outline.sources).toBeUndefined();
  });

  it("makes the outline without research when the search quota is used up", async () => {
    const provider: DeckoAIProvider = { ...createMockProvider(), research: async () => { throw new AIError("AI_RATE_LIMITED", "busy", true, 30); } };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const outline = await generateOutline(provider, researched, 2000);
    expect(outline.researchUnavailable).toBe(true);
    expect(outline.slides.length).toBeGreaterThan(0);
  });

  it("stops on a blocked topic", async () => {
    const provider: DeckoAIProvider = { ...createMockProvider(), research: async () => { throw new AIError("AI_BLOCKED", "no", false); } };
    await expect(generateOutline(provider, researched, 2000)).rejects.toMatchObject({ code: "AI_BLOCKED" });
  });

  it("cites sources per slide and ends with a clickable Sources slide before the thank-you slide", async () => {
    const provider = createMockProvider();
    const outline = await generateOutline(provider, researched, 2000);
    const deck = await generateDeck(provider, researched, cleanOutline(outline), 2000);
    expect(parsePresentation(deck).success).toBe(true);
    const sourcesAt = deck.slides.findIndex(isSourcesSlide);
    expect(sourcesAt).toBe(deck.slides.length - 2);
    expect(deck.slides.at(-1)?.layoutId).toBe("closing");
    expect(deck.slides[0].sources).toEqual([]); // the cover never cites
    expect(deck.slides[1].sources[0]).toMatchObject({ title: expect.any(String), url: expect.stringMatching(/^https:\/\/example\.org\//), kind: "web" });
    const links = deck.slides[sourcesAt].elements.filter((e): e is TextElement => e.type === "text" && Boolean(e.href));
    expect(links.map((l) => l.href)).toEqual(["https://example.org/research/overview", "https://example.org/research/report"]);
  });

  it("keeps only real source numbers", () => {
    const sources = [{ n: 1, kind: "web" as const, title: "A", url: "https://a.org" }];
    expect(citedSources([1, 1, 7, 2.5], sources, "2026-12-25T00:00:00.000Z").map((s) => s.title)).toEqual(["A"]);
    expect(citedSources([1], undefined, "2026-12-25T00:00:00.000Z")).toEqual([]);
  });

  it("splits a long list over several Sources slides", () => {
    const refs: SourceReference[] = Array.from({ length: SOURCES_PER_SLIDE + 3 }, (_, i) => ({ id: `s${i}`, title: `Source ${i + 1}` }));
    const slides = buildSourcesSlides(refs, ids());
    expect(slides).toHaveLength(2);
    expect((slides[1].elements[0] as TextElement).content).toBe("Sources (2/2)");
    expect((slides[1].elements[1] as TextElement).content).toBe(`${SOURCES_PER_SLIDE + 1}. Source ${SOURCES_PER_SLIDE + 1} · Web`);
  });
});

describe("editing sources and links", () => {
  const deck = () => createDemoDeck();

  it("sets a slide's sources and rejects bad links", () => {
    const doc = deck();
    const slideId = doc.slides[1].id;
    const next = applyOperation(doc, { type: "set_sources", slideId, sources: [{ id: "src1", title: "WHO", url: "https://who.int" }] });
    expect(next.slides[1].sources).toHaveLength(1);
    expect(() => applyOperation(doc, { type: "set_sources", slideId, sources: [{ id: "src1", title: "x", url: "javascript:alert(1)" }] })).toThrow(OperationError);
  });

  it("links a text box to a web page, and removes the link", () => {
    const doc = deck();
    const slide = doc.slides[1];
    const text = slide.elements.find((e) => e.type === "text")!;
    const linked = applyOperation(doc, { type: "set_text_link", slideId: slide.id, elementId: text.id, href: "https://example.org" });
    expect((linked.slides[1].elements.find((e) => e.id === text.id) as TextElement).href).toBe("https://example.org");
    expect(() => applyOperation(doc, { type: "set_text_link", slideId: slide.id, elementId: text.id, href: "javascript:alert(1)" })).toThrow(OperationError);
    const unlinked = applyOperation(linked, { type: "set_text_link", slideId: slide.id, elementId: text.id, href: null });
    expect("href" in unlinked.slides[1].elements.find((e) => e.id === text.id)!).toBe(false);
  });

  it("the Sources section lists, adds and removes sources", () => {
    const doc = deck();
    const slide = { ...doc.slides[1], sources: [{ id: "a", title: "Report A", url: "https://example.org/a", kind: "web" as const }] };
    const dispatch = vi.fn();
    render(<SourcesSection slide={slide} dispatch={dispatch} />);
    expect(screen.getByRole("link", { name: /Report A/ })).toHaveAttribute("href", "https://example.org/a");
    fireEvent.click(screen.getByRole("button", { name: "Remove source Report A" }));
    expect(dispatch).toHaveBeenLastCalledWith({ type: "set_sources", slideId: slide.id, sources: [] });
    fireEvent.change(screen.getByRole("textbox", { name: "Source link" }), { target: { value: "ftp://x" } });
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/http/);
    fireEvent.change(screen.getByRole("textbox", { name: "Source link" }), { target: { value: "https://www.who.int/report" } });
    fireEvent.click(screen.getByRole("button", { name: /Add/ }));
    expect(dispatch.mock.calls.at(-1)?.[0].sources.at(-1)).toMatchObject({ title: "who.int", url: "https://www.who.int/report", kind: "web" });
  });
});

describe("links when presenting and exporting", () => {
  const linkedSlide = () => buildSourcesSlides([{ id: "a", title: "Report A", url: "https://example.org/a", kind: "web" }], ids())[0];

  it("are clickable only when links are on (not in the editor)", () => {
    const theme = getTheme("ocean");
    const { rerender } = render(<SlideRenderer slide={linkedSlide()} theme={theme} />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<SlideRenderer slide={linkedSlide()} theme={theme} links />);
    const link = screen.getByRole("link", { name: /Report A/ });
    expect(link).toHaveAttribute("href", "https://example.org/a");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("become PowerPoint hyperlinks", () => {
    const plan = planSlide(linkedSlide(), getTheme("ocean"));
    expect(plan.items.find((i) => i.kind === "text" && i.href)).toMatchObject({ href: "https://example.org/a" });
  });
});

describe("unsourced claims", () => {
  it("finds figures and strong claims, not plain years", () => {
    expect(findClaim("Costs fell 68% last year")).toBe("68%");
    expect(findClaim("A ₹5 lakh grant")).toBe("₹5");
    expect(findClaim("Over 3 million users")).toBe("3 million");
    expect(findClaim("It is the world's largest plant")).toBe("world's largest");
    expect(findClaim("Founded in 2019 by students")).toBeNull();
  });

  function deckWithClaim(sources: boolean): PresentationDocument {
    const doc = createDemoDeck();
    const slide = doc.slides[1];
    const text = slide.elements.find((e): e is TextElement => e.type === "text" && e.role !== "title")!;
    text.content = "Costs fell 68% in ten years";
    slide.sources = [];
    slide.layoutId = "bullets";
    if (sources) doc.slides[2].sources = [{ id: "s", title: "Report" }];
    return doc;
  }

  it("flags a figure on a slide with no source: a warning in a sourced deck, a tip otherwise", () => {
    const theme = getTheme("ocean");
    const tip = checkDeck(deckWithClaim(false), theme).find((i) => i.kind === "unsourced_claim" && i.slideIndex === 1);
    expect(tip?.severity).toBe("tip");
    expect(tip?.message).toContain('"68%"');
    const warning = checkDeck(deckWithClaim(true), theme).find((i) => i.kind === "unsourced_claim" && i.slideIndex === 1);
    expect(warning?.severity).toBe("warning");
  });

  it("is quiet once the slide has a source", () => {
    const doc = deckWithClaim(true);
    doc.slides[1].sources = [{ id: "x", title: "Report" }];
    expect(checkDeck(doc, getTheme("ocean")).some((i) => i.kind === "unsourced_claim" && i.slideIndex === 1)).toBe(false);
  });
});

describe("the outline step shows what research found", () => {
  const outline: Outline = {
    title: "Solar",
    slides: [{ title: "a", purpose: "", keyPoints: [] }, { title: "b", purpose: "", keyPoints: [] }, { title: "c", purpose: "", keyPoints: [] }],
    sources: [{ n: 1, kind: "web", title: "Report A", url: "https://example.org/a" }, { n: 2, kind: "document", title: "notes.pdf" }],
    research: { brief: "x [1]", queries: ["solar"], suggestionsHtml: "<a href='https://google.com'>s</a>" }
  };

  it("lists the sources with links and Google's suggestions in a sandboxed frame", () => {
    render(<ResearchSources outline={outline} />);
    expect(screen.getByRole("link", { name: /Report A/ })).toHaveAttribute("target", "_blank");
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    const frame = screen.getByTitle("Google Search suggestions");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
  });

  it("says so when the web search wasn't available", () => {
    render(<ResearchSources outline={{ ...outline, sources: undefined, research: undefined, researchUnavailable: true }} />);
    expect(screen.getByRole("status")).toHaveTextContent(/Web research wasn.t available/);
  });

  it("sends sources on to the slide writer, but not Google's suggestions HTML", () => {
    const cleaned = cleanOutline(outline);
    expect(cleaned.sources).toHaveLength(2);
    expect(cleaned.research).toEqual({ brief: "x [1]", queries: ["solar"] });
  });
});
