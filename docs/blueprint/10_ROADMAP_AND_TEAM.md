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
