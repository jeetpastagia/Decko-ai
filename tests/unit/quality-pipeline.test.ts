import { describe, expect, it } from "vitest";
import { buildSlide, BODY_MIN, type LayoutId, type SlideContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { brokenWordIds, fits, inspectFit, isThinSlide, notesProblem } from "@/features/quality/inspect";
import { inspectPlanned, repairLayouts, type RepairSlide } from "@/lib/ai/repair";
import { fillThin, fitLayout, groundedNote } from "@/lib/ai/fit-content";
import { ensureTimeline, visualFor } from "@/lib/ai/visuals";
import { firstYear, yearsOutOfOrder } from "@/features/quality/content-checks";
import { orientationFor, photoRelevance, repairDeck, withAgenda } from "@/lib/ai/orchestrator";
import { planDiagram } from "@/features/export/pptx-visuals";
import { timelineParts } from "@/slide-engine/charts/DiagramView";
import { getTheme } from "@/slide-engine/themes";
import { fontsToInstall } from "@/components/editor/ShareExportDialog";
import type { DiagramElement, PresentationDocument } from "@/slide-engine/schema";
import type { AISlide } from "@/features/generation/schemas";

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

  it("never shortens, cuts or moves content to fit: a crowded slide keeps every point (v4 Sprint 20A)", () => {
    const deck = [plan("title", {}), plan("cards", { items: items(6, longer) }), plan("terms", { items: items(6, longer) }), plan("closing", { title: "Thank you" })];
    const out = repairDeck(deck, []);
    out.forEach((p, i) => {
      expect(p.content.items?.length ?? 0).toBe(deck[i].content.items?.length ?? 0);
      expect(p.speakerNotes).toBe(deck[i].speakerNotes);
    });
    const kept = out.flatMap((p) => (p.content.items ?? []).map((it) => it.text)).join(" ");
    expect(kept.split(longer).length - 1).toBe(12);
  });

  it("more points than cards hold go to the numbered list, never cut", () => {
    const out = fitLayout("cards", { title: "Eight", items: items(8, "One point.") }, 2);
    expect(out.layoutId).toBe("agenda");
    expect(out.content.items).toHaveLength(8);
  });
});

describe("thin slides (v4 Sprint 20A)", () => {
  it("a rejected chart keeps the slide's own points, not just its subtitle", () => {
    const out = fitLayout("chart", { title: "ARPANET", subtitle: "Explain the foundational technology.", chart: { type: "bar", categories: ["1969", "1971"], series: [{ label: "Nodes", values: [4, 15] }] } }, 2, "no numbers here");
    expect(out.layoutId).toBe("bullets");
    const filled = fillThin(out, ["Packet switching splits messages into small blocks sent separately", "ARPANET linked four university computers in 1969"]);
    expect(filled.content.bullets).toEqual(["Packet switching splits messages into small blocks sent separately", "ARPANET linked four university computers in 1969"]);
  });

  it("an instruction written as a point is replaced by the outline's points; a full slide is untouched", () => {
    const thin = { layoutId: "bullets" as LayoutId, content: { title: "T", bullets: ["Explain the foundational technology that made data transfer possible."] } };
    expect(fillThin(thin, ["Point one about packets and routing", "Point two about the first message"]).content.bullets).toHaveLength(2);
    const full = { layoutId: "bullets" as LayoutId, content: { title: "T", bullets: ["Too much time goes into formatting slides", "Too little time goes into the story itself"] } };
    expect(fillThin(full, ["Another point"])).toEqual(full);
  });

  it("the Check tab finds slides with almost nothing on them", () => {
    expect(isThinSlide(buildSlide("bullets", { title: "T", bullets: ["Explain the foundational technology that made it possible."] }, sequentialIds("t")))).toBe(true);
    expect(isThinSlide(buildSlide("diagram", { title: "T", diagram: { type: "timeline", items: [{ label: "Core Functions" }, { label: "Development", detail: "1970" }, { label: "Standardization", detail: "1983" }] } }, sequentialIds("u")))).toBe(true);
    expect(isThinSlide(buildSlide("bullets", { title: "T", bullets: ["Too much time goes into formatting", "Too little time goes into the story", "Decko helps people focus on the message"] }, sequentialIds("v")))).toBe(false);
    expect(isThinSlide(buildSlide("stat", { title: "Faster", stat: "4×" }, sequentialIds("w")))).toBe(false);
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
  it("a 'process' of dated events becomes a timeline in year order, each sentence kept on the slide", () => {
    const p = { layoutId: "diagram" as LayoutId, speakerNotes: "", content: { title: "The web", diagram: { type: "process" as const, items: [
      { label: "Public domain", detail: "CERN released it in 1993." }, { label: "Invention", detail: "Created in 1989 at CERN." }, { label: "First browser", detail: "Debuted in 1990." }] } } };
    const out = visualFor(p);
    expect(out.content.diagram?.type).toBe("timeline");
    expect(out.content.diagram?.items.map((n) => timelineParts(n.detail))).toEqual([
      { date: "1989", caption: "Created in 1989 at CERN." }, { date: "1990", caption: "Debuted in 1990." }, { date: "1993", caption: "CERN released it in 1993." }]);
    expect(out.speakerNotes).toBe("");
  });

  it("steps that are not all dated stay a process with their sentences (no undated point on a timeline)", () => {
    const p = { layoutId: "diagram" as LayoutId, speakerNotes: "", content: { title: "TCP/IP", diagram: { type: "process" as const, items: [
      { label: "Core Functions", detail: "TCP splits data into packets; IP routes them." }, { label: "Development", detail: "Cerf and Kahn designed it in 1974." }, { label: "Standardization", detail: "ARPANET switched over in 1983." }] } } };
    const out = visualFor(p);
    expect(out.content.diagram?.type).toBe("process");
    expect(out.content.diagram?.items[0].detail).toBe("TCP splits data into packets; IP routes them.");
  });

  it("timeline points: date, name and caption", () => {
    expect(timelineParts("1983 · ARPANET switched to TCP/IP.")).toEqual({ date: "1983", caption: "ARPANET switched to TCP/IP." });
    expect(timelineParts("1983")).toEqual({ date: "1983" });
    expect(timelineParts(undefined)).toEqual({});
  });

  it("a deck moving through the years gets one timeline; a deck without years does not", () => {
    const slide = (title: string, bullets: string[]): { layoutId: LayoutId; content: SlideContent } => ({ layoutId: "bullets", content: { title, bullets } });
    const history = [slide("Cover", []), slide("Origins in 1969", ["ARPANET links four sites"]), slide("Protocols", ["TCP/IP designed in 1974", "Adopted on 1 January 1983", "NSFNET opened in 1986", "Commercial traffic allowed in 1991"]),
      slide("The web in 1989", ["CERN"]), slide("Mobile era 2007", ["Phones"]), slide("Cloud 2010", ["AWS"]), slide("Thanks", [])];
    const out = ensureTimeline(history);
    expect(out.filter((p) => p.content.diagram?.type === "timeline")).toHaveLength(1);
    expect(out[2].layoutId).toBe("diagram");
    expect(out[2].content.diagram?.items[0]).toEqual({ label: "TCP/IP designed in 1974", detail: "1974" });
    const plain = [slide("Cover", []), slide("Benefits", ["a", "b", "c"]), slide("Risks", ["d", "e", "f"]), slide("Thanks", [])];
    expect(ensureTimeline(plain)).toEqual(plain);
  });

  it("history decks without dated points: the agenda (by title or label) becomes the timeline; a recap keeps its content", () => {
    const slide = (title: string, bullets: string[], eyebrow?: string, layoutId: LayoutId = "bullets"): { layoutId: LayoutId; content: SlideContent; speakerNotes: string } => ({ layoutId, content: { title, bullets, ...(eyebrow ? { eyebrow } : {}) }, speakerNotes: "" });
    const body = [slide("First launch", ["A rocket flew in 1963"]), slide("First satellite", ["Launched in 1975"]), slide("Launch vehicle", ["Flew in 1980"]), slide("Workhorse rocket", ["First success in 1994"]), slide("Mars mission", ["Reached Mars in 2014"])];
    const withAgenda = [slide("Cover", []), slide("What We Will Cover", ["Beginnings", "Satellites", "Rockets"], "Roadmap", "agenda"), ...body, slide("Thanks", [])];
    const a = ensureTimeline(withAgenda);
    expect(a[1].content.diagram?.type).toBe("timeline");
    expect(a[1].content.diagram?.items.map((n) => n.detail)).toEqual(["1963", "1975", "1980", "1994", "2014"]);
    expect(a[1].speakerNotes).toContain("Satellites");
    const withRecap = [slide("Cover", []), ...body, slide("Summary of the journey", ["Small start", "Big results", "Next steps"]), slide("Thanks", [])];
    expect(ensureTimeline(withRecap)[6].content.bullets).toEqual(["Small start", "Big results", "Next steps"]);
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

  it("PowerPoint: a timeline point keeps its date and its caption", () => {
    const el: DiagramElement = { id: "t", type: "diagram", x: 6, y: 30, width: 88, height: 55, diagramType: "timeline", edges: [],
      nodes: [{ id: "a", label: "Standardization", detail: "1983 · ARPANET switched to TCP/IP on 1 January." }, { id: "b", label: "Web", detail: "1989" }] } as DiagramElement;
    const planned = planDiagram(el, { x: 0.8, y: 2.2, w: 11.7, h: 4.1 }, getTheme("paper-light"));
    expect(planned.boxes[0]).toMatchObject({ label: "Standardization", detail: "1983 — ARPANET switched to TCP/IP on 1 January." });
    expect(planned.boxes[1]).toMatchObject({ label: "Web", detail: "1989" });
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
    // A two-sentence point of ~440 characters is no longer cut (Sprint 20B limits); only extremes are.
    expect(overLimitText({ items: [{ label: "Cryogenics", text: text + " " + text }] })).toEqual([]);
    const lost = overLimitText({ items: [{ label: "Cryogenics", text: [text, text, text].join(" ") }], bullets: ["a", "b", "c", "d", "e", "f", "seventh point"] });
    expect(lost).toContain("seventh point");
    expect(lost.some((l) => l.startsWith("Cryogenics: "))).toBe(true);
  });

  it("7–8 points become a numbered list that keeps every point (Sprint 20B)", async () => {
    const { manyPoints } = await import("@/lib/ai/fit-content");
    const bullets = ["One: first", "Two: second", "Three: third", "Four: fourth", "Five: fifth", "Six: sixth", "Seven: seventh", "Eight: eighth"];
    const out = manyPoints<{ layoutId: string; content: AISlide["content"] }>({ layoutId: "bullets", content: { title: "Eight", bullets } });
    expect(out.layoutId).toBe("agenda");
    expect(out.content.items).toHaveLength(8);
    expect(out.content.items?.[7]).toEqual({ label: "Eight", text: "eighth" });
    const six = { layoutId: "bullets", content: { title: "Six", bullets: bullets.slice(0, 6) } };
    expect(manyPoints(six)).toBe(six);
  });
});
