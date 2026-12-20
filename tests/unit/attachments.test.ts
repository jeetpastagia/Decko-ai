import { afterEach, describe, expect, it, vi } from "vitest";
import { Attachments, MAX_ATTACHMENT_CHARS, describeAttachments, type Attachment } from "@/features/attachments/schema";
import { officeXmlText, fileKind, attachmentSize } from "@/features/attachments/prepare";
import { OutlineRequest, GenerationRequest, type Outline } from "@/features/generation/schemas";
import { generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { createGeminiProvider } from "@/lib/ai/providers/gemini";
import type { StructuredRequest } from "@/lib/ai/types";

const b64 = (s: string) => btoa(s);
const pdf: Attachment = { kind: "binary", name: "report.pdf", mediaType: "application/pdf", data: b64("%PDF-1.7 fake body") };
const jpeg: Attachment = { kind: "binary", name: "board.jpg", mediaType: "image/jpeg", data: b64("\xff\xd8\xff\xe0 jpeg") };
const notes: Attachment = { kind: "text", name: "notes.docx", mediaType: "text/plain", data: "Revenue grew 42% in Pune." };

afterEach(() => vi.unstubAllGlobals());

describe("attachment rules", () => {
  it("accepts real PDFs, photos and text", () => {
    expect(Attachments.safeParse([pdf, jpeg, notes]).success).toBe(true);
    expect(Attachments.safeParse([{ ...jpeg, mediaType: "image/png", data: b64("\x89PNG\r\n\x1a\n") }]).success).toBe(true);
    expect(Attachments.safeParse([{ ...jpeg, mediaType: "image/webp", data: b64("RIFF\0\0\0\0WEBPVP8 ") }]).success).toBe(true);
  });

  it("rejects a file pretending to be a PDF or photo", () => {
    expect(Attachments.safeParse([{ ...pdf, data: b64("<script>alert(1)</script>") }]).success).toBe(false);
    expect(Attachments.safeParse([{ ...jpeg, data: b64("%PDF-1.7") }]).success).toBe(false);
    expect(Attachments.safeParse([{ ...pdf, data: "not base64!!" }]).success).toBe(false);
    expect(Attachments.safeParse([{ ...pdf, mediaType: "application/zip" }]).success).toBe(false);
  });

  it("limits the number and total size of files", () => {
    expect(Attachments.safeParse(Array(6).fill(notes)).success).toBe(false);
    const big = { ...pdf, data: b64("%PDF-") + "A".repeat(MAX_ATTACHMENT_CHARS) };
    expect(Attachments.safeParse([big]).success).toBe(false);
  });

  it("outline requests work with and without files", () => {
    expect(OutlineRequest.safeParse({ topic: "Water" }).success).toBe(true);
    expect(OutlineRequest.parse({ topic: "Water", attachments: [notes] }).attachments).toHaveLength(1);
  });

  it("describes files to the model without their contents", () => {
    expect(describeAttachments([pdf, jpeg, notes])).toEqual([
      { name: "report.pdf", type: "PDF" }, { name: "board.jpg", type: "photo" }, { name: "notes.docx", type: "document text" }
    ]);
  });
});

describe("reading files in the browser", () => {
  it("pulls paragraph text out of Word and PowerPoint XML", () => {
    const docx = '<w:body><w:p><w:r><w:t>Hello </w:t></w:r><w:r><w:t xml:space="preserve">world &amp; more</w:t></w:r></w:p><w:p><w:r><w:t>Line 2</w:t></w:r></w:p><w:p></w:p></w:body>';
    expect(officeXmlText(docx, "w")).toBe("Hello world & more\nLine 2");
    const pptx = "<p:sp><a:p><a:r><a:t>Title</a:t></a:r></a:p><a:p><a:r><a:t>3 &lt; 4</a:t></a:r></a:p></p:sp>";
    expect(officeXmlText(pptx, "a")).toBe("Title\n3 < 4");
  });

  it("recognises supported file types", () => {
    const f = (name: string, type = "") => new File(["x"], name, { type });
    expect(fileKind(f("a.pdf"))).toBe("pdf");
    expect(fileKind(f("a.JPG"))).toBe("image");
    expect(fileKind(f("clip.png", "image/png"))).toBe("image");
    expect(fileKind(f("a.docx"))).toBe("docx");
    expect(fileKind(f("a.pptx"))).toBe("pptx");
    expect(fileKind(f("a.md"))).toBe("text");
    expect(fileKind(f("a.exe"))).toBeNull();
    expect(attachmentSize(notes)).toBe("1 KB");
  });
});

describe("AI with attached files", () => {
  const request = GenerationRequest.parse({ topic: "Summarise for my team", slideCount: 3, thankYouSlide: false });

  it("sends the files with the outline request and keeps the facts brief", async () => {
    const seen: StructuredRequest[] = [];
    const provider = createMockProvider((input) => {
      seen.push(input);
      return { title: "Pune growth", brief: "Revenue grew 42% in Pune.", slides: [{ title: "A" }, { title: "B" }, { title: "C" }] };
    });
    const outline = await generateOutline(provider, request, 1000, [pdf, notes]);
    expect(seen[0].attachments).toHaveLength(2);
    expect(seen[0].user).toMatchObject({ attachedFiles: [{ name: "report.pdf", type: "PDF" }, { name: "notes.docx", type: "document text" }] });
    expect(JSON.stringify(seen[0].user)).not.toContain("42%");
    expect(outline.brief).toBe("Revenue grew 42% in Pune.");
  });

  it("drops the brief when nothing was attached", async () => {
    const provider = createMockProvider(() => ({ title: "x", brief: "should not stay", slides: [{ title: "A" }, { title: "B" }, { title: "C" }] }));
    const outline = await generateOutline(provider, request, 1000);
    expect(outline.brief).toBeUndefined();
  });

  it("gives the brief to the slide writer and lets its numbers be used on stat slides", async () => {
    const seen: StructuredRequest[] = [];
    const provider = createMockProvider((input) => {
      seen.push(input);
      const u = input.user as { writeSlides: { slideNumber: number }[] };
      return { slides: u.writeSlides.map((w) => (w.slideNumber === 2 ? { layoutId: "stat", content: { title: "Growth", stat: "42%", subtitle: "Pune" } } : { layoutId: "bullets", content: { title: `S${w.slideNumber}`, bullets: ["a"] } })) };
    });
    const outline: Outline = { title: "T", brief: "Revenue grew 42% in Pune.", slides: [{ title: "A", purpose: "", keyPoints: [] }, { title: "B", purpose: "", keyPoints: [] }, { title: "C", purpose: "", keyPoints: [] }] };
    const deck = await generateDeck(provider, request, outline, 1000);
    expect(seen[0].user).toMatchObject({ sourceBrief: "Revenue grew 42% in Pune." });
    expect(seen[0].attachments).toBeUndefined();
    expect(deck.slides[1].layoutId).toBe("stat");
  });

  it("Gemini receives PDFs and photos inline and document text as labelled text", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const gemini = createGeminiProvider({ apiKey: "k", model: "m" });
    await gemini.generateStructured({ task: "outline", system: "s", user: { topic: "t" }, schema: {}, timeoutMs: 5000, attachments: [pdf, notes] });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    const parts = body.contents[0].parts;
    expect(parts[0].text).toBe('{"topic":"t"}');
    expect(parts).toContainEqual({ inlineData: { mimeType: "application/pdf", data: pdf.data } });
    expect(parts.some((p: { text?: string }) => p.text?.includes("notes.docx") && p.text.includes("Revenue grew 42%"))).toBe(true);
  });
});
