import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";

const server = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>("@/lib/supabase/server");
  return { ...actual, getServerSupabase: async () => server.client };
});
vi.mock("@/lib/supabase/browser", () => ({ getBrowserSupabase: () => ({ auth: {} }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import * as confirmRoute from "@/app/auth/confirm/route";
import * as callbackRoute from "@/app/auth/callback/route";
import LoginPage from "@/app/login/page";

const verifyOtp = vi.fn();
const exchangeCodeForSession = vi.fn();
const get = (route: { GET: (r: Request) => Promise<Response> }, path: string) => route.GET(new Request(`https://decko.test${path}`));
const location = (res: Response) => res.headers.get("location");

beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
  exchangeCodeForSession.mockReset().mockResolvedValue({ error: { message: "code verifier missing" } });
  server.client = { auth: { verifyOtp, exchangeCodeForSession } } as unknown as SupabaseClient;
});
afterEach(cleanup);

describe("/auth/confirm (email links that work in any browser)", () => {
  it("a password reset link signs in and opens 'Choose a new password'", async () => {
    const res = await get(confirmRoute, "/auth/confirm?token_hash=abc&type=recovery");
    expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(location(res)).toBe("https://decko.test/account/password");
  });

  it("a sign-up confirmation goes home, or to a safe 'next' page", async () => {
    expect(location(await get(confirmRoute, "/auth/confirm?token_hash=abc&type=email"))).toBe("https://decko.test/");
    expect(location(await get(confirmRoute, "/auth/confirm?token_hash=abc&type=email&next=/editor"))).toBe("https://decko.test/editor");
    expect(location(await get(confirmRoute, "/auth/confirm?token_hash=abc&type=email&next=//evil.com"))).toBe("https://decko.test/");
  });

  it("an expired reset link sends you to 'forgot password' with a clear message", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Email link is invalid or has expired" } });
    expect(location(await get(confirmRoute, "/auth/confirm?token_hash=old&type=recovery"))).toBe("https://decko.test/login?error=reset");
  });

  it("refuses missing tokens and unknown link types without calling Supabase", async () => {
    expect(location(await get(confirmRoute, "/auth/confirm?type=recovery"))).toBe("https://decko.test/login?error=reset");
    expect(location(await get(confirmRoute, "/auth/confirm?token_hash=abc&type=magiclink"))).toBe("https://decko.test/login?error=link");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("still accepts Supabase's default one-time code links", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    expect(location(await get(confirmRoute, "/auth/confirm?next=%2Faccount%2Fpassword&code=c1"))).toBe("https://decko.test/account/password");
    exchangeCodeForSession.mockResolvedValue({ error: { message: "code verifier missing" } });
    expect(location(await get(confirmRoute, "/auth/confirm?next=%2Faccount%2Fpassword&code=c1"))).toBe("https://decko.test/login?error=reset");
  });

  it("old-style reset links that fail also show the reset message", async () => {
    expect(location(await get(callbackRoute, "/auth/callback?code=x&next=%2Faccount%2Fpassword"))).toBe("https://decko.test/login?error=reset");
    expect(location(await get(callbackRoute, "/auth/callback?code=x&next=%2F"))).toBe("https://decko.test/login?error=link");
  });
});

describe("login page after a failed link", () => {
  it("opens 'forgot password' with the reset message", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ error: "reset" }) }));
    expect(screen.getByRole("alert").textContent).toMatch(/reset link has expired or was already used/);
    expect(screen.queryByLabelText(/password/i)).toBeNull();
  });
});
