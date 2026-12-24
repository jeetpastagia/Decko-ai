import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";

const server = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>("@/lib/supabase/server");
  return { ...actual, getServerSupabase: async () => server.client };
});
const browser = vi.hoisted(() => ({
  resend: vi.fn(), setSession: vi.fn(),
  getSession: vi.fn(async () => ({ data: { session: null } })),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe() {} } } }))
}));
vi.mock("@/lib/supabase/browser", () => ({ getBrowserSupabase: () => ({ auth: browser }) }));
const reset = vi.hoisted(() => ({ sendResetEmail: vi.fn() }));
vi.mock("@/features/auth/recovery", async () => {
  const actual = await vi.importActual<typeof import("@/features/auth/recovery")>("@/features/auth/recovery");
  return { ...actual, sendResetEmail: reset.sendResetEmail };
});
vi.mock("@/lib/supabase/config", () => ({ supabaseConfig: () => ({ url: "https://x.supabase.co", key: "k" }), accountsEnabled: () => true }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import * as confirmRoute from "@/app/auth/confirm/route";
import * as callbackRoute from "@/app/auth/callback/route";
import LoginPage from "@/app/login/page";
import ContinuePage from "@/app/auth/continue/page";
import NewPasswordPage from "@/app/account/password/page";
import { readRecoveryHash, resetRecoveryForTests } from "@/features/auth/recovery";

const verifyOtp = vi.fn();
const exchangeCodeForSession = vi.fn();
const get = (route: { GET: (r: Request) => Promise<Response> }, path: string) => route.GET(new Request(`https://decko.test${path}`));
const post = (body: Record<string, string>, origin = "https://decko.test") =>
  confirmRoute.POST(new Request("https://decko.test/auth/confirm", { method: "POST", headers: { origin }, body: new URLSearchParams(body) }));
const location = (res: Response) => res.headers.get("location");

beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
  exchangeCodeForSession.mockReset().mockResolvedValue({ error: { message: "code verifier missing" } });
  server.client = { auth: { verifyOtp, exchangeCodeForSession } } as unknown as SupabaseClient;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("/auth/confirm (email links that work in any browser)", () => {
  it("opening a token link never uses it up: it shows the Continue page", async () => {
    const res = await get(confirmRoute, "/auth/confirm?token_hash=abc&type=recovery");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(location(res)).toBe("https://decko.test/auth/continue?token_hash=abc&type=recovery&next=%2Faccount%2Fpassword");
  });

  it("pressing Continue on a reset link signs in and opens 'Choose a new password'", async () => {
    const res = await post({ token_hash: "abc", type: "recovery", next: "/account/password" });
    expect(verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(res.status).toBe(303);
    expect(location(res)).toBe("https://decko.test/account/password");
  });

  it("a sign-up confirmation goes home, or to a safe next page", async () => {
    expect(location(await post({ token_hash: "abc", type: "email" }))).toBe("https://decko.test/");
    expect(location(await post({ token_hash: "abc", type: "email", next: "/editor" }))).toBe("https://decko.test/editor");
    expect(location(await post({ token_hash: "abc", type: "email", next: "//evil.com" }))).toBe("https://decko.test/");
  });

  it("an expired reset link sends you to 'forgot password' with a clear message", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Email link is invalid or has expired" } });
    expect(location(await post({ token_hash: "old", type: "recovery" }))).toBe("https://decko.test/login?error=reset");
  });

  it("refuses missing tokens, unknown link types and other websites without calling Supabase", async () => {
    expect(location(await get(confirmRoute, "/auth/confirm?type=recovery"))).toBe("https://decko.test/login?error=reset");
    expect(location(await get(confirmRoute, "/auth/confirm?token_hash=abc&type=magiclink"))).toBe("https://decko.test/login?error=link");
    expect(location(await post({ token_hash: "abc", type: "magiclink" }))).toBe("https://decko.test/login?error=link");
    expect(location(await post({ token_hash: "abc", type: "recovery" }, "https://evil.example"))).toBe("https://decko.test/login?error=link");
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

describe("/auth/continue", () => {
  it("shows one Continue button that posts the link back, with a safe next page", async () => {
    const { container } = render(await ContinuePage({ searchParams: Promise.resolve({ token_hash: "abc", type: "recovery", next: "//evil.com" }) }));
    const form = container.querySelector("form")!;
    expect(form.getAttribute("method")).toBe("post");
    expect(form.getAttribute("action")).toBe("/auth/confirm");
    expect((form.querySelector("[name=next]") as HTMLInputElement).value).toBe("/account/password");
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
  });
});

describe("login page after a failed link", () => {
  it("opens 'forgot password' with the reset message", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ error: "reset" }) }));
    expect(screen.getByRole("alert").textContent).toMatch(/reset link has expired or was already used/);
    expect(screen.queryByLabelText(/password/i)).toBeNull();
  });

  it("the message goes away as soon as you type your email", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ error: "reset" }) }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@b.co" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("after sending, you can send the reset link again once a minute has passed", async () => {
    reset.sendResetEmail.mockReset().mockResolvedValue({ error: null });
    render(await LoginPage({ searchParams: Promise.resolve({ error: "reset" }) }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@b.co" } });
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send reset link" })); });
    expect(screen.getByText("Check your email")).toBeTruthy();
    const again = () => screen.getByRole("button", { name: /send/i }) as HTMLButtonElement;
    expect(again().disabled).toBe(true);
    expect(again().textContent).toMatch(/Send again in 60s/);
    for (let i = 0; i < 60; i++) await act(async () => { vi.advanceTimersByTime(1000); });
    expect(again().disabled).toBe(false);
    await act(async () => { fireEvent.click(again()); });
    expect(reset.sendResetEmail).toHaveBeenCalledTimes(2);
    expect(reset.sendResetEmail.mock.calls[1][0]).toBe("a@b.co");
    expect(screen.getByText(/Sent again\. Use the newest email/)).toBeTruthy();
    expect(again().disabled).toBe(true);
  });
});

describe("reset links from Supabase's default email (any browser)", () => {
  afterEach(() => { window.history.replaceState(null, "", "/"); resetRecoveryForTests(); });

  it("reads the sign-in or the error from the link", () => {
    expect(readRecoveryHash("#access_token=a&refresh_token=r&type=recovery")).toEqual({ kind: "session", accessToken: "a", refreshToken: "r" });
    expect(readRecoveryHash("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid")).toEqual({ kind: "error", code: "otp_expired" });
    expect(readRecoveryHash("")).toEqual({ kind: "none" });
  });

  it("signs in from the link, removes it from the address bar and asks for the new password", async () => {
    browser.setSession.mockReset().mockResolvedValue({ data: { session: { user: { email: "a@b.co" } } }, error: null });
    window.history.replaceState(null, "", "/account/password#access_token=a&refresh_token=r&type=recovery");
    render(<NewPasswordPage />);
    expect(await screen.findByText("Choose a new password")).toBeTruthy();
    expect(browser.setSession).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });
    expect(window.location.hash).toBe("");
    expect(screen.getByText("a@b.co")).toBeTruthy();
  });

  it("an expired link offers a new one", async () => {
    window.history.replaceState(null, "", "/account/password#error=access_denied&error_code=otp_expired");
    render(<NewPasswordPage />);
    const link = await screen.findByRole("link", { name: "Send a new reset link" });
    expect(link.getAttribute("href")).toBe("/login?error=reset");
    expect(window.location.hash).toBe("");
  });
});

describe("password fields", () => {
  it("the eye button shows and hides the password", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({}) }));
    const field = screen.getByLabelText("Password") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "secret-123" } });
    expect(field.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(field.type).toBe("text");
    expect(field.value).toBe("secret-123");
    const hide = screen.getByRole("button", { name: "Hide password" });
    expect(hide.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(hide);
    expect(field.type).toBe("password");
  });

  it("'Choose a new password' has the eye button too", async () => {
    browser.setSession.mockReset().mockResolvedValue({ data: { session: { user: { email: "a@b.co" } } }, error: null });
    window.history.replaceState(null, "", "/account/password#access_token=a&refresh_token=r&type=recovery");
    render(<NewPasswordPage />);
    await screen.findByText("Choose a new password");
    const field = screen.getByLabelText("New password") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(field.type).toBe("text");
    window.history.replaceState(null, "", "/");
    resetRecoveryForTests();
  });
});
