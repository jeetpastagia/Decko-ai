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
