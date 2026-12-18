import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api/respond";
import { isUuid, withUser } from "@/lib/api/with-user";
import { CreateVersionBody } from "@/features/presentations/api-schemas";
import { createNamedVersion, listVersions } from "@/features/presentations/repository";

type Params = { params: Promise<{ id: string }> };

/** GET /api/presentations/:id/versions — version history, newest first. */
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(request, async ({ supabase, userId, requestId }) => {
    if (!isUuid(id)) return errorResponse("NOT_FOUND", "Presentation not found.", requestId, 404);
    return NextResponse.json({ versions: await listVersions(supabase, userId, id), requestId });
  });
}

/** POST /api/presentations/:id/versions — save a named version of the current state. Body: { summary }. */
export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(request, async ({ supabase, userId, requestId }) => {
    if (!isUuid(id)) return errorResponse("NOT_FOUND", "Presentation not found.", requestId, 404);
    const body = await readJson(request, CreateVersionBody);
    if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);
    return NextResponse.json({ version: await createNamedVersion(supabase, userId, id, body.data.summary), requestId }, { status: 201 });
  });
}
