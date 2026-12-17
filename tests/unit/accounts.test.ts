import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoDeck } from "@/slide-engine/fixtures/demo-deck";
import { createFakeDb, fakeClient, type FakeDb } from "../helpers/fake-supabase";
import {
  AUTO_VERSION_EVERY_MS, MAX_VERSIONS, RepositoryError, createNamedVersion, createPresentation, deletePresentation,
  getPresentation, listPresentations, listVersions, restoreVersion, savePresentation
} from "@/features/presentations/repository";
import { authErrorMessage, safeNext } from "@/features/auth/safe-next";
import { supabaseConfig } from "@/lib/supabase/config";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

let db: FakeDb;
beforeEach(() => { db = createFakeDb(); });

const expectCode = async (p: Promise<unknown>, code: RepositoryError["code"]) => {
  await expect(p).rejects.toBeInstanceOf(RepositoryError);
  await p.catch((e: RepositoryError) => expect(e.code).toBe(code));
};

describe("presentations repository", () => {
  it("creates, lists and loads a deck; the row id becomes the document id", async () => {
    const sb = fakeClient(db, A);
    const { id, revision } = await createPresentation(sb, A, createDemoDeck());
    expect(revision).toBe(1);
    const list = await listPresentations(sb, A);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id, title: createDemoDeck().title, slideCount: createDemoDeck().slides.length });
    expect(list[0].cover).toMatchObject({ id: createDemoDeck().slides[0].id });
    const loaded = await getPresentation(sb, A, id);
    expect(loaded.document.id).toBe(id);
    expect(await listVersions(sb, A, id)).toHaveLength(1); // "Created"
  });

  it("rejects invalid documents", async () => {
    await expectCode(createPresentation(fakeClient(db, A), A, { title: "x" }), "INVALID_DOCUMENT");
  });

  it("keeps users apart: B can't read, save or delete A's deck", async () => {
    const { id } = await createPresentation(fakeClient(db, A), A, createDemoDeck());
    const asB = fakeClient(db, B);
    expect(await listPresentations(asB, B)).toEqual([]);
    await expectCode(getPresentation(asB, B, id), "NOT_FOUND");
    await expectCode(savePresentation(asB, B, id, createDemoDeck(), 1), "NOT_FOUND");
    await expectCode(deletePresentation(asB, B, id), "NOT_FOUND");
    expect(db.presentations).toHaveLength(1);
  });

  it("saves with the current revision and refuses a stale one (two tabs)", async () => {
    const sb = fakeClient(db, A);
    const { id } = await createPresentation(sb, A, createDemoDeck());
    const deck = createDemoDeck();
    deck.title = "Renamed";
    const saved = await savePresentation(sb, A, id, deck, 1);
    expect(saved.revision).toBe(2);
    expect((await getPresentation(sb, A, id)).document.title).toBe("Renamed");
    await expectCode(savePresentation(sb, A, id, createDemoDeck(), 1), "CONFLICT");
  });

  it("takes automatic versions at most every 10 minutes, plus named ones", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const sb = fakeClient(db, A);
      vi.setSystemTime(new Date("2026-12-18T10:00:00Z"));
      const { id } = await createPresentation(sb, A, createDemoDeck());
      await savePresentation(sb, A, id, createDemoDeck(), 1); // too soon: no new version
      expect(await listVersions(sb, A, id)).toHaveLength(1);
      vi.setSystemTime(new Date(Date.parse("2026-12-18T10:00:00Z") + AUTO_VERSION_EVERY_MS + 1000));
      await savePresentation(sb, A, id, createDemoDeck(), 2);
      const versions = await listVersions(sb, A, id);
      expect(versions.map((v) => v.changeSummary)).toEqual(["Autosave", "Created"]);
      const named = await createNamedVersion(sb, A, id, "Before review");
      expect(named.versionNumber).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps only the newest versions", async () => {
    const sb = fakeClient(db, A);
    const { id } = await createPresentation(sb, A, createDemoDeck());
    for (let i = 0; i < MAX_VERSIONS + 3; i++) await createNamedVersion(sb, A, id, `v${i}`);
    const versions = await listVersions(sb, A, id);
    expect(versions).toHaveLength(MAX_VERSIONS);
    expect(db.presentation_versions).toHaveLength(MAX_VERSIONS);
    expect(versions[0].changeSummary).toBe(`v${MAX_VERSIONS + 2}`);
  });

  it("restores a version after snapshotting the current state", async () => {
    const sb = fakeClient(db, A);
    const original = createDemoDeck();
    const { id } = await createPresentation(sb, A, original);
    const [created] = await listVersions(sb, A, id);
    const edited = createDemoDeck();
    edited.title = "Edited";
    await savePresentation(sb, A, id, edited, 1);
    const restored = await restoreVersion(sb, A, id, created.id, 2);
    expect(restored.document.title).toBe(original.title);
    expect(restored.revision).toBe(3);
    const versions = await listVersions(sb, A, id);
    expect(versions[0].changeSummary).toBe("Before restoring version 1");
    await expectCode(restoreVersion(sb, A, id, created.id, 2), "CONFLICT"); // stale revision
  });

  it("deletes a deck and its versions", async () => {
    const sb = fakeClient(db, A);
    const { id } = await createPresentation(sb, A, createDemoDeck());
    await deletePresentation(sb, A, id);
    expect(db.presentations).toHaveLength(0);
    expect(db.presentation_versions).toHaveLength(0);
  });

  it("turns database failures into a friendly STORAGE_ERROR without leaking details", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expectCode(listPresentations(fakeClient(db, A, "connection refused"), A), "STORAGE_ERROR");
    spy.mockRestore();
  });
});

describe("auth helpers", () => {
  it("only redirects to paths on this site", () => {
    expect(safeNext("/editor?id=1")).toBe("/editor?id=1");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext(null, "/x")).toBe("/x");
  });
  it("uses friendly error wording and doesn't reveal whether an email exists", () => {
    expect(authErrorMessage("Invalid login credentials")).toBe("Email or password is incorrect.");
    expect(authErrorMessage("User already registered")).toMatch(/If you already have one/);
    expect(authErrorMessage("weird")).toBe("Something went wrong. Please try again.");
  });
});

describe("supabase config", () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it("is off unless both URL and key are set, and rejects odd URLs", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(supabaseConfig()).toBeNull();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://abcd1234.supabase.co/";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";
    expect(supabaseConfig()).toEqual({ url: "https://abcd1234.supabase.co", key: "sb_publishable_x" });
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://evil.example.com";
    expect(supabaseConfig()).toBeNull();
  });
});
