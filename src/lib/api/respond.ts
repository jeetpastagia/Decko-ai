import { NextResponse } from "next/server";
import { z } from "zod";
import { AIError, type AIErrorCode } from "@/lib/ai/types";

/** Error envelope from docs/blueprint/07_API_CONTRACTS.md. Never includes stack traces or secrets. */
export function errorResponse(code: string, message: string, requestId: string, status: number, retryAfterSeconds?: number) {
  return NextResponse.json(
    { error: { code, message, requestId, ...(retryAfterSeconds ? { retryAfterSeconds } : {}) } },
    { status, headers: retryAfterSeconds ? { "retry-after": String(retryAfterSeconds) } : undefined }
  );
}

const aiStatus: Record<AIErrorCode, number> = {
  AI_NOT_CONFIGURED: 503,
  AI_RATE_LIMITED: 429,
  AI_TIMEOUT: 504,
  AI_UNAVAILABLE: 502,
  AI_BAD_RESPONSE: 502,
  AI_BLOCKED: 422
};

export function handleRouteError(error: unknown, requestId: string) {
  if (error instanceof AIError) {
    return errorResponse(error.code, error.message, requestId, aiStatus[error.code], error.retryAfterSeconds);
  }
  console.error(`[api] unexpected error requestId=${requestId}`, error instanceof Error ? error.name : typeof error);
  return errorResponse("INTERNAL_ERROR", "Something went wrong on our side. Please try again.", requestId, 500);
}

/** Read and validate a JSON body with a size cap. */
export async function readJson<T>(request: Request, schema: z.ZodType<T>, maxBytes = 64_000):
  Promise<{ ok: true; data: T } | { ok: false; code: string; message: string; status: number }> {
  const text = await request.text();
  if (text.length > maxBytes) return { ok: false, code: "PAYLOAD_TOO_LARGE", message: "Request is too large.", status: 413 };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, code: "INVALID_JSON", message: "Request body must be JSON.", status: 400 };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, code: "INVALID_REQUEST", message: `${issue?.path.join(".") || "request"}: ${issue?.message ?? "invalid"}`, status: 400 };
  }
  return { ok: true, data: parsed.data };
}
