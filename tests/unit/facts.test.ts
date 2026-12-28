import { describe, expect, it } from "vitest";
import { buildEvidence, checkFacts, evidenceLines, extractFacts, nameFacts, numberFacts, statedIn, stillSays, unverifiedFacts } from "@/features/research/facts";

const texts = (facts: { text: string }[]) => facts.map((f) => f.text);

describe("fact extraction (v4 Sprint 20B)", () => {
  it("finds years, figures, money and percentages, not small counts", () => {
    const facts = numberFacts("ARPANET linked 4 computers in 1969; by 2023 about 5.4 billion people (67%) were online, a $4.2 trillion market with 1,000,000 servers.");
    expect(facts.map((f) => [f.text, f.kind])).toEqual([
      ["1969", "date"], ["2023", "date"], ["5.4 billion", "number"], ["67%", "number"], ["$4.2 trillion", "number"], ["1,000,000", "number"]
    ]);
    expect(facts[2].value).toBe(5.4e9);
    expect(facts[3].unit).toBe("%");
  });

  it("reads a decade as its year and keeps 2-digit counts", () => {
    expect(numberFacts("In the 1990s, 13 root servers")).toMatchObject([{ text: "1990s", kind: "date", value: 1990 }, { text: "13", kind: "number" }]);
  });

  it("finds names inside sentences, not sentence-first words or months", () => {
    const names = texts(nameFacts("In March 1989, Tim Berners-Lee proposed the World Wide Web at CERN. Researchers then built on it. Vint Cerf and Bob Kahn designed TCP/IP."));
    expect(names).toEqual(expect.arrayContaining(["Tim Berners-Lee", "World Wide Web", "CERN", "Vint Cerf", "Bob Kahn", "TCP/IP"]));
    expect(names).not.toContain("March");
    expect(names).not.toContain("Researchers");
    expect(names).not.toContain("In");
  });

  it("keeps a name that starts a sentence when it has two words", () => {
    expect(texts(nameFacts("Bob Kahn joined DARPA in 1972."))).toEqual(["Bob Kahn", "DARPA"]);
  });

  it("lists each fact once", () => {
    expect(texts(extractFacts("1969 and again 1969, with CERN and CERN"))).toEqual(["1969", "CERN"]);
  });
});

describe("fact checking", () => {
  const evidence = buildEvidence({
    research: "ARPANET sent its first message in October 1969 [1]\nAbout 5.4 billion people used the internet in 2023 [2, 3]\nTim Berners-Lee invented the Web at CERN in 1989 [1]",
    files: "Our survey: 68% of students use the web daily",
    fileSources: [4],
    prompt: "History of the internet since 1960",
    outline: ["TCP/IP adopted 1983"]
  });

  it("reads [n] markers per line", () => {
    expect(evidenceLines("A fact [2, 3]\nAnother [1]\nNo marker", "research")).toEqual([
      { text: "A fact", sources: [2, 3], from: "research" }, { text: "Another", sources: [1], from: "research" }, { text: "No marker", sources: [], from: "research" }
    ]);
  });

  it("matches the same number written differently", () => {
    expect(statedIn({ text: "5.4bn", kind: "number", value: 5.4e9 }, "about 5,400 million users")).toBe(true);
    expect(statedIn({ text: "68%", kind: "number", value: 68, unit: "%" }, "68 percent")).toBe(true);
    expect(statedIn({ text: "68", kind: "number", value: 68 }, "68%")).toBe(false);
    expect(statedIn({ text: "1969", kind: "date", value: 1969 }, "in 1968")).toBe(false);
    expect(statedIn({ text: "Tim Berners-Lee", kind: "name" }, "berners-lee and tim")).toBe(true);
  });

  it("gives each fact its status and the research's sources", () => {
    const checked = checkFacts(extractFacts("In 1969 ARPANET went live; Berners-Lee at CERN; 5.4 billion users; 68% of students; 1960; 1983; 1975 Vint Cerf"), evidence);
    const by = Object.fromEntries(checked.map((f) => [f.text, [f.status, f.sources]]));
    expect(by["1969"]).toEqual(["sourced", [1]]);
    expect(by["ARPANET"]).toEqual(["sourced", [1]]);
    expect(by["CERN"]).toEqual(["sourced", [1]]);
    expect(by["5.4 billion"]).toEqual(["sourced", [2, 3]]);
    expect(by["68%"]).toEqual(["sourced", [4]]);
    expect(by["1960"]).toEqual(["given", []]);
    expect(by["1983"]).toEqual(["outline", []]);
    expect(by["1975"]).toEqual(["new", []]);
    expect(by["Vint Cerf"]).toEqual(["new", []]);
  });

  it("flags outline-only facts only in a researched deck", () => {
    const checked = checkFacts(extractFacts("1983 and 1975"), evidence);
    expect(texts(unverifiedFacts(checked, true))).toEqual(["1983", "1975"]);
    expect(texts(unverifiedFacts(checked, false))).toEqual(["1975"]);
  });

  it("knows when the slide no longer says a fact", () => {
    expect(stillSays("About 1,000 users", "1000")).toBe(true);
    expect(stillSays("About 2,000 users", "1000")).toBe(false);
  });
});

import { buildSlide, layouts, type LayoutId } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { trackFacts } from "@/lib/ai/orchestrator";
import { checkDeck } from "@/features/quality/health-check";
import { getTheme } from "@/slide-engine/themes";
import { sourceLineBox, sourceLineText } from "@/slide-engine/source-line";
import { planSlide } from "@/features/export/pptx";
import type { Outline } from "@/features/generation/schemas";
import type { PresentationDocument, Slide } from "@/slide-engine/schema";

const outline = (researched: boolean): Outline => ({
  title: "History of the Internet",
  slides: [
    { title: "History of the Internet", purpose: "Cover", keyPoints: [] },
    { title: "ARPANET", purpose: "Origins", keyPoints: ["The first message was sent in 1969", "TCP/IP adopted in 1983"] },
    { title: "Today", purpose: "Now", keyPoints: ["Billions online"] }
  ],
  ...(researched
    ? {
        sources: [
          { n: 1, kind: "web" as const, title: "History of ARPANET", url: "https://www.britannica.com/arpanet", publisher: "britannica.com" },
          { n: 2, kind: "web" as const, title: "ITU facts", url: "https://www.itu.int/facts" }
        ],
        research: { brief: "ARPANET sent its first message in 1969 [1]\nAbout 5.4 billion people were online in 2023 [2]", queries: [] }
      }
    : {})
} as Outline);

function deckSlides(): Slide[] {
  const ids = sequentialIds("t");
  return [
    buildSlide("title", { title: "History of the Internet", subtitle: "From 1969 to today" }, ids),
    buildSlide("bullets", { title: "ARPANET", bullets: ["ARPANET sent its first message in 1969 between two universities.", "TCP/IP became the standard in 1983, and Vint Cerf led the design."] }, ids),
    buildSlide("bullets", { title: "Today", bullets: ["About 5.4 billion people were online in 2023.", "Mobile data grew 40% in 2021."] }, ids)
  ];
}
const doc = (slides: Slide[]): PresentationDocument => ({ schemaVersion: 1, id: "d", title: "T", aspectRatio: "16:9", themeId: "minimal", locale: "en", slides, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() });

describe("claim tracking in generation (trackFacts)", () => {
  it("adds the research's sources, shows the source line and lists facts it couldn't find", () => {
    const slides = deckSlides();
    const totals = trackFacts(slides, outline(true), "History of the internet", new Date(0).toISOString());
    expect(slides[0].unverified).toBeUndefined(); // the cover is not checked
    expect(slides[1].sources.map((s) => s.title)).toEqual(["History of ARPANET"]);
    expect(slides[1].showSources).toBe(true);
    expect(slides[1].unverified?.map((f) => f.text)).toEqual(["1983", "Vint Cerf"]); // 1983 is only in the outline
    expect(slides[2].sources.map((s) => s.title)).toEqual(["ITU facts"]);
    expect(slides[2].unverified).toEqual([{ text: "40%", against: "research" }, { text: "2021", against: "research" }]);
    expect(totals.unverified).toBe(4);
    // Text is never changed.
    expect(slides[2].elements.some((e) => e.type === "text" && e.content.includes("40%"))).toBe(true);
  });

  it("without research, only facts missing from the outline and prompt are listed", () => {
    const slides = deckSlides();
    trackFacts(slides, outline(false), "History of the internet", new Date(0).toISOString());
    expect(slides[1].unverified?.map((f) => f.text)).toEqual(["Vint Cerf"]);
    expect(slides[1].showSources).toBeUndefined();
    expect(slides[2].unverified?.every((f) => f.against === "outline")).toBe(true);
  });

  it("the Check tab flags them while the slide still says them", () => {
    const slides = deckSlides();
    trackFacts(slides, outline(true), "History of the internet", new Date(0).toISOString());
    const issues = checkDeck(doc(slides), getTheme("minimal")).filter((i) => i.kind === "unverified_fact");
    expect(issues.map((i) => [i.slideIndex, i.severity])).toEqual([[1, "warning"], [2, "warning"]]);
    expect(issues[1].message).toContain('"40%", "2021" weren\'t found in the research');
    // Edited away: no warning.
    const edited = slides.map((s, i) => (i === 2 ? { ...s, elements: s.elements.map((e) => (e.type === "text" && e.role === "body" ? { ...e, content: "About 5.4 billion people were online in 2023." } : e)) } : s));
    expect(checkDeck(doc(edited), getTheme("minimal")).filter((i) => i.kind === "unverified_fact").map((i) => i.slideIndex)).toEqual([1]);
  });
});

describe("source line on the slide", () => {
  const slide = (over: Partial<Slide>): Slide => ({ ...buildSlide("bullets", { title: "T", bullets: ["a point"] }, sequentialIds("s")), ...over });
  const src = (title: string, url?: string, publisher?: string) => ({ id: `src_${title.replace(/\W/g, "")}`, title, ...(url ? { url } : {}), ...(publisher ? { publisher } : {}) });

  it("names the sites, only when asked, never on covers and closings", () => {
    const sources = [src("A", "https://www.britannica.com/x"), src("B", "https://nasa.gov/y", "NASA"), src("report.pdf")];
    expect(sourceLineText(slide({ sources, showSources: true }))).toBe("Sources: britannica.com, NASA, report.pdf");
    expect(sourceLineText(slide({ sources: sources.slice(0, 1), showSources: true }))).toBe("Source: britannica.com");
    expect(sourceLineText(slide({ sources: [...sources, src("C", "https://a.org"), src("D", "https://b.org")], showSources: true }))).toBe("Sources: britannica.com, NASA, report.pdf +2");
    expect(sourceLineText(slide({ sources }))).toBeNull();
    expect(sourceLineText(slide({ sources, showSources: true, layoutId: "closing" }))).toBeNull();
  });

  it("is exported to PowerPoint at the same place", () => {
    const planned = planSlide(slide({ sources: [src("A", "https://www.britannica.com/x")], showSources: true }), getTheme("minimal"));
    expect(planned.sourceLine?.text).toBe("Source: britannica.com");
    expect(planned.sourceLine!.x + planned.sourceLine!.w).toBeCloseTo(13.333 * 0.97, 1);
    expect(planSlide(slide({}), getTheme("minimal")).sourceLine).toBeUndefined();
  });

  it("doesn't cover any layout's text", () => {
    const box = sourceLineBox(false);
    const top = 100 - box.bottom - box.height;
    const left = 100 - box.right - box.width;
    const content = { title: "A title", subtitle: "A subtitle line", bullets: ["One point here", "Two", "Three", "Four"], leftHeading: "L", leftBullets: ["a", "b"], rightHeading: "R", rightBullets: ["c", "d"],
      items: [{ label: "A", text: "one" }, { label: "B", text: "two" }, { label: "C", text: "three" }], stat: "42%", attribution: "Someone" };
    const hits: string[] = [];
    let tested = 0;
    for (const id of Object.keys(layouts) as LayoutId[]) {
      if (["title", "cover-photo", "photo-background", "section", "closing", "sources"].includes(id)) continue;
      let built: Slide;
      try { built = buildSlide(id, content, sequentialIds("x")); } catch { continue; }
      tested++;
      for (const e of built.elements) if (e.type === "text" && e.content.trim() && e.y + e.height > top + 0.2 && e.x + e.width > left) hits.push(`${id}:${e.role}`);
    }
    expect(hits).toEqual([]);
    expect(tested).toBeGreaterThan(12);
  });
});

describe("headings are not names (real-deck check)", () => {
  it("skips a point's label and a diagram step's name, keeps their dates", async () => {
    const { slideFacts } = await import("@/features/research/facts");
    const slide = {
      elements: [
        { type: "text", role: "body", content: "Mosaic Browser (1993): Mosaic popularized inline images.\nMarket Competition: Netscape Navigator dominated before Microsoft Internet Explorer." },
        { type: "diagram", nodes: [{ label: "Data Breakdown", detail: "1969 · Packets travel on their own." }, { label: "Official Adoption 1983" }] }
      ]
    };
    const facts = slideFacts(slide).map((f) => f.text);
    expect(facts).toEqual(expect.arrayContaining(["1993", "1969", "1983", "Netscape Navigator", "Microsoft Internet Explorer"]));
    expect(facts).not.toContain("Mosaic Browser");
    expect(facts).not.toContain("Market Competition");
    expect(facts).not.toContain("Data Breakdown");
  });
});
