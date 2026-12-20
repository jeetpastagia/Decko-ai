/**
 * Browser-side: turn a picked/dropped/pasted file into an Attachment.
 * Photos are shrunk (max 1600 px, JPEG) so several fit in one request; Word and
 * PowerPoint files become plain text (their XML is read with JSZip).
 */
import { MAX_ATTACHMENT_CHARS, MAX_TEXT_CHARS, type Attachment } from "./schema";

export class AttachmentError extends Error {}

/** What the file picker offers. */
export const ACCEPT = ".pdf,.docx,.pptx,.txt,.md,.csv,image/png,image/jpeg,image/webp,image/heic";

const MAX_PDF_BYTES = 2_500_000; // base64 grows by a third → ~3.3 MB
const MAX_SOURCE_BYTES = 25_000_000; // refuse anything absurd before reading it
const PHOTO_EDGE = 1600;

const ext = (name: string) => name.toLowerCase().split(".").pop() ?? "";

export function fileKind(file: File): "pdf" | "image" | "docx" | "pptx" | "text" | null {
  const e = ext(file.name);
  if (file.type === "application/pdf" || e === "pdf") return "pdf";
  if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "heic"].includes(e)) return "image";
  if (e === "docx") return "docx";
  if (e === "pptx") return "pptx";
  if (file.type.startsWith("text/") || ["txt", "md", "csv"].includes(e)) return "text";
  return null;
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Shrink a photo to at most 1600 px on its long edge and re-encode as JPEG (drops EXIF/location data too). */
async function shrinkPhoto(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AttachmentError(`"${file.name}" couldn't be opened as a photo. Try a JPG or PNG.`);
  }
  const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new AttachmentError("Your browser couldn't prepare this photo.");
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

/** Paragraph text from Office XML: one line per <w:p>/<a:p>, joining its text runs. */
export function officeXmlText(xml: string, ns: "w" | "a"): string {
  const paragraphs = xml.split(new RegExp(`</${ns}:p>`));
  const runs = new RegExp(`<${ns}:t(?:\\s[^>]*)?>([^<]*)</${ns}:t>`, "g");
  return paragraphs
    .map((p) => Array.from(p.matchAll(runs), (m) => decodeXml(m[1])).join(""))
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

async function officeText(file: File, kind: "docx" | "pptx"): Promise<string> {
  const { default: JSZip } = await import("jszip");
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new AttachmentError(`"${file.name}" couldn't be read. Is it a real ${kind === "docx" ? "Word" : "PowerPoint"} file?`);
  }
  if (kind === "docx") {
    const xml = await zip.file("word/document.xml")?.async("string");
    if (!xml) throw new AttachmentError(`"${file.name}" has no readable text.`);
    return officeXmlText(xml, "w");
  }
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/\d+/g)!.pop()) - Number(b.match(/\d+/g)!.pop()));
  const parts: string[] = [];
  for (const [i, name] of slides.entries()) parts.push(`Slide ${i + 1}:\n${officeXmlText(await zip.file(name)!.async("string"), "a")}`);
  return parts.join("\n\n");
}

function asText(name: string, text: string): Attachment {
  const clean = text.replace(/\u0000/g, "").trim();
  if (!clean) throw new AttachmentError(`"${name}" has no readable text.`);
  return { kind: "text", name, mediaType: "text/plain", data: clean.slice(0, MAX_TEXT_CHARS) };
}

export async function prepareAttachment(file: File): Promise<Attachment> {
  const name = (file.name || "pasted-image.png").slice(0, 200);
  const kind = fileKind(file);
  if (!kind) throw new AttachmentError(`"${name}" isn't supported. Attach PDF, Word, PowerPoint, text files or photos.`);
  if (file.size > MAX_SOURCE_BYTES) throw new AttachmentError(`"${name}" is too large.`);
  switch (kind) {
    case "pdf": {
      if (file.size > MAX_PDF_BYTES) throw new AttachmentError(`"${name}" is larger than 2.5 MB. Try a shorter PDF, or copy the important part into a text file.`);
      return { kind: "binary", name, mediaType: "application/pdf", data: toBase64(await file.arrayBuffer()) };
    }
    case "image":
      return { kind: "binary", name, mediaType: "image/jpeg", data: await shrinkPhoto(file) };
    case "docx":
    case "pptx":
      return asText(name, await officeText(file, kind));
    case "text":
      return asText(name, await file.text());
  }
}

/** Adds files to a list, respecting count and total-size limits. Returns the new list and any problems. */
export async function addFiles(current: Attachment[], files: File[], max: number): Promise<{ list: Attachment[]; errors: string[] }> {
  const list = [...current];
  const errors: string[] = [];
  for (const file of files) {
    if (list.length >= max) {
      errors.push(`You can attach up to ${max} files.`);
      break;
    }
    try {
      const a = await prepareAttachment(file);
      const total = list.reduce((n, x) => n + x.data.length, 0) + a.data.length;
      if (total > MAX_ATTACHMENT_CHARS) errors.push(`"${a.name}" would make the attachments too large together (about 3 MB at most).`);
      else list.push(a);
    } catch (e) {
      errors.push(e instanceof AttachmentError ? e.message : `"${file.name}" couldn't be attached.`);
    }
  }
  return { list, errors };
}

/** Rough size for the chip label. */
export function attachmentSize(a: Attachment): string {
  const bytes = a.kind === "binary" ? Math.round((a.data.length * 3) / 4) : a.data.length;
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}
