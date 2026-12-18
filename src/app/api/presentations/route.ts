import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/lib/api/respond";
import { withUser } from "@/lib/api/with-user";
import { CreatePresentationBody, MAX_DOCUMENT_BYTES } from "@/features/presentations/api-schemas";
import { createPresentation, listPresentations } from "@/features/presentations/repository";

/** GET /api/presentations — the signed-in user's presentations, newest first. */
export async function GET(request: Request) {
  return withUser(request, async ({ supabase, userId, requestId }) =>
    NextResponse.json({ presentations: await listPresentations(supabase, userId), requestId })
  );
}

/** POST /api/presentations — save a new presentation. Body: { document }. */
export async function POST(request: Request) {
  return withUser(request, async ({ supabase, userId, requestId }) => {
    const body = await readJson(request, CreatePresentationBody, MAX_DOCUMENT_BYTES);
    if (!body.ok) return errorResponse(body.code, body.message, requestId, body.status);
    const created = await createPresentation(supabase, userId, body.data.document);
    return NextResponse.json({ ...created, requestId }, { status: 201 });
  });
}
