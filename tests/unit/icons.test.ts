import { describe, expect, it } from "vitest";
import { guessIcon, iconNames, iconsFor, iconSvg } from "@/slide-engine/icons";
import { buildSlide, slideToContent } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { fitContent, fitLayout } from "@/lib/ai/fit-content";
import { planSlide } from "@/features/export/pptx";
import { getTheme } from "@/slide-engine/themes";
import { slidesSystemPrompt as slideSystemPrompt } from "@/lib/ai/prompts";

describe("icons on cards (v4 Sprint 20C)", () => {
  it("has a curated set and draws standalone SVG", () => {
    expect(iconNames.length).toBeGreaterThan(100);
    const svg = iconSvg("rocket", "#FFFFFF");
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"[^>]*stroke="#FFFFFF"/);
    expect(svg).toContain("<path d=");
  });

  it("uses the model's icon, guesses the rest, never repeats, and is all or nothing", () => {
    expect(guessIcon("Data privacy rules")).toBe("shield");
    expect(iconsFor([{ label: "Speed", icon: "rocket" }, { label: "Team work" }])).toEqual(["rocket", "users"]);
    expect(iconsFor([{ label: "Speed", icon: "rocket" }, { label: "Launch", icon: "rocket" }])).toBeUndefined();
    expect(iconsFor([{ label: "Speed", icon: "rocket" }, { label: "Qwerty zzz" }])).toBeUndefined();
    expect(iconsFor([{ label: "X", icon: "not-an-icon" }, { label: "Budget" }])).toBeUndefined();
    // No guessing when the model chose fewer than half.
    expect(iconsFor([{ label: "Production of melatonin" }, { label: "Work stress" }, { label: "Bed time", icon: "clock" }])).toBeUndefined();
  });

  it("cards show icon badges instead of numbers, and keep them on a layout switch", () => {
    const content = fitContent({ title: "Why it works", items: [{ label: "Security", text: "Data is encrypted.", icon: "lock" }, { label: "Speed", text: "Pages load fast.", icon: "Rocket" }, { label: "Team", text: "Everyone can edit." }] });
    const fitted = fitLayout("cards", content, 2);
    expect(fitted.content.items?.map((it) => it.icon)).toEqual(["lock", "rocket", "users"]);
    const slide = buildSlide("cards", fitted.content, sequentialIds("i"));
    const icons = slide.elements.filter((e) => e.type === "shape" && e.icon).map((e) => e.type === "shape" && e.icon);
    expect(icons).toEqual(["lock", "rocket", "users"]);
    expect(slide.elements.some((e) => e.type === "text" && /^[123]$/.test(e.content))).toBe(false);
    expect(slideToContent(slide).items?.map((it) => it.icon)).toEqual(["lock", "rocket", "users"]);
    // Without icons for every card: numbers.
    const numbered = buildSlide("cards", { title: "T", items: [{ label: "A", text: "a", icon: "lock" }, { label: "B", text: "b" }] }, sequentialIds("n"));
    expect(numbered.elements.some((e) => e.type === "shape" && e.icon)).toBe(false);
    expect(numbered.elements.filter((e) => e.type === "text" && /^[12]$/.test(e.content))).toHaveLength(2);
  });

  it("exports the icon to PowerPoint as an SVG picture on the badge", () => {
    const slide = buildSlide("cards", { title: "T", items: [{ label: "A", text: "a", icon: "lock" }, { label: "B", text: "b", icon: "globe" }] }, sequentialIds("p"));
    const shapes = planSlide(slide, getTheme("minimal")).items.filter((i) => i.kind === "shape" && i.icon);
    expect(shapes).toHaveLength(2);
    const icon = shapes[0].kind === "shape" ? shapes[0].icon! : undefined;
    expect(icon?.data).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(atob(icon!.data.split(",")[1])).toContain("<svg");
    expect(icon!.w).toBeGreaterThan(0);
  });

  it("the slide prompt lists the icons and the code rule", () => {
    expect(slideSystemPrompt).toContain("graduation-cap");
    expect(slideSystemPrompt).toContain("code layout");
  });
});
