import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { ColorPicker, type ColorValue } from "@/components/ui/ColorPicker";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { getTheme } from "@/slide-engine/themes";
import { buildSlide } from "@/slide-engine/layouts";
import { sequentialIds } from "@/slide-engine/ids";
import { Slide } from "@/slide-engine/schema";
import { applyOperation } from "@/features/editing/operations";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";

afterEach(cleanup);

function SizeHarness({ onChange }: { onChange: (v: number) => void }) {
  const [value, setValue] = useState(64);
  return <NumberField label="SIZE" value={value} min={8} max={200} step={2} stepper onChange={(v) => { setValue(v); onChange(v); }} />;
}

describe("NumberField (font size box)", () => {
  it("lets you clear the box and type a new value without snapping", () => {
    const onChange = vi.fn();
    render(<SizeHarness onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "SIZE" });
    fireEvent.change(input, { target: { value: "" } });
    expect(input).toHaveValue(""); // old bug: jumped to 8
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "4" } }); // below min: shown, not applied
    expect(input).toHaveValue("4");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "48" } });
    expect(onChange).toHaveBeenLastCalledWith(48);
    fireEvent.blur(input);
    expect(input).toHaveValue("48");
  });

  it("ignores letters and clamps out-of-range values on blur", () => {
    const onChange = vi.fn();
    render(<SizeHarness onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "SIZE" });
    fireEvent.change(input, { target: { value: "4a" } });
    expect(input).toHaveValue("64");
    fireEvent.change(input, { target: { value: "999" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(200);
    expect(input).toHaveValue("200");
  });

  it("reverts an empty box on blur and steps with buttons and arrow keys", () => {
    const onChange = vi.fn();
    render(<SizeHarness onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "SIZE" });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(input).toHaveValue("64");
    fireEvent.click(screen.getByRole("button", { name: "Increase SIZE" }));
    expect(onChange).toHaveBeenLastCalledWith(66);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith(64);
  });
});

describe("ColorPicker", () => {
  function Harness({ onChange }: { onChange: (v: ColorValue) => void }) {
    const [value, setValue] = useState<ColorValue>({ token: "text" });
    return <ColorPicker label="COLOUR" theme={getTheme("midnight-violet")} value={value} onChange={(v) => { setValue(v); onChange(v); }} />;
  }

  it("selects theme colours and accepts a custom hex code", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Accent theme colour" }));
    expect(onChange).toHaveBeenLastCalledWith({ token: "accent" });
    fireEvent.change(screen.getByRole("textbox", { name: "COLOUR hex code" }), { target: { value: "ff8800" } });
    expect(onChange).toHaveBeenLastCalledWith({ token: "accent", custom: "#ff8800" });
    fireEvent.change(screen.getByRole("textbox", { name: "COLOUR hex code" }), { target: { value: "#zz" } });
    expect(onChange).toHaveBeenCalledTimes(2); // invalid hex ignored
  });

  it("hides theme colours that duplicate another token", () => {
    render(<Harness onChange={() => {}} />);
    // midnight-violet uses the same hex for background and onAccent
    expect(screen.queryByRole("button", { name: "On accent theme colour" })).toBeNull();
    expect(screen.getByRole("button", { name: "Background theme colour" })).toBeInTheDocument();
  });
});

describe("custom colours in the slide format", () => {
  it("validates hex colours and renders them over theme tokens", () => {
    const slide = buildSlide("title", { title: "Hello" }, sequentialIds());
    const title = slide.elements.find((e) => e.type === "text" && e.role === "title")!;
    if (title.type !== "text") throw new Error("expected text");
    title.style.customColor = "#ff8800";
    expect(Slide.safeParse(slide).success).toBe(true);
    render(<SlideRenderer slide={slide} theme={getTheme("ocean")} />);
    expect(screen.getByText("Hello")).toHaveStyle({ color: "#ff8800" });

    title.style.customColor = "red";
    expect(Slide.safeParse(slide).success).toBe(false);
  });

  it("applies and clears custom shape colours through operations", () => {
    const deck = createDemoDeck();
    const slide = deck.slides[0];
    const shape = slide.elements.find((e) => e.type === "shape")!;
    const withCustom = applyOperation(deck, { type: "update_shape", slideId: slide.id, elementId: shape.id, patch: { customFill: "#123456" } });
    expect(withCustom.slides[0].elements.find((e) => e.id === shape.id)).toMatchObject({ customFill: "#123456" });
    const cleared = applyOperation(withCustom, { type: "update_shape", slideId: slide.id, elementId: shape.id, patch: { fillToken: "accent", customFill: undefined } });
    expect(JSON.parse(JSON.stringify(cleared)).slides[0].elements.find((e: { id: string }) => e.id === shape.id).customFill).toBeUndefined();
  });
});
