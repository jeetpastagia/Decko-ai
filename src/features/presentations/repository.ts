import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePresentation, type PresentationDocument } from "@/slide-engine/schema";
import { deckSearchEntry, type SearchEntry } from "./search";

/**
 * Cloud storage of presentations (Supabase). Every call runs as the signed-in
 * user, so Row Level Security limits it to their rows; we also filter by owner
 * explicitly (defence in depth). Documents are Zod-validated on the way in AND
 * on the way out.
 */

/** Automatic snapshot at most this often while someone keeps editing. */
export const AUTO_VERSION_EVERY_MS = 10 * 60_000;
/** Oldest versions beyond this are removed. */
export const MAX_VERSIONS = 50;

export type PresentationSummary = { id: string; title: string; themeId: string; slideCount: number; updatedAt: string; cover: unknown };
export type StoredPresentation = { document: PresentationDocument; revision: number; updatedAt: string };
export type VersionSummary = { id: string; versionNumber: number; changeSummary: string | null; createdAt: string };

export class RepositoryError extends Error {
  constructor(public code: "NOT_FOUND" | "CONFLICT" | "INVALID_DOCUMENT" | "STORAGE_ERROR", message: string) {
    super(message);
  }
}

function validate(doc: unknown): PresentationDocument {
  const parsed = parsePresentation(doc);
  if (!parsed.success) throw new RepositoryError("INVALID_DOCUMENT", "The presentation data is not valid.");
  return parsed.data;
}

function fail(error: { message?: string } | null): never {
  // Log only the error class/code — never document content.
  console.error("[presentations] storage error", error?.message?.slice(0, 120) ?? "unknown");
  throw new RepositoryError("STORAGE_ERROR", "Couldn't reach the database. Please try again.");
}

const columnsFor = (doc: PresentationDocument) => ({
  title: doc.title,
  theme_id: doc.themeId,
  schema_version: doc.schemaVersion,
  document: doc,
  cover: doc.slides[0] ?? null,
  slide_count: doc.slides.length
});

export async function listPresentations(sb: SupabaseClient, userId: string): Promise<PresentationSummary[]> {
  const { data, error } = await sb
    .from("presentations")
    .select("id, title, theme_id, slide_count, updated_at, cover")
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) fail(error);
  return (data ?? []).map((r) => ({ id: r.id, title: r.title, themeId: r.theme_id, slideCount: r.slide_count, updatedAt: r.updated_at, cover: r.cover }));
}

/**
 * The text of every deck (titles, slide text, notes), compact, for instant
 * search in the browser. Same owner filter and row limit as the list.
 */
export async function listSearchIndex(sb: SupabaseClient, userId: string): Promise<SearchEntry[]> {
  const { data, error } = await sb
    .from("presentations")
    .select("id, title, slides:document->slides")
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) fail(error);
  return (data ?? []).map((r) => deckSearchEntry(r.id, r.title, r.slides));
}

export async function getPresentation(sb: SupabaseClient, userId: string, id: string): Promise<StoredPresentation> {
  const { data, error } = await sb.from("presentations").select("document, revision, updated_at").eq("id", id).eq("owner_id", userId).maybeSingle();
  if (error) fail(error);
  if (!data) throw new RepositoryError("NOT_FOUND", "Presentation not found.");
  return { document: validate(data.document), revision: data.revision, updatedAt: data.updated_at };
}

/** Saves a new presentation; the row id becomes the document id. */
export async function createPresentation(sb: SupabaseClient, userId: string, input: unknown): Promise<{ id: string; revision: number }> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const doc = validate({ ...(input as object), id, updatedAt: now });
  const { error } = await sb.from("presentations").insert({ id, owner_id: userId, ...columnsFor(doc), revision: 1 });
  if (error) fail(error);
  await addVersion(sb, userId, id, doc, "Created");
  return { id, revision: 1 };
}

/**
 * Saves a new state. `baseRevision` must be the revision the editor started
 * from; if the deck was saved elsewhere since (another tab or device), this
 * fails with CONFLICT instead of silently overwriting.
 */
export async function savePresentation(sb: SupabaseClient, userId: string, id: string, input: unknown, baseRevision: number): Promise<{ revision: number; updatedAt: string }> {
  const doc = validate({ ...(input as object), id, updatedAt: new Date().toISOString() });
  const { data, error } = await sb
    .from("presentations")
    .update({ ...columnsFor(doc), revision: baseRevision + 1 })
    .eq("id", id)
    .eq("owner_id", userId)
    .eq("revision", baseRevision)
    .select("revision, updated_at")
    .maybeSingle();
  if (error) fail(error);
  if (!data) {
    const { data: exists, error: existsError } = await sb.from("presentations").select("id").eq("id", id).eq("owner_id", userId).maybeSingle();
    if (existsError) fail(existsError);
    throw exists
      ? new RepositoryError("CONFLICT", "This presentation was changed somewhere else (another tab or device).")
      : new RepositoryError("NOT_FOUND", "Presentation not found.");
  }
  await maybeAutoVersion(sb, userId, id, doc);
  return { revision: data.revision, updatedAt: data.updated_at };
}

export async function deletePresentation(sb: SupabaseClient, userId: string, id: string): Promise<void> {
  const { data, error } = await sb.from("presentations").delete().eq("id", id).eq("owner_id", userId).select("id");
  if (error) fail(error);
  if (!data?.length) throw new RepositoryError("NOT_FOUND", "Presentation not found.");
}

// ------------------------------------------------------------------ versions

async function latestVersion(sb: SupabaseClient, id: string): Promise<{ version_number: number; created_at: string } | null> {
  const { data, error } = await sb.from("presentation_versions").select("version_number, created_at").eq("presentation_id", id).order("version_number", { ascending: false }).limit(1).maybeSingle();
  if (error) fail(error);
  return data;
}

export async function addVersion(sb: SupabaseClient, userId: string, id: string, doc: PresentationDocument, summary: string): Promise<VersionSummary> {
  const latest = await latestVersion(sb, id);
  const { data, error } = await sb
    .from("presentation_versions")
    .insert({ presentation_id: id, owner_id: userId, version_number: (latest?.version_number ?? 0) + 1, document: doc, change_summary: summary.slice(0, 200) || null })
    .select("id, version_number, change_summary, created_at")
    .single();
  if (error) fail(error);
  await pruneVersions(sb, id);
  return { id: data.id, versionNumber: data.version_number, changeSummary: data.change_summary, createdAt: data.created_at };
}

async function maybeAutoVersion(sb: SupabaseClient, userId: string, id: string, doc: PresentationDocument, now = Date.now()) {
  const latest = await latestVersion(sb, id);
  if (!latest || now - Date.parse(latest.created_at) >= AUTO_VERSION_EVERY_MS) await addVersion(sb, userId, id, doc, "Autosave");
}

async function pruneVersions(sb: SupabaseClient, id: string) {
  const { data, error } = await sb.from("presentation_versions").select("id").eq("presentation_id", id).order("version_number", { ascending: false }).range(MAX_VERSIONS, MAX_VERSIONS + 99);
  if (error) fail(error);
  if (data?.length) {
    const { error: deleteError } = await sb.from("presentation_versions").delete().in("id", data.map((v) => v.id));
    if (deleteError) fail(deleteError);
  }
}

export async function listVersions(sb: SupabaseClient, userId: string, id: string): Promise<VersionSummary[]> {
  const { data, error } = await sb
    .from("presentation_versions")
    .select("id, version_number, change_summary, created_at")
    .eq("presentation_id", id)
    .eq("owner_id", userId)
    .order("version_number", { ascending: false })
    .limit(MAX_VERSIONS);
  if (error) fail(error);
  return (data ?? []).map((v) => ({ id: v.id, versionNumber: v.version_number, changeSummary: v.change_summary, createdAt: v.created_at }));
}

/** Manual "Save a version" from the editor. */
export async function createNamedVersion(sb: SupabaseClient, userId: string, id: string, summary: string): Promise<VersionSummary> {
  const current = await getPresentation(sb, userId, id);
  return addVersion(sb, userId, id, current.document, summary);
}

/** Restores an old version: snapshots the current state first, so restoring can be undone. */
export async function restoreVersion(sb: SupabaseClient, userId: string, id: string, versionId: string, baseRevision: number): Promise<StoredPresentation> {
  const { data, error } = await sb.from("presentation_versions").select("version_number, document").eq("id", versionId).eq("presentation_id", id).eq("owner_id", userId).maybeSingle();
  if (error) fail(error);
  if (!data) throw new RepositoryError("NOT_FOUND", "Version not found.");
  const current = await getPresentation(sb, userId, id);
  if (current.revision !== baseRevision) throw new RepositoryError("CONFLICT", "This presentation was changed somewhere else (another tab or device).");
  await addVersion(sb, userId, id, current.document, `Before restoring version ${data.version_number}`);
  await savePresentation(sb, userId, id, data.document, baseRevision);
  return getPresentation(sb, userId, id);
}
