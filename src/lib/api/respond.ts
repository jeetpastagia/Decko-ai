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

/** A safe error for the user (code, message, HTTP status), from anything a route threw. */
export function routeError(error: unknown, requestId: string): { code: string; message: string; status: number; retryAfterSeconds?: number } {
  if (error instanceof AIError) {
    return { code: error.code, message: error.message, status: aiStatus[error.code], ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}) };
  }
  console.error(`[api] unexpected error requestId=${requestId}`, error instanceof Error ? error.name : typeof error);
  return { code: "INTERNAL_ERROR", message: "Something went wrong on our side. Please try again.", status: 500 };
}

export function handleRouteError(error: unknown, requestId: string, extra: { refunded?: boolean } = {}) {
  const e = routeError(error, requestId);
  return NextResponse.json(
    { error: { code: e.code, message: e.message, requestId, ...(e.retryAfterSeconds ? { retryAfterSeconds: e.retryAfterSeconds } : {}), ...(extra.refunded ? { refunded: true } : {}) } },
    { status: e.status, headers: e.retryAfterSeconds ? { "retry-after": String(e.retryAfterSeconds) } : undefined }
  );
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
