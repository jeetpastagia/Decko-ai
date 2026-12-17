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
