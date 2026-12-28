import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SuggestInput } from "@/components/create-flow/SuggestInput";

function Field({ start = "English" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return <SuggestInput className="" label="Language" value={value} maxLength={40} options={["English", "Hindi", "Gujarati", "Spanish"]} onChange={setValue} />;
}

describe("audience and language dropdowns", () => {
  afterEach(cleanup);
  it("shows every option when opened, even with a value filled in (the old datalist showed none)", () => {
    render(<Field />);
    fireEvent.focus(screen.getByRole("combobox", { name: "Language" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["English", "Hindi", "Gujarati", "Spanish"]);
    expect(screen.getByRole("option", { name: "English" }).getAttribute("aria-selected")).toBe("true");
  });

  it("filters while typing, picks with a click, and allows any other value", () => {
    render(<Field />);
    const box = screen.getByRole("combobox", { name: "Language" }) as HTMLInputElement;
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "gu" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Gujarati"]);
    fireEvent.mouseDown(screen.getByRole("option", { name: "Gujarati" }));
    expect(box.value).toBe("Gujarati");
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(box, { target: { value: "Swahili" } });
    expect(box.value).toBe("Swahili");
  });

  it("works with the keyboard and the arrow button", () => {
    render(<Field />);
    const box = screen.getByRole("combobox", { name: "Language" }) as HTMLInputElement;
    fireEvent.mouseDown(screen.getByRole("button", { name: "Show language options" }));
    expect(screen.getAllByRole("option")).toHaveLength(4);
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(box.value).toBe("Hindi");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
