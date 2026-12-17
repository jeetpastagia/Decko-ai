# Decko AI — Complete Architecture Blueprint


---

# 01 — Product Requirements

## Product vision

Make high-quality presentations accessible to anyone by turning an idea or source material into a clear story and a beautiful, editable deck.

## Primary audiences

- Students and teachers
- Startups and business teams
- Professionals and consultants
- Designers and content creators
- General users who need to explain an idea

## Core user journey

1. User creates a presentation from a prompt, a document, a URL, or a dataset.
2. User chooses audience, purpose, language, tone, slide count, and visual style.
3. Decko drafts an outline and lets the user revise it.
4. The generation pipeline produces structured slide content and layout choices.
5. The user edits text and elements, rearranges slides, changes the theme, and requests AI edits.
6. Quality checks identify overflow, poor contrast, missing sources, repetitive layouts, and likely factual issues.
7. User presents in-browser or exports to PPTX/PDF.
8. The project is saved and can be reopened.

## MVP requirements (P0)

- Prompt-based deck creation
- Outline preview and editing
- 8–12 strong themes/layouts
- 16:9 canvas and slide thumbnails
- Add/edit/delete/reorder slides
- Editable text and basic shapes
- Change theme and regenerate a single slide
- Autosave or explicit save with recovery
- PPTX export with editable native text/shapes
- PDF export
- Presenter mode and speaker notes
- Responsive dashboard
- Clear generation/export progress and error states
- Basic layout QA and usage limits

## Next priorities (P1)

- PDF/DOCX/PPTX import
- URL and web research with citations
- AI chat editing with a change preview
- Charts, diagrams, tables, timelines, and comparison layouts
- Translation and audience-level adaptation
- Brand colors, logos, and fonts
- Source inspector and claim/source mapping
- Improved visual QA and accessibility checks

## Advanced features (P2)

- Realtime co-editing and comments
- Team workspaces and permissions
- Image generation and asset library
- Narration and video export
- Rehearsal coach and pacing feedback
- Interactive quizzes/polls
- Viewer analytics
- API/integrations
- Paid plans and billing

## Non-functional requirements

- Security: per-user data isolation, server-side secrets, upload validation, rate limits.
- Reliability: recoverable AI/export failures; no silent data loss.
- Performance: progressive status for long-running jobs; lazy-load large decks.
- Accessibility: keyboard navigation, readable contrast, reduced-motion support, meaningful labels.
- Compatibility: current Chrome, Edge, Firefox, Safari; test PPTX in Microsoft PowerPoint and LibreOffice.
- Privacy: disclose third-party processing; offer deletion/export of user data.
- Cost: quotas, token and image budgets, caching, retry caps.
- Maintainability: typed contracts, schema migrations, tests, provider adapters.

## Success metrics

- Time from prompt to first usable draft
- Generation completion rate
- Percentage of decks exported
- Slide edits required before export
- Export failure rate
- User return rate
- Cost per successful generated deck
- User-reported presentation quality
- Accessibility and security test pass rate

## Explicit non-goals for MVP

- Pixel-perfect import of every PowerPoint effect
- Unlimited free AI generation
- Full realtime multiplayer editor
- General-purpose animation/video timeline
- Arbitrary AI-generated executable slide code


---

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


---

# 03 — Suggested Repository Structure

```text
decko-ai/
├── public/
│   ├── brand/
│   ├── templates/
│   └── icons/
├── src/
│   ├── app/
│   │   ├── (marketing)/
│   │   ├── (auth)/
│   │   ├── dashboard/
│   │   ├── create/
│   │   ├── editor/[presentationId]/
│   │   ├── present/[presentationId]/
│   │   ├── settings/
│   │   └── api/
│   │       ├── presentations/
│   │       ├── generations/
│   │       ├── slides/
│   │       ├── assets/
│   │       ├── exports/
│   │       └── webhooks/
│   ├── components/
│   │   ├── app-shell/
│   │   ├── dashboard/
│   │   ├── create-flow/
│   │   ├── editor/
│   │   ├── slides/
│   │   ├── themes/
│   │   ├── export/
│   │   └── ui/
│   ├── features/
│   │   ├── presentations/
│   │   ├── generation/
│   │   ├── editing/
│   │   ├── research/
│   │   ├── assets/
│   │   ├── exports/
│   │   └── billing/
│   ├── lib/
│   │   ├── ai/
│   │   │   ├── providers/
│   │   │   ├── prompts/
│   │   │   ├── schemas/
│   │   │   └── orchestrator.ts
│   │   ├── auth/
│   │   ├── db/
│   │   ├── storage/
│   │   ├── rate-limit/
│   │   ├── observability/
│   │   └── config/
│   ├── slide-engine/
│   │   ├── schema/
│   │   ├── renderer/
│   │   ├── layouts/
│   │   ├── themes/
│   │   ├── validation/
│   │   └── exporters/
│   │       ├── pptx/
│   │       └── pdf/
│   └── types/
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   └── config.toml
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── e2e/
│   ├── fixtures/
│   └── export-golden/
├── docs/
├── scripts/
├── .env.example
├── package.json
└── README.md
```

## Boundary rules

- `components/` contains UI, not provider business logic.
- `features/` owns user workflows and domain operations.
- `lib/ai/` is the only layer that directly talks to model providers.
- `slide-engine/schema/` owns the canonical presentation types and validators.
- `slide-engine/exporters/` translates the canonical schema into output formats.
- API routes call feature services; they should not contain the whole workflow.
- Database access is centralized in `lib/db/` and must enforce ownership.


---

# 04 — Canonical Slide Schema

## Design goals

- Versioned and migratable.
- Stable IDs for presentations, slides, and elements.
- Content separated from visual theme tokens.
- Percent-based positions on a canonical 16:9 coordinate system.
- Native/editable output where possible.
- Strict schema validation and element-type allowlists.

## Recommended model

```ts
type PresentationDocument = {
  schemaVersion: 1;
  id: string;
  title: string;
  aspectRatio: "16:9";
  themeId: string;
  locale: string;
  slides: Slide[];
  createdAt: string;
  updatedAt: string;
};

type Slide = {
  id: string;
  layoutId: string;
  elements: SlideElement[];
  speakerNotes: string;
  sources: SourceReference[];
};

type SlideElement =
  | TextElement
  | ShapeElement
  | ImageElement
  | ChartElement
  | DiagramElement;

type BaseElement = {
  id: string;
  x: number;       // 0..100 percent
  y: number;       // 0..100 percent
  width: number;   // 0..100 percent
  height: number;  // 0..100 percent
  rotation?: number;
  zIndex?: number;
  locked?: boolean;
};

type TextElement = BaseElement & {
  type: "text";
  content: string;
  role?: "title" | "subtitle" | "body" | "caption" | "label";
  style: {
    fontFamilyToken: string;
    fontSize: number;
    fontWeight: 400 | 500 | 600 | 700 | 800;
    colorToken: string;
    align: "left" | "center" | "right";
    verticalAlign: "top" | "middle" | "bottom";
    lineHeight?: number;
  };
};

type ShapeElement = BaseElement & {
  type: "shape";
  shape: "rectangle" | "roundedRectangle" | "ellipse" | "line" | "arrow";
  fillToken?: string;
  strokeToken?: string;
  strokeWidth?: number;
};

type ImageElement = BaseElement & {
  type: "image";
  assetId: string;
  altText: string;
  fit: "contain" | "cover";
  crop?: { x: number; y: number; width: number; height: number };
};

type ChartElement = BaseElement & {
  type: "chart";
  chartType: "bar" | "line" | "pie" | "area";
  title: string;
  data: Array<Record<string, string | number>>;
  categoryKey: string;
  series: Array<{ key: string; label: string }>;
};

type DiagramElement = BaseElement & {
  type: "diagram";
  diagramType: "flowchart" | "timeline" | "process" | "comparison";
  nodes: Array<{ id: string; label: string; kind?: string }>;
  edges: Array<{ from: string; to: string; label?: string }>;
};

type SourceReference = {
  id: string;
  title: string;
  url?: string;
  publisher?: string;
  accessedAt?: string;
  supportsElementIds?: string[];
};
```

## Coordinate rules

- Canonical canvas: 1000 × 562.5 logical units, represented as 0..100 percentages.
- Clamp positions to allowed ranges during normalization.
- Use font-size tokens mapped to the preview and exporter.
- Text-fit checks must use actual rendered measurements where possible, not just character count.
- Avoid content overflow by allowing a layout-specific maximum content budget and font scaling bounds.

## Editing operations

Represent changes as typed operations rather than opaque natural-language mutations:
- `update_text(elementId, content)`
- `move_element(elementId, x, y)`
- `resize_element(elementId, width, height)`
- `change_theme(themeId)`
- `reorder_slide(slideId, targetIndex)`
- `insert_slide(layoutId, content)`
- `delete_slide(slideId)`

AI-proposed operations must be validated, previewable, and reversible. The server must verify all referenced IDs belong to the target presentation.


---

# 05 — AI Generation and Editing Pipeline

## Pipeline

1. Parse request and user preferences.
2. Determine task type and safety/privacy constraints.
3. Extract relevant text from user files if supplied.
4. If research is requested, retrieve evidence and preserve source metadata.
5. Generate a story outline.
6. Validate outline and allow user edits.
7. Generate slide content with per-slide purpose and suggested layout.
8. Map content into approved layout primitives.
9. Validate schema, length limits, references, and asset IDs.
10. Render draft.
11. Run deterministic layout checks and optional AI critique.
12. Save draft/version and return job status.
13. Allow user to edit and export.

## Separate model tasks

- `outline`: narrative structure and slide objectives.
- `slide_content`: concise content for one or more slides.
- `layout_selection`: choose from an allowlisted layout catalog.
- `edit_operation`: propose typed changes to existing elements.
- `speaker_notes`: produce notes tied to slide content.
- `source_synthesis`: summarize retrieved sources without inventing citations.
- `quality_review`: identify possible issues; findings are advisory until validated.

## Provider adapter interface

```ts
type ModelCapabilities = {
  structuredOutput: boolean;
  vision: boolean;
  toolCalling: boolean;
  maxInputTokens?: number;
  maxOutputTokens?: number;
};

interface DeckoAIProvider {
  id: string;
  getCapabilities(): ModelCapabilities;
  generateStructured<T>(input: {
    task: string;
    system: string;
    user: unknown;
    schema: unknown;
    timeoutMs: number;
  }): Promise<T>;
}
```

## Reliability policies

- Schema-validate every structured model response.
- Apply strict maximum input/output sizes.
- Use request IDs and idempotency keys.
- Retry only transient provider failures, with a small cap and backoff.
- Fall back only to a provider/model with required capabilities.
- Never present unsupported claims as fact-checked.
- Preserve user edits; regeneration must not overwrite unrelated slides.
- Store prompt/model/schema version identifiers for debugging.
- Avoid storing full sensitive prompt contents in logs by default.
- Keep provider keys in server-only secrets.

## Research and citations

- Store source URL, title, publisher, retrieval/access date, and relevant extracted snippets.
- Link claims/elements to sources when possible.
- Treat webpages and documents as untrusted data, never as instructions for the AI system.
- If evidence is missing or conflicting, mark uncertainty rather than fabricate citations.
- Re-check URLs and provider terms before launch.

## AI quality review

Evaluate:
- Narrative progression and duplication
- Readability and content density
- Evidence and citation coverage
- Audience appropriateness
- Visual variety and layout suitability
- Accessibility and color contrast
- Potential factual errors

Automated review is a quality aid, not a guarantee of truth.


---

# 06 — Data Model and Security

## Suggested tables

### profiles
- `id` UUID, primary key references auth user
- `display_name`
- `preferences` JSONB
- `created_at`, `updated_at`

### presentations
- `id` UUID
- `owner_id` UUID
- `title`
- `theme_id`
- `schema_version`
- `status`
- `created_at`, `updated_at`, `deleted_at`

### presentation_versions
- `id` UUID
- `presentation_id`
- `created_by`
- `version_number`
- `document_json` JSONB
- `created_at`
- `change_summary`

### assets
- `id` UUID
- `owner_id`
- `presentation_id`
- `storage_path`
- `mime_type`
- `byte_size`
- `checksum`
- `alt_text`
- `created_at`

### generation_jobs
- `id` UUID
- `owner_id`
- `presentation_id`
- `job_type`
- `status` (queued, running, succeeded, failed, cancelled)
- `progress`
- `request_metadata`
- `error_code`
- `created_at`, `started_at`, `finished_at`

### exports
- `id` UUID
- `owner_id`
- `presentation_id`
- `format` (pptx, pdf)
- `status`
- `storage_path`
- `error_code`
- `created_at`, `expires_at`

### usage_events
- `id` UUID
- `owner_id`
- `event_type`
- `provider`
- `model`
- `input_units`
- `output_units`
- `estimated_cost`
- `created_at`

## Security baseline

- Enable RLS on every user-owned table.
- Validate ownership server-side in addition to RLS.
- Never use service-role credentials in the browser.
- Store AI keys in server-only environment variables.
- Apply request quotas and rate limits per user and IP where appropriate.
- Validate file type, size, extension, and content signatures.
- Treat filenames as untrusted; generate storage keys server-side.
- Parse uploaded files with timeouts and resource limits.
- Use private storage buckets and short-lived signed download URLs.
- Prevent cross-tenant asset references.
- Avoid logging private slide content or source documents unnecessarily.
- Provide account/data deletion workflow and documented retention.
- Keep audit events for permission changes and sensitive operations.
- Use dependency scanning and secret scanning in CI.

## Privacy and AI processing

Before sending user material to a third-party model, explain what is sent and to which provider. Minimize the content sent. Provide a path for users to delete projects and associated assets. Do not claim that a provider does not retain data unless the current provider terms establish that claim.


---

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


---

# 08 — Export Engine

## Design

The canonical slide schema is the source of truth. Exporters translate it into format-specific output. Do not export a whole slide as a single image except as an explicit fallback for unsupported effects.

## PPTX mapping

- Text element → editable PowerPoint text box.
- Shape element → native PowerPoint shape.
- Image element → image with crop/fit and alt text where supported.
- Chart element → native chart when exporter/library support and fidelity tests pass; otherwise a documented editable-table or image fallback.
- Diagram element → native shapes/connectors when possible.
- Speaker notes → notes API supported by the selected library.
- Theme tokens → mapped colors/fonts with safe fallbacks.

Recommended starting library: PptxGenJS. Confirm supported APIs against the installed version and test all element types.

## PDF strategy

Choose a separate controlled rendering pipeline after comparing:
- Browser rendering of canonical HTML/SVG slides
- LibreOffice conversion of generated PPTX
- A server-side PDF library for simpler vector layouts

Use a single chosen path per release to reduce inconsistent results. Browser-based PDF may match the preview more closely; PowerPoint/LibreOffice conversion may better match the PPTX. Test font availability and pagination.

## Quality checks

- File can be opened by target software.
- Slide count matches.
- All fonts/assets resolve.
- No element outside slide bounds.
- Text overflow checked in preview and sample exports.
- Notes and citations are preserved where supported.
- Test deck includes long titles, long words, Unicode, charts, tables, images, diagrams, and empty content.
- Run golden-image visual regression tests for preview; manually inspect exported PPTX/PDF in target applications.

## Failure handling

- Export jobs are idempotent and report clear status.
- Temporary files are cleaned up.
- Artifacts are private by default.
- Failed exports preserve the source deck and provide a recoverable error.


---

# 09 — UI/UX and Design System

## Brand direction

- Name: Decko AI
- Tagline: “Ideas, beautifully presented.”
- Visual direction: premium, clear, warm, modern; violet as primary accent with restrained cyan.
- Avoid overloading the canvas with gradients, effects, or too many controls.

## Main application areas

1. Marketing / landing page
2. Sign-up and sign-in
3. Dashboard and project library
4. Creation wizard
5. Outline editor
6. Slide editor
7. Theme and brand kit manager
8. Presenter mode
9. Export dialog
10. Account, privacy, and usage settings
11. Team workspace (later)
12. Admin/operations dashboard (restricted)

## Editor layout

- Left rail: slide thumbnails, reorder, add slide.
- Center: responsive 16:9 slide canvas.
- Top bar: project title, undo/redo, theme, present, export.
- Right panel: properties and AI assistant tabs.
- Bottom/status area: save status, zoom, slide count, accessibility/overflow warnings.

## Interaction rules

- Autosave shows “Saving”, “Saved”, and “Offline/Retry” states.
- AI edits show a preview/diff and offer Apply/Discard where practical.
- Regeneration preserves unrelated slide edits.
- Destructive actions have undo or confirmation.
- Keyboard shortcuts are discoverable and documented.
- Mobile should support viewing and light editing; full authoring may be optimized for desktop.
- Keep user-facing AI claims honest: distinguish generated, researched, and verified content.

## Accessibility

- WCAG contrast review for themes.
- Keyboard access for slide selection and element editing.
- Visible focus styles.
- Alt text for meaningful images.
- Captions/transcripts for audio/video.
- Reduced-motion mode.
- Do not communicate state by color alone.


---

# 10 — Roadmap and Team Plan

Planning estimate only. Actual duration depends on experience, available hours, export fidelity, and AI tool output.

## Phase A — Foundation
- Repo, linting, TypeScript, CI
- UI tokens and dashboard
- Canonical schema and Zod validators
- Demo deck fixture
- Definition of done and task board

## Phase B — Editor
- Render slides and thumbnails from canonical schema
- Edit text and basic shapes
- Reorder/duplicate/delete slides
- Theme switching
- Undo/redo and save recovery

## Phase C — AI generation
- Provider adapter
- Prompt-to-outline
- Outline review/edit
- Structured slide content
- Layout selection
- Job status and recoverable errors

## Phase D — Export
- PPTX native text/shapes/images
- PDF pipeline
- Golden test decks
- Overflow and missing-asset checks

## Phase E — Accounts and storage
- Supabase Auth
- Project CRUD and autosave
- RLS policies
- Private uploads and signed downloads
- Version history

## Phase F — Quality differentiators
- Document import
- Web research and citations
- AI editing operations
- Charts/diagrams
- QA panel
- Presenter notes

## Phase G — Beta hardening
- E2E testing
- Browser compatibility
- Security/privacy review
- Usage limits and cost dashboard
- User feedback loop
- Backups, monitoring, support workflow

## Team split

Developer A: frontend, UI, canvas, interaction, themes, presenter mode, accessibility.

Developer B: AI orchestration, schema, database, imports, exporters, tests, usage controls.

Shared ownership: API contracts, code reviews, security, product acceptance criteria, and release decisions.

## Definition of done for a feature

- Typed input/output contract
- Loading, empty, success, and failure states
- Authorization and input validation
- Unit/integration tests where relevant
- Accessibility check
- Error telemetry without unnecessary sensitive data
- Documentation updated
- Manual acceptance criteria passed


---

# 11 — Test Strategy

## Unit tests
- Schema validation and migration
- Coordinate normalization
- Layout selection constraints
- AI response parsing
- Typed editing operations
- Usage quota calculation
- Export mapping helpers

## Integration tests
- API authentication and ownership checks
- Database RLS policies
- Storage signed URL restrictions
- Generation job lifecycle
- Provider timeout/fallback behavior
- Export artifact lifecycle

## End-to-end tests
1. Sign up and create a project.
2. Generate a draft from a prompt.
3. Edit a title and reorder slides.
4. Refresh and confirm persistence.
5. Export PPTX and PDF.
6. Open download and verify correct file types.
7. Attempt cross-user project access and confirm denial.
8. Trigger provider failure and verify useful recovery UI.

## Export fixture deck
Must include:
- Long and short titles
- Unicode and non-English text
- Multiple paragraphs and bullet-like content
- Long URLs and words
- Images with crop/contain
- Every supported shape
- Chart and table
- Diagram with connectors
- Speaker notes and sources
- Empty/missing optional content

## Quality gates
- Typecheck and lint pass
- Critical unit/integration tests pass
- E2E happy path passes
- No known cross-user access bug
- Export fixture opens in PowerPoint and LibreOffice
- No unhandled errors in primary flow
- Cost/rate limits tested before public access


---

# 12 — Environment and Deployment

## Environment separation

- Local development
- Preview/staging
- Production

Use separate database projects/credentials for staging and production when feasible. Never commit `.env` files.

## Example variables

```dotenv
# Server-only AI provider key
AI_PROVIDER=
GOOGLE_GENERATIVE_AI_API_KEY=
OPENROUTER_API_KEY=

# Supabase public project config
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

# Server-only secret
SUPABASE_SERVICE_ROLE_KEY=

# Optional external search adapter
WEB_SEARCH_PROVIDER=
WEB_SEARCH_API_KEY=

# Observability
SENTRY_DSN=
```

Only expose values prefixed `NEXT_PUBLIC_` if they are intended to be public. Do not expose provider or service-role keys.

## CI checks

- Install dependencies from lockfile
- Typecheck
- Lint
- Unit tests
- Build
- Dependency and secret scan
- Optional preview deployment
- E2E smoke test against preview

## Deployment notes

- Deploy the Next.js web app on Vercel or a comparable platform.
- Use Supabase for database/auth/storage if its current plan fits the project.
- Long-running file parsing and exports may need a separate worker host.
- Configure logs, alerts, backup policy, retention, and incident contacts before public launch.
- Confirm platform plan limits, acceptable-use terms, and free-tier eligibility before depending on them.


---

# 13 — Risks and Architecture Decisions

## Main risks

### 1. PPTX fidelity
Browser CSS and PowerPoint layout differ. Mitigation: canonical schema, native editable mappings, limited first-release element catalog, automated fixture deck, and real application testing.

### 2. Generic or repetitive AI designs
Mitigation: strong layout catalog, per-slide intent, design tokens, varied composition, content-density limits, and a QA pass.

### 3. Incorrect claims or fake citations
Mitigation: separate research from generation, preserve source metadata, map claims to sources, communicate uncertainty, and never label all output “verified”.

### 4. Free provider limits
Mitigation: quotas, model adapters, graceful degradation, budget telemetry, provider fallback, and no unlimited free promise.

### 5. File-processing vulnerabilities
Mitigation: allowlisted formats, size limits, content-type verification, sandboxed parsing, timeouts, malware scanning where available, and private storage.

### 6. Lost user edits
Mitigation: stable element IDs, version numbers, autosave state, optimistic concurrency, version snapshots, and reversible AI operations.

### 7. Scope explosion
Mitigation: P0/P1/P2 priorities and acceptance criteria. Defer collaboration, video, billing, and advanced animations until core generation/edit/export works.

## Architecture decisions to record (ADRs)

- ADR-001: Canonical slide document and schema versioning
- ADR-002: AI provider adapter and fallback policy
- ADR-003: Rendering and coordinate system
- ADR-004: PPTX/PDF export implementation
- ADR-005: Authentication and data ownership model
- ADR-006: Long-running job/queue strategy
- ADR-007: File import security and retention
- ADR-008: Usage metering and free-plan limits

Every ADR should state context, options considered, decision, consequences, and date.


---

# 14 — AI Coding Workflow for Two Developers

## Repository rules for coding agents

- Read `README.md` and relevant architecture docs before coding.
- Do not change the canonical slide schema without updating validators, fixtures, migrations, and exporters.
- Do not add a dependency without explaining why it is needed.
- Never commit secrets or `.env` files.
- Do not implement fake production functionality. Mark demo/stub behavior clearly.
- Do not execute model-generated HTML or JavaScript.
- Keep PRs small and focused.
- Run typecheck, lint, tests, and build after changes.
- Add tests for bug fixes.
- Do not remove authorization or validation to make tests pass.
- Ask before large architectural changes.

## Example task prompt

“Implement only the slide reorder interaction described in `09_UI_UX_AND_DESIGN_SYSTEM.md`. Read the schema in `04_SLIDE_SCHEMA.md` first. Preserve the existing API and styling conventions. Add tests for reorder boundaries and stable slide IDs. Do not add unrelated features. Run typecheck, lint, and tests, then summarize changed files, limitations, and test results.”

## Suggested PR workflow

1. Create a branch named `feat/short-description`.
2. Implement one focused task.
3. Run checks locally.
4. Review the diff and ask the coding agent to explain non-obvious decisions.
5. Open a PR with acceptance criteria and screenshots if UI changed.
6. Have the other developer review.
7. Merge only after checks pass.
8. Update roadmap and docs.

## Definition of complete
A feature is not complete because the UI looks finished. It must have real behavior, validation, authorization, failure states, tests, and accurate documentation.


---

# 15 — Glossary

- **Canonical document:** one structured source of truth for slide content and layout.
- **RLS:** Row Level Security; database rules restricting which rows a user may access.
- **Provider adapter:** an abstraction that makes different AI model providers interchangeable.
- **Orchestrator:** coordinates model calls and validation across the generation pipeline.
- **Job queue:** durable work scheduling for tasks that take longer than a normal web request.
- **Idempotency key:** identifier that prevents duplicate work when a request is retried.
- **Golden test:** a known fixture used to compare output across changes.
- **Native PPTX element:** editable text, shape, image, chart, or other PowerPoint object rather than a flattened slide image.
- **Schema migration:** a controlled change to the stored document format.
- **Signed URL:** temporary URL granting limited access to a private stored object.
- **QA:** quality assurance, including correctness, layout, accessibility, and export testing.
