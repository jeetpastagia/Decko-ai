/**
 * Browser calls to /api/presentations. All errors become CloudError with the
 * server's error code (UNAUTHENTICATED, NOT_FOUND, CONFLICT, …) or NETWORK.
 */
import type { PresentationDocument } from "@/slide-engine/schema";
import type { SearchEntry } from "./search";

export class CloudError extends Error {
  constructor(public code: string, message: string, public status = 0) {
    super(message);
  }
}

export type CloudSummary = { id: string; title: string; themeId: string; slideCount: number; updatedAt: string; cover: unknown };
export type CloudDeck = { document: PresentationDocument; revision: number; updatedAt: string };
export type CloudVersion = { id: string; versionNumber: number; changeSummary: string | null; createdAt: string };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  } catch {
    throw new CloudError("NETWORK", "You appear to be offline. Your changes will be saved when you reconnect.");
  }
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!res.ok) throw new CloudError(body?.error?.code ?? "HTTP_ERROR", body?.error?.message ?? "Something went wrong. Please try again.", res.status);
  return body as T;
}

const json = (value: unknown) => JSON.stringify(value);

export const cloud = {
  list: () => call<{ presentations: CloudSummary[] }>("/api/presentations").then((r) => r.presentations),
  searchIndex: () => call<{ decks: SearchEntry[] }>("/api/presentations/search-index").then((r) => r.decks),
  get: (id: string) => call<CloudDeck>(`/api/presentations/${encodeURIComponent(id)}`),
  create: (document: PresentationDocument) => call<{ id: string; revision: number }>("/api/presentations", { method: "POST", body: json({ document }) }),
  save: (id: string, document: PresentationDocument, baseRevision: number) =>
    call<{ revision: number; updatedAt: string }>(`/api/presentations/${encodeURIComponent(id)}`, { method: "PUT", body: json({ document, baseRevision }) }),
  remove: (id: string) => call<{ deleted: true }>(`/api/presentations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  versions: (id: string) => call<{ versions: CloudVersion[] }>(`/api/presentations/${encodeURIComponent(id)}/versions`).then((r) => r.versions),
  saveVersion: (id: string, summary: string) =>
    call<{ version: CloudVersion }>(`/api/presentations/${encodeURIComponent(id)}/versions`, { method: "POST", body: json({ summary }) }).then((r) => r.version),
  restore: (id: string, versionId: string, baseRevision: number) =>
    call<CloudDeck>(`/api/presentations/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/restore`, { method: "POST", body: json({ baseRevision }) })
};
