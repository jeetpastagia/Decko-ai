import { describe, expect, it } from "vitest";
import { buildPdf, parseSlideRange } from "@/features/export/pdf";

const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, n, n, 0xff, 0xd9]);
const text = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

describe("direct PDF (Sprint 21 part 2, D10)", () => {
  it("writes one 16:9 page per picture with a correct cross-reference table", () => {
    const pdf = buildPdf([{ jpeg: jpeg(1), width: 1920, height: 1080 }, { jpeg: jpeg(2), width: 1920, height: 1080 }], "Bees (and honey)");
    const s = text(pdf);
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("/Count 2");
    expect(s.match(/\/Type \/Page /g)).toHaveLength(2);
    expect(s.match(/\/MediaBox \[0 0 960 540\]/g)).toHaveLength(2);
    expect(s).toContain("/Title (Bees \\(and honey\\))");
    // startxref points at "xref", and every listed offset points at its "n 0 obj".
    const startxref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(startxref, startxref + 4)).toBe("xref");
    const rows = s.slice(startxref).split("\n").slice(3, 3 + 9);
    rows.forEach((row, i) => {
      const at = Number(row.slice(0, 10));
      expect(s.slice(at, at + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
    expect(s).toContain("/Size 10");
  });

  it("refuses an empty PDF, and pages that aren't JPEG (a PNG would draw nothing)", () => {
    expect(() => buildPdf([])).toThrow();
    expect(() => buildPdf([{ jpeg: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), width: 1, height: 1 }])).toThrow(/JPEG/);
  });

  it("reads slide ranges like 1-3, 5", () => {
    expect(parseSlideRange("1-3, 5", 8)).toEqual([0, 1, 2, 4]);
    expect(parseSlideRange("8–6 2", 8)).toEqual([1, 5, 6, 7]);
    expect(parseSlideRange("3 - 4, 3", 8)).toEqual([2, 3]);
    expect(parseSlideRange("", 8)).toBeNull();
    expect(parseSlideRange("0", 8)).toBeNull();
    expect(parseSlideRange("9", 8)).toBeNull();
    expect(parseSlideRange("two", 8)).toBeNull();
  });
});
