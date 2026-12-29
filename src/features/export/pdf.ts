/**
 * Direct PDF download (v4 Sprint 21 part 2, D10). Each slide is drawn as a JPEG with the
 * same renderer as PNG/JPG export (images.tsx), then the pictures become the pages of one
 * PDF written here: one page per slide, 16:9 at 960 × 540 pt (13.33 × 7.5 in, PowerPoint's
 * widescreen size). No library: a PDF of JPEG pages only needs an image object and a
 * one-line drawing per page. The print view stays for a PDF with selectable text.
 */

export type PdfPage = { jpeg: Uint8Array; width: number; height: number };

const PAGE_W = 960;
const PAGE_H = 540;

/** PDF text string: ASCII only, with ( ) \ escaped; other characters become "?" (title metadata only). */
function pdfString(text: string): string {
  return `(${text.replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, (c) => `\\${c}`).slice(0, 200)})`;
}

/** Builds a PDF file from JPEG pages (in order). */
export function buildPdf(pages: PdfPage[], title = "Presentation"): Uint8Array {
  if (!pages.length) throw new Error("A PDF needs at least one page.");
  if (pages.some((p) => p.jpeg[0] !== 0xff || p.jpeg[1] !== 0xd8)) throw new Error("PDF pages must be JPEG pictures.");
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  // Object numbers: 1 catalog, 2 pages, 3 info, then per page: page, image, content.
  const pageObj = (i: number) => 4 + i * 3;
  const object = (n: number, body: () => void) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () => push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(" ")}] >>`));
  object(3, () => push(`<< /Title ${pdfString(title)} /Producer (Decko AI) >>`));
  pages.forEach((page, i) => {
    const p = pageObj(i);
    object(p, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /S${i} ${p + 1} 0 R >> >> /Contents ${p + 2} 0 R >>`));
    object(p + 1, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`);
      push(page.jpeg);
      push("\nendstream");
    });
    const draw = `q ${PAGE_W} 0 0 ${PAGE_H} 0 0 cm /S${i} Do Q`;
    object(p + 2, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });

  const count = 3 + pages.length * 3 + 1; // objects 0..last
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/**
 * Slide numbers typed as "1-3, 5, 8–10" → 0-based indexes in deck order, each once.
 * Null when the text has nothing valid or names a slide that doesn't exist.
 */
export function parseSlideRange(text: string, total: number): number[] | null {
  const picked = new Set<number>();
  const parts = text.replace(/\s*[-–]\s*/g, "-").split(/[,;\s]+/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  for (const part of parts) {
    const m = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    if (lo < 1 || hi > total) return null;
    for (let n = lo; n <= hi; n++) picked.add(n - 1);
  }
  return [...picked].sort((x, y) => x - y);
}
