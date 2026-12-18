import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api/respond";
import { isUuid, withUser } from "@/lib/api/with-user";
import { RestoreVersionBody } from "@/features/presentations/api-schemas";
import { restoreVersion } from "@/features/presentations/repository";

type Params = { params: Promise<{ id: string; versionId: string }> };

/** POST /api/presentations/:id/versions/:versionId/restore — Body: { baseRevision }. Snapshots the current state first. */
export async function POST(request: Request, { params }: Params) {
  const { id, versionId } = await params;
  return withUser(request, async ({ supabase, userId, requestId }) => {
    if (!isUuid(id) || !isUuid(versionId)) return errorResponse("NOT_FOUND", "Not found.", requestId, 404);
    const body = await readJson(request, RestoreVersionBody);
    if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);
    return NextResponse.json({ ...(await restoreVersion(supabase, userId, id, versionId, body.data.baseRevision)), requestId });
  });
}
