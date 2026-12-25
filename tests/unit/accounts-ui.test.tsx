import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { createFakeDb, fakeClient, type FakeDb } from "../helpers/fake-supabase";

// --- Server: route handlers with a fake signed-in Supabase client ---------------
const server = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock("@/lib/supabase/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/server")>("@/lib/supabase/server");
  return { ...actual, getServerSupabase: async () => server.client };
});
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

import * as listRoute from "@/app/api/presentations/route";
import * as itemRoute from "@/app/api/presentations/[id]/route";
import { Editor } from "@/components/editor/Editor";
import { Library, timeAgo } from "@/components/library/Library";
import { LoginForm } from "@/components/auth/LoginForm";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const url = "http://localhost:3000/api/presentations";
const req = (path: string, init: RequestInit = {}) => new Request(`http://localhost:3000${path}`, { ...init, headers: { "content-type": "application/json", ...(init.headers ?? {}) } });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

let db: FakeDb;
beforeEach(() => {
  db = createFakeDb();
  server.client = null;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("/api/presentations", () => {
  it("says accounts are off when Supabase isn't configured", async () => {
    const res = await listRoute.GET(new Request(url));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("ACCOUNTS_DISABLED");
  });

  it("requires sign-in", async () => {
    server.client = fakeClient(db, null);
    const res = await listRoute.GET(new Request(url));
    expect(res.status).toBe(401);
  });

  it("blocks writes coming from another website", async () => {
    server.client = fakeClient(db, A);
    const res = await listRoute.POST(req("/api/presentations", { method: "POST", body: JSON.stringify({ document: createDemoDeck() }), headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
    expect(db.presentations).toHaveLength(0);
  });

  it("creates, reads, saves (with conflict detection) and deletes — only for the owner", async () => {
    server.client = fakeClient(db, A);
    const created = await listRoute.POST(req("/api/presentations", { method: "POST", body: JSON.stringify({ document: createDemoDeck() }), headers: { origin: "http://localhost:3000" } }));
    expect(created.status).toBe(201);
    const { id } = await created.json();

    const got = await itemRoute.GET(req(`/api/presentations/${id}`), params(id));
    expect((await got.json()).revision).toBe(1);

    const saveBody = (rev: number) => JSON.stringify({ document: { ...createDemoDeck(), title: "Saved" }, baseRevision: rev });
    const ok = await itemRoute.PUT(req(`/api/presentations/${id}`, { method: "PUT", body: saveBody(1) }), params(id));
    expect((await ok.json()).revision).toBe(2);
    const stale = await itemRoute.PUT(req(`/api/presentations/${id}`, { method: "PUT", body: saveBody(1) }), params(id));
    expect(stale.status).toBe(409);

    server.client = fakeClient(db, B); // someone else
    expect((await itemRoute.GET(req(`/api/presentations/${id}`), params(id))).status).toBe(404);
    expect((await itemRoute.DELETE(req(`/api/presentations/${id}`, { method: "DELETE" }), params(id))).status).toBe(404);

    server.client = fakeClient(db, A);
    expect((await itemRoute.DELETE(req(`/api/presentations/${id}`, { method: "DELETE" }), params(id))).status).toBe(200);
    expect(db.presentations).toHaveLength(0);
  });

  it("rejects bad ids and invalid decks", async () => {
    server.client = fakeClient(db, A);
    expect((await itemRoute.GET(req("/api/presentations/not-a-uuid"), params("not-a-uuid"))).status).toBe(404);
    const bad = await listRoute.POST(req("/api/presentations", { method: "POST", body: JSON.stringify({ document: { slides: [] } }) }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("INVALID_DOCUMENT");
  });
});

// --- Browser: cloud autosave in the editor -------------------------------------------
function mockFetch(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const { status, body } = handler(String(input), init);
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
}

describe("Editor cloud autosave", () => {
  it("saves with the last revision, then pauses and explains on a conflict", async () => {
    vi.useFakeTimers();
    const sent: number[] = [];
    let respondConflict = false;
    mockFetch((_url, init) => {
      const body = JSON.parse(String(init?.body));
      sent.push(body.baseRevision);
      return respondConflict
        ? { status: 409, body: { error: { code: "CONFLICT", message: "Changed elsewhere", requestId: "r" } } }
        : { status: 200, body: { revision: body.baseRevision + 1, updatedAt: new Date().toISOString() } };
    });
    const deck = createDemoDeck();
    render(<Editor initialDeck={deck} target={{ kind: "cloud", id: A, revision: 3 }} />);
    const notes = screen.getByLabelText(/Speaker notes/i);

    fireEvent.change(notes, { target: { value: "First edit" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(sent).toEqual([3]);
    expect(screen.getByText("Saved to your account")).toBeInTheDocument();

    respondConflict = true;
    fireEvent.change(notes, { target: { value: "Second edit" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(sent).toEqual([3, 4]);
    expect(screen.getByRole("alert")).toHaveTextContent(/changed in another tab/);

    // Autosave stays paused: further edits don't send anything.
    fireEvent.change(notes, { target: { value: "Third edit" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(sent).toEqual([3, 4]);
  });

  it("doesn't save (or claim to) just because a deck was opened, even in React StrictMode", async () => {
    vi.useFakeTimers();
    const fetchSpy = mockFetch(() => ({ status: 200, body: { revision: 2, updatedAt: new Date().toISOString() } }));
    render(<StrictMode><Editor initialDeck={createDemoDeck()} target={{ kind: "cloud", id: A, revision: 1 }} /></StrictMode>);
    expect(screen.getByText("Saved to your account")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByText("Saving…")).not.toBeInTheDocument();
  });

  it("goes back to Saved when an edit is undone before it was sent", async () => {
    vi.useFakeTimers();
    const fetchSpy = mockFetch(() => ({ status: 200, body: { revision: 2, updatedAt: new Date().toISOString() } }));
    render(<Editor initialDeck={createDemoDeck()} target={{ kind: "cloud", id: A, revision: 1 }} />);
    fireEvent.change(screen.getByLabelText(/Speaker notes/i), { target: { value: "Oops" } });
    expect(screen.getByText("Saving…")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByText("Saved to your account")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows offline and retries when the connection returns", async () => {
    vi.useFakeTimers();
    let online = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_i, init) => {
      if (!online) throw new TypeError("Failed to fetch");
      const body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ revision: body.baseRevision + 1, updatedAt: new Date().toISOString() }), { status: 200 });
    });
    render(<Editor initialDeck={createDemoDeck()} target={{ kind: "cloud", id: A, revision: 1 }} />);
    fireEvent.change(screen.getByLabelText(/Speaker notes/i), { target: { value: "Edit" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(screen.getByText(/Offline — not saved/)).toBeInTheDocument();
    online = true;
    await act(async () => { window.dispatchEvent(new Event("online")); await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText("Saved to your account")).toBeInTheDocument();
  });
});

// --- Browser: library and sign-in ------------------------------------------------------
describe("Library", () => {
  it("lists presentations with thumbnails and deletes after confirming", async () => {
    const deck = createDemoDeck();
    const summary = { id: A, title: "Solar for schools", themeId: deck.themeId, slideCount: 7, updatedAt: new Date().toISOString(), cover: deck.slides[0] };
    const fetchSpy = mockFetch((u, init) => (init?.method === "DELETE" ? { status: 200, body: { deleted: true } } : { status: 200, body: { presentations: [summary] } }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Library localDeck={null} />);
    expect(await screen.findByText("Solar for schools")).toBeInTheDocument();
    expect(screen.getByText(/7 slides · edited/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Solar for schools" }));
    const menu = screen.getByRole("menu", { name: "Solar for schools" });
    expect(within(menu).getByRole("menuitem", { name: "Present" })).toHaveAttribute("href", `/present?id=${A}`);
    expect(within(menu).getByRole("menuitem", { name: "Open in editor" })).toHaveAttribute("href", `/editor?id=${A}`);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByText("Solar for schools")).not.toBeInTheDocument());
    expect(fetchSpy).toHaveBeenCalledWith(`/api/presentations/${A}`, expect.objectContaining({ method: "DELETE" }));
  });

  it("offers to move a browser-only deck into the account", async () => {
    mockFetch(() => ({ status: 200, body: { presentations: [] } }));
    render(<Library localDeck={createDemoDeck()} />);
    expect(await screen.findByRole("button", { name: "Save to my account" })).toBeInTheDocument();
  });

  it("My presentations: search, sort, favourites, list view and duplicate", async () => {
    localStorage.clear();
    const deck = createDemoDeck();
    const day = (n: number) => new Date(Date.parse("2026-12-20T12:00:00Z") - n * 86_400_000).toISOString();
    const B = "22222222-2222-4222-8222-222222222222";
    const C = "33333333-3333-4333-8333-333333333333";
    const list = [
      { id: A, title: "Solar for schools", themeId: deck.themeId, slideCount: 7, updatedAt: day(2), cover: deck.slides[0] },
      { id: B, title: "Bees and honey", themeId: deck.themeId, slideCount: 12, updatedAt: day(1), cover: deck.slides[0] },
      { id: C, title: "Annual report", themeId: deck.themeId, slideCount: 5, updatedAt: day(3), cover: deck.slides[0] }
    ];
    const fetchSpy = mockFetch((u, init) =>
      init?.method === "POST" ? { status: 201, body: { id: "44444444-4444-4444-8444-444444444444", revision: 1 } }
        : u.endsWith(`/api/presentations/${B}`) ? { status: 200, body: { document: { ...deck, title: "Bees and honey" }, revision: 3, updatedAt: day(1) } }
          : { status: 200, body: { presentations: list } });
    render(<Library full localDeck={null} />);
    const titles = async () => (await screen.findAllByRole("link", { name: /^Open / })).map((a) => a.getAttribute("aria-label"));
    expect(await titles()).toEqual(["Open Bees and honey", "Open Solar for schools", "Open Annual report"]);

    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "name" } });
    expect(await titles()).toEqual(["Open Annual report", "Open Bees and honey", "Open Solar for schools"]);
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "slides" } });
    expect(await titles()).toEqual(["Open Bees and honey", "Open Solar for schools", "Open Annual report"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "Search presentations" }), { target: { value: "sol" } });
    expect(await titles()).toEqual(["Open Solar for schools"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search presentations" }), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: "Favourite Annual report" }));
    expect(screen.getByRole("button", { name: "Favourite Annual report" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /^Favourites/ }));
    expect(await titles()).toEqual(["Open Annual report"]);
    fireEvent.click(screen.getByRole("button", { name: /^All presentations/ }));

    fireEvent.click(screen.getByRole("radio", { name: "List view" }));
    expect(localStorage.getItem("decko:library-view:v1")).toBe("list");
    expect(screen.getByRole("list", { name: "Presentations" })).toHaveClass("lib-list");

    fireEvent.click(screen.getByRole("button", { name: "More actions for Bees and honey" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/presentations", expect.objectContaining({ method: "POST" })));
    const post = fetchSpy.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "POST")!;
    expect(JSON.parse((post[1] as RequestInit).body as string).document.title).toBe("Copy of Bees and honey");
  });

  it("formats relative times", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    expect(timeAgo("2026-12-18T11:55:00Z", now)).toMatch(/5 minutes ago/);
    expect(timeAgo("2026-12-17T12:00:00Z", now)).toMatch(/yesterday|1 day ago/);
  });
});

describe("LoginForm", () => {
  it("explains when accounts aren't set up", () => {
    render(<LoginForm />);
    expect(screen.getByText("Accounts aren't set up yet")).toBeInTheDocument();
  });
});
