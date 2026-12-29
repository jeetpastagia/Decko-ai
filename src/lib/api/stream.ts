import "server-only";
import { routeError } from "./respond";

/**
 * Progress for long AI requests (v4 Sprint 21, ADR-050): when the browser asks for
 * `application/x-ndjson`, the route answers with one JSON object per line —
 *   {"type":"stage", ...}   each step as it starts (planning, writing 4 of 9, photos, check)
 *   {"type":"result", ...}  the finished answer, same fields as the plain JSON response
 *   {"type":"error","error":{code,message,requestId,...}}  when it fails after it started
 * Stages carry step names and counts only, never prompt or deck content.
 */
export const NDJSON = "application/x-ndjson";

export const wantsStream = (request: Request) => (request.headers.get("accept") ?? "").includes(NDJSON);

type Send = (event: Record<string, unknown>) => void;

export function streamResponse(
  requestId: string,
  work: (send: Send) => Promise<Record<string, unknown>>,
  onError: (code: string) => Promise<{ refunded?: boolean }> = async () => ({})
): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const write = (event: Record<string, unknown>) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false; // the browser went away (cancelled); the work just finishes quietly
        }
      };
      try {
        const result = await work((event) => write({ type: "stage", ...event }));
        write({ type: "result", ...result });
      } catch (error) {
        const e = routeError(error, requestId);
        const extra = await onError(e.code).catch(() => ({ refunded: false }));
        write({ type: "error", error: { code: e.code, message: e.message, requestId, ...(e.retryAfterSeconds ? { retryAfterSeconds: e.retryAfterSeconds } : {}), ...(extra.refunded ? { refunded: true } : {}) } });
      } finally {
        if (open) controller.close();
      }
    }
  });
  return new Response(body, { headers: { "content-type": `${NDJSON}; charset=utf-8`, "cache-control": "no-store", "x-request-id": requestId } });
}
