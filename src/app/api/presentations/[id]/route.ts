import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api/respond";
import { isUuid, withUser } from "@/lib/api/with-user";
import { MAX_DOCUMENT_BYTES, SavePresentationBody } from "@/features/presentations/api-schemas";
import { deletePresentation, getPresentation, savePresentation } from "@/features/presentations/repository";

type Params = { params: Promise<{ id: string }> };
const notFound = (requestId: string) => errorResponse("NOT_FOUND", "Presentation not found.", requestId, 404);

/** GET /api/presentations/:id — the full deck and its revision. */
export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(request, async ({ supabase, userId, requestId }) => {
    if (!isUuid(id)) return notFound(requestId);
    return NextResponse.json({ ...(await getPresentation(supabase, userId, id)), requestId });
  });
}

/** PUT /api/presentations/:id — save. Body: { document, baseRevision }. 409 if changed elsewhere. */
export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(request, async ({ supabase, userId, requestId }) => {
    if (!isUuid(id)) return notFound(requestId);
    const body = await readJson(request, SavePresentationBody, MAX_DOCUMENT_BYTES);
    if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);
    return NextResponse.json({ ...(await savePresentation(supabase, userId, id, body.data.document, body.data.baseRevision)), requestId });
  });
}

/** DELETE /api/presentations/:id — permanently delete the deck and its versions. */
export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  return withUser(request, async ({ supabase, userId, requestId }) => {
    if (!isUuid(id)) return notFound(requestId);
    await deletePresentation(supabase, userId, id);
    return NextResponse.json({ deleted: true, requestId });
  });
}
