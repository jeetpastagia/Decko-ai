import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/respond";
import { guardPhotos } from "@/lib/photos/guard";
import { cleanQuery, PhotosUnavailableError, searchPhotos } from "@/lib/photos/unsplash";

export const dynamic = "force-dynamic";

/** GET /api/photos/search?q=volcano&page=1 — Unsplash photos for the editor's photo picker. */
export async function GET(request: Request) {
  const blocked = await guardPhotos(request, "search", 60);
  if (blocked) return blocked;
  const url = new URL(request.url);
  const q = cleanQuery(url.searchParams.get("q") ?? "");
  const page = Number(url.searchParams.get("page") ?? "1");
  if (!q) return NextResponse.json({ photos: [], totalPages: 0 });
  try {
    const result = await searchPhotos(q, { page: Number.isFinite(page) ? page : 1, perPage: 18 });
    return NextResponse.json(result, { headers: { "cache-control": "private, max-age=300" } });
  } catch (error) {
    const reason = error instanceof PhotosUnavailableError ? error.reason : "failed";
    const requestId = crypto.randomUUID();
    if (reason === "rate-limited") return errorResponse("PHOTOS_BUSY", "Photo search is busy right now. Please try again in a little while.", requestId, 503, 300);
    return errorResponse("PHOTOS_UNAVAILABLE", "Photo search isn't responding. Please try again.", requestId, 502);
  }
}
