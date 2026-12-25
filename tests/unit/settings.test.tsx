import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/settings" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import SettingsPage from "@/app/settings/page";
import { ProfileMenu } from "@/components/shell/ProfileMenu";
import { SETTINGS_BOOT_SCRIPT } from "@/features/settings/boot";

const root = document.documentElement;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  delete root.dataset.edTheme;
  delete root.dataset.uiMotion;
});

describe("Settings page (v3 redesign part 2)", () => {
  it("switches the whole site to dark and back, and remembers it", () => {
    render(<SettingsPage />);
    const group = screen.getByRole("radiogroup", { name: "Appearance" });
    fireEvent.click(within(group).getByRole("radio", { name: /^Dark/ }));
    expect(root.dataset.edTheme).toBe("dark");
    expect(localStorage.getItem("decko:appearance:v1")).toBe("dark");
    expect(within(group).getByRole("radio", { name: /^Dark/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(group).getByRole("radio", { name: /^Light/ }));
    expect(root.dataset.edTheme).toBeUndefined();
  });

  it("turns interface animations down to reduced", () => {
    render(<SettingsPage />);
    const group = screen.getByRole("radiogroup", { name: "Interface animations" });
    fireEvent.click(within(group).getByRole("radio", { name: /^Reduced/ }));
    expect(root.dataset.uiMotion).toBe("reduced");
    expect(localStorage.getItem("decko:ui-motion:v1")).toBe("reduced");
    fireEvent.click(within(group).getByRole("radio", { name: /^Full/ }));
    expect(root.dataset.uiMotion).toBeUndefined();
  });
});

describe("Profile menu in the top bar", () => {
  it("opens with Settings and appearance, closes on Escape", () => {
    render(<ProfileMenu />);
    const trigger = screen.getByRole("button", { name: /Account menu/ });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Account" });
    expect(within(menu).getByRole("menuitem", { name: /Settings/ })).toHaveAttribute("href", "/settings");
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Dark" }));
    expect(root.dataset.edTheme).toBe("dark");
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

describe("boot script", () => {
  it("applies saved dark theme and reduced motion before the page paints", () => {
    localStorage.setItem("decko:appearance:v1", "dark");
    localStorage.setItem("decko:ui-motion:v1", "reduced");
    new Function(SETTINGS_BOOT_SCRIPT)();
    expect(root.dataset.edTheme).toBe("dark");
    expect(root.dataset.uiMotion).toBe("reduced");
  });
});

describe("Site footer", () => {
  it("shows the product links and only the contact details the owner chose", async () => {
    const { SiteFooter } = await import("@/components/shell/SiteFooter");
    render(<SiteFooter />);
    const footer = screen.getByRole("contentinfo", { name: "Site footer" });
    expect(within(footer).getByRole("link", { name: "Templates" })).toHaveAttribute("href", "/templates");
    expect(within(footer).getByRole("link", { name: "jeetpastagia@gmail.com" })).toHaveAttribute("href", "mailto:jeetpastagia@gmail.com");
    expect(within(footer).getByRole("link", { name: "Instagram · @built_by_jeet" })).toHaveAttribute("href", "https://www.instagram.com/built_by_jeet/");
    expect(within(footer).getByRole("link", { name: "Jeet Pastagia" })).toHaveAttribute("target", "_blank");
    for (const a of within(footer).getAllByRole("link")) {
      if (a.getAttribute("target") === "_blank") expect(a).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});
