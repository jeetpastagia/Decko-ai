# 07 — API Contracts

All routes require authentication except public marketing pages and intentionally public shared presentations. Every endpoint validates input with a schema and verifies resource ownership.

## Presentation routes

- `POST /api/presentations`
  - Input: title, themeId, optional initial document.
  - Output: presentation ID and initial version.
- `GET /api/presentations`
  - Output: paginated list owned by the current user.
- `GET /api/presentations/:id`
  - Output: metadata and canonical slide document.
- `PATCH /api/presentations/:id`
  - Input: metadata patch; no arbitrary owner reassignment.
- `DELETE /api/presentations/:id`
  - Soft-delete or documented deletion workflow.

## Generation routes

- `POST /api/generations`
  - Input: presentationId, prompt, audience, purpose, tone, language, slideCount, researchMode.
  - Output: job ID and status URL.
- `GET /api/generations/:jobId`
  - Output: queued/running/succeeded/failed/cancelled, progress, safe error details.
- `POST /api/generations/:jobId/cancel`
  - Output: cancellation acknowledgement if cancellable.

## Slide routes

- `PATCH /api/presentations/:id/slides/:slideId`
  - Input: typed patch or operation list, expectedVersion.
- `POST /api/presentations/:id/slides`
  - Input: layoutId and insertion position.
- `POST /api/presentations/:id/slides/:slideId/regenerate`
  - Input: instruction, preserveElements, expectedVersion.
- `POST /api/presentations/:id/operations`
  - Input: typed operation list; validate every target ID.

## Import, assets, export

- `POST /api/imports` — create an import job for an allowed file.
- `POST /api/assets/upload-url` — request a constrained signed upload URL.
- `POST /api/presentations/:id/exports` — create PPTX/PDF export job.
- `GET /api/exports/:exportId` — status and authorized download URL.
- `DELETE /api/assets/:assetId` — delete asset after ownership check.

## Error envelope

```json
{
  "error": {
    "code": "GENERATION_RATE_LIMITED",
    "message": "You've reached the current generation limit.",
    "requestId": "opaque-request-id",
    "retryAfterSeconds": 60
  }
}
```

Do not return stack traces, provider secrets, internal prompts, or raw private document content in errors.

## Concurrency and idempotency

- Mutations accept an expected document/version number to avoid lost updates.
- Generation/export creation accepts an idempotency key.
- Job status polling is rate-limited.
- Use pagination and maximum payload sizes.
