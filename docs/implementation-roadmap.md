# Implementation roadmap — P0 MVP in sprints

Each sprint ends with something you can open and try. Status: ✅ done · 🟡 in progress · ⬜ not started.

| # | Sprint | Demo at the end | Status |
|---|---|---|---|
| 1 | Foundation: schema, themes, layouts, renderer, tests | Demo deck renders in 8 themes | ✅ |
| 2 | AI generation (Gemini): prompt → outline (editable) → slides | Type a topic, get a real AI deck | ✅ |
| 3 | Editor: edit text/shapes, add/delete/reorder/duplicate slides, undo/redo, speaker notes | Fully editable deck | ✅ |
| 4 | Present + export: presenter mode, PPTX (PptxGenJS), PDF | Present in browser; open file in PowerPoint | ⬜ |
| 5 | Accounts: Supabase auth, autosave, project library, version snapshots | Sign in, save, reopen | ⬜ |
| 6 | Hardening: usage limits, error states, Playwright E2E, deploy (Vercel) | Live shareable link | ⬜ |

After the MVP, P1 candidates: charts/diagrams, AI chat editing, document import, research + citations, translation, brand kits.

## Sprint 1 — done (2026-12-17)
- Project moved to `C:\dev\decko-ai`, own git repo; blueprint copied into `docs/`.
- Fixed starter: Tailwind was imported but not installed.
- Security: upgraded Next.js 15 → 16 and Zod 3 → 4 to clear 3 audit findings (2 high); `npm audit` now reports 0.
- `src/slide-engine/schema` — full canonical schema (text, shape, image, chart, diagram, sources) + normalizer.
- `src/slide-engine/themes` — 8 themes, all passing WCAG AA contrast checks.
- `src/slide-engine/layouts` — 7 layouts (title, section, bullets, two-column, quote, stat, closing) with content length budgets.
- `src/slide-engine/renderer/SlideRenderer.tsx` — scales to any size; text never rendered as HTML.
- Dashboard shows the demo deck with thumbnails, navigation, theme switcher, speaker notes. Unbuilt nav items are disabled "Soon".
- `/api/generate` returns the standard error envelope (still a placeholder until Sprint 2).
- Tests: 30 unit tests (schema, normalizer, layouts, themes/contrast, renderer).

## Sprint 2 — done (2026-12-17)
- `/create`: topic, audience, tone, language, slide count (3–12), theme → AI outline → edit outline (titles, points, reorder, add/delete) → AI slides. Cancel, elapsed time, retry, friendly errors, privacy notice (content goes to Google Gemini).
- `/deck`: shows the latest generated deck; theme change saved. Stored in this browser only (localStorage, re-validated on load) until Sprint 5.
- API: `POST /api/generations/outline`, `POST /api/generations/slides` (Zod-validated input, 64 KB cap, error envelope, per-IP rate limit).
- AI layer `src/lib/ai/`: provider adapter (Gemini REST + mock), prompts (versioned), orchestrator.
  - Model picks a layout + words; code builds geometry. Slides written in parallel batches of 4 with an exact-count schema, mapped by order.
  - Guards (enforced in code, not only prompts): text trimmed to layout budgets; big-number "stat" slides only when the number appears in the user's topic/outline (no invented statistics); "title" only first, "closing" only last; missing slides fall back to the approved outline.
- Live test with Gemini: 7-slide deck ≈ 7 s outline + 2–8 s slides.
- Tests: 49 unit tests (adds orchestrator, guards, rate limit, API routes with mock provider).

## Sprint 3 — done (2026-12-18)
- `/editor`: slide rail (thumbnails, drag or buttons to reorder, duplicate, delete, add by layout), canvas (select, drag to move, corner-resize, double-click/Enter to edit text in place, arrow-key nudge, Delete), properties panel (text: content, size, weight, font, list, alignment, colour token; shapes: type, fill, border/line; X/Y/W/H; bring forward/send backward), speaker notes, deck title, theme, insert text/rectangle/ellipse/line/arrow.
- Undo/redo (buttons + Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y), typing and dragging merged into single steps, 100-step limit.
- Autosave to this browser (600 ms debounce) with Saving / Saved / Not saved + Retry states; save-on-leave.
- Change a slide's layout while keeping its text and notes.
- AI "Rewrite this slide" with an optional instruction — only that slide changes; undoable. `POST /api/generations/slide`.
- Typed operations in `src/features/editing/operations.ts` (pure, ID-checked, bounds-normalised) — the same ops will back the server API (Sprint 5) and AI chat edits (P1).
- After generating, the create flow now opens the editor.
- Tests: 85 (adds operations, history, slideToContent, editor UI via Testing Library, regenerate API).

### Sprint 3 follow-up — editor panel fixes (2026-12-18)
- Fixed: buttons/inputs in the editor ignored their font sizes (legacy unlayered CSS overrode Tailwind; ADR-014).
- Fixed: size and X/Y/W/H boxes snapped while typing (clearing jumped to 8, "48" became "84"→200). New `NumberField` keeps a draft while typing, applies valid values live, reverts invalid ones on blur; size has −/+ and arrow-key steps.
- Fixed: cut-off fields (X/Y/W/H now a 2×2 grid; font select shows "Heading"/"Body").
- New: custom colours for text, shape fill and border (picker + hex box), clear selected-swatch check mark, duplicate theme swatches hidden, low-contrast warning (ADR-013).
- Verified in real Chromium via Playwright screenshots: size typing, custom colour, drag-to-move and corner-resize all work; no console errors.
- Tests: 92.

### Known issues
- Vitest occasionally fails every file with `Cannot read properties of undefined (reading 'config')` / "Vitest failed to find the runner" (the test file gets a second, uninitialised copy of Vitest). Intermittent, seen right after bursts of file changes; never reproducible on demand; not caused by app code. `npm run check` uses `test:ci`, which re-runs once — a genuinely failing test still fails both runs. Root cause not found yet.
- Rate limiting is in-memory per server instance (replaced by DB quotas in Sprint 6).
- Editor is desktop-first; on small screens the slide rail is hidden (prev/next buttons instead). Drag-to-move/resize is not in the unit tests (jsdom has no layout); verified with a Playwright script — becomes a proper E2E test in Sprint 6.
- Generation is synchronous (one request per step). Fine for ≤12 slides; a DB-backed job table comes with Supabase in Sprint 5 (ADR-006).
