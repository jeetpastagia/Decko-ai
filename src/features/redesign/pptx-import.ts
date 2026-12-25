/**
 * AI Redesign (v3 Sprint 16 part 1, ADR-036): reads a PowerPoint file in the browser
 * into plain slide content — titles, text boxes (in reading order, with bullet
 * levels), speaker notes, tables, chart data and pictures. Nothing is uploaded
 * here; the AI later gets only the text, and pictures go to the user's own photos.
 * The XML is parsed with DOMParser (prefixed tag names, e.g. "a:t").
 */
import type { ChartType } from "./schema";

export class PptxImportError extends Error {}

export const MAX_PPTX_BYTES = 60 * 1048576;

export type ImportedPicture = { name: string; mediaType: string; blob: Blob; /** % of the slide's area it covers. */ share: number };
export type ImportedChart = { type: ChartType; title: string; categories: string[]; series: { label: string; values: number[] }[] };
export type ImportedSlide = {
  title: string;
  /** Text boxes other than the title, top-to-bottom; each line is a paragraph ("list" = bulleted). */
  blocks: { text: string; list: boolean }[];
  notes: string;
  table?: string[][];
  chart?: ImportedChart;
  pictures: ImportedPicture[];
};
export type ImportedDeck = { title: string; slides: ImportedSlide[]; hiddenSkipped: number };

type El = Element;
const kids = (el: El | Document, tag: string): El[] => Array.from(el.getElementsByTagName(tag));
const first = (el: El | Document, tag: string): El | undefined => el.getElementsByTagName(tag)[0];
const attr = (el: El | undefined, name: string) => el?.getAttribute(name) ?? undefined;

function parseXml(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new PptxImportError("This PowerPoint file is damaged and couldn't be read.");
  return doc;
}

/** "ppt/slides/slide1.xml" + "../media/image1.png" → "ppt/media/image1.png". */
export function resolvePath(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const p of target.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  return parts.join("/");
}

function relsPath(path: string) {
  const i = path.lastIndexOf("/");
  return `${path.slice(0, i)}/_rels/${path.slice(i + 1)}.rels`;
}

/** Paragraph lines of a text body. Sub-levels are marked with "– "; empty paragraphs are dropped. */
export function paragraphs(body: El): { lines: string[]; bulleted: boolean } {
  let bulleted = false;
  const lines: string[] = [];
  for (const p of kids(body, "a:p")) {
    const text = kids(p, "a:t").map((t) => t.textContent ?? "").join("").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const pPr = first(p, "a:pPr");
    const level = Number(attr(pPr, "lvl") ?? 0);
    if (pPr && (first(pPr, "a:buChar") || first(pPr, "a:buAutoNum"))) bulleted = true;
    lines.push(level > 0 ? `– ${text}` : text);
  }
  return { lines, bulleted };
}

function offset(el: El): { x: number; y: number; cx: number; cy: number } | null {
  const xfrm = first(el, "a:xfrm") ?? first(el, "p:xfrm");
  const off = xfrm && first(xfrm, "a:off");
  const ext = xfrm && first(xfrm, "a:ext");
  if (!off || !ext) return null;
  return { x: Number(attr(off, "x") ?? 0), y: Number(attr(off, "y") ?? 0), cx: Number(attr(ext, "cx") ?? 0), cy: Number(attr(ext, "cy") ?? 0) };
}

const SKIP_PLACEHOLDERS = new Set(["sldNum", "dt", "ftr", "hdr"]);

/** One chart part (ppt/charts/chartN.xml) → categories and series. Unknown chart kinds return null. */
export function parseChart(xml: string): ImportedChart | null {
  const doc = parseXml(xml);
  const plot = first(doc, "c:plotArea");
  if (!plot) return null;
  const kinds: [string, (n: El) => ChartType][] = [
    ["c:barChart", (n) => (attr(first(n, "c:barDir"), "val") === "bar" ? "bar" : "column")],
    ["c:bar3DChart", (n) => (attr(first(n, "c:barDir"), "val") === "bar" ? "bar" : "column")],
    ["c:lineChart", () => "line"], ["c:line3DChart", () => "line"],
    ["c:areaChart", () => "area"], ["c:area3DChart", () => "area"],
    ["c:pieChart", () => "pie"], ["c:pie3DChart", () => "pie"], ["c:doughnutChart", () => "donut"]
  ];
  let node: El | undefined;
  let type: ChartType = "column";
  for (const [tag, kind] of kinds) {
    node = first(plot, tag);
    if (node) { type = kind(node); break; }
  }
  if (!node) return null;
  const points = (cache: El | undefined) => {
    const out: string[] = [];
    if (!cache) return out;
    for (const pt of kids(cache, "c:pt")) out[Number(attr(pt, "idx") ?? out.length)] = first(pt, "c:v")?.textContent ?? "";
    return Array.from(out, (v) => v ?? "");
  };
  let categories: string[] = [];
  const series: ImportedChart["series"] = [];
  for (const ser of kids(node, "c:ser")) {
    const label = first(first(ser, "c:tx") ?? ser, "c:v")?.textContent?.trim() || `Series ${series.length + 1}`;
    const cat = first(ser, "c:cat");
    if (!categories.length && cat) categories = points(first(cat, "c:strCache") ?? first(cat, "c:numCache") ?? first(cat, "c:multiLvlStrCache"));
    const val = first(ser, "c:val");
    const values = points(val && first(val, "c:numCache")).map((v) => Number(v));
    if (values.length) series.push({ label, values: values.map((v) => (Number.isFinite(v) ? v : 0)) });
  }
  if (!series.length) return null;
  const n = Math.max(...series.map((s) => s.values.length));
  if (categories.length < n) categories = Array.from({ length: n }, (_, i) => categories[i] || `${i + 1}`);
  const title = kids(first(doc, "c:title") ?? doc.createElement("x"), "a:t").map((t) => t.textContent ?? "").join("").trim();
  return { type, title, categories: categories.slice(0, n).map((c) => c.trim().slice(0, 64)), series };
}

/** Reads a .pptx file. Pictures keep their bytes (for uploading as your own photos). */
export async function importPptx(file: Blob & { name?: string }): Promise<ImportedDeck> {
  if (file.size > MAX_PPTX_BYTES) throw new PptxImportError(`This file is ${(file.size / 1048576).toFixed(0)} MB. PowerPoint files can be up to ${MAX_PPTX_BYTES / 1048576} MB.`);
  const { default: JSZip } = await import("jszip");
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new PptxImportError("This isn't a PowerPoint (.pptx) file, or it's damaged. Old .ppt files: open them in PowerPoint and save as .pptx first.");
  }
  const read = async (path: string) => zip.file(path)?.async("string");
  const rels = async (path: string): Promise<Map<string, { target: string; type: string }>> => {
    const xml = await read(relsPath(path));
    const out = new Map<string, { target: string; type: string }>();
    if (!xml) return out;
    for (const r of kids(parseXml(xml), "Relationship")) {
      if (attr(r, "TargetMode") === "External") continue;
      out.set(attr(r, "Id") ?? "", { target: resolvePath(path, attr(r, "Target") ?? ""), type: attr(r, "Type") ?? "" });
    }
    return out;
  };

  const presPath = "ppt/presentation.xml";
  const presXml = await read(presPath);
  if (!presXml) throw new PptxImportError("This isn't a PowerPoint (.pptx) file, or it's damaged.");
  const pres = parseXml(presXml);
  const presRels = await rels(presPath);
  const size = first(pres, "p:sldSz");
  const slideW = Number(attr(size, "cx") ?? 12192000);
  const slideH = Number(attr(size, "cy") ?? 6858000);
  // Slide order comes from the presentation, not the file names.
  let order = kids(pres, "p:sldId").map((s) => presRels.get(attr(s, "r:id") ?? "")?.target).filter((t): t is string => Boolean(t && zip.file(t)));
  if (!order.length) {
    order = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/g)!.pop()) - Number(b.match(/\d+/g)!.pop()));
  }

  const slides: ImportedSlide[] = [];
  let hiddenSkipped = 0;
  for (const path of order) {
    const doc = parseXml((await read(path))!);
    if (attr(doc.documentElement, "show") === "0") { hiddenSkipped++; continue; }
    const r = await rels(path);
    const slide: ImportedSlide = { title: "", blocks: [], notes: "", pictures: [] };
    const placed: { y: number; x: number; text: string; list: boolean }[] = [];

    for (const sp of kids(doc, "p:sp")) {
      const ph = first(sp, "p:ph");
      const phType = attr(ph, "type");
      if (phType && SKIP_PLACEHOLDERS.has(phType)) continue;
      const body = first(sp, "p:txBody");
      if (!body) continue;
      const { lines, bulleted } = paragraphs(body);
      if (!lines.length) continue;
      if ((phType === "title" || phType === "ctrTitle") && !slide.title) { slide.title = lines.join(" "); continue; }
      const pos = offset(sp);
      // A body placeholder is a bulleted list unless it's a subtitle.
      const list = bulleted || (Boolean(ph) && phType !== "subTitle" && phType !== "ctrTitle" && lines.length > 1);
      placed.push({ y: pos?.y ?? Number.MAX_SAFE_INTEGER, x: pos?.x ?? 0, text: lines.join("\n"), list });
    }
    placed.sort((a, b) => a.y - b.y || a.x - b.x);
    slide.blocks = placed.map(({ text, list }) => ({ text, list }));
    // No title placeholder: the first short line on top stands in for it.
    if (!slide.title && slide.blocks.length) {
      const top = slide.blocks[0];
      const line = top.text.split("\n")[0];
      if (line.length <= 120) {
        slide.title = line;
        const rest = top.text.split("\n").slice(1).join("\n");
        if (rest) slide.blocks[0] = { ...top, text: rest }; else slide.blocks.shift();
      }
    }

    for (const frame of kids(doc, "p:graphicFrame")) {
      const tbl = first(frame, "a:tbl");
      if (tbl && !slide.table) {
        const rows = kids(tbl, "a:tr").map((tr) => kids(tr, "a:tc").map((tc) => paragraphs(tc).lines.join(" ").replace(/^– /, "")));
        if (rows.length && rows.some((row) => row.some(Boolean))) slide.table = rows;
        continue;
      }
      const chartRef = first(frame, "c:chart");
      const target = chartRef && r.get(attr(chartRef, "r:id") ?? "")?.target;
      if (target && !slide.chart) {
        const xml = await read(target);
        const chart = xml ? parseChart(xml) : null;
        if (chart) slide.chart = chart;
      }
    }

    for (const pic of kids(doc, "p:pic")) {
      const blip = first(pic, "a:blip");
      const target = r.get(attr(blip, "r:embed") ?? "")?.target;
      const entry = target ? zip.file(target) : null;
      if (!target || !entry) continue;
      const ext = target.split(".").pop()?.toLowerCase() ?? "";
      const mediaType = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" }[ext];
      if (!mediaType) continue; // EMF/WMF/SVG drawings can't become photos
      const pos = offset(pic);
      const share = pos ? Math.round(((pos.cx * pos.cy) / (slideW * slideH)) * 1000) / 10 : 0;
      const bytes = await entry.async("uint8array");
      slide.pictures.push({ name: target.split("/").pop() ?? "picture", mediaType, blob: new Blob([bytes as BlobPart], { type: mediaType }), share });
    }
    slide.pictures.sort((a, b) => b.share - a.share);

    const notesTarget = [...r.values()].find((x) => x.type.endsWith("/notesSlide"))?.target;
    const notesXml = notesTarget ? await read(notesTarget) : undefined;
    if (notesXml) {
      const notes = parseXml(notesXml);
      slide.notes = kids(notes, "p:sp")
        .filter((sp) => attr(first(sp, "p:ph"), "type") === "body")
        .map((sp) => paragraphs(first(sp, "p:txBody") ?? sp).lines.join("\n"))
        .join("\n")
        .trim();
    }
    slides.push(slide);
  }
  if (!slides.length) throw new PptxImportError("This PowerPoint has no slides to redesign.");

  const core = await read("docProps/core.xml");
  const coreTitle = core ? (first(parseXml(core), "dc:title")?.textContent ?? "").trim() : "";
  const fileTitle = (file.name ?? "").replace(/\.pptx$/i, "").replace(/[_-]+/g, " ").trim();
  return { title: (coreTitle || slides.find((s) => s.title)?.title || fileTitle || "Imported presentation").slice(0, 200), slides, hiddenSkipped };
}
