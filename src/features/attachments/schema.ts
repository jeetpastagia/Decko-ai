/**
 * Files attached in the prompt box (ADR-023). Shared by the browser (which
 * prepares them) and the outline API (which checks them again).
 *
 * - PDFs and photos are sent to Gemini as-is (base64): it reads PDFs, including
 *   their images and tables, and "sees" photos (whiteboards, charts, notes).
 * - Word, PowerPoint and text files are turned into plain text in the browser.
 *
 * Everything travels in one request, so the total stays under Vercel's 4.5 MB
 * body limit.
 */
import { z } from "zod";

export const MAX_ATTACHMENTS = 5;
/** Total characters of all attachment data (base64 or text) in one request. */
export const MAX_ATTACHMENT_CHARS = 3_400_000;
/** Text pulled out of one Word / PowerPoint / text file. */
export const MAX_TEXT_CHARS = 100_000;

export const binaryTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

const base64 = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/, "Attachment data is not base64");

export const Attachment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("binary"), name: z.string().trim().min(1).max(200), mediaType: z.enum(binaryTypes), data: base64 }),
  z.object({ kind: z.literal("text"), name: z.string().trim().min(1).max(200), mediaType: z.literal("text/plain"), data: z.string().max(MAX_TEXT_CHARS) })
]);
export type Attachment = z.infer<typeof Attachment>;

/** First bytes of each binary type, so a renamed file can't pretend to be a PDF or photo. */
function looksLike(mediaType: (typeof binaryTypes)[number], data: string): boolean {
  let head: string;
  try {
    head = atob(data.slice(0, 24));
  } catch {
    return false;
  }
  const bytes = Array.from(head, (c) => c.charCodeAt(0));
  switch (mediaType) {
    case "application/pdf": return head.startsWith("%PDF-");
    case "image/jpeg": return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/png": return bytes[0] === 0x89 && head.slice(1, 4) === "PNG";
    case "image/webp": return head.startsWith("RIFF") && head.slice(8, 12) === "WEBP";
  }
}

export const Attachments = z
  .array(Attachment)
  .max(MAX_ATTACHMENTS, `Attach at most ${MAX_ATTACHMENTS} files.`)
  .refine((list) => list.reduce((n, a) => n + a.data.length, 0) <= MAX_ATTACHMENT_CHARS, "Attached files are too large together (about 3 MB at most).")
  .refine((list) => list.every((a) => a.kind === "text" || looksLike(a.mediaType, a.data)), "An attached file isn't a valid PDF or image.");

/** Short, safe description of the attachments for the model (no contents). */
export const describeAttachments = (list: Attachment[]) =>
  list.map((a) => ({ name: a.name, type: a.kind === "text" ? "document text" : a.mediaType === "application/pdf" ? "PDF" : "photo" }));
