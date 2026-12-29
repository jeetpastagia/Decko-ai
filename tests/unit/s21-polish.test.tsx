import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

// v4 Sprint 21 part 2: first-deck metric, private feedback, panel folds and zoom.
const server = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>("@/lib/supabase/server");
  return { ...actual, getServerSupabase: async () => server.client };
});
const authState = vi.hoisted(() => ({ value: { status: "disabled" } as Record<string, unknown> }));
vi.mock("@/features/auth/useAuth", () => ({ useAuth: () => authState.value, signOut: vi.fn() }));
const guest = vi.hoisted(() => ({ startGuest: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/features/auth/guest", () => ({ startGuest: guest.startGuest, saveGuestAccount: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/help" }));

import * as slidesRoute from "@/app/api/generations/slides/route";
import * as feedbackRoute from "@/app/api/feedback/route";
import { guardGeneration } from "@/lib/api/generation-guard";
import { AIError } from "@/lib/ai/types";
import { HelpPage } from "@/components/help/HelpPage";
import { CanvasZoom } from "@/components/editor/CanvasZoom";
import { FIT_ZOOM, rememberSection, rememberZoom, savedZoom, sectionOpen, stepZoom } from "@/components/editor/panel-prefs";
import { FeedbackRequest } from "@/features/feedback/schema";

const USER = "22222222-2222-4222-8222-222222222222";
type Call = { fn: string; args?: Record<string, unknown> };

function makeClient(opts: { userId?: string | null; feedback?: unknown; feedbackError?: string } = {}) {
  const calls: Call[] = [];
  const client = {
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "consume_ai_quota_ticket") return { data: { allowed: true, used: 1, limit: 3, resets_at: "2026-12-30T00:00:00Z", ticket: "33333333-3333-4333-8333-333333333333" }, error: null };
      if (fn === "refund_ai_quota") return { data: true, error: null };
      if (fn === "record_deck_outcome") return { data: null, error: null };
      if (fn === "submit_feedback") return opts.feedbackError ? { data: null, error: { code: opts.feedbackError, message: "x" } } : { data: opts.feedback ?? { ok: true }, error: null };
      return { data: null, error: { code: "PGRST202", message: "not found" } };
    },
    auth: { getClaims: async () => ({ data: opts.userId === null ? null : { claims: { sub: opts.userId ?? USER } }, error: null }) }
  } as unknown as SupabaseClient;
  return { client, calls };
}

let ip = 0;
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": `10.9.0.${++ip}`, ...headers } });

beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", "mock");
  server.client = null;
  authState.value = { status: "disabled" };
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("first-deck metric (counts and error codes only)", () => {
  it("records a made deck with how many slides fell back, and nothing the person wrote", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const outline = { title: "Secret topic", slides: [{ title: "A", points: ["private words"] }, { title: "B", points: ["y"] }, { title: "C", points: ["z"] }] };
    const res = await slidesRoute.POST(post("/api/generations/slides", { request: { topic: "Secret topic", slideCount: 3 }, outline }));
    expect(res.status).toBe(200);
    const rec = fake.calls.filter((c) => c.fn === "record_deck_outcome");
    expect(rec).toHaveLength(1);
    expect(rec[0].args).toEqual({ p_ok: true, p_code: null, p_fallback: 0 });
    expect(JSON.stringify(rec[0].args)).not.toMatch(/Secret|private/);
  });

  it("records a failed deck with its error code, once, alongside the refund", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const res = await guardGeneration(post("/api/generations/slides", { x: 1 }), { kind: "deck", schema: z.object({ x: z.number() }), burst: 10 }, async () => {
      throw new AIError("AI_TIMEOUT", "slow", true);
    });
    expect(res.status).toBeGreaterThanOrEqual(500);
    const rec = fake.calls.filter((c) => c.fn === "record_deck_outcome");
    expect(rec).toEqual([{ fn: "record_deck_outcome", args: { p_ok: false, p_code: "AI_TIMEOUT", p_fallback: null } }]);
    expect(fake.calls.some((c) => c.fn === "refund_ai_quota")).toBe(true);
  });

  it("doesn't record outlines or single-slide edits", async () => {
    const fake = makeClient();
    server.client = fake.client;
    await guardGeneration(post("/api/generations/outline", { x: 1 }), { kind: "outline", schema: z.object({ x: z.number() }), burst: 10 }, async () => { throw new AIError("AI_TIMEOUT", "slow", true); });
    expect(fake.calls.some((c) => c.fn === "record_deck_outcome")).toBe(false);
  });
});

describe("private feedback (D15)", () => {
  it("validates: a kind, 3 to 2000 characters, a plain path", () => {
    expect(FeedbackRequest.safeParse({ kind: "idea", message: "Dark mode charts please" }).success).toBe(true);
    expect(FeedbackRequest.safeParse({ kind: "idea", message: "  a " }).success).toBe(false);
    expect(FeedbackRequest.safeParse({ kind: "spam", message: "hello there" }).success).toBe(false);
    expect(FeedbackRequest.safeParse({ kind: "idea", message: "x".repeat(2001) }).success).toBe(false);
    expect(FeedbackRequest.safeParse({ kind: "idea", message: "hello", page: "/editor?id=abc" }).success).toBe(false);
  });

  it("stores it through submit_feedback and never logs the message", async () => {
    const fake = makeClient();
    server.client = fake.client;
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await feedbackRoute.POST(post("/api/feedback", { kind: "problem", message: "My private words here", page: "/editor", canReply: true }));
    expect(res.status).toBe(200);
    expect(fake.calls).toEqual([{ fn: "submit_feedback", args: { p_kind: "problem", p_message: "My private words here", p_page: "/editor", p_can_reply: true } }]);
    expect(info.mock.calls.flat().join(" ")).not.toMatch(/private words/);
  });

  it("needs a session, blocks other websites, reports the daily cap and a missing migration", async () => {
    server.client = makeClient({ userId: null }).client;
    expect((await feedbackRoute.POST(post("/api/feedback", { kind: "idea", message: "hello" }))).status).toBe(401);
    server.client = makeClient().client;
    expect((await feedbackRoute.POST(post("/api/feedback", { kind: "idea", message: "hello" }, { origin: "https://evil.example" }))).status).toBe(403);
    server.client = makeClient({ feedback: { ok: false, reason: "limit" } }).client;
    const capped = await feedbackRoute.POST(post("/api/feedback", { kind: "idea", message: "hello" }));
    expect(capped.status).toBe(429);
    expect(await capped.json()).toEqual({ ok: false, reason: "limit" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    server.client = makeClient({ feedbackError: "PGRST202" }).client;
    expect((await feedbackRoute.POST(post("/api/feedback", { kind: "idea", message: "hello" }))).status).toBe(503);
  });

  it("the Help page sends feedback and thanks the person", async () => {
    authState.value = { status: "signed-in", userId: USER, email: "a@example.com", guest: false };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    render(<HelpPage />);
    expect(screen.getByText("How many can I make for free?")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("An idea"));
    fireEvent.change(screen.getByLabelText("YOUR MESSAGE"), { target: { value: "Please add a timer" } });
    fireEvent.click(screen.getByLabelText(/reply to my account email/));
    fireEvent.click(screen.getByRole("button", { name: /Send feedback/ }));
    expect(await screen.findByText(/it.s sent/)).toBeInTheDocument();
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ kind: "idea", message: "Please add a timer", canReply: true });
  });

  it("signed-out visitors can sign in or continue as a guest; guests aren't offered a reply", async () => {
    authState.value = { status: "signed-out" };
    const { rerender } = render(<HelpPage />);
    const form = screen.getByRole("region", { name: "Send feedback" });
    expect(within(form).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?next=%2Fhelp");
    fireEvent.click(within(form).getByRole("button", { name: "Continue as guest" }));
    await waitFor(() => expect(guest.startGuest).toHaveBeenCalled());
    authState.value = { status: "signed-in", userId: USER, email: "", guest: true };
    rerender(<HelpPage />);
    expect(screen.getByLabelText("YOUR MESSAGE")).toBeInTheDocument();
    expect(screen.queryByLabelText(/reply to my account email/)).toBeNull();
  });
});

describe("editor panel and zoom (D12)", () => {
  it("remembers folded sections and the zoom, ignoring bad stored values", () => {
    expect(sectionOpen("brand", false)).toBe(false);
    rememberSection("brand", true);
    expect(sectionOpen("brand", false)).toBe(true);
    expect(savedZoom()).toBe(FIT_ZOOM);
    rememberZoom(150);
    expect(savedZoom()).toBe(150);
    window.localStorage.setItem("decko:canvas-zoom:v1", "33");
    expect(savedZoom()).toBe(FIT_ZOOM);
    window.localStorage.setItem("decko:panel-sections:v1", "nonsense");
    expect(sectionOpen("brand", false)).toBe(false);
    expect(stepZoom(100, 1)).toBe(125);
    expect(stepZoom(50, -1)).toBe(50);
    expect(stepZoom(200, 1)).toBe(200);
  });

  it("zoom buttons step in and out, and Fit goes back to 100%", () => {
    const onZoom = vi.fn();
    const { rerender } = render(<CanvasZoom zoom={100} onZoom={onZoom} />);
    expect(screen.getByRole("button", { name: "Fit to window" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(onZoom).toHaveBeenLastCalledWith(125);
    rerender(<CanvasZoom zoom={50} onZoom={onZoom} />);
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Fit to window" }));
    expect(onZoom).toHaveBeenLastCalledWith(100);
  });
});
