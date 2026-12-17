# Implementation roadmap — P0 MVP in sprints

Each sprint ends with something you can open and try. Status: ✅ done · 🟡 in progress · ⬜ not started.

| # | Sprint | Demo at the end | Status |
|---|---|---|---|
| 1 | Foundation: schema, themes, layouts, renderer, tests | Demo deck renders in 8 themes | ✅ |
| 2 | AI generation (Gemini): prompt → outline (editable) → slides | Type a topic, get a real AI deck | ✅ |
| 3 | Editor: edit text/shapes, add/delete/reorder/duplicate slides, undo/redo, speaker notes | Fully editable deck | ⬜ |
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

### Known issues
- Vitest occasionally fails every file with `Cannot read properties of undefined (reading 'config')` (a second copy of Vitest gets loaded). It is intermittent and not caused by app code; re-running `npm test` passes. Root cause not found yet.
- Rate limiting is in-memory per server instance (replaced by DB quotas in Sprint 6).
- Generation is synchronous (one request per step). Fine for ≤12 slides; a DB-backed job table comes with Supabase in Sprint 5 (ADR-006).
