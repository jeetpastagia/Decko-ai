import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Blob as NodeBlob } from "node:buffer";
import { importPptx, parseChart, resolvePath, type ImportedDeck } from "@/features/redesign/pptx-import";
import { MAX_REDESIGN_SLIDES, redesignBody, RedesignRequest } from "@/features/redesign/schema";
import { composeNotes, missingLines, MOVED_HEADING } from "@/features/redesign/keep";
import { redesignDeck } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { buildPptx } from "@/features/export/pptx";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import type { ChartElement, ImageElement, TableElement, TextElement } from "@/slide-engine/schema";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { RedesignFlow } from "@/components/redesign/RedesignFlow";

beforeEach(() => { localStorage.clear(); nav.push.mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// A 1×1 red PNG.
const PNG = "image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Q5", "Q6"];

/** A real .pptx made with pptxgenjs: title, long list, notes, a 14-point chart, a 10-row table, a picture, a hidden slide. */
async function samplePptx(): Promise<NodeBlob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = "Ocean Plan 2027";
  const s1 = pptx.addSlide();
  s1.addText("Ocean Plan 2027", { x: 0.5, y: 0.5, w: 12, h: 1, fontSize: 40 });
  s1.addText("Protecting reefs together", { x: 0.5, y: 2, w: 12, h: 1 });
  s1.addNotes("Welcome everyone. Keep this intro short.");

  const s2 = pptx.addSlide();
  s2.addText("Why it matters", { x: 0.5, y: 0.3, w: 12, h: 1, fontSize: 32 });
  s2.addText(Array.from({ length: 9 }, (_, i) => ({ text: `Point ${i + 1}: reefs support ${(i + 1) * 10}% more fish`, options: { bullet: true, breakLine: true } })), { x: 0.5, y: 1.5, w: 12, h: 5 });
  s2.addNotes("Mention the 2024 survey.");

  const s3 = pptx.addSlide();
  s3.addText("Hidden draft", { x: 0.5, y: 0.5, w: 12, h: 1 });
  (s3 as unknown as { hidden: boolean }).hidden = true;

  const s4 = pptx.addSlide();
  s4.addText("Monthly clean-ups", { x: 0.5, y: 0.3, w: 12, h: 1 });
  s4.addChart(pptx.ChartType.bar, [{ name: "Volunteers", labels: months, values: months.map((_, i) => 100 + i * 7) }], { x: 0.5, y: 1.4, w: 12, h: 5, barDir: "col" });

  const s5 = pptx.addSlide();
  s5.addText("Budget by region", { x: 0.5, y: 0.3, w: 12, h: 1 });
  s5.addTable([["Region", "Budget"], ...Array.from({ length: 9 }, (_, i) => [`Region ${i + 1}`, `$${(i + 1) * 1000}`])].map((row) => row.map((text) => ({ text }))), { x: 0.5, y: 1.4, w: 8 });

  const s6 = pptx.addSlide();
  s6.addText("Our divers", { x: 0.5, y: 0.3, w: 6, h: 1 });
  s6.addText([{ text: "Trained locally", options: { bullet: true, breakLine: true } }, { text: "Certified every year", options: { bullet: true } }], { x: 0.5, y: 1.5, w: 6, h: 3 });
  s6.addImage({ data: PNG, x: 7, y: 1, w: 5.5, h: 5.5 });
  s6.addImage({ data: PNG, x: 12.8, y: 7, w: 0.3, h: 0.3 }); // a tiny logo: decoration

  const s7 = pptx.addSlide();
  s7.addText("Thank you", { x: 0.5, y: 2.5, w: 12, h: 1.2, fontSize: 40 });
  const buffer = (await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  return new NodeBlob([buffer]);
}

const asFile = (blob: NodeBlob, name = "ocean.pptx") => Object.assign(blob, { name }) as unknown as Blob & { name: string };

describe("Redesign: reading a PowerPoint", () => {
  it("reads slides in order with titles, bullets, notes, chart data, tables and pictures; skips hidden slides", async () => {
    const deck = await importPptx(asFile(await samplePptx()));
    expect(deck.title).toBe("Ocean Plan 2027");
    expect(deck.hiddenSkipped).toBe(1);
    expect(deck.slides.map((s) => s.title)).toEqual(["Ocean Plan 2027", "Why it matters", "Monthly clean-ups", "Budget by region", "Our divers", "Thank you"]);
    expect(deck.slides[0].blocks[0].text).toBe("Protecting reefs together");
    expect(deck.slides[0].notes).toBe("Welcome everyone. Keep this intro short.");
    expect(deck.slides[1].blocks[0]).toMatchObject({ list: true });
    expect(deck.slides[1].blocks[0].text.split("\n")).toHaveLength(9);
    expect(deck.slides[2].chart).toMatchObject({ type: "column", categories: months, series: [{ label: "Volunteers" }] });
    expect(deck.slides[2].chart!.series[0].values).toEqual(months.map((_, i) => 100 + i * 7));
    expect(deck.slides[3].table).toHaveLength(10);
    expect(deck.slides[3].table![9]).toEqual(["Region 9", "$9000"]);
    expect(deck.slides[4].pictures).toHaveLength(2);
    expect(deck.slides[4].pictures[0].share).toBeGreaterThan(20);
    expect(deck.slides[4].pictures[1].share).toBeLessThan(1);
  });

  it("reads Decko's own PowerPoint export back (round trip)", async () => {
    const demo = createDemoDeck();
    const pptx = await buildPptx(demo);
    const blob = new NodeBlob([(await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer]);
    const back = await importPptx(asFile(blob, "demo.pptx"));
    expect(back.slides).toHaveLength(demo.slides.length);
    const firstTitle = (demo.slides[0].elements.find((e) => e.type === "text" && e.role === "title") as TextElement).content;
    expect(JSON.stringify(back.slides[0])).toContain(firstTitle.split("\n")[0]);
  });

  it("refuses files that aren't PowerPoint", async () => {
    await expect(importPptx(asFile(new NodeBlob(["hello"]), "x.pptx"))).rejects.toThrow(/isn't a PowerPoint/);
  });

  it("resolves relative part paths and reads chart parts", () => {
    expect(resolvePath("ppt/slides/slide1.xml", "../media/image1.png")).toBe("ppt/media/image1.png");
    expect(resolvePath("ppt/presentation.xml", "slides/slide2.xml")).toBe("ppt/slides/slide2.xml");
    const xml = `<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:pieChart><c:ser><c:tx><c:v>Share</c:v></c:tx>
      <c:cat><c:strCache><c:pt idx="0"><c:v>A</c:v></c:pt><c:pt idx="1"><c:v>B</c:v></c:pt></c:strCache></c:cat>
      <c:val><c:numCache><c:pt idx="0"><c:v>60</c:v></c:pt><c:pt idx="1"><c:v>40</c:v></c:pt></c:numCache></c:val></c:ser></c:pieChart></c:plotArea></c:chart></c:chartSpace>`;
    expect(parseChart(xml)).toEqual({ type: "pie", title: "", categories: ["A", "B"], series: [{ label: "Share", values: [60, 40] }] });
  });
});

describe("Redesign: nothing is lost", () => {
  it("finds lines missing from the new slide, including lost numbers", () => {
    const shown = "Reefs support more fish\nWe cut costs";
    expect(missingLines(["Reefs support more fish", "We cut costs by 30%", "Divers are trained locally"], shown, "keep")).toEqual(["We cut costs by 30%", "Divers are trained locally"]);
    expect(missingLines(["Reefs really do support many more fish"], "Reefs support more fish", "tighten")).toEqual([]);
    expect(composeNotes("Original notes.", "Extra detail.", ["Line A"])).toBe(`Original notes.\n\nExtra detail.\n\n${MOVED_HEADING}\n• Line A`);
  });

  async function redesigned(photos = new Map()) {
    const imported = await importPptx(asFile(await samplePptx()));
    const body = RedesignRequest.parse(redesignBody(imported, { themeId: "ocean", motion: "cinematic", world: "orbit", wording: "keep" }, photos));
    return { imported, ...(await redesignDeck(createMockProvider(), body, 1000)) };
  }

  it("keeps every slide, the full chart and table, the notes, and moves overflow into the notes", async () => {
    const { deck, report } = await redesigned();
    expect(deck.slides).toHaveLength(6);
    expect(deck.themeId).toBe("ocean");
    expect(deck.motion).toMatchObject({ style: "cinematic", world: "orbit" });
    const chart = deck.slides[2].elements.find((e): e is ChartElement => e.type === "chart")!;
    expect(chart.data.map((r) => r.label)).toEqual(months); // all 14, not the layout's 12
    expect(chart.dataNote).toBe("From your PowerPoint");
    const table = deck.slides[3].elements.find((e): e is TableElement => e.type === "table")!;
    expect(table.rows).toHaveLength(10);
    expect(deck.slides[0].speakerNotes.startsWith("Welcome everyone. Keep this intro short.")).toBe(true);
    // 9 points, 6 fit on the slide: 3 go to the notes, after the original notes.
    expect(deck.slides[1].speakerNotes).toContain("Mention the 2024 survey.");
    expect(deck.slides[1].speakerNotes).toContain(MOVED_HEADING);
    expect(deck.slides[1].speakerNotes).toContain("Point 9: reefs support 90% more fish");
    expect(report).toMatchObject({ slides: 6, charts: 1, tables: 1, photos: 0 });
    expect(report.movedToNotes).toBeGreaterThanOrEqual(3);
  });

  it("puts your uploaded picture beside the text", async () => {
    const photo = { path: "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000001_800x800.png", width: 800, height: 800 };
    const { deck, report } = await redesigned(new Map([[4, photo]]));
    const slide = deck.slides[4];
    expect(slide.layoutId).toBe("photo");
    expect(slide.elements.find((e): e is ImageElement => e.type === "image")?.upload).toEqual(photo);
    expect(report.photos).toBe(1);
  });

  it("clips the request to the limits", () => {
    const many: ImportedDeck = { title: "Big", hiddenSkipped: 0, slides: Array.from({ length: 50 }, (_, i) => ({ title: `S${i}`, blocks: [{ text: "x".repeat(5000), list: false }], notes: "", pictures: [] })) };
    const body = redesignBody(many, { motion: "smooth", world: "off", wording: "keep" });
    expect(body.slides).toHaveLength(MAX_REDESIGN_SLIDES);
    expect(RedesignRequest.safeParse(body).success).toBe(true);
  });
});

describe("Redesign page", () => {
  it("reads the file, shows what it found, redesigns and opens the editor", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("/api/generations/redesign")) {
        const result = await redesignDeck(createMockProvider(), RedesignRequest.parse(JSON.parse(String(init?.body))), 1000);
        return new Response(JSON.stringify(result), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });
    render(<RedesignFlow />);
    const file = new File([await (await samplePptx()).arrayBuffer()], "ocean.pptx");
    fireEvent.change(screen.getByLabelText("PowerPoint file"), { target: { files: [file] } });
    expect(await screen.findByText("Found in ocean.pptx")).toBeInTheDocument();
    expect(screen.getByText("6 slides")).toBeInTheDocument();
    expect(screen.getByText("1 hidden slide was left out.")).toBeInTheDocument();
    expect(screen.getByLabelText("DECK TITLE")).toHaveValue("Ocean Plan 2027");
    fireEvent.change(screen.getByLabelText("3D WORLD"), { target: { value: "space" } });
    fireEvent.click(screen.getByRole("button", { name: "Redesign my deck" }));

    expect(await screen.findByText("Your deck is redesigned", {}, { timeout: 5000 })).toBeInTheDocument();
    const sent = JSON.parse(String(fetchSpy.mock.calls.find((c) => String(c[0]).includes("redesign"))![1]?.body));
    expect(sent.world).toBe("space");
    expect(sent.slides).toHaveLength(6);
    expect(screen.getByText(/1 chart with your exact numbers/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open in the editor" }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/editor"));
    expect(localStorage.length).toBeGreaterThan(0);
  });

  it("explains old .ppt files", async () => {
    render(<RedesignFlow />);
    fireEvent.change(screen.getByLabelText("PowerPoint file"), { target: { files: [new File(["x"], "old.ppt")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/save it as .pptx/);
  });
});
