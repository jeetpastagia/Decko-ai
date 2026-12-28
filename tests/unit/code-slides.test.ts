import { describe, expect, it } from "vitest";
import { codeFontSize, highlight, toLanguage, CODE_COLORS } from "@/slide-engine/code";
import { buildSlide, slideToContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { fitCode, fitContent, fitLayout, isRealCode, pairLabels } from "@/lib/ai/fit-content";
import { notesFromPlan } from "@/lib/ai/orchestrator";
import { planSlide } from "@/features/export/pptx";
import { getTheme } from "@/slide-engine/themes";
import { checkDeck } from "@/features/quality/health-check";
import { inspectFit } from "@/features/quality/inspect";
import { contrastRatio } from "@/slide-engine/validation/contrast";
import type { PresentationDocument, Slide, TextElement } from "@/slide-engine/schema";

const PY = 'def greet(name):\n    # say hello\n    return f"Hello, {name}!" * 2\n\nprint(greet("Ada"))';

describe("syntax highlighting (v4 Sprint 20C)", () => {
  it("colours keywords, strings, comments, numbers and calls", () => {
    const lines = highlight(PY, "python");
    expect(lines).toHaveLength(5);
    expect(lines[0][0]).toEqual({ text: "def", kind: "keyword" });
    expect(lines[1].find((t) => t.kind === "comment")?.text).toBe("# say hello");
    expect(lines[2].find((t) => t.kind === "string")?.text).toBe('"Hello, {name}!"');
    expect(lines[2].find((t) => t.kind === "number")?.text).toBe("2");
    expect(lines[3]).toEqual([]);
    // Nothing is lost: the tokens spell the code exactly.
    expect(lines.map((r) => r.map((t) => t.text).join("")).join("\n")).toBe(PY);
  });

  it("knows C-like block comments, SQL keywords in any case and JSON keys", () => {
    expect(highlight("/* a */ int x = 0x1F;", "c")[0].map((t) => t.kind)).toContain("comment");
    expect(highlight("select name FROM users", "sql")[0].filter((t) => t.kind === "keyword").map((t) => t.text)).toEqual(["select", "FROM"]);
    expect(highlight('{"id": 7}', "json")[0].find((t) => t.text === '"id"')?.kind).toBe("function");
  });

  it("normalises language names", () => {
    expect([toLanguage("JS"), toLanguage("C++"), toLanguage("py"), toLanguage("Shell"), toLanguage("klingon"), toLanguage(undefined)]).toEqual(["javascript", "cpp", "python", "bash", "plain", "plain"]);
  });

  it("every code colour is readable on the panel", () => {
    for (const kind of ["plain", "keyword", "string", "comment", "number", "function", "type"] as const) {
      expect(contrastRatio(CODE_COLORS[kind], CODE_COLORS.background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("sizes code to fit without wrapping, within limits", () => {
    expect(codeFontSize("x = 1", 50, 58)).toBe(22);
    const long = Array.from({ length: 30 }, (_, i) => `line_${i} = compute(value_${i}, factor)`).join("\n");
    expect(codeFontSize(long, 50, 58)).toBe(12);
    const medium = Array.from({ length: 12 }, () => "a".repeat(40)).join("\n");
    expect(codeFontSize(medium, 50, 58)).toBeLessThan(22);
  });
});

describe("code slides", () => {
  it("keeps the model's code as written (fences, tabs, trailing spaces tidied)", () => {
    expect(fitCode({ language: "Python", text: "```python\ndef f():\n\treturn 1   \n```" })).toEqual({ code: { language: "python", text: "def f():\n    return 1" } });
    expect(fitCode({ text: "   " })).toEqual({});
  });

  it("builds a code panel with its explanation, and switches layouts without losing the code", () => {
    const slide = buildSlide("code", { title: "Functions", code: { language: "python", text: PY }, bullets: ["def names a function and its inputs.", "return sends a value back to the caller."] }, sequentialIds("c"));
    const code = slide.elements.find((e): e is TextElement => e.type === "text" && Boolean(e.code))!;
    expect(code.content).toBe(PY);
    expect(code.code).toEqual({ language: "python" });
    expect(code.style.customFont).toBe("jetbrains-mono");
    expect(slide.elements.some((e) => e.type === "shape" && e.customFill === CODE_COLORS.background)).toBe(true);
    const back = slideToContent(slide);
    expect(back.code).toEqual({ language: "python", text: PY });
    expect(back.bullets).toEqual(["def names a function and its inputs.", "return sends a value back to the caller."]);
    // Full width without points.
    const alone = buildSlide("code", { title: "Query", code: { language: "sql", text: "SELECT 1;" } }, sequentialIds("d"));
    expect(alone.elements.find((e) => e.type === "text" && e.code)!.width).toBe(84);
  });

  it("only real code makes a code slide (real-deck check)", () => {
    // A code field on another layout is ignored; the model fills it with junk on non-code slides.
    const content = fitContent({ title: "Loops", bullets: ["for repeats a block."], code: { language: "js", text: "for (let i = 0; i < 3; i++) {}\nconsole.log(i);" } });
    expect(fitLayout("bullets", content, 3).layoutId).toBe("bullets");
    expect(fitLayout("code", fitContent({ title: "No code", bullets: ["a point"] }), 3).layoutId).toBe("bullets");
    expect(fitLayout("code", fitContent({ title: "Ops", bullets: ["a point"], code: { language: "python", text: "# placeholder" } }), 3).layoutId).toBe("bullets");
    expect(fitLayout("code", fitContent({ title: "Ops", items: [{ label: "A", text: "a" }, { label: "B", text: "b" }], code: { language: "python", text: "x = 1\n# TODO: your code here" } }), 3).layoutId).toBe("cards");
    expect(isRealCode({ language: "python", text: "x = 1\nprint(x)" })).toBe(true);
    expect(isRealCode({ language: "python", text: "# a comment\nx = 1" })).toBe(false);
    expect(isRealCode({ language: "python", text: "def f():\n    ...\n" })).toBe(false);
    expect(fitLayout("code", fitContent({ title: "Loops", items: [{ label: "for", text: "repeats" }, { label: "while", text: "until false" }], code: { language: "js", text: "while (x) {\n  x--;\n}" } }), 3)).toMatchObject({ layoutId: "code", content: { bullets: ["for: repeats", "while: until false"] } });
  });

  it("pairs labels written apart from their sentences", () => {
    expect(pairLabels(["Automatic Closure", "Exception Safety", "The file closes itself.", "It works even on errors."])).toEqual(["Automatic Closure: The file closes itself.", "Exception Safety: It works even on errors."]);
    const normal = ["The file closes itself.", "It works even on errors.", "Paths work everywhere.", "Encoding is explicit."];
    expect(pairLabels(normal)).toBe(normal);
  });

  it("a photo slide with 5–6 points uses the banner photo instead of dropping points", () => {
    const bullets = ["One point.", "Two point.", "Three point.", "Four point.", "Five point."];
    const out = fitLayout("photo", fitContent({ title: "Photo", bullets, imageQuery: "a lab" }), 2);
    expect(out.layoutId).toBe("photo-banner");
    expect(out.content.bullets).toEqual(bullets);
  });

  it("exports coloured code runs to PowerPoint, line by line", () => {
    const slide = buildSlide("code", { title: "Functions", code: { language: "python", text: PY }, bullets: ["A point."] }, sequentialIds("p"));
    const planned = planSlide(slide, getTheme("minimal"));
    const item = planned.items.find((i) => i.kind === "text" && i.fontFace === "Consolas");
    expect(item && item.kind === "text").toBe(true);
    if (!item || item.kind !== "text") return;
    expect(item.runs.map((r) => r.text).join("")).toBe(PY.replace(/\n\n/, "\n \n").replace(/\n/g, ""));
    expect(item.runs.filter((r) => r.breakLine).length).toBe(4);
    expect(item.runs.find((r) => r.text === "def")?.color).toBe(CODE_COLORS.keyword.slice(1).toUpperCase());
    expect(item.runs.find((r) => r.text.startsWith("#"))?.italic).toBe(true);
  });

  it("code isn't checked as writing, contrast or overflow", () => {
    const slide: Slide = buildSlide("code", { title: "Loops", code: { language: "python", text: "for i in range(100):\n    print(i, i, 'the the', 'completely')" }, bullets: ["range(100) counts from 0 to 99 in Python loops."] }, sequentialIds("h"));
    const doc: PresentationDocument = { schemaVersion: 1, id: "d", title: "T", aspectRatio: "16:9", themeId: "minimal", locale: "en", slides: [buildSlide("title", { title: "T" }, sequentialIds("t")), slide], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() };
    const kinds = checkDeck(doc, getTheme("minimal")).filter((i) => i.slideIndex === 1).map((i) => i.kind);
    expect(kinds).not.toContain("doubled_word");
    expect(kinds).not.toContain("overclaim");
    expect(kinds).not.toContain("contrast");
    expect(inspectFit(slide).overflow).toEqual([]);
  });

  it("empty or junk notes are rebuilt from the outline", () => {
    expect(notesFromPlan({ purpose: "Show why sleep helps memory", keyPoints: ["Deep sleep moves memories to long-term storage [2]", "REM sleep links new ideas."] }))
      .toBe("Show why sleep helps memory. Deep sleep moves memories to long-term storage. REM sleep links new ideas.");
  });
});
