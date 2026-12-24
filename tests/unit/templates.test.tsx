import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getTemplate, templateDeck, templateIds, templates, templateStructure } from "@/features/templates/catalog";
import { readTemplateChoice, saveTemplateChoice } from "@/features/templates/choice";
import { parsePresentation, type ChartElement } from "@/slide-engine/schema";
import { checkDeck } from "@/features/quality/health-check";
import { getTheme } from "@/slide-engine/themes";
import { EXAMPLE_DATA_NOTE } from "@/features/editing/operations";
import { generateDeck, generateOutline } from "@/lib/ai/orchestrator";
import { createMockProvider } from "@/lib/ai/providers/mock";
import { GenerationRequest } from "@/features/generation/schemas";
import type { StructuredRequest } from "@/lib/ai/types";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { TemplatesGallery } from "@/components/templates/TemplatesGallery";

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute("open"); };

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); nav.push.mockClear(); });
afterEach(cleanup);

describe("template catalog", () => {
  it("has the six purpose templates, each a valid deck with its own motion", () => {
    expect(templates.map((t) => t.id)).toEqual([...templateIds]);
    for (const t of templates) {
      const deck = templateDeck(t);
      expect(parsePresentation(deck).success, t.id).toBe(true);
      expect(deck.motion?.style).toBe(t.motion.style);
      expect(Boolean(deck.motion?.world || deck.motion?.ambient), t.id).toBe(true);
      expect(deck.slides[0].layoutId).toBe("title");
      expect(deck.slides.at(-1)!.layoutId).toBe("closing");
      // No hard problems (text that doesn't fit, unreadable colours) in what we ship.
      const errors = checkDeck(deck, getTheme(deck.themeId)).filter((i) => i.severity === "error");
      expect(errors, `${t.id}: ${errors.map((e) => e.message).join("; ")}`).toEqual([]);
    }
  });

  it("marks every chart's numbers as example data", () => {
    for (const t of templates) {
      const charts = templateDeck(t).slides.flatMap((s) => s.elements).filter((e): e is ChartElement => e.type === "chart");
      for (const c of charts) expect(c.dataNote).toBe(EXAMPLE_DATA_NOTE);
    }
  });

  it("gives fresh ids when used, stable ids for previews", () => {
    const t = templates[0];
    expect(templateDeck(t).slides[0].id).toBe(templateDeck(t).slides[0].id);
    const a = templateDeck(t, { fresh: true });
    const b = templateDeck(t, { fresh: true });
    expect(a.id).not.toBe(b.id);
    expect(a.slides[0].id).not.toBe(b.slides[0].id);
  });

  it("describes its structure for the AI and remembers the choice for /create", () => {
    const s = templateStructure(getTemplate("startup-pitch")!);
    expect(s[1]).toEqual({ position: 2, role: "Problem: The problem you solve", layout: "bullets" });
    saveTemplateChoice("lesson");
    expect(readTemplateChoice()).toBe("lesson");
    sessionStorage.setItem("decko:template-choice:v1", "nope");
    expect(readTemplateChoice()).toBeNull();
  });
});

describe("AI with a template", () => {
  const request = GenerationRequest.parse({ topic: "A recycling app", lengthMode: "exact", slideCount: 8, thankYouSlide: false, templateId: "startup-pitch", themeId: "midnight-violet" });

  it("sends the template's structure and suggested layouts, and keeps its motion", async () => {
    const seen: StructuredRequest[] = [];
    const outline = await generateOutline(createMockProvider((input) => { seen.push(input); return { title: "Recycle", slides: Array.from({ length: 8 }, (_, i) => ({ title: `S${i + 1}` })) }; }), request, 1000);
    expect((seen[0].user as { templateStructure: unknown[] }).templateStructure).toHaveLength(8);
    expect(seen[0].system).toContain("templateStructure");

    const calls: StructuredRequest[] = [];
    const deck = await generateDeck(createMockProvider((input) => {
      calls.push(input);
      const write = (input.user as { writeSlides: { title: string }[] }).writeSlides;
      return { slides: write.map((w) => ({ layoutId: "bullets", content: { title: w.title, bullets: ["a", "b"] }, speakerNotes: "" })) };
    }), request, outline, 1000);
    const writes = calls.flatMap((c) => (c.user as { writeSlides: { suggestedLayout?: string }[] }).writeSlides);
    expect(writes[0].suggestedLayout).toBe("title");
    expect(writes[1].suggestedLayout).toBe("bullets");
    expect(writes.at(-1)!.suggestedLayout).toBe("closing");
    expect(deck.motion).toMatchObject({ style: "cinematic", world: "space" });
  });

  it("rejects unknown template ids", () => {
    expect(GenerationRequest.safeParse({ topic: "abc", templateId: "made-up" }).success).toBe(false);
  });
});

describe("Templates gallery", () => {
  it("filters by category and search", () => {
    render(<TemplatesGallery />);
    expect(screen.getAllByRole("button", { name: /^Use .* template$/ })).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(screen.getAllByRole("button", { name: /^Use .* template$/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: "lesson" } });
    expect(screen.getAllByRole("button", { name: /^Use .* template$/ })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Preview Lesson" })).toHaveAttribute("href", "/present?template=lesson");
    fireEvent.change(screen.getByPlaceholderText("Search templates"), { target: { value: "zzz" } });
    expect(screen.getByRole("status")).toHaveTextContent(/No templates match/);
  });

  it("Use template → Create with AI hands the topic and template to /create", () => {
    render(<TemplatesGallery />);
    fireEvent.click(screen.getByRole("button", { name: "Use Sales proposal template" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/What's it about/), { target: { value: "Support desk for a bakery chain" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Create with AI/ }));
    expect(readTemplateChoice()).toBe("sales-proposal");
    expect(nav.push).toHaveBeenCalledWith("/create");
  });

  it("Fill it in myself opens the template in the editor", async () => {
    render(<TemplatesGallery />);
    fireEvent.click(screen.getByRole("button", { name: "Use Lesson template" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Fill it in myself/ }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/editor"));
    const saved = JSON.parse(localStorage.getItem("decko:last-deck:v1")!);
    expect(saved.title).toBe("Lesson");
    expect(saved.motion).toMatchObject({ ambient: "drift" });
  });
});
