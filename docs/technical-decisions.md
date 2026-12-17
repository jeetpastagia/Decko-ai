# Technical decisions

Short ADRs. Format: context → decision → consequences. Dates are when agreed.

## ADR-001 — Canonical slide document (2026-12-17)
**Context:** Editor, AI, renderer and exporters must agree on one format (blueprint 04).
**Decision:** Zod schemas in `src/slide-engine/schema` are the source of truth; TS types are inferred from them. `schemaVersion: 1`. Positions are 0–100 percentages; font size is in 1/1000 of slide width. Additions to the blueprint: optional `style.listStyle` (`none | bullet | number`) so bullets export as native PowerPoint bullets.
**Consequences:** Any schema change needs a version bump/migration plus updated tests and fixtures.

## ADR-002 — AI provider: Gemini behind an adapter (2026-12-17)
**Context:** Free-first product; blueprint requires provider independence.
**Decision:** Start with Google Gemini (free tier) via a `DeckoAIProvider` adapter. Model output is schema-validated; the AI selects layouts and fills `SlideContent`, never raw coordinates or markup.
**Consequences:** Claude/OpenRouter can be added later as another adapter. Free-tier limits need quotas (Sprint 6).
**Update (Sprint 2):** Default model `gemini-flash-lite-latest` (measured ~1.6 s for a small request vs 48–400 s for `gemini-flash-latest` on the same key). Configurable via `GEMINI_MODEL` / `GEMINI_THINKING_LEVEL`. REST API called directly (no SDK); key sent in a header, never in URLs or logs.

## ADR-012 — AI content guards enforced in code (2026-12-17)
**Context:** In live tests the model invented statistics ("85%", labelled illustrative), mis-numbered batched slides, and used the closing layout mid-deck.
**Decision:** Never rely on prompts alone for correctness. Code enforces: stat slides only for numbers present in user-approved text; exact slide count per batch, mapped by order; bookend layouts by position; length budgets by trimming.

## ADR-003 — Rendering (2026-12-17)
**Decision:** React DOM renderer with absolute positioning and CSS container-query units (`cqw`) so slides scale identically at any size (thumbnails, editor, presenter). Unsupported element types (image/chart/diagram) render a labelled placeholder until their sprint.

## ADR-005 — Auth and data: Supabase cloud (2026-12-17)
**Decision:** Hosted Supabase (Postgres, Auth, Storage) with RLS on every user-owned table plus server-side ownership checks. Email/password sign-in first; Google sign-in later.

## ADR-009 — Styling (2026-12-17)
**Decision:** Keep the starter's hand-written dashboard CSS; use Tailwind v4 for new components. Defer shadcn/ui until we need complex primitives (dialogs, menus) in the editor.
**Reason:** The existing design is polished; rewriting it adds no user value now.

## ADR-010 — Fonts (2026-12-17)
**Decision:** `next/font/google` self-hosts Manrope, DM Sans, Inter and Source Serif 4 at build time (no runtime Google request). Themes reference them via CSS variables and name a PPTX fallback font.

## ADR-011 — Next.js 16 + Zod 4 (2026-12-17)
**Context:** The starter pinned Next 15 and Zod 3; `npm audit` reported a high-severity Zod memory-exhaustion issue (we validate untrusted AI/API input) and a PostCSS issue via Next 15.
**Decision:** Upgrade to Next 16 and Zod 4 while the codebase is small.

## ADR-013 — Custom colours (2026-12-18)
**Context:** Users asked for colours beyond the 7 theme tokens.
**Decision:** Additive, optional schema fields (no version bump; old decks stay valid): `TextStyle.customColor`, `ShapeElement.customFill`, `ShapeElement.customStroke`, each `#rrggbb`. A custom colour overrides the token and stays fixed when the theme changes; picking a theme colour clears it. The text panel warns when a colour fails WCAG contrast on the theme background (4.5:1, or 3:1 for text ≥ 32 units).
**Consequences:** Exporters (Sprint 4) must read `custom*` before the token.

## ADR-014 — CSS cascade layers (2026-12-18)
**Context:** Unlayered legacy rules (e.g. `button, textarea { font: inherit }`) beat every Tailwind utility, so editor buttons and inputs ignored their text sizes.
**Decision:** All hand-written CSS lives in `@layer base` (element rules) or `@layer components` (class rules); Tailwind utilities always win. Never add unlayered CSS.

## Open decisions
- ADR-004 PDF export path (browser print vs. LibreOffice vs. server PDF lib) — decide in Sprint 4 after fidelity tests.
- ADR-006 Long-running jobs — Sprint 2 uses synchronous requests (outline ≈ 2–7 s, slides in parallel batches ≈ 2–8 s). Move to a DB job table + polling with Supabase in Sprint 5.
- ADR-008 Free-plan usage limits — Sprint 6.
