import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";

// --- A fake Supabase client: signed-in user + the migration 0002 functions -----
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { code: string; message: string } | null }>;
const server = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>("@/lib/supabase/server");
  return { ...actual, getServerSupabase: async () => server.client };
});
const authState = vi.hoisted(() => ({ value: { status: "disabled" } as { status: string; email?: string; userId?: string } }));
vi.mock("@/features/auth/useAuth", () => ({ useAuth: () => authState.value, signOut: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

import * as outlineRoute from "@/app/api/generations/outline/route";
import * as slidesRoute from "@/app/api/generations/slides/route";
import * as usageRoute from "@/app/api/usage/route";
import * as accountRoute from "@/app/api/account/route";
import { quotaMessage, untilReset } from "@/features/usage/quota";
import { GenerationClientError, requestOutline } from "@/features/generation/client";
import { CreateFlow } from "@/components/create-flow/CreateFlow";

const USER = "11111111-1111-4111-8111-111111111111";
const EMAIL = "person@example.com";
const RESETS = "2026-12-19T00:00:00+00:00";
const limits: Record<string, number> = { outline: 25, deck: 3, slide: 60 };

/** Mirrors consume_ai_quota() in supabase/migrations/0002 (per-user + site cap). */
function makeClient(opts: { userId?: string | null; siteDecks?: number; rpcError?: string; models?: string[]; removeFails?: boolean } = {}) {
  const used: Record<string, number> = {};
  const calls: string[] = [];
  const rpc: Rpc = async (fn, args) => {
    calls.push(fn);
    if (opts.rpcError) return { data: null, error: { code: opts.rpcError, message: "x" } };
    if (fn === "consume_ai_quota") {
      const kind = String(args?.p_kind);
      const lim = limits[kind];
      if (kind === "deck" && (opts.siteDecks ?? 0) >= 500) return { data: { allowed: false, reason: "site", used: used[kind] ?? 0, limit: lim, resets_at: RESETS }, error: null };
      if ((used[kind] ?? 0) >= lim) return { data: { allowed: false, reason: "user", used: lim, limit: lim, resets_at: RESETS }, error: null };
      used[kind] = (used[kind] ?? 0) + 1;
      return { data: { allowed: true, used: used[kind], limit: lim, resets_at: RESETS }, error: null };
    }
    if (fn === "my_ai_usage") {
      const e = (k: string) => ({ used: used[k] ?? 0, limit: limits[k] });
      return { data: { outline: e("outline"), deck: e("deck"), slide: e("slide"), resets_at: RESETS }, error: null };
    }
    if (fn === "delete_my_account") return { data: null, error: null };
    return { data: null, error: { code: "PGRST202", message: "not found" } };
  };
  const signOut = vi.fn(async () => ({ error: null }));
  const userId = opts.userId === undefined ? USER : opts.userId;
  // Storage: the user's uploaded 3D models (Sprint 10).
  let files = [...(opts.models ?? [])];
  const storage = {
    from: () => ({
      list: async () => ({ data: files.map((name) => ({ name })), error: null }),
      remove: async (paths: string[]) => {
        calls.push(`remove:${paths.join(",")}`);
        if (opts.removeFails) return { data: null, error: { message: "boom" } };
        files = files.filter((f) => !paths.includes(`${userId}/${f}`));
        return { data: [], error: null };
      }
    })
  };
  const client = {
    rpc,
    storage,
    auth: {
      getClaims: async () => ({ data: userId ? { claims: { sub: userId } } : null, error: null }),
      getUser: async () => ({ data: { user: userId ? { id: userId, email: EMAIL } : null }, error: null }),
      signOut
    }
  } as unknown as SupabaseClient;
  return { client, used, calls, signOut };
}

let ip = 0;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/generations/outline", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${++ip}`, ...headers } });

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  server.client = null;
  authState.value = { status: "disabled" };
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("AI usage limits (ADR-008)", () => {
  it("requires sign-in when accounts are on, and never touches the allowance", async () => {
    const fake = makeClient({ userId: null });
    server.client = fake.client;
    const res = await outlineRoute.POST(post({ topic: "Water cycle" }));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("UNAUTHENTICATED");
    expect(fake.calls).toEqual([]);
  });

  it("an invalid request doesn't use allowance", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const res = await outlineRoute.POST(post({ topic: "x" }));
    expect(res.status).toBe(400);
    expect(fake.calls).toEqual([]);
  });

  it("blocks requests from other websites", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const res = await outlineRoute.POST(post({ topic: "Water cycle" }, { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(fake.calls).toEqual([]);
  });

  it("counts each success and reports remaining allowance", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const res = await outlineRoute.POST(post({ topic: "Water cycle" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.outline).toBeTruthy();
    expect(json.usage).toEqual({ used: 1, limit: 25, resetsAt: RESETS });
  });

  it("stops at the daily limit with a clear, non-retryable message", async () => {
    const fake = makeClient();
    server.client = fake.client;
    fake.used.deck = 3;
    const outline = { title: "Water", slides: [{ title: "A", points: ["x"] }, { title: "B", points: ["y"] }, { title: "C", points: ["z"] }] };
    const res = await slidesRoute.POST(post({ request: { topic: "Water cycle", slideCount: 3 }, outline }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    const { error } = await res.json();
    expect(error.code).toBe("QUOTA_EXCEEDED");
    expect(error.message).toMatch(/all 3 new decks for today/);
  });

  it("stops when the whole-site cap is reached", async () => {
    server.client = makeClient({ siteDecks: 500 }).client;
    const outline = { title: "Water", slides: [{ title: "A", points: ["x"] }, { title: "B", points: ["y"] }, { title: "C", points: ["z"] }] };
    const res = await slidesRoute.POST(post({ request: { topic: "Water cycle", slideCount: 3 }, outline }));
    expect(res.status).toBe(429);
    expect((await res.json()).error.code).toBe("SITE_QUOTA_EXCEEDED");
  });

  it("fails closed (503) when the usage check is missing — e.g. migration 0002 not run", async () => {
    server.client = makeClient({ rpcError: "PGRST202" }).client;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await outlineRoute.POST(post({ topic: "Water cycle" }));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("USAGE_UNAVAILABLE");
  });

  it("still works without accounts (local browser-only mode)", async () => {
    const res = await outlineRoute.POST(post({ topic: "Water cycle" }));
    expect(res.status).toBe(200);
    expect((await res.json()).usage).toBeNull();
  });

  it("/api/usage returns today's numbers", async () => {
    const fake = makeClient();
    server.client = fake.client;
    fake.used.slide = 4;
    const res = await usageRoute.GET(new Request("http://localhost:3000/api/usage"));
    expect(res.status).toBe(200);
    const { usage } = await res.json();
    expect(usage.slide).toEqual({ used: 4, limit: 60 });
    expect(usage.deck).toEqual({ used: 0, limit: 3 });
  });

  it("formats the reset time and message", () => {
    const now = Date.parse("2026-12-18T19:00:00Z");
    expect(untilReset(RESETS, now).text).toBe("in about 5 h");
    expect(untilReset(RESETS, Date.parse("2026-12-18T23:40:00Z")).text).toBe("in 20 min");
    expect(quotaMessage("slide", { allowed: false, reason: "user", used: 60, limit: 60, resetsAt: RESETS }, now))
      .toBe("You've used all 60 slide rewrites for today. Your allowance resets in about 5 h.");
  });

  it("the browser client marks limit errors as not retryable", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "QUOTA_EXCEEDED", message: "used up" } }), { status: 429 }));
    const err = await requestOutline({ topic: "Water", audience: "a", tone: "t", language: "English", lengthMode: "auto", slideCount: 5, durationMinutes: 10, thankYouSlide: true, detail: "detailed" }).catch((e) => e);
    expect(err).toBeInstanceOf(GenerationClientError);
    expect(err.retryable).toBe(false);
  });
});

describe("DELETE /api/account", () => {
  const del = (body: unknown) => new Request("http://localhost:3000/api/account", { method: "DELETE", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://localhost:3000" } });

  it("requires the exact email to confirm", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const res = await accountRoute.DELETE(del({ confirmEmail: "someone@else.com" }));
    expect(res.status).toBe(400);
    expect(fake.calls).not.toContain("delete_my_account");
  });

  it("deletes the signed-in user and signs out", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const res = await accountRoute.DELETE(del({ confirmEmail: " Person@Example.com " }));
    expect(res.status).toBe(200);
    expect(fake.calls).toContain("delete_my_account");
    expect(fake.signOut).toHaveBeenCalled();
  });

  it("removes the user's uploaded 3D models first, and stops if that fails", async () => {
    const fake = makeClient({ models: ["a__x.glb", "b__y.glb"] });
    server.client = fake.client;
    expect((await accountRoute.DELETE(del({ confirmEmail: EMAIL }))).status).toBe(200);
    expect(fake.calls.indexOf(`remove:${USER}/a__x.glb,${USER}/b__y.glb`)).toBeGreaterThan(-1);
    expect(fake.calls.indexOf(`remove:${USER}/a__x.glb,${USER}/b__y.glb`)).toBeLessThan(fake.calls.indexOf("delete_my_account"));

    const failing = makeClient({ models: ["a__x.glb"], removeFails: true });
    server.client = failing.client;
    expect((await accountRoute.DELETE(del({ confirmEmail: EMAIL }))).status).toBe(503);
    expect(failing.calls).not.toContain("delete_my_account");
  });

  it("requires sign-in and is blocked from other websites", async () => {
    server.client = makeClient({ userId: null }).client;
    expect((await accountRoute.DELETE(del({ confirmEmail: EMAIL }))).status).toBe(401);
    server.client = makeClient().client;
    const cross = new Request("http://localhost:3000/api/account", { method: "DELETE", body: "{}", headers: { origin: "https://evil.example" } });
    expect((await accountRoute.DELETE(cross)).status).toBe(403);
  });
});

describe("Create page", () => {
  it("asks signed-out visitors to sign in, keeping their topic", () => {
    authState.value = { status: "signed-out" };
    render(<CreateFlow initialTopic="Solar energy" />);
    expect(screen.getByRole("heading", { name: "Sign in to create with AI" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Sign in or create an account/ });
    const next = new URL(link.getAttribute("href")!, "http://x").searchParams.get("next")!;
    expect(new URL(next, "http://x").searchParams.get("topic")).toBe("Solar energy");
    expect(screen.queryByRole("button", { name: /Generate outline/ })).toBeNull();
  });

  it("shows the form when accounts are off", () => {
    render(<CreateFlow initialTopic="Solar energy" />);
    expect(screen.getByRole("button", { name: /Generate outline/ })).toBeInTheDocument();
  });
});
