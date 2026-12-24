import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";

// v3 Sprint 11 — first impression & trust (owner review 2026-12-24).
const authState = vi.hoisted(() => ({ value: { status: "signed-out" } as Record<string, unknown> }));
vi.mock("@/features/auth/useAuth", () => ({ useAuth: () => authState.value, signOut: vi.fn() }));
const guest = vi.hoisted(() => ({ saveGuestAccount: vi.fn(), startGuest: vi.fn() }));
vi.mock("@/features/auth/guest", () => guest);
vi.mock("@/lib/supabase/browser", () => ({ getBrowserSupabase: () => ({ auth: {} }) }));
const server = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>("@/lib/supabase/server");
  return { ...actual, getServerSupabase: async () => server.client };
});
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { samples } from "@/slide-engine/fixtures/sample-decks";
import { PresentationDocument } from "@/slide-engine/schema";
import { clearTopicDraft, readTopicDraft, saveTopicDraft } from "@/features/generation/topic-draft";
import { LoginForm } from "@/components/auth/LoginForm";
import * as accountRoute from "@/app/api/account/route";

afterEach(() => { cleanup(); vi.restoreAllMocks(); clearTopicDraft(); authState.value = { status: "signed-out" }; });

describe("sample decks (item 03)", () => {
  it("has a demo plus pitch, lesson, sales proposal and report, all valid decks", () => {
    expect(samples.map((s) => s.id)).toEqual(["demo", "pitch", "lesson", "sales", "report"]);
    for (const s of samples) {
      const parsed = PresentationDocument.safeParse(s.deck());
      expect(parsed.success, s.id).toBe(true);
    }
  });

  it("each new sample shows off Decko's motion: a 3D world or a living background", () => {
    for (const s of samples.filter((x) => x.id !== "demo")) {
      const m = s.deck().motion;
      expect(m && ((m.world && m.world !== "off") || (m.ambient && m.ambient !== "none")), s.id).toBeTruthy();
    }
  });

  it("labels every number as an example: samples never state facts", () => {
    for (const s of samples.filter((x) => x.id !== "demo")) {
      for (const slide of s.deck().slides) {
        const text = JSON.stringify(slide);
        if (/\d+%|\d+×|\d{1,3},\d{3}/.test(text.replace(/"id":"[^"]*"/g, ""))) expect(text, `${s.id} ${slide.id}`).toMatch(/example/i);
      }
    }
  });
});

describe("the prompt stays out of the URL (item 09)", () => {
  it("travels in this tab's sessionStorage instead", () => {
    saveTopicDraft("  Solar energy for schools  ");
    expect(readTopicDraft()).toBe("Solar energy for schools");
    saveTopicDraft("");
    expect(readTopicDraft()).toBe("");
  });
});

describe("Save your work (guest → account)", () => {
  it("adds email + password to the guest account instead of making a new one", async () => {
    authState.value = { status: "signed-in", userId: "g1", email: "", guest: true };
    guest.saveGuestAccount.mockResolvedValue({ ok: true, confirm: true });
    render(<LoginForm initialMode="sign-up" />);
    expect(screen.getByRole("heading", { name: "Save your work" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "me@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "long-enough-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(guest.saveGuestAccount).toHaveBeenCalledWith("me@example.com", "long-enough-1"));
    expect(await screen.findByText("Check your email")).toBeTruthy();
  });

  it("warns a guest that signing in to another account leaves guest decks behind", () => {
    authState.value = { status: "signed-in", userId: "g1", email: "", guest: true };
    render(<LoginForm />);
    expect(screen.getByText(/leaves your guest decks behind/)).toBeTruthy();
  });
});

describe("deleting a guest account", () => {
  const del = (confirmEmail: string) => accountRoute.DELETE(new Request("http://localhost/api/account", {
    method: "DELETE", headers: { "content-type": "application/json", origin: "http://localhost" }, body: JSON.stringify({ confirmEmail })
  }));
  const rpc = vi.fn(async () => ({ data: null, error: null }));
  const fake = (user: Record<string, unknown>) => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "g1" } }, error: null }), getUser: async () => ({ data: { user } }), signOut: async () => ({}) },
    storage: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ error: null }) }) },
    rpc
  }) as unknown as SupabaseClient;

  it("a guest confirms with the word 'delete' (they have no email)", async () => {
    server.client = fake({ id: "g1", email: undefined, is_anonymous: true });
    expect((await del("")).status).toBe(400);
    const ok = await del("Delete");
    expect(ok.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("delete_my_account");
  });
});
