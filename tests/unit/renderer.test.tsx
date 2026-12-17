import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { getTheme } from "@/slide-engine/themes";
import { buildSlide } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";

describe("SlideRenderer", () => {
  it("renders every element of a slide with an accessible label", () => {
    const slide = createDemoDeck().slides[0];
    render(<SlideRenderer slide={slide} theme={getTheme("paper-light")} label="Slide 1 of 7" />);
    expect(screen.getByRole("group", { name: "Slide 1 of 7" })).toBeInTheDocument();
    expect(screen.getByText("The Future of Better Ideas")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-element-id]").length).toBe(slide.elements.length);
  });

  it("renders bullets as list items", () => {
    const slide = buildSlide("bullets", { title: "T", bullets: ["First", "Second"] }, sequentialIds());
    render(<SlideRenderer slide={slide} theme={getTheme("ocean")} />);
    expect(screen.getAllByRole("listitem").map((li) => li.lastElementChild?.textContent)).toEqual(["First", "Second"]);
  });

  it("renders text as text, never as HTML", () => {
    const slide = buildSlide("title", { title: "<img src=x onerror=alert(1)>" }, sequentialIds());
    render(<SlideRenderer slide={slide} theme={getTheme("neon")} />);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  });
});
