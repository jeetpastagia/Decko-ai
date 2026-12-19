import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { UserCount } from "@/components/stats/UserCount";

const mockFetch = (status: number, body?: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status })));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("UserCount", () => {
  it("shows the number of people and weekly actives", async () => {
    mockFetch(200, { users: 1234, activeWeek: 87 });
    render(<UserCount />);
    const el = await screen.findByTestId("user-count");
    expect(el.textContent).toContain("1,234 people use Decko");
    expect(el.textContent).toContain("87 active this week");
  });

  it("uses the singular for one person and hides an empty week", async () => {
    mockFetch(200, { users: 1, activeWeek: 0 });
    render(<UserCount />);
    const el = await screen.findByTestId("user-count");
    expect(el.textContent).toContain("1 person uses Decko");
    expect(el.textContent).not.toContain("active this week");
  });

  it("renders nothing when the numbers aren't available", async () => {
    mockFetch(204);
    const { container } = render(<UserCount />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });
});
