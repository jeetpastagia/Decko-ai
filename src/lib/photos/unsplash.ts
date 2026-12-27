import "server-only";
import { Photo } from "@/slide-engine/schema";
import { getServerEnv } from "@/lib/config/server-env";

/**
 * Unsplash stock photos (ADR-022). Server-only: the Access Key never reaches
 * the browser. Follows the API guidelines: images are hotlinked from
 * images.unsplash.com, every photo is credited, and `trackDownload` is called
 * when a photo is actually placed on a slide.
 */
const API = "https://api.unsplash.com";
const TIMEOUT_MS = 8_000;

export type Orientation = "landscape" | "portrait" | "squarish";
export type PhotoResult = Photo & { alt: string; thumbUrl: string };
export type PhotoPage = { photos: PhotoResult[]; totalPages: number };

export class PhotosUnavailableError extends Error {
  constructor(public readonly reason: "not-configured" | "rate-limited" | "failed") {
    super(`Photos unavailable: ${reason}`);
    this.name = "PhotosUnavailableError";
  }
}

export const photosEnabled = () => Boolean(getServerEnv().UNSPLASH_ACCESS_KEY);

// Small in-memory cache: the free tier allows 50 searches an hour, and the same
// words are searched often (regenerating a deck, paging back in the picker).
const CACHE_MS = 60 * 60_000;
const CACHE_MAX = 300;
const cache = new Map<string, { at: number; page: PhotoPage }>();

function remember(key: string, page: PhotoPage) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), page });
}

/** Clean up words for searching: one line, no URLs, at most 100 characters. */
export function cleanQuery(query: string): string {
  return query.replace(/https?:\/\/\S+/g, " ").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

type ApiPhoto = {
  id?: unknown;
  color?: unknown;
  alt_description?: unknown;
  description?: unknown;
  urls?: { raw?: unknown; thumb?: unknown; small?: unknown };
  user?: { name?: unknown; links?: { html?: unknown } };
};

/** Map one API result to our Photo shape; drops anything that doesn't validate (wrong host etc.). */
export function toPhotoResult(raw: ApiPhoto): PhotoResult | null {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const color = str(raw.color);
  const photo = Photo.safeParse({
    provider: "unsplash",
    id: str(raw.id),
    url: str(raw.urls?.raw),
    author: str(raw.user?.name).trim() || "Unsplash photographer",
    authorUrl: str(raw.user?.links?.html),
    ...(/^#[0-9a-fA-F]{6}$/.test(color) ? { color } : {})
  });
  const thumbUrl = str(raw.urls?.small) || str(raw.urls?.thumb);
  if (!photo.success || !thumbUrl.startsWith("https://images.unsplash.com/")) return null;
  return { ...photo.data, alt: (str(raw.alt_description) || str(raw.description)).slice(0, 300), thumbUrl };
}

async function unsplash(path: string): Promise<Response> {
  const key = getServerEnv().UNSPLASH_ACCESS_KEY;
  if (!key) throw new PhotosUnavailableError("not-configured");
  return fetch(`${API}${path}`, {
    headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store"
  });
}

export async function searchPhotos(query: string, opts: { page?: number; perPage?: number; orientation?: Orientation } = {}): Promise<PhotoPage> {
  const q = cleanQuery(query);
  if (!q) return { photos: [], totalPages: 0 };
  const page = Math.min(Math.max(1, Math.floor(opts.page ?? 1)), 50);
  const perPage = Math.min(Math.max(1, Math.floor(opts.perPage ?? 12)), 30);
  const params = new URLSearchParams({ query: q, page: String(page), per_page: String(perPage), content_filter: "high" });
  if (opts.orientation) params.set("orientation", opts.orientation);
  const key = params.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.page;

  let res: Response;
  try {
    res = await unsplash(`/search/photos?${key}`);
  } catch (error) {
    if (error instanceof PhotosUnavailableError) throw error;
    throw new PhotosUnavailableError("failed");
  }
  if (res.status === 403 || res.status === 429) throw new PhotosUnavailableError("rate-limited");
  if (!res.ok) throw new PhotosUnavailableError("failed");
  const body = (await res.json().catch(() => null)) as { results?: ApiPhoto[]; total_pages?: unknown } | null;
  const photos = (body?.results ?? []).map(toPhotoResult).filter((p): p is PhotoResult => p !== null);
  const result = { photos, totalPages: typeof body?.total_pages === "number" ? body.total_pages : 0 };
  remember(key, result);
  return result;
}

/**
 * Tell Unsplash a photo was used (required by their API guidelines). Fire and
 * forget: a failure here must never break deck generation or editing.
 */
export function trackDownload(photoId: string): void {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(photoId) || !photosEnabled()) return;
  unsplash(`/photos/${photoId}/download`).catch(() => {});
}

/**
 * Photo finder for the AI pipeline: best few results for each slide's words.
 * Never throws: no photos → the slide falls back to a text layout.
 */
export async function findSlidePhotos(query: string, opts: { orientation?: Orientation } = {}): Promise<(Photo & { alt?: string })[]> {
  try {
    // Several results, so the pipeline can choose by relevance (v4 Sprint 19C); the frame's shape decides the orientation.
    const { photos } = await searchPhotos(query, { perPage: 8, orientation: opts.orientation ?? "portrait" });
    return photos.map((p) => ({ provider: p.provider, id: p.id, url: p.url, author: p.author, authorUrl: p.authorUrl, ...(p.color ? { color: p.color } : {}), ...(p.alt ? { alt: p.alt } : {}) }));
  } catch (error) {
    console.warn(`[photos] search failed reason=${error instanceof PhotosUnavailableError ? error.reason : "unknown"}`);
    return [];
  }
}
