import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/api/respond";
import { guardPhotos } from "@/lib/photos/guard";
import { trackDownload } from "@/lib/photos/unsplash";

const Body = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/) });

/** POST /api/photos/track { id } — tells Unsplash a photo was placed on a slide (their API guideline). */
export async function POST(request: Request) {
  const blocked = await guardPhotos(request, "track", 60);
  if (blocked) return blocked;
  const body = await readJson(request, Body, 1_000);
  if (!body.ok) return errorResponse(body.code, body.message, crypto.randomUUID(), body.status);
  trackDownload(body.data.id);
  return new NextResponse(null, { status: 204 });
}
