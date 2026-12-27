import { describe, expect, it } from "vitest";
import { buildSlide, BODY_MIN, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { brokenWordIds, fits, inspectFit, notesProblem } from "@/features/quality/inspect";
import { inspectPlanned, moveExtraToNotes, repairLayouts, type RepairSlide } from "@/lib/ai/repair";
import { groundedNote } from "@/lib/ai/fit-content";
import { ensureTimeline, visualFor } from "@/lib/ai/visuals";
import { firstYear, yearsOutOfOrder } from "@/features/quality/content-checks";
import { orientationFor, photoRelevance, repairDeck, withAgenda } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { planDiagram } from "@/features/export/pptx-visuals";
import { getTheme } from "@/slide-engine/themes";
import { fontsToInstall } from "@/components/editor/ShareExportDialog";
import type { DiagramElement, PresentationDocument } from "@/slide-engine/schema";

const long = "Vint Cerf and Bob Kahn created Transmission Control Protocol and Internet Protocol in the 1970s to connect separate networks reliably across continents.";
// Near the 220-character limit of one point.
const longer = `${long} It later became the standard for nearly every network in the world.`.slice(0, 215);
const items = (n: number, text = long) => Array.from({ length: n }, (_, i) => ({ label: `Point ${i + 1}`, text }));
const plan = (layoutId: LayoutId, content: Partial<SlideContent>, speakerNotes = ""): RepairSlide => ({ layoutId, content: { title: "A slide", ...content }, speakerNotes });

describe("Inspect (v4 Sprint 19C)", () => {
  it("a slide the layout can fill passes; body text never shrinks below the floor", () => {
    const ok = buildSlide("cards", { title: "Short", items: items(3, "One clear sentence.") }, sequentialIds("a"));
    expect(fits(inspectFit(ok))).toBe(true);
    for (const el of ok.elements) if (el.type === "text" && el.role === "body") expect(el.style.fontSize).toBeGreaterThanOrEqual(BODY_MIN);
  });

  it("too much text for four cards is caught as overflow, not shrunk to 11 pt", () => {
    const crowded = buildSlide("cards", { title: "Crowded", items: items(6, longer) }, sequentialIds("b"));
    expect(inspectFit(crowded).overflow.length).toBeGreaterThan(0);
  });

  it("finds a word too wide for its box (it would break mid-word)", () => {
    const slide = buildSlide("bullets", { title: "T", bullets: ["x"] }, sequentialIds("c"));
    const body = slide.elements.find((e) => e.type === "text" && e.role === "body")!;
    const narrow = { ...slide, elements: slide.elements.map((e) => (e.id === body.id && e.type === "text" ? { ...e, width: 6, content: "Internationalisation", style: { ...e.style, fontSize: 30 } } : e)) };
    expect(brokenWordIds(narrow)).toContain(body.id);
  });

  it("speaker notes: short, long, repeating the slide, or fine", () => {
    const slide = buildSlide("bullets", { title: "Solar panels", bullets: ["Solar panels convert sunlight into electricity using photovoltaic cells"] }, sequentialIds("d"));
    expect(notesProblem({ ...slide, speakerNotes: "Short note." })).toBe("short");
    expect(notesProblem({ ...slide, speakerNotes: Array(130).fill("word").join(" ") })).toBe("long");
    expect(notesProblem({ ...slide, speakerNotes: "Solar panels convert sunlight into electricity using photovoltaic cells, solar panels convert sunlight." })).toBe("repeat");
    const good = "Start by asking who has seen panels on a roof nearby. Each panel holds many cells that turn light into current, and an inverter makes it usable at home. For example, a family in Gujarat can cut a monthly bill by half with a small system. Next we will look at what limits how much power a panel makes.";
    expect(notesProblem({ ...slide, speakerNotes: good })).toBeNull();
  });
});

describe("Repair", () => {
  it("switches a crowded card slide to a roomier layout that fits, and never to its neighbour's layout", () => {
    const deck = [plan("title", {}), plan("cards", { items: items(6, longer) }), plan("bullets", { bullets: ["a", "b"] })];
    const before = inspectPlanned(deck[1]);
    expect(fits(before)).toBe(false);
    const { slides, switched } = repairLayouts(deck);
    expect(switched).toEqual([1]);
    expect(slides[1].layoutId).not.toBe("cards");
    expect(slides[1].layoutId).not.toBe("bullets");
    expect(fits(inspectPlanned(slides[1]))).toBe(true);
  });

  it("moves extra points into the notes (never cut silently), keeping at least two", () => {
    const p = plan("photo-left", { bullets: Array.from({ length: 6 }, (_, i) => `${longer.slice(0, 150)} (${i})`) }, "Intro.");
    const { slide, moved } = moveExtraToNotes(p);
    expect(moved).toBeGreaterThan(0);
    expect(slide.content.bullets!.length).toBeGreaterThanOrEqual(2);
    expect(slide.content.bullets!.length + moved).toBe(6);
    expect(slide.speakerNotes).toContain("Also:");
  });

  it("the whole pass leaves every slide fitting, with at most one AI call", async () => {
    let calls = 0;
    const mock = createMockProvider();
    const provider = { ...mock, generateStructured: (req: Parameters<typeof mock.generateStructured>[0]) => { calls++; return mock.generateStructured(req); } };
    const deck = [plan("title", {}), plan("cards", { items: items(6, longer) }), plan("terms", { items: items(6, longer) }), plan("closing", { title: "Thank you" })];
    const out = await repairDeck(provider, deck, [], 5000);
    expect(calls).toBeLessThanOrEqual(1);
    out.forEach((p) => expect(fits(inspectPlanned(p))).toBe(true));
    // Nothing lost: whatever left the slide is in the notes.
    const kept = out.flatMap((p) => [...(p.content.items ?? []).map((it) => it.text), ...(p.content.bullets ?? []), p.speakerNotes]).join(" ");
    expect(kept.split(longer).length - 1).toBeGreaterThanOrEqual(12);
  });
});

describe("chart sources", () => {
  it("a note naming a source nobody gave becomes 'Source: your prompt'", () => {
    const text = "Students 68%, teachers 41% use AI weekly";
    expect(groundedNote("Source: College AI Survey", text)).toBe("Source: your prompt");
    expect(groundedNote("Source: your prompt", text)).toBe("Source: your prompt");
    expect(groundedNote("Source: UNESCO report", "According to the UNESCO report, 68%")).toBe("Source: UNESCO report");
    expect(groundedNote(undefined, text)).toBeUndefined();
  });
});

describe("timelines and order", () => {
  it("a 'process' of dated events becomes a timeline in year order, sentences kept in the notes", () => {
    const p = { layoutId: "diagram" as LayoutId, speakerNotes: "", content: { title: "The web", diagram: { type: "process" as const, items: [
      { label: "Public domain", detail: "CERN released it in 1993." }, { label: "Invention", detail: "Created in 1989 at CERN." }, { label: "First browser", detail: "Debuted in 1990." }, { label: "Core tech", detail: "HTML, HTTP and URIs." }] } } };
    const out = visualFor(p);
    expect(out.content.diagram?.type).toBe("timeline");
    expect(out.content.diagram?.items.map((n) => n.detail)).toEqual(["", "1989", "1990", "1993"].sort((a, b) => Number(a) - Number(b)));
    expect(out.speakerNotes).toContain("CERN released it in 1993.");
  });

  it("a deck moving through the years gets one timeline; a deck without years does not", () => {
    const slide = (title: string, bullets: string[]): { layoutId: LayoutId; content: SlideContent } => ({ layoutId: "bullets", content: { title, bullets } });
    const history = [slide("Cover", []), slide("Origins in 1969", ["ARPANET links four sites"]), slide("Protocols", ["TCP/IP designed in 1974", "Adopted on 1 January 1983", "NSFNET opened in 1986", "Commercial traffic allowed"]),
      slide("The web in 1989", ["CERN"]), slide("Mobile era 2007", ["Phones"]), slide("Cloud 2010", ["AWS"]), slide("Thanks", [])];
    const out = ensureTimeline(history);
    expect(out.filter((p) => p.content.diagram?.type === "timeline")).toHaveLength(1);
    expect(out[2].layoutId).toBe("diagram");
    const plain = [slide("Cover", []), slide("Benefits", ["a", "b", "c"]), slide("Risks", ["d", "e", "f"]), slide("Thanks", [])];
    expect(ensureTimeline(plain)).toEqual(plain);
  });

  it("history decks without dated points: the agenda (by title or label) or a recap slide becomes the timeline", () => {
    const slide = (title: string, bullets: string[], eyebrow?: string, layoutId: LayoutId = "bullets"): { layoutId: LayoutId; content: SlideContent; speakerNotes: string } => ({ layoutId, content: { title, bullets, ...(eyebrow ? { eyebrow } : {}) }, speakerNotes: "" });
    const body = [slide("First launch", ["A rocket flew in 1963"]), slide("First satellite", ["Launched in 1975"]), slide("Launch vehicle", ["Flew in 1980"]), slide("Workhorse rocket", ["First success in 1994"]), slide("Mars mission", ["Reached Mars in 2014"])];
    const withAgenda = [slide("Cover", []), slide("What We Will Cover", ["Beginnings", "Satellites", "Rockets"], "Roadmap", "agenda"), ...body, slide("Thanks", [])];
    const a = ensureTimeline(withAgenda);
    expect(a[1].content.diagram?.type).toBe("timeline");
    expect(a[1].content.diagram?.items.map((n) => n.detail)).toEqual(["1963", "1975", "1980", "1994", "2014"]);
    expect(a[1].speakerNotes).toContain("Satellites");
    const withRecap = [slide("Cover", []), ...body, slide("Summary of the journey", ["Small start", "Big results", "Next steps"]), slide("Thanks", [])];
    const r = ensureTimeline(withRecap);
    expect(r[6].content.diagram?.type).toBe("timeline");
    expect(r.filter((p) => p.content.diagram).length).toBe(1);
  });

  it("card number badges are readable (never below the 14-unit minimum)", () => {
    const slide = buildSlide("cards", { title: "T", items: items(4, "Short text.") }, sequentialIds("k"));
    for (const e of slide.elements) if (e.type === "text") expect(e.style.fontSize).toBeGreaterThanOrEqual(14);
  });

  it("years: first year found; a slide that jumps back in a forward-moving deck is flagged", () => {
    expect(firstYear("The 1990s boom")).toBe(1990);
    expect(firstYear("No year, 300 people")).toBeUndefined();
    const out = yearsOutOfOrder(["Cover", "1969 start", "1983 TCP/IP", "1975 detour", "1989 web", "2007 phones"]);
    expect([...out.keys()]).toEqual([3]);
    expect(yearsOutOfOrder(["a 2020", "b 1990", "c 2010", "d 1980"]).size).toBe(0);
  });
});

describe("agenda, photos, export", () => {
  const outline = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Slide ${i + 1}`, purpose: "", keyPoints: [] }));
  it("a long English deck without an agenda gets one as slide 2 when there is room", () => {
    const out = withAgenda(outline(10), 14, "English");
    expect(out).toHaveLength(11);
    expect(out[1].title).toBe("Agenda");
    expect(withAgenda(outline(10), 10, "English")).toHaveLength(10); // no room
    expect(withAgenda(outline(9), 14, "English")).toHaveLength(9); // short deck
    expect(withAgenda(outline(10), 14, "Hindi")).toHaveLength(10); // heading not translated
    expect(withAgenda([outline(1)[0], { title: "Today's agenda", purpose: "", keyPoints: [] }, ...outline(9)], 14, "English")).toHaveLength(11);
  });

  it("photos: wide frames ask for landscape; the most relevant result wins over the first", () => {
    expect(orientationFor("cover-photo")).toBe("landscape");
    expect(orientationFor("photo")).toBe("portrait");
    const slide = { title: "Early computer networks", bullets: ["ARPANET connected university computers"], imageQuery: "vintage computer network cables" };
    expect(photoRelevance("old computer with network cables in a lab", slide)).toBeGreaterThan(photoRelevance("woman smiling at a cafe", slide));
    expect(photoRelevance(undefined, slide)).toBe(0);
  });

  it("PowerPoint: a process with sentences puts names in chevrons and sentences below as text", () => {
    const el: DiagramElement = { id: "d", type: "diagram", x: 6, y: 30, width: 88, height: 55, diagramType: "process", edges: [],
      nodes: [1, 2, 3, 4].map((i) => ({ id: `n${i}`, label: `Step ${i}`, detail: long })) } as DiagramElement;
    const box = { x: 0.8, y: 2.2, w: 11.7, h: 4.1 };
    const planned = planDiagram(el, box, getTheme("paper-light"));
    expect(planned.boxes.every((b) => !b.detail)).toBe(true);
    expect(planned.captions).toHaveLength(4);
    expect(planned.captionSize).toBeGreaterThanOrEqual(14);
    for (const c of planned.captions) expect(c.y + c.h).toBeLessThanOrEqual(box.y + box.h + 0.01);
  });

  it("export names the deck's fonts PowerPoint may not have", () => {
    const doc = { themeId: "paper-light" } as PresentationDocument;
    expect(fontsToInstall(doc).every((f) => !["Calibri", "Arial", "Georgia"].includes(f))).toBe(true);
  });
});

describe("doubled words", () => {
  it("only on one line: separate boxes or list lines that start with the same word are not typos", async () => {
    const { doubledWords, fixDoubledWords } = await import("@/features/quality/content-checks");
    expect(doubledWords("SPACE HISTORY\nHistory of ISRO")).toEqual([]);
    expect(fixDoubledWords("Mangalyaan\nMangalyaan was launched")).toBe("Mangalyaan\nMangalyaan was launched");
    expect(doubledWords("the the cat")).toEqual(["the"]);
  });
});

describe("content limits never lose text silently", () => {
  it("a long point is cut at a sentence end, and its full text is listed for the notes", async () => {
    const { clip, overLimitText } = await import("@/lib/ai/fit-content");
    const text = "Indian scientists developed cryogenic upper stages after facing technology denial regimes. This mastery of low-temperature rocket fuel provided independent access to high-energy orbits for heavy satellites and crewed missions.";
    expect(clip(text, 160)).toBe("Indian scientists developed cryogenic upper stages after facing technology denial regimes.");
    expect(clip("short", 160)).toBe("short");
    const lost = overLimitText({ items: [{ label: "Cryogenics", text: text + " " + text }], bullets: ["a", "b", "c", "d", "e", "f", "seventh point"] });
    expect(lost).toContain("seventh point");
    expect(lost.some((l) => l.startsWith("Cryogenics: "))).toBe(true);
  });
});
