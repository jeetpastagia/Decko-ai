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
