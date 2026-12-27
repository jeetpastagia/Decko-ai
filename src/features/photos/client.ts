import type { Photo } from "@/slide-engine/schema";

/** One search result from /api/photos/search. */
export type PhotoResult = Photo & { alt: string; thumbUrl: string; tags?: string[]; likes?: number; width?: number; height?: number };

export class PhotoSearchError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
  }
}

export async function searchPhotos(query: string, page: number, signal?: AbortSignal): Promise<{ photos: PhotoResult[]; totalPages: number }> {
  const res = await fetch(`/api/photos/search?q=${encodeURIComponent(query.slice(0, 100))}&page=${page}`, { signal });
  const body = (await res.json().catch(() => null)) as { photos?: PhotoResult[]; totalPages?: number; error?: { code: string; message: string } } | null;
  if (!res.ok) throw new PhotoSearchError(body?.error?.message ?? "Photo search isn't available right now.", body?.error?.code ?? "PHOTOS_UNAVAILABLE");
  return { photos: body?.photos ?? [], totalPages: body?.totalPages ?? 0 };
}

/** Tell Unsplash the photo was used (their API guideline). Best effort. */
export function trackPhoto(id: string): void {
  fetch("/api/photos/track", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => {});
}

/** Strip search-only fields before storing a photo in the deck. */
export const toPhoto = (r: PhotoResult): Photo => ({ provider: r.provider, id: r.id, url: r.url, author: r.author, authorUrl: r.authorUrl, ...(r.color ? { color: r.color } : {}) });
