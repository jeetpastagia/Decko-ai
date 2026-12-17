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
