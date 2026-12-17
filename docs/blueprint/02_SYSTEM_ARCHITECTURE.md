# 02 — System Architecture

## High-level logical view

```mermaid
flowchart TB
  U[User / Browser] --> WEB[Next.js Web App]
  WEB --> API[Authenticated Application API]
  API --> AUTH[Supabase Auth]
  API --> DB[(PostgreSQL)]
  API --> STORE[Private Object Storage]
  API --> JOBS[Generation / Export Job Coordinator]
  JOBS --> ORCH[AI Orchestrator]
  ORCH --> ROUTER[Model Provider Router]
  ROUTER --> MODEL1[AI Provider A]
  ROUTER --> MODEL2[AI Provider B]
  ORCH --> RESEARCH[Search / Retrieval Adapter]
  ORCH --> QA[Schema + Content + Layout QA]
  JOBS --> RENDER[Slide Renderer]
  RENDER --> PPTX[PPTX Exporter]
  RENDER --> PDF[PDF Export Pipeline]
  PPTX --> STORE
  PDF --> STORE
  API --> OBS[Logs / Metrics / Error Monitoring]
  JOBS --> OBS
```

## Main subsystems

### Web application
- Dashboard, create flow, outline planner, slide editor, theme picker, presenter, export dialog, account/settings.
- Never contains provider secrets.
- Calls authenticated APIs and renders structured slide documents.

### Application API
- Validates session and resource ownership.
- Applies quotas/rate limits.
- Validates request and document schemas.
- Creates jobs and returns job IDs for long-running work.
- Issues signed links for private downloads when appropriate.

### AI orchestrator
- Classifies task: outline, generation, rewrite, slide edit, source research, translation, QA.
- Uses provider adapters and capability metadata.
- Supplies bounded prompts and structured output schemas.
- Validates and normalizes responses.
- Retries only transient errors, with bounded retry policy.
- Saves prompt/model/version metadata needed for debugging without logging private document contents by default.

### Slide renderer
- Converts canonical slide schema into HTML/SVG preview.
- Uses layout primitives and design tokens.
- Supports responsive preview and element selection.
- Does not execute user-provided or model-generated code.

### Export service
- Reads canonical schema and asset references.
- Maps supported elements to native PowerPoint objects.
- Produces PDF through a separate controlled renderer.
- Validates file output, dimensions, fonts, asset references, and basic overflow.
- Stores export artifacts privately and expires temporary artifacts according to retention policy.

### Data layer
- PostgreSQL for metadata and slide documents.
- Object storage for uploaded documents, images, and exports.
- RLS and server-side authorization checks.
- Version snapshots and migration strategy for schema changes.

## Deployment topology

### MVP
- Next.js app and API deployed together.
- Supabase hosted database/auth/storage.
- Synchronous requests only for short operations.
- For longer jobs, use a database-backed job table with polling; avoid relying on a single short serverless request.

### Growth
- Add queue + worker process for generation, document parsing, image processing, and export.
- Add job retries, dead-letter handling, idempotency keys, and concurrency caps.
- Separate CPU/memory-intensive document and PDF processing from the web request path.

## Trust boundaries
- Browser to API: untrusted input.
- API to model providers: potentially sensitive content leaves system; disclose and minimize.
- Uploaded documents: untrusted; parse in constrained environments.
- Model output: untrusted; schema-validate and sanitize.
- Export artifact: validate before download.
