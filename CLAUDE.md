# Decko AI — instructions for Claude Code

AI presentation web app: prompt → outline → editable slides → present → PPTX/PDF export.
Solo developer who prompts Claude Code and reviews; explain choices in plain language and lead with a recommendation.

## Source of truth
- Blueprint: `docs/blueprint/` (01–15). Same content as `docs/Decko_AI_Complete_Architecture.md`.
- Decisions: `docs/technical-decisions.md`. Plan + status: `docs/implementation-roadmap.md` — update it at the end of each sprint.
- `docs/MASTER_PROMPT.md` is the original brief; we follow it phase-by-phase in sprints, not in one autonomous pass.

## Agreed decisions (2026-12-17)
- AI provider: Google Gemini behind the `DeckoAIProvider` adapter (swappable; Claude possible later).
- Database/auth/storage: Supabase cloud (free project), RLS on every user table.
- Scope: P0 MVP in 6 sprints (see roadmap). Sign-in: email/password only for now.
- UI: keep the existing dashboard CSS in `src/app/globals.css`; use Tailwind for new components. No shadcn yet.
- **As soon as v1 is deployed (end of Sprint 6), before any v2 work:** create `version-released/v1/` (sprint-report PDF covering every sprint, release notes, setup guides, screenshots) and tag `v1.0`. Don't copy the code into a folder. Details in the roadmap.
- **v2 = "Motion"** (decided 2026-12-19): AI-directed cinematic transitions first, then 3D. Must degrade gracefully on older laptops and respect reduced motion. See roadmap.

## Architecture rules
- `src/slide-engine/schema` is the canonical, versioned slide format (Zod). Changing it means updating validators, fixtures, tests and exporters together.
- The AI never positions elements: it picks an allowlisted `layoutId` and returns `SlideContent`; `src/slide-engine/layouts` builds elements.
- Text renders as React text nodes. Never render or execute model-generated HTML/JS.
- Colours/fonts are theme tokens (`src/slide-engine/themes`); every theme must pass the WCAG contrast test.
- Font size unit: 1/1000 of slide width (renderer: `fontSize * 0.1cqw`; PPTX: `fontSize * 0.96` pt).
- Provider keys and the Supabase service-role key are server-only. Never `NEXT_PUBLIC_` them.
- API errors use the envelope `{ error: { code, message, requestId } }`; no stack traces.
- CSS: hand-written styles must be inside `@layer base` or `@layer components` in globals.css (ADR-014) — unlayered CSS overrides Tailwind utilities.
- Number inputs in the UI use `components/ui/NumberField` (draft-while-typing); colours use `components/ui/ColorPicker` (theme tokens + custom hex).
- Fonts users can pick are allowlisted in `slide-engine/fonts.ts`. A new font needs an entry there plus a next/font loader in `app/layout.tsx` with options written out in full (no spread). List markers come only from `slide-engine/lists.ts` (`listMarker`).
- Exports: anything new in the schema must be handled in `features/export/pptx.ts` (`planDeck`, with a test). The PDF comes free from the renderer via `/print`.
- Presenting: `/present` (audience) and `/present/notes` (speaker) share state through `features/present/state.ts` and BroadcastChannel. Keep the reducer pure.
- Accounts: deck data goes through `/api/presentations/*` (`lib/api/with-user.ts`: auth via `getClaims`, owner filter, same-site check, rate limit) and `features/presentations/repository.ts` (Zod-validated, revision-checked). Never query Supabase tables directly from the browser. Schema changes = a new numbered file in `supabase/migrations/`, with RLS on every table.
- Health checks live in `features/quality/health-check.ts` (pure, unit-tested). Text overflow is measured by `components/editor/OverflowProbe.tsx`.
- No dead buttons: unbuilt features are disabled and labelled "Soon".
- AI code lives in `src/lib/ai/` and is the only code that talks to model providers. Every model response is Zod-validated; correctness rules (no invented stats, slide order, layout positions, length budgets) are enforced in `fit-content.ts`/`orchestrator.ts`/`prompt-plan.ts` (headings and charts fixed in the prompt), not only in prompts. Bump `PROMPT_VERSION` when prompts change. Every generated deck passes Render → Inspect → Repair → Validate (`features/quality/inspect.ts`, `lib/ai/repair.ts`, ADR-045): body text ≥ `BODY_MIN`, no mid-word breaks. **Owner's rule (ADR-046): never shorten, cut or move content to the notes to fit a box** — only switch to a roomier layout; thin slides are refilled from the outline. Stock photos are chosen by `lib/ai/photo-pick.ts` (ADR-046): ranked in code (no photos of text/signs, frame shape, no repeats), then one `photo_look` vision call picks or rejects; summary slides get no stock photo. Facts (numbers, dates, names) are tracked by `features/research/facts.ts` (ADR-047): checked against research, files, prompt and outline; sources added, a source line shown (`slide-engine/source-line.ts`), unverified facts flagged in the Check tab — never changed. Code slides (`slide-engine/code.ts`, `TextElement.code`) only in technical decks with real code; card icons from `slide-engine/icons.ts` (ADR-048). No blank areas: split items are re-paired, layout switches build from the slide's own points; new objects go into free space (`features/editing/placement.ts`), eight resize handles (`resizeFrom`), Shrink to fit re-checks (ADR-049). Copilot changes are checked for new or dropped numbers and re-checked for scope in the browser (`features/copilot/safety.ts`); a failed slide batch is retried once then written from the outline; outline/slides routes stream progress as NDJSON; failed tries are refunded via migration 0009 (ADR-050). PDF export is built in code from JPEG pages (`features/export/pdf.ts`); private feedback goes through `/api/feedback` → `submit_feedback()` and the first-deck metric through `features/usage/first-deck.ts` (migration 0010, counts and error codes only); editor text colours are measured by `tests/unit/contrast-theme.test.ts` (ADR-052). Teaching decks (`lib/ai/teaching.ts`, ADR-053): worked-example layout, equations formatted and balanced by `slide-engine/formula.ts`, a few audience prompts, numbered sections; chart sources only if named by the user (`lib/ai/chart-notes.ts`); content morph keys (`formula`, `prompt`) must survive every step. Fixes stay general — never write topic-specific rules.
- Never log prompt text, topics or deck content — metadata only (task, model, ms, tokens).
- Every deck change goes through a typed `Operation` (`src/features/editing/operations.ts`) via the history reducer — never mutate a deck directly in components. New edit features = new operation + tests.

## Environment variables (`.env.local`, git-ignored)
- `GOOGLE_GENERATIVE_AI_API_KEY` — required for real generation. `AI_PROVIDER=mock` works offline with sample content.
- Optional: `GEMINI_MODEL` (default `gemini-flash-lite-latest`), `GEMINI_THINKING_LEVEL`, `AI_TIMEOUT_MS`.
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: accounts. Leave empty to run in browser-only mode. Setup: `docs/supabase-setup.md`. Never add the Supabase secret/service-role key unless a server-only admin feature truly needs it.
- `.env.example` must only ever contain empty values.

## Commands
- `npm run dev` — local app at http://localhost:3000
- `npm test` — Vitest unit tests (`tests/unit`)
- `npm run typecheck`, `npm run lint`, `npm run build`
- `npm run check` — all of the above; run before declaring a task done.
- Always run tests with `npm test`, never `npx vitest`. On Windows a lowercase drive letter in the working folder (`c:\`, as VS Code and Git Bash use) makes Vitest load twice, and every file fails with "reading 'config'" / "failed to find the runner". `scripts/vitest.mjs` upper-cases the drive letter first.

## Environment notes
- GitHub: https://github.com/jeetpastagia/Decko-ai — one branch per sprint/feature (`feat/...`), merged into `main` when checks pass.
- Windows; project lives at `C:\dev\decko-ai` (moved out of OneDrive on purpose — do not move it back).
- Never commit `.env*` files. Do not add a Claude co-author line to commits.
