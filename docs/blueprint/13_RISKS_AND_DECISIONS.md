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
