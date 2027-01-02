# Implementation roadmap — P0 MVP in sprints

Each sprint ends with something you can open and try. Status: ✅ done · 🟡 in progress · ⬜ not started.

| # | Sprint | Demo at the end | Status |
|---|---|---|---|
| 1 | Foundation: schema, themes, layouts, renderer, tests | Demo deck renders in 8 themes | ✅ |
| 2 | AI generation (Gemini): prompt → outline (editable) → slides | Type a topic, get a real AI deck | ✅ |
| 3 | Editor: edit text/shapes, add/delete/reorder/duplicate slides, undo/redo, speaker notes | Fully editable deck | ✅ |
| 4 | Present + export: presenter mode, PPTX (PptxGenJS), PDF | Present in browser; open file in PowerPoint | ✅ |
| 5 | Accounts: Supabase auth, autosave, project library, version snapshots | Sign in, save, reopen | ✅ |
| 6 | Hardening: usage limits, error states, Playwright E2E, deploy (Vercel) | Live shareable link | ✅ live at https://decko-ai.vercel.app |

## When v1 is done (right after Sprint 6 is deployed) — agreed with the owner 2026-12-18
1. **`version-released/v1/` folder** in the repo (not a copy of the code — git keeps that):
   - `Decko-AI-v1-sprint-report.pdf`: every sprint (goals, features, decisions/ADRs, tests, live checks, screenshots)
   - `RELEASE-NOTES.md`, setup guides (Supabase, deploy), key screenshots
2. **Git tag `v1.0`** on the deployed commit (permanent snapshot, downloadable as a zip on GitHub).

## Versions after 1.0 (plan agreed 2026-12-19; order v1.1 → v2 → v3 → v4 → v5 → v6)
Only v2's direction is fixed; later versions can be reordered. Rough total: 13–17 sprints.

### v1.1 — Polish (~1 sprint, can run alongside v2 once the owner has a domain)
- Own domain + real email (Resend SMTP), turn "Confirm email" back on.
- Read-only share links (view/present without an account).
- Templates (fills the "Soon" Templates button), Recent, Help & feedback.
- Fixes from first real users.

### v2 — "Motion" (Sprints 7–10 done)
Goal: something Gamma / NotebookLM don't have — **AI that directs the motion**. The user asks for "dynamic / cinematic / 3D" and the AI writes a *motion plan* for the whole deck (typed in the schema, like everything else).
- **First: cinematic transitions** — "Smart Morph" (elements glide/transform between slides), builds ordered to match the speaker notes, living animated themes. Smooth 60 fps (transform/opacity only). ~2 sprints.
- Then: 3D world mode (camera flights between slides) → interactive 3D objects / 3D charts.
- Devices: **mixed, including older laptops** — full effects on capable machines, an automatic lighter version on slow ones, calm fades when "reduce motion" is on.
- Exports: PPTX/PDF get a clean static version; the full motion lives on the web link.
- **Owner decisions (2026-12-19):** default style **Smooth**; builds — **AI decides per slide** (key slides step by step, simple slides at once; user can change any slide); control — **deck styles + per-slide edits** in a Motion tab, plus asking the AI in words. External 3D: **Three.js** (3D world) and **3D models** (free library + users' own `.glb` uploads, spinnable live — e.g. made in free **Blender** and exported as glTF .glb). A "Send to Decko" Blender add-on (needs personal access tokens) is a possible later extra (v5). Not now: Spline embeds; AI text-to-3D (paid, possible Pro feature later).
- **Sprints:** 7 motion engine (transitions, Smart Morph, builds, styles, Motion tab, device tiers) → 8 AI motion plan + builds synced to notes + living themes → 9 3D world mode (Three.js) → 10 3D models + uploads.

### v3 — "Complete" (plan agreed 2026-12-24, Sprints 11–16)
Source: the owner's review `docs/Decko_AI_V1_V2_Feedback_and_V3_Roadmap.pdf` plus the earlier v3 list. Its headline: *optimise for a finished, editable, reliable deck people can confidently present and share, not for the number of AI features.*

**Already built** (the review was guest-only, so it couldn't see these): editable PPTX + PDF export, autosave + cloud library with search, version history and restore, regenerating one slide, undo/redo, add/duplicate/reorder/delete slides, a health check for text overflow, a presenter view with notes and a timer, file attachments, Unsplash photos, and 3D motion.
**Half-built:** `chart` and `diagram` elements are in the schema but draw as "Pending" placeholders.

**Identity stays:** Decko is the presentation app that *moves*: AI-directed motion, 3D worlds and live 3D models. Every v3 feature should work with it (charts animate in, templates come with a matching motion style and world, and shared links play the full motion).

| Sprint | Theme | Contents (PDF item →) |
|---|---|---|
| **11** | First impression & trust | Guest trial without sign-up (Supabase anonymous sign-in, 1 deck/day, "Save your work" turns it into an account) (P0 #01) · no dead "Soon" items: Recent works, Help & feedback opens GitHub issues, Settings → Account, Templates hidden until S14 (#02) · 4 sample decks: pitch, lesson, sales proposal, quarterly report (#03) · user count only shown from 100 users (#04) · free-plan limits shown on Home (#07) · footer shows the real version from package.json (#08) · the prompt is no longer in the URL (session draft) (#09) |
| **12** | New editor design + charts, diagrams & tables | **First: the deck editor gets the new design from the review PDF (pages 3–4)**: a focused large canvas, a slide rail with thumbnails, numbers, drag-to-reorder and "+ Add slide", a top bar (deck name, undo/redo, Insert, AI assist, Present, Share), a contextual right panel (text, shape, image, chart; brand colours; slide layout), "Refine with AI" on the selection, and Light/Dark/System app appearance that never changes slide themes. It keeps Decko's violet brand and is an original design, not a copy of the reference. **Then:** Real bar/line/pie/area charts, tables, timelines, flowcharts, process, comparison, SWOT, org chart; data editable in the panel; CSV/Excel import; the AI uses only supplied data and never invents numbers; native PPTX charts (editable in PowerPoint); charts **animate in** with the deck's motion style |
| **13** | Pro editor & sharing | Rotate, multi-select, group, lock, align/distribute, layer order, keyboard shortcuts · quick insert toolbar (undo/redo separate) · app appearance Light/Dark/System for the editor chrome (it never changes slide themes) · read-only **share link** that plays the full motion and 3D · **PNG/JPG per slide** |
| **14** | Templates & Brand Kit | 6 purpose templates (startup pitch, corporate report, education, sales proposal, company profile, project status), each with a matching motion style and 3D world, filling the Templates button · Brand Kit: logo, colours, fonts, footer/contact, applied to every deck · your own photos on slides (uploads) |
| **15** | AI Copilot & Critic | chat edits ("make slide 4 more professional, half the text") shown as a preview with Apply/Reject/Undo, never touching other slides · refine a selected object · translate the whole deck (Hindi, Gujarati, …) with reflow · audience adaptation · **AI Presentation Critic** (weak story, dense slides, unsupported claims) · quality checker extended (overlap, contrast, inconsistent fonts, low-resolution images) · smart next-slide suggestions · AI that can also direct 3D ("turn slide 5 into a 3D globe scene"). |
| **16** | AI Redesign & research | **upload a .pptx and redesign it** without losing content, with motion and 3D added (the review's recommended differentiator, with the Critic) · research with clickable citations, source slides, unverified-claim flags, documents vs. web. |


**Design rule (owner, 2026-12-24):** the deck editor's new design is in the review PDF, **pages 3–5**. Page 3 is the dark reference (slide rail, icon insert bar, Present/Share, a Design/Animate/Interact right panel, "Ask AI" on the selection). Page 4 is the light concept (Insert ▾, AI assist, "Refine with AI" pill, a Design panel with Text/Alignment/Brand colours/Slide layout). Page 5 is the toolbar (undo/redo kept apart from the insert tools; tables, charts and diagrams added). Every **new** screen or tab in Sprints 12–16 (Templates, Brand Kit, Copilot…) follows the same design language; existing screens are redesigned after Sprint 16.

**Full UI design (owner, 2026-12-24):** `docs/Decko_AI_V3_Complete_UI_Design.pdf` (11 screens) is the look for every screen: 1 Sign in, 2 Create account, 3 Home, 4 Create with AI (setup + outline review), 5 My presentations, 6 Templates, 7 Editor (light), 8 Brand kit, 9 Share & export dialog, 10 Presenter view. **Page 11 is not used** (another app's screenshot). **The editor follows the review PDF, pages 3–5** (above); page 7 here must match it. **Take only the layout and UI** (structure, spacing, components, light violet style). **Keep Decko's identity:** the Decko name, the "d" monogram logo, Decko's own colours, 3D worlds, 3D models and motion. Never copy the mock-ups' sample content: made-up people (Emma Carter, Emily Carter, Olivia Chen, Emily Chen), made-up companies (Northline, Arden Architecture), sample deck titles, stock photos or the V3 badge. The real app shows the user's own name and decks there. Things the mock-ups show that Decko doesn't do yet (Google sign-in, Remember me, Google Slides export, folders, favourites, Settings) are **features to plan**, never fake buttons.

**After Sprint 16: the new design for every other screen** (Home, Create, Login, Account, Present, Library), in the same style as the editor (owner decision 2026-12-24: the editor first, everything else after the sprints).

v3 is **6 sprints** plus the final redesign. The owner chose to keep all of them in v3 rather than move the AI sprints to v4 (2026-12-24).

**Later (v4+):** live collaboration and comments, permissions and password-protected links, viewer analytics, rehearsal coach, video export, Google Slides, data-connected charts, team admin, live audience polls and Q&A, phone as a presenter remote, plans and payments (free + Pro). Real email (own domain + SMTP) still waits on a domain.

**Acceptance (from the review):** first-time users understand limits and can try before a sign-in wall; one slide can change without touching the others; saved decks reopen reliably and undo/restore work; PPTX/PDF keep layouts, fonts, charts and images; a checked deck has no overlap, clipping, low contrast or unsourced claims.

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

### Sprint 3 extras — more options and editor tools (2026-12-18)
- Deck length: "Let AI decide", "By talk length" (minutes) or "Exact number".
- Lists:
  - 8 bullet styles: • ◦ ▪ – → ✓ ★ ◆
  - 5 numbering styles: 1. 1) a. A. i.
  - optional accent-coloured markers
- Text:
  - 12 fonts: theme Heading/Body plus Inter, Manrope, DM Sans, Poppins, Montserrat, Space Grotesk, Source Serif, Playfair, Lora, Merriweather, JetBrains Mono, Caveat
  - weights Light to Black; italic and underline
  - case: as typed / UPPERCASE / Title Case / lowercase
  - line spacing and letter spacing
- Shapes: added triangle, diamond, pentagon, hexagon and star. Triangle and star also have toolbar buttons.
- Create form: 12 tones, plus suggestion lists for audience and language (including Hindi and Gujarati).
- New editor features:
  - Deck health check, in its own Check tab (ADR-016)
  - snapping guides while dragging (hold Alt to turn them off)
  - element copy, cut, paste and duplicate (Ctrl+C/X/V/D)
  - keyboard shortcuts dialog (press `?`)
- Verified in Chromium with Playwright: markers, fonts, snapping guides, copy/paste, overflow detected then fixed by "Shrink text to fit", shortcuts dialog. No console errors.
- Tests: 121.

## Sprint 4 — done (2026-12-18)
- **Presenter mode** (`/present`): full-screen audience view of the deck.
  - Next slide: → / Space / click. Previous: ←. Home and End jump to the first and last slide.
  - B: black screen. F: full screen. Esc: exit.
  - The cursor and controls hide when the mouse is idle; there's an end screen after the last slide.
  - "Present" in the editor starts from the current slide (`?slide=N`).
- **Speaker view** (`/present/notes`, press S): current and next slide, speaker notes (resizable text), a timer you can pause and reset, the clock, and a black-screen toggle.
  - Synced with the audience window both ways over BroadcastChannel (same browser; no server needed).
- **PowerPoint export** (pptxgenjs, in the browser, loaded only when exporting).
  - Native, editable text boxes and shapes, and real PowerPoint bullets and numbering.
  - Theme and custom fonts, colours, speaker notes, stacking order.
  - The mapping is a pure, unit-tested "plan" step (`features/export/pptx.ts`).
- **PDF export** (`/print`): the browser's "Save as PDF" on a print view, using the same renderer as the editor (ADR-004).
- The Export menu warns when the health check found problems ("Export anyway" / "Review issues").
- Security: pptxgenjs 4.0.1 pulls in `image-size` 1.x, which has a high-severity advisory. pptxgenjs never actually loads it (verified), but we pin the fixed 2.x with npm `overrides`; `npm audit` is clean.
  - It also depends on an empty npm package called `https`, which was inspected: package.json only, no code or install scripts.
- Verified in Chromium:
  - Present → speaker window sync in both directions.
  - The downloaded .pptx, read back with python-pptx: 13.333×7.5 in, fonts, sizes, positions, ✓ bullets, notes.
  - The PDF: 5 pages of 13.333×7.5 in, backgrounds kept, selectable text.
- Tests: 138.

**Export limitations (documented, acceptable for MVP)**
- PowerPoint can't colour bullet markers separately, so "accent markers" use the text colour there.
- PowerPoint has only regular and bold, so weights 300–500 become regular and 600–900 become bold.
- Line spacing is converted approximately (PowerPoint's single spacing ≈ 1.2× font size).
- Extra fonts (e.g. Poppins) look right only if the font is installed on the viewer's computer. Otherwise PowerPoint substitutes one. The PDF always embeds fonts.
- PDF export needs the user to pick "Save as PDF" in the print window. A one-click server-generated PDF can come later.

## Sprint 5 — ✅ done, verified live on Supabase (2026-12-18)
- **Accounts:** email and password sign up (with email confirmation), sign in, sign out, forgot/reset password (`/login`, `/auth/callback`, `/account/password`).
  - The session is refreshed by `src/proxy.ts` (Next 16's renamed middleware).
- **Database:** `supabase/migrations/0001_accounts_and_presentations.sql` creates `profiles`, `presentations` and `presentation_versions`.
  - Row Level Security on every table; owners can't be changed; size limits.
  - A profile is created automatically at sign-up.
- **API:** `/api/presentations` (list, create), `/:id` (get, save, delete), `/:id/versions` (list, save named), `/:id/versions/:vid/restore`.
  - Every request checks sign-in (`getClaims`), the owner, a per-user rate limit, and blocks requests from other websites.
  - Decks are Zod-validated on the way in and out.
- **Saving to the account:**
  - Autosave every 1.2 s after edits, one request at a time.
  - If the deck was saved in another tab or device, autosave pauses and offers "Load the latest" or "Keep mine", instead of silently overwriting.
  - Offline: shows "Offline — not saved" and retries when the connection returns.
  - Warns before closing with unsaved changes.
- **Version history:** automatic snapshot at most every 10 minutes while editing, "Save version" with a name, and restore (current state saved first, so a restore can be undone). The newest 50 versions are kept.
- **Library on Home:** "Your presentations" with thumbnails, open, present, delete. A deck that is only in this browser can be moved into the account ("Save to my account").
- New AI decks go straight into the account when signed in. Present, speaker view and PDF work with cloud decks (`?id=`).
- Without Supabase settings the app runs exactly as before (browser-only mode); verified in Chromium.
- The Supabase secret / service-role key is **not** used anywhere. Everything runs as the signed-in user under RLS.
- Tests: 161, including an in-memory Supabase stand-in (`tests/helpers/fake-supabase.ts`) that enforces ownership like RLS.
- **Live check (2026-12-18), real Supabase project:**
  - Setup verified: correct publishable key; email sign-in on; all tables exist; RLS blocks anonymous reads and writes (insert rejected with 42501).
  - First run passed: moving a browser deck into the account; the two-tab conflict warning; "Load the latest version"; presenting from the account; the library; delete, confirmed gone on the server (404).
  - Found and fixed: right after opening a deck the status showed "Saving…" (React dev mode runs effects twice). Autosave now compares with the last saved state.
  - **Re-run (2026-12-18, after the fix): all 13 checks passed, no page errors.** No save on open; autosave reached the server; still there after a reload; the stale tab did not overwrite; named version saved; restore correct on screen and on the server; "Before restoring version N" copy created so a restore can be undone; present; delete (404 afterwards).
- **Email:** Supabase's built-in email only delivers to the project's own team addresses (and only a few per hour), so the confirmation email never arrived. For development, "Confirm email" is turned OFF in Supabase. **Before launch (Sprint 6):** add a real email service (e.g. Resend SMTP) and turn "Confirm email" back ON.
- **Status:** Sprint 5 done and verified live. Merge `feat/present-export` (Sprint 4), then `feat/accounts` (Sprint 5), into `main` → start Sprint 6.

## Sprint 6 — ✅ done, live at https://decko-ai.vercel.app (2026-12-19)
- **Daily AI limits in the database (ADR-008)** — migration `0002_usage_limits_and_account_deletion.sql`:
  - Per user per day (UTC): 25 outlines, 3 new decks (was 10 until migration 0004), 60 slide rewrites. Whole site: 500 new decks/day.
  - Limits live inside the database; users can read their own usage but can't write, reset or raise it. Only `consume_ai_quota()` changes counters (atomic).
  - AI requires sign-in when accounts are on. Shared guard for all AI routes: same-site check → sign-in → short burst limit → validation (invalid requests never use allowance) → quota. Fails closed (503) if the database check is unavailable.
  - Browser-only mode (no Supabase settings) keeps the old per-IP limits.
- **Account page** (`/account`): today's usage bars, change password, delete account (type your email to confirm). Deletion uses `delete_my_account()` — no service-role key; everything the user owns is removed by cascade.
- **Create page:** visitors see "Sign in to create with AI" (their topic is kept); signed-in users see "N of 3 new decks left today".
- **Error pages:** 404, page error ("Try again"), global error. **Security headers:** CSP, frame-ancestors none / X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS (production).
- **Playwright E2E** (`npm run test:e2e`): 11 journeys on a production build with the mock AI and accounts off — create from home, autosave + reload, undo/redo, drag, present + Esc, speaker-view sync, PPTX download, PDF page count, Check tab, 404, security headers, cross-site block. **11/11 pass.** Builds into `.next-e2e` so it never clashes with `npm run dev`.
- **Live check (2026-12-19), real Supabase, throwaway account deleted afterwards — all passed:** anonymous visitors can't call the functions, read or write usage; usage starts at 0 and counts; unknown kinds rejected; a user can't insert or reset their own counter; the 11th deck is refused with "You've used all 10 new decks for today…"; real Gemini outline counted; create page shows decks left; account page; delete button disabled until the email is typed; account deleted → can't sign in, usage rows gone.
  - Found and fixed: after deleting the account the page jumped to "sign in" instead of home with the "account deleted" message.
- **Deployed** on Vercel (Hobby) from `main`: https://decko-ai.vercel.app. The Supabase Site URL and redirect URLs are set to the live address, with localhost kept for development.
- **Live smoke test of the deployed site (2026-12-19), throwaway account deleted afterwards — passed:**
  - Signed-out visitors are asked to sign in before creating.
  - Sign-in works.
  - Real Gemini: outline in ≈ 20 s, full deck ≈ 6 s later, saved straight to the account.
  - Edit, autosave and reload all work.
  - The PowerPoint download is 85 KB, and the PDF view has 5 pages.
  - Present, including the next slide.
  - Usage counted (1 of 10).
  - The account deletes cleanly.
  - No page errors.
- Real email (Resend on an own domain): when the owner buys a domain. "Confirm email" stays off until then.

## Sprint 7 (v2 Motion) — ✅ done (2026-12-19), branch `feat/motion`
- **Schema:** optional motion fields, so v1 decks still load unchanged: deck `motion.style` (off / subtle / smooth / cinematic; missing = Smooth), slide `transition` (auto / none / fade / slide / push / zoom / morph + speed), element `build` (click step, effect, one line per click) and `morphKey`.
- **Engine** (`src/features/motion/`): pure functions for the reveal schedule, transition choice, Smart Morph pairing and device tiers. Only transform and opacity are animated, using the Web Animations API.
- **Smart Morph:** elements with the same morph key glide and resize to their new place. If they look different, the old one dissolves into the new one along the same path. **Duplicate a slide → Magic Move:** copies are linked automatically.
- **Builds:** each click reveals the next element or list line. Going back shows the slide complete. The speaker view shows "BUILD x OF y" and "NEXT CLICK", and it stays in sync with the audience window.
- **Motion director:** plans every new AI deck as Smooth (titles and eyebrows morph; bullets, two-column and stat slides build). "Auto-plan" re-plans the whole deck in one undoable step.
- **Motion tab** in the editor: deck style, auto-plan, the transition and speed for each slide, a build per element, and a preview button.
- **Devices:** full; lite (≤ 4 cores / ≤ 4 GB / data saver: shorter, no zoom); reduced motion (≤ 250 ms fades only).
- **Checks:**
  - 199 unit tests pass (20 of them for motion), and Playwright E2E passes 12/12, including a new motion test.
  - Real-browser check: morph layers clean up, builds go step by step, rapid key presses are safe, and reduced motion is fast.
  - **60 fps** average on Cinematic at 1080p, with the worst frame at 17 ms.
- Exports (PPTX/PDF) stay static and show every slide complete.
- Next: Sprint 8. The AI writes the motion plan ("make it cinematic"), builds follow the order of the speaker notes, and themes come alive with animation.

## Sprint 8 (v2 Motion) — ✅ done (2026-12-19), branch `feat/motion-ai`
- **Ask AI for motion** (Motion tab): type what you want ("make it cinematic, reveal each point as I talk") or tap a suggestion. Gemini returns a typed plan covering the style, living background, transition and speed for each slide, and builds for each element. It is applied as one undoable step.
  - Decko sends only slide text, notes and refs like "e3"; element ids stay in the browser.
  - Unknown refs are dropped, titles never build, and there are at most 8 clicks per slide.
  - Each plan uses 1 AI slide edit from the daily allowance, so no new database migration is needed.
- **Builds follow the speaker notes:** if the notes discuss the right column first, the right column builds first. The director does this automatically. The Motion tab shows "✓ follows your notes" or offers "Reorder builds to match my speaker notes".
- **Living backgrounds:** None / Aurora / Glow / Drift, behind the content while presenting only.
  - Built from soft gradients and dots, animating transform/opacity only. All slides share one clock, so the movement doesn't restart on each slide.
  - Lighter on slow devices; still with reduced motion; never in exports.
- **Checks:**
  - 217 unit tests and 14 Playwright E2E tests pass.
  - Real Gemini plan on a 9-slide deck: sensible choices (zoom on the opening and closing; each two-column slide builds left then right, line by line).
  - **60 fps** at 1080p with Aurora, Glow and Drift, including during transitions (worst frame 17 ms). Reduced motion runs 0 ambient animations.

## Sprint 9 (v2 Motion) — ✅ done (2026-12-20), branch `feat/3d-world`
- **3D world mode** (Motion tab → "3D world", or ask the AI "fly through it in 3D"). While presenting, slides float in a 3D space and the camera flies from one to the next. At the end it pulls back to show the whole deck under the closing words.
  - Worlds: **Path** (a winding gallery walk), **Orbit** (slides circle a centre), **Deep space** (fly forward through space).
  - Soft floating lights in the theme's colours, with depth fog. The world is a deeper shade of the theme, so slide edges stay clear.
  - When the camera lands, the normal flat slide takes over: text stays sharp, builds and links work as before.
- **Devices:** Three.js only downloads for decks with a world turned on. Older laptops get shorter flights and fewer lights. "Reduce motion" and motion "Off" keep the normal flat slides. If WebGL is missing, slides still fly without the lights.
- **AI:** the motion plan can switch the world on or off (`world`; it keeps the current world unless asked).
- Exports and the speaker view stay flat.
- **Checks:**
  - 279 unit tests (18 new) and 16 Playwright E2E tests pass.
  - Real browser: **60 fps** with the worst frame at 17 ms during flights in all three worlds, on dark and light themes. No console errors.
  - Phone landscape works with no sideways scrolling; reduce motion → no 3D.
- **Three distinct worlds** (owner feedback, same day, branch `feat/world-styles`, ADR-025): each one now has its own move, scenery and ending.
  - **Mosaic:** zoom out over a wall of slides on a glowing grid, then dive into the next.
  - **Carousel:** stand inside a ring of slides and turn to each. Floor rings and a star dome; at the end the ring slowly turns around you.
  - **Warp:** hyperspace jumps, with a stretching view, a roll and streaking stars. At the end you cruise on into space.
  - 60 fps on dark and light themes.
- Sprint 10 followed (below).

### Sprint 10 — 3D models (2026-12-21, branch `feat/3d-models`, ADR-026)
- **Add 3D model** in the editor toolbar. **Library:** 10 built-in models made in code (globe, planet, DNA, atom, rocket, gears, crystal, 3D bar chart, knot, light bulb), coloured by the deck theme, with no downloads or licences.
- **My uploads:** your own `.glb` (glTF Binary) files, up to 15 MB and 20 per account, in a private Supabase Storage bucket (only you can read your files). Files are checked before upload: wrong format, Draco/meshopt/Basis compression, links to outside files and empty files are refused with a clear message.
- **On slides:** models turn slowly in the editor and while presenting; drag to turn them while presenting (a tap still goes to the next slide). Side panel: change model, turn on its own, colour (built-ins), description for screen readers.
- **Still pictures** for slide thumbnails, Library, PDF and PowerPoint. Only the editor canvas and the slide being presented run live 3D, so phones stay smooth.
- Deleting an account also deletes its uploaded models. **Setup:** run `supabase/migrations/0005_models_storage.sql` once.

### Slideshow flash and phone header (owner feedback, 2026-12-20, branch `fix/present-flash`)
- At the end of every slide change the old slide flashed back over the new one for a frame (all styles, all backgrounds): it is now hidden before its animations are cleared.
- Slide shapes could paint over the sticky header on phones: each slide is now its own stacking layer (`isolation: isolate`).

### 3D camera speed (owner feedback, 2026-12-20, branch `feat/world-speed`)
- Motion tab → 3D world → **Camera speed: Slow / Normal / Fast** (`motion.worldSpeed`; missing = Normal). Flights felt too fast, so **Normal is now 1.3× the first version's length**, Slow is 1.9× (calm, about 2–3 s per move) and Fast is 0.85×. Kept when motion is re-planned or the AI plans motion.

### Motion polish (owner feedback, 2026-12-20, branch `fix/motion-polish`)
- **Smart Morph hand-over:** when two slides' titles (or eyebrows) say different things, the old one now fades out within the first third while heading for the new spot. It is moved, never stretched, so it can't spill off the slide. The new one arrives after it. The rest of the old slide clears in ≤ 240 ms before the new content rises in. Before, both slides' text overlapped for most of the transition.
- **Drift background:** the hard, solid dots became soft bokeh lights (radial gradients, a few large faint ones for depth) that sway as they rise.

### Richer decks (owner feedback, 2026-12-19, branch `feat/richer-decks`)
- **Custom length:** type any exact number of slides, now from 3 to **20** (was 12), or drag the slider.
- **"Thank you" slide:** on by default. It is one extra closing slide, written in the deck's language, that invites questions. The presenter's end screen also says "Thank you" when the deck doesn't.
- **Fuller content:** a new "How much detail?" choice, **Detailed** (default) or Concise. Detailed slides have 3–5 complete, specific points, plus richer subtitles and speaker notes. Text now shrinks to fit its box, so longer content never spills off the slide. Checked on a real Gemini deck: no overflow.
- **Own favicon** (the browser showed a globe before). **Search on Home:** the search icon now works; press "/" or Ctrl+K. It filters your presentations by title, or searches the slide text of a deck saved only in this browser.
- **Images:** decided 2026-12-20: Unsplash stock photos first (see "Photos" below); AI images later as a paid feature.

### Better search (owner feedback, 2026-12-19, branch `feat/search-plus`)
- **Results drop down under the search box** as you type, instead of filtering the list far down the page. Each result shows its first slide, slide count, when it was last edited and the matching line, highlighted. With the box empty, it lists your recent decks. Keys: ↑/↓ choose, Enter opens, Esc closes.
- **Searches inside slides:** titles, slide text, chart and diagram labels, image descriptions and speaker notes. It ignores capitals and accents. Several words match when they all appear in the deck; title matches rank first.
- **Opens at the matching slide** (`/editor?id=…&slide=N`). The slide list scrolls to it.
- **How:** opening the box makes one request to `GET /api/presentations/search-index`. It returns compact text only (signed-in user's decks, same owner filter and RLS as the list), and matching then runs in the browser on every keystroke with no further requests. Shared matcher: `src/features/presentations/search.ts`. No database change.

### Photos from Unsplash (v3 start, 2026-12-20, branch `feat/unsplash-images`, ADR-022)
- **AI decks get photos:** about one slide in four becomes a "Text and photo" slide, with the text on the left and a full-height photo on the right. The AI writes the search words; the server finds the photo, never repeating one in a deck. When photos are off or nothing matches, the slide stays a normal bullet slide.
- **Editor:** a new **Add photo** button in the toolbar. Select a photo to **Change photo**, **Remove** it, or edit its description. "Text and photo" is also in the layout menu, and switching to it keeps an existing photo. **Rewrite this slide** keeps the photo when the subject stays the same.
- **Credits:** "Photo: Name / Unsplash", linked, on the slide, in the picker and in PowerPoint (Unsplash rules).
- **Exports:** PowerPoint embeds the photos, cropped to the frame. The PDF waits for photos to load.
- **Setup:** `UNSPLASH_ACCESS_KEY` in `.env.local` and Vercel (Access Key, not the secret). The free tier allows 50 searches an hour; apply for production on Unsplash (free) before launch traffic.
- **Checks:** 20 new unit tests. Live Unsplash search; editor add/change photo and photo layout; the PPTX contains 2 embedded JPEGs and the credits; the print view loads photos. A real Gemini 7-slide volcano deck got 1 photo slide, with its text at a readable size.

### Attach files and photos (v3, 2026-12-20, branch `feat/attachments`, ADR-023)
- **📎 Attach** in the home page's "Start with an idea" box and on the create page, plus drag-and-drop and pasting a screenshot (Ctrl+V). PDF, Word, PowerPoint, text/Markdown/CSV and photos: up to 5 files, about 3 MB in total.
- Type what you want ("summarise this report for my team in 8 slides"), or leave the box empty to present the files' main content. The AI builds the outline from the files and reads photos (whiteboards, charts, handwritten notes). Key facts are passed on to the slide writer.
- **Check, real Gemini:** a PDF report plus a whiteboard photo → an 8-slide outline using every fact from both (₹4.8 crore, +31%, 19,400 loaves, Surat, Annapurna food bank, loyalty card, Sunday classes, 2 bakers). 11 new unit tests.

### Reset link on phones (owner bug report, 2026-12-24, branch `fix/reset-link-any-browser`, ADR-027)
- Bug: "Forgot password" link opened from the Gmail app showed "We couldn't sign you in from that link".
- Fix: `/auth/confirm` with token-hash links that work in any browser, plus a clear "link expired, get a new one" screen. Follow-up (`fix/reset-link-continue`): links open a Continue page first, so email scanners can't use them up; the red message clears when you type. Supabase templates can't be edited without custom SMTP, so (`fix/reset-default-email`) reset emails are now requested with the implicit flow: the default email's link signs in on any browser and lands on "Choose a new password". No owner setup needed.

### v3 Sprint 11 — First impression & trust (2026-12-24, branch `feat/s11-first-impression`, ADR-028)
- **Guest trial:** try 1 deck without an account (Supabase anonymous sign-in, migration 0006). "Save your work" keeps the guest's decks. Owner setup: run 0006 and switch on anonymous sign-ins.
- **Home:** 5 sample decks (demo, pitch, lesson, sales proposal, report), each playable with its motion and 3D world; free-plan limits under the prompt; the user count only from 100 users; the footer shows "Version 2.0" from package.json.
- **Sidebar:** no "Soon" items. Signed in, "My presentations" jumps to the library (guests: "Latest deck"); Help & feedback opens GitHub issues; Account & usage appears only when signed in; Templates comes back in Sprint 14.
- **Privacy:** the topic goes to /create in sessionStorage, never in the URL; old `?topic=` links still work and are removed from the address bar.

### v3 Sprint 12 (part 1) — Charts, diagrams & tables (2026-12-24, branch `feat/s12-charts`, ADR-029)
- **Insert:** Chart, Table and Diagram buttons in the toolbar. Charts: column, bar, line, area, pie, donut. Diagrams: process, flowchart, timeline, comparison, SWOT, org chart (with "Reports to"), cycle.
- **Data:** edit cells in the panel, paste from Excel or Google Sheets, or import a CSV. New charts say "Example data" until you use your own.
- **AI:** new chart, diagram and table layouts. Chart numbers and table figures must come from your topic, outline or files; otherwise Decko writes bullets instead.
- **Present & export:** draw-in motion while presenting; native, editable PowerPoint charts and tables; diagrams as shapes. Search finds text in tables.
- **Check:** 375 unit tests, 19 Playwright tests (new: insert, paste, present and export a chart, table and SWOT).
- Next in Sprint 12: the new editor design (review PDF pages 3–5).

### v3 Sprint 12 (part 2) — New editor design (2026-12-24, branch `feat/s12-editor-design`, ADR-030)
- Follows the review PDF pages 3–5 with Decko's own name, logo and violet. Top bar: logo, deck name ✎, save state, undo/redo, Insert ▾ (everything, grouped), AI assist, Present, Export, ⋯, account.
- Toolbar card above the slide with the quick inserts and the theme. The numbered rail shows the current slide with a violet number.
- Right panel: Design / Motion / AI / Check. Collapsible sections, layout thumbnails that preview your own slide, theme colours, Bold and Clear formatting for text.
- "Refine with AI" pill and a ⋯ menu (duplicate, lock, layer order, delete) on the selected element.
- Light / Dark / System for the editor only (⋯ menu). Slides never change.
- **Check:** 380 unit tests, 19 Playwright tests, screenshots in light, dark and on a phone.

### v3 Sprint 13 — Pro editor tools, share link, slide pictures (2026-12-24, branch `feat/s13-pro-editor-share`, ADR-031)
- **Back** button at the far left of the editor's top bar (your work is already saved).
- **Pro tools:** rotate (handle, field, Straighten), Shift/Ctrl-click multi-select, Ctrl+A, group / ungroup (Ctrl+G / Ctrl+Shift+G), align left/centre/right/top/middle/bottom, distribute across/down, move, nudge and delete many at once. Lock, layer order and the quick toolbar came in Sprint 12.
- **Share & export** pop-up (UI PDF page 9) from the new violet **Share** button and **Export**: PowerPoint, PDF, PNG or JPG; all slides or the current one; speaker notes on or off.
- **Share link:** view-only `/s/…` page that plays the motion, 3D world and 3D models. No editing, no speaker notes, changes show up automatically, "Stop sharing" turns it off. **Owner setup:** run migration 0007.
- **Fix:** the selection bar no longer covers the rotate handle.
- **Check:** 398 unit tests, 20 Playwright tests (new: rotate, shift-click, group, align, PNG download, Share without accounts), screenshots in light, dark and on a phone.

### v3 Sprint 14 (part 1) — Templates (2026-12-24, branch `feat/s14-templates-brand`, ADR-032)
- **Templates** in the menu (UI PDF page 6): Startup pitch, Company profile, Quarterly report, Sales proposal, Lesson, Project roadmap. Each has its own theme, motion style and 3D world or background. Category chips and search.
- **Preview** plays the template full screen with its motion. **Use template:** "Create with AI" (the AI follows the template's structure, look and motion) or "Fill it in myself" (opens it in the editor with guide text).
- **Fix (owner report):** the editor's "Add slide" menu no longer runs off the top of the screen; it scrolls when space is short and shows short, plain descriptions.
- **Check:** 407 unit tests, 21 Playwright tests (new: templates from the menu, preview, fill in), screenshots on desktop and phone.
- Next (part 2): Brand Kit and your own photos (uploads).

### v3 Sprint 14 (part 2) — Brand Kit & your own photos (2026-12-24, branch `feat/s14-brand-kit`, ADR-033)
- **Brand kit** in the menu (UI PDF page 8): logo upload, main and second colour, heading and body font, slide footer, default template, "Put my brand on new presentations", live preview and typography sample. Saved to your account, or in this browser without one.
- **On decks:** new decks get your brand automatically; in the editor, Design tab → Brand: apply, update, remove, show/hide logo and footer. It shows when presenting, in share links, PDF, pictures and PowerPoint (fonts, colours, footer and logo).
- **Your own photos:** Choose a photo → "Your photos": upload (JPG, PNG, WebP, GIF), pick, delete. Private to your account; people you share a deck with see the photos in it. In the PowerPoint file too.
- **Owner setup:** run migration 0008 (after 0007).
- **Check:** 420 unit tests, 22 Playwright tests (new: set up a brand kit, a new deck gets it, the PowerPoint has the footer, font and logo), screenshots on desktop and phone. Uploads and the account copy of the Brand Kit need accounts, which are off in tests: try them on the live site after migration 0008.
- Known: the Library's small previews don't show the brand yet; a big heading in a narrow box can split a word with a wide font (e.g. Playfair on Section break).

### v3 Sprint 15 (part 1) — AI Copilot (2026-12-25, branch `feat/s15-ai-copilot`, ADR-034)
- **AI Copilot** in the editor's AI tab (review PDF page 5): say what should change for the **whole deck**, **this slide** or the **selected text**. Every change comes back as a preview (before → after pictures, a short reason, a tick box); nothing changes until **Apply**, **Reject** drops it, and **Undo** (or Ctrl+Z) takes the whole set back in one step. Other slides and your own edits are never touched.
- **What it can do:** rewrite wording (more professional, shorter by half, simpler), **translate the whole deck** (Hindi, Gujarati, Marathi, Bengali, Tamil, Telugu, English, Spanish, French, German, Arabic, Japanese; longer text gets a slightly smaller font so it still fits), **adapt for an audience** (investors, clients, executives, students), **speaker notes** for every slide, **compress** to fewer slides, **suggest next slides**, turn a slide into a diagram, table or comparison, and **direct 3D** (a built-in 3D model on a slide, or a 3D world for the deck).
- **Refine with AI** on a selected text box now edits just that box. The one-click "Rewrite this slide" stays under "Rewrite slide N from scratch".
- No new quota kind or migration: each Copilot request counts as one AI slide edit.
- **Check:** 432 unit tests, 23 Playwright tests (new: translate with a preview, undo, a 3D scene on one slide), screenshots in light and dark.
- Next (part 2): the AI Presentation Critic and a stronger quality checker (overlap, contrast, inconsistent fonts, low-resolution images).

### v3 Sprint 15 (part 2) — AI Presentation Critic + quality checker (2026-12-26, branch `feat/s15-ai-critic`, ADR-035)
- **AI Presentation Critic** at the top of the Check tab (review PDF page 8): "Review my deck" (optional: what the deck is for) gives a score out of 100, a one-line summary, what works, and specific findings: weak storytelling, too-dense slides, unsupported claims, missing information and unclear wording. Filter by kind, "Go to slide", and "Fix with Copilot" opens the Copilot with a ready instruction so the edit is previewed first. Nothing changes on its own. Says when the deck was edited since the review.
- **Quality checker** (instant, no AI) now also finds overlapping items, rotated items cut off at the slide edge (one-click fix), too many fonts and titles in an odd font (one-click "use the same font"), blurry own photos, empty photo frames, photos with no alt text, and hard-to-read text on stock photos.
- **Large Copilot preview:** when the Copilot answers, the slide area shows the change big — before and after side by side (a new slide on its own, speaker notes before/after), arrows or ← → to step through changes, "Include this change", Apply and Reject. Esc or "Back to editing" closes it; click a small picture in the panel to open it again. Tick boxes stay in sync with the panel.
- **Fix:** the editor no longer leaves a white strip under it (hidden screen-reader labels in the Design panel made the page taller than the window).
- No new quota kind or migration: a review counts as one AI slide edit.
- **Check:** 446 unit tests, 24 Playwright tests (new: review → filter → Fix with Copilot, and the editor fills the window in every tab), screenshots in light and dark.

### v3 Sprint 16 (part 1) — AI Redesign (2026-12-27, branch `feat/s16-ai-redesign`, ADR-036)
- **Redesign a PowerPoint** (new menu item, `/redesign`; review PDF page 8): drop a .pptx, see what Decko found (slides, charts, tables, pictures, notes), pick a theme, motion style, 3D world, audience and "keep my words" or "tighten the wording", and get a Decko deck with new layouts, motion and 3D. Same slides in the same order.
- **Nothing is lost:** charts and tables keep the file's exact numbers (editable), speaker notes are kept word for word, and anything that didn't fit on a slide goes into its notes. A short report says what was kept. Pictures are kept as your own photos when signed in.
- **Fix:** turning a slide into a 3D scene with the Copilot keeps its subtitle and label (seen on the live site).
- No new quota kind or migration: a redesign counts as one AI deck.
- Next (part 2): research with clickable citations, source slides and unverified-claim flags.

### v3 Sprint 16 (part 2) — Research with sources (2026-12-28, branch `feat/s16-research`, ADR-037)
- **"Research the web and cite sources"** on the Create page (off by default): Decko searches the web with Google Search before writing the outline. The outline step lists the sources found (numbered, with links; web pages and your attached files kept apart) and Google's search suggestions.
- **Citations:** each slide keeps the sources its facts come from, and the deck ends with a **Sources** slide (before the thank-you slide) whose lines open the page while presenting and in PowerPoint.
- **Editor:** a Sources list per slide (open, remove, add a source) and a Link field for any text box.
- **Unverified claims:** the Check tab flags figures and strong claims ("68%", "₹5 lakh", "world's largest") and charts on slides with no source.
- If the web search isn't available, the deck is still made and the outline says so. No new quota kind or migration: research is part of the outline.
- **Check:** 482 unit tests, 26 Playwright tests (new: research → sources → cited slides → clickable Sources slide while presenting), screenshots.

### v3 redesign (part 1) — menu, Home, Create + hover effects (2026-12-25, branch `feat/v3-redesign-home-create`, ADR-038)
- **New menu** on every app screen: a "New presentation" button on top and a shorter list (Home, My presentations, Templates, Redesign a PowerPoint, Brand kit, Account & usage).
- **Home** (UI PDF p3): centred headline and prompt box, "Start from a template", three quick starts, your presentations or the sample decks, "Try a sample deck". Search moved to the left of the top bar.
- **Create** (UI PDF p4): two steps with a step indicator; describe on the left with a "Your presentation setup" panel on the right; the outline step shows the setup beside "Review your outline" with "Regenerate outline". The big prompt box stays as before.
- **Hover effects** across the site: cards lift, thumbnails zoom a little, arrows slide, buttons glow and press, links underline; off with "reduce motion".
- Next: Login and Account, then Library, Present and the presenter view; then the v3 release posts.

### v3 redesign (part 2) — Settings, black dark theme, profile menu, Login and Account (2026-12-25, branch `feat/v3-redesign-settings-dark`, ADR-039)
- **Settings page:** Light / Dark / System for the whole site, interface animations Full / Reduced, account links and version.
- **Dark theme everywhere:** pure black and greys, no violet tint in backgrounds; hovers adjusted for dark. No white flash on load.
- **Profile menu** in the top bar: name, plan and a dropdown with Settings, account, help, appearance and sign in/out.
- **Login / sign-up** as a split screen with 3D sample slides; **Account** inside the app menu.
- Next: part 3 — Library, Present and the presenter view; then a site footer; then the v3 release posts.

### v3 redesign — login dark look + site footer (2026-12-25, branch `feat/v3-login-dark-footer`)
- **Login / sign-up in dark:** a black stage with soft coloured light behind the slides, a faint dot grid, a gradient headline and three feature chips. The floating slides now sit in a fixed 16:10 stage, so they never run off the screen at any window size.
- **Site footer** under every app screen: Product and Workspace links, Help & feedback, and the maker's contact details (name, LinkedIn, Instagram, email — the ones the owner chose). Replaces the one-line footer on Home.
- Phones: the sample-deck tabs fade at the right edge to show they scroll.

### v3 redesign (part 3) — My presentations, presenter view, present controls (2026-12-25, branch `feat/v3-redesign-library-present`, ADR-040)
- **My presentations** page: search, favourites, sort, grid/list, and open / present / duplicate / delete from each deck's menu. Without an account: the deck saved in this browser. Home shows the 4 latest with "View all".
- **Presenter view:** current slide, a strip of all slides to jump to, next slide, speaker notes, timer, Previous/Next, black screen, full screen, exit.
- **Present:** cleaner control bar that stays above the slide, plus a progress line.
- The v3 redesign is complete. Next: v3 release image and video (Instagram, LinkedIn) in `version-released/v3`, then v4 (AI quality).

### v3.0 "Complete" released (2026-12-25, branch `chore/v3-release`)
- Version 3.0.0 (footer and Settings show "Version 3.0"). Release folder `version-released/v3`: release notes, Instagram post and Reel, LinkedIn post, captions, and the sources that make them (real app screens and footage of Decko's own sample deck).
- After merging: tag `v3.0`. Next: v4, making the AI's content clearly better (fewer blocked prompts, stronger writing, code slides).

## v4 "Intelligence" — plan (2026-12-26, ADR-041)
Source: docs/Decko_AI_V4_Intelligence_Update_Roadmap.pdf. An AI quality release judged by release gates (PDF p6): 100% hard rules kept, 100% numbers kept, zero invented sources, ≥ 95% decks finished and rubric pass, ≥ 4/5 human rating, measured on 100+ prompts. Free Gemini tier only (owner's decision): quality comes from code around the model.

| Sprint | Milestone | Work |
|---|---|---|
| 17 | A Baseline & unblock | Prompt rules (slide count, thank-you); D02, D03, D04, D08, D09, D11; Presenter view button; 108-prompt benchmark + scoring. D01 needs the Supabase setting. |
| 18 | (new) Deck structure | About 30 layouts with variants (icon cards, steps, key numbers, agenda, key terms, quiz/recap, photo grid/background/banner/circle, code); a structure planner (no layout twice in a row, few plain bullet slides, varied openings); fuller slides; motion on by default. Reference: the owner's College Survival Kit deck (kept local, not committed). |
| 19 | B Prompt intelligence + expert review | Planned in three parts (below), from the expert reviewer's 8 points and the owner's Decko-made education deck. |
| 20 | C Content engine | **20A image intelligence** (from the third review); **20B** claim tracking and citations; **20C** sample decks shown to the model, code slides (monospace, syntax colours, PPTX), D05, D06, D07, D13. (Audience levels and speaker notes moved into Sprint 19.) |
| 21 | D Copilot & stability | Copilot scope safety; bounded validate-and-repair; staged progress, recovery; D10, D12, D14, D15; first-deck success metric. |
| 22 | E Beta & release | Full benchmark + held-out prompts, blind comparison with other AI tools, human ratings, go/no-go (cut scope rather than add), `version-released/v4`. |
| 4.1 | — | Live collaboration ("Can edit"), after the gates (PDF p9). |

### v4 Sprint 17 — baseline and must-fix bugs (2026-12-26, branch `feat/s17-baseline`, ADR-041)
- **Prompt rules:** "make 12 slides", "8–10 slides", "ten slides", "12 स्लाइड", "૭ સ્લાઇડ", "no thank-you slide" in the prompt now win over the length picker and checkbox; the create screen says "From your prompt: …".
- **Fixes:** sample/template speaker view finds its deck (D03); "present from slide N" always starts at N, other open windows can't take over (D04); template decks no longer say "AI generated" (D11); Privacy and Terms pages, linked in the footer and sign-up (D09); Copilot explains sign-in before you ask and keeps your request (D02); browser-only mode warns before replacing the saved deck (D08).
- **Presenter view** is a button next to Present in the editor and in each deck's ⋯ menu.
- **Benchmark:** `bench/prompts.json` (108 prompts: simple, detailed, school, college with fixed headings, hard rules incl. the PDF's GreenBox case, data, Hindi, Gujarati, audience/tone, sensitive study topics that must not be blocked, code, long, conflicting, source-only, research). `npm run bench:quality` (options in `tests/quality/run.quality.ts`).
- **Owner actions:** D01 — in Supabase, turn on Authentication → Sign In / Providers → "Allow anonymous sign-ins" and run migration 0006 (also 0007, 0008 if not done). Then run the baseline benchmark (uses the free Gemini quota; best on a day the live site is quiet).

### v4 Sprint 18 — deck structure (2026-12-26, branch `feat/s18-deck-structure`, ADR-042)
- **New slide designs:** numbered cards, numbered list / agenda, columns with coloured headers, key terms, key numbers, photo on the left; "Two columns" became two panels with header bars. Titles sit compactly at the top left so the content gets the slide.
- **The AI writes points as a short label plus a full sentence** and picks the design from the content's shape; plain bullet slides are limited.
- **Structure planner (code):** at most one plain bullet slide in four, never the same design twice in a row (slides 2 and 3 always differ), photos alternate sides. Template decks keep their own order.
- **Motion:** cards and rows appear one per click.
- **Not yet (Sprint 19–20):** a code-slide design, more photo placements (background, banner), and checking that fixed headings are followed — measured by the benchmark already.

### v4 Sprint 19 — plan (2026-12-27, ADR-043)
Inputs: an expert reviewer's 8 points (prompt intelligence, content, cover design, visuals, storytelling, design quality, speaker notes, quality validation) and the owner's Decko-made deck "How AI is Transforming Modern Education" (kept local): plain cover, generic and exaggerated wording, "the the" in a title, no diagram or timeline, the same 2×2 cards three times, body text about 13 pt, one card's text at the bottom in PowerPoint, no agenda, short notes. Rule: nothing topic-specific — every fix is a general rule, tested on simple, complex, multilingual, academic and business prompts.
- **19A — prompt and content intelligence** (branch `feat/s19a-prompt-content`): what Decko understood (purpose, audience level, deck type, assumptions) shown on the outline step, plus one question when the prompt contradicts itself; fixed headings and requested charts read from the prompt and enforced in code; writing rules (specific, no filler, no exaggeration, audience level); writing checks in the Check tab and the benchmark; doubled words fixed automatically; fewer blocked prompts (Gemini blocks only clearly harmful content; a blocked topic offers "Try as an educational topic").
- **19B — cover, visuals, storytelling:** cover designs (full-bleed photo with dark overlay, split photo and title, bold type) with AI-chosen cover photo words, label and promise line; visuals chosen from the content's shape (steps → process or timeline, dates → timeline, "vs" → panels or table, numbers → chart or key numbers, roles → columns); banner and background photo placements; story arcs per deck type; agenda and section dividers from 10 slides; every deck of 8+ slides gets at least one diagram, timeline or comparison, and no card design more than twice.
- **19C — quality check, notes, design:** a validator (rules, design, compliance) and one bounded AI repair batch, with a report in the Check tab; overlap, overflow, tiny text and empty-space checks with automatic split or switch; body text at least about 16 pt on cards and photo slides; speaker notes with an opening, explanation, example and link to the next slide (40–120 words), flagging notes that only repeat the slide; PowerPoint export check (card text at the bottom); the full benchmark before and after (needs the owner's OK, uses the free Gemini quota).

### v4 Sprint 19C — plan update after the second review (2026-12-27)
The reviewer saw the second Decko deck ("History of the Internet", kept local) and asked to improve the engine globally — **"Make every deck smarter: accurate content, intelligent layouts and professional presentation quality without manual corrections."** No fixes for one deck, topic or template; apply across topics, languages, themes, audiences and custom prompts; keep everything editable. The deck showed: process diagrams with whole sentences squeezed into chevrons (broken words, text cut off in the app, spilling out in PowerPoint), body text 13–15 pt, notes 22–44 words, years on every slide but no timeline, no agenda in a 10-slide deck, two slides near 90 words, no sources.

| Reviewer's point | Sprint 19C (now) | Already done | Later |
|---|---|---|---|
| **Adaptive layouts** | Code picks the layout from meaning, length and complexity: too much text for a layout → a roomier layout (cards → numbered list → two columns), short points → cards, sentences in a process → captions under the steps | 18/19B: layout from content shape | — |
| **Text fitting** | No word ever breaks mid-word (size from the longest word); a floor on shrinking (body ≥ 16 pt); overflow and overlap found by measuring, then the layout is switched; nothing is cut silently — extra text goes to the speaker notes and is reported | 19B: cover stack fit | — |
| **Cover design** | Photos chosen in landscape for wide frames; the cover photo picked by relevance (below); title position balanced by length | 19B: three covers | Sprint 20: more cover variants |
| **Visual storytelling** | Process diagrams put sentences under the steps (in the app and in PowerPoint); a chronological deck gets a timeline; agenda added by code for 10+ slides | 19B: timeline, process, comparison from content shape | Sprint 20: infographics, icons |
| **Content accuracy** | A check that years run in order through a history deck; numbers the user typed keep "Source: your prompt" in Copilot too; slides with specific facts and no source get a tip | 19A: no invented numbers, no overclaims | **Sprint 20: claim tracking and citations** (verify facts against sources) |
| **Image intelligence** | Each photo is chosen from several results by how well its description matches the slide and the deck (not just the first search hit); photo words include the deck's subject | — | — |
| **Automatic quality control** | **Render → Inspect → Repair → Validate** before a deck is delivered and before export: inspect every slide (overflow, overlap, tiny text, broken words, crowding, empty space, notes), repair in code (switch layout, move extra text to notes, enlarge), at most one AI repair call for slides still failing, validate again; report in the Check tab and in the export dialog | 19A: writing checks | — |
| (19C from the first review) | Speaker notes 40–120 words (opening, explanation, example, link to the next slide); PowerPoint export fidelity (diagrams, card text); full benchmark before and after | — | — |

### v4 Sprint 20 — plan update after the third review (2026-12-27)
The reviewer scored the third Decko deck ("History of the Internet", made after 19C, kept local) **8.0/10** (first deck 6.8, second 7.3): cover 8.5, content 8, layout variety 8, text fitting 9, visual storytelling 7.5, **image selection 7**, **factual accuracy 7**, speaker notes 8.5 — and said image selection is poor. The deck's photos: a street sign spelling "INTERNET" on the cover, an artistic black-and-white phone photo, and a second "Internet" sign on the recap slide, cut by the banner crop. Same rule as before: general fixes only, nothing for one deck, topic or template.

| Part | Work | Reviewer's score it answers |
|---|---|---|
| **20A — image intelligence** (now) | Search words for each slide's own scene (object, place, era), never the subject word or a sign; ranking by what the photo shows against the slide's distinctive words, with marks down for text/signs/logos, black and white, a bad crop for the frame, low resolution, a repeated scene; **one AI look at the top candidates** (cropped as the slide shows them) that picks or rejects and searches again with better words; no stock photos on agenda/summary slides; the editor's auto photo uses the same ranking | Image selection 7, cover 8.5 |
| **20B — claim tracking and citations** | Facts (dates, numbers, names) tracked from outline to slide; checked against the research and the user's sources; a source line on slides with specific facts when research is on; claims without support flagged in the Check tab | Factual accuracy 7 |
| **20C — content engine** | Sample decks shown to the model; code slides (monospace, syntax colours, PPTX); infographics and icons for visual storytelling; D05, D06, D07, D13 | Visual storytelling 7.5, layout variety 8 |

### v4 Sprint 20A — image intelligence (2026-12-27, branch `feat/s20-images`, ADR-046)
- **Why the reviewed deck's photos were poor:** the search words named the deck's subject ("internet"), stock photo search answers words, so it returned signs spelling INTERNET — and 19C's ranking even preferred them, because their description contains the word. Nobody looked at a photo before using it.
- **Better search words:** each slide asks for what the camera would see for *its own* idea ("vintage mainframe computer room", not "internet"), with the era or place; never signs, text, logos or the same words as another slide. Code adds the slide's own words when the AI's words only name the deck's subject or repeat another slide, and tries fewer words when a search finds nothing.
- **Ranking:** each photo is scored by what it shows (Unsplash's descriptions and tags) against the slide's distinctive words; photos of words, signs, logos or posters, black-and-white photos, photos that lose most of themselves to the frame's crop, photos too small for a large frame, and scenes already used in the deck are marked down.
- **Decko looks before it uses a photo:** the top 3 candidates for each photo slide, cropped exactly as the slide shows them, go to one AI call that picks the one that shows the slide's idea — or rejects them all (text, unrelated, wrong era, blurry, bad crop, a repeat) and searches again with better words. If nothing good is found, the slide uses a text layout instead of a poor photo. One extra AI call per deck (2–5 s), free tier.
- **Placement:** agenda, summary, recap, takeaway and conclusion slides no longer get stock photos.
- **Editor:** switching a slide to a photo layout uses the best-ranked photo, not the first.
- **Real-Gemini check** (3 prompts: History of the Internet for college students, coffee farm-to-cup staff training, Mars exploration for school; 5 runs in all): no photo of a sign or of text; covers: a vintage photo of an early computer terminal (Internet), green coffee cherries (coffee), red Mars-like dunes (Mars); content: an early terminal for the Web's invention, a roaster drum, an espresso machine, people on laptops for Web 2.0. One weak pick left: a lab instrument for "invention of the Web" (the look step lowers the rate of misses, it can't remove them).
- **Full content (owner's rule, added after the owner saw near-empty slides):** two slides of a deck made after 19C were almost empty — one showed only an instruction-like line after its chart was rejected; a timeline showed three bare names because 19C moved each step's sentence to the notes. Decko now never shortens, cuts or moves content to the notes because a box is small: it switches to a roomier layout and leaves the rest to the user. Timelines show date, name and the sentence; only fully dated lists become timelines; cards with more than 6 points become a numbered list; a thin slide is refilled from the outline's points; the Check tab warns about thin slides; the AI writes full points again (bullets 14–26 words, items 15–30). Check on real Gemini (History of the Internet, coffee): **about 61 words per slide (was about 51), no thin slides, nothing moved to the notes, every slide fits.** Photos from a second search are now looked at too (a server rack with a logo got through once).
- **Owner action (still recommended):** Unsplash Production access (free, 5,000 searches an hour) — the look step may add up to 3 searches per deck.

### v4 Sprint 20B — claim tracking and citations (2026-12-28, branch `feat/s20-claims`, ADR-047)
- **Why:** the reviewer scored factual accuracy 7. Decko never checked a slide's dates, numbers or names against anything, cited only what the slide writer listed, and showed sources only on the last slide.
- **Every fact is tracked:** numbers, years and names on each content slide are looked for in the web research (with its source numbers), the user's files, the user's prompt and the approved outline. A fact a research page states adds that page to the slide's sources.
- **Source line on the slide:** in a researched deck, slides with sourced facts show "Source: britannica.com" (or "Sources: a, b, c +2") small at the bottom right, in the app, presenting and PowerPoint. It follows the slide's Sources panel; "Show sources on the slide" turns it on or off.
- **Check tab:** facts Decko couldn't find are listed by name ("1983", "GDPR" … wasn't found in the research, your files or your prompt). Nothing is changed or cut; the presenter checks.
- **Prompt:** facts copied exactly from the research, files, instruction or outline; researched slides built on the research and cited; research gathers 12–20 findings.
- **Full content, last pieces:** higher text limits, 7–8 points become a numbered list instead of losing points, a layout switch in the editor keeps full text.
- **Checked on real decks:** 18 saved Gemini decks re-checked offline (no quota): 6 flags, all real facts that the outline didn't contain (a war, a year, NASDAQ, Maillard, GDPR, ISPs); headings and sentence-first words are no longer read as names. The free Google Search quota was used up on the test day, so the research path is covered by unit tests and one live run when the quota is back.

### v4 Sprint 20C part 1 — code slides, icons, sample slides (2026-12-28, branch `feat/s20-content-engine`, ADR-048)
- **Code slides:** programming decks show real, short code in a dark editor-style panel with syntax colours (20 languages) and the explanation beside it; in PowerPoint the code stays coloured and editable. Only in programming/software/data decks and only with real code.
- **Icons:** cards show a fitting icon (108 to choose from) instead of a number when the AI picks them; all cards or none.
- **Sample slides:** the AI sees two finished slides for the deck's kind (teaching, business, technical) to match their quality, never their content.
- **Real-Gemini check** (Python file handling, sleep for students, bakery business plan; 7 runs): the first runs found a fake code slide in the sleep deck, three "# placeholder" code slides in the bakery deck and 1-word speaker notes — fixed (code only in technical decks and only real code; notes rebuilt from the outline). Final runs: Python deck with 3 code slides (reading, `with`, errors); no code in the other decks; icons on half the card slides (bakery: map pin, people, money; leaf, award, book), the rest numbered.
- **Part 2:** see below.

### v4 Sprint 20C part 2 — no blank areas, editor fixes, templates (2026-12-28, branch `feat/s20c-editor-fixes`, ADR-049)
- **No more headings without content:** card headings and texts written apart are joined again; diagrams with names only get their details from the slide's points; switching layouts in the editor never shows "Step 1/2/3", an empty grid, empty headers or an empty number.
- **D05:** template slides are no longer flagged for problems they don't have (quote mark, placeholder figures, short placeholder slides); every template opens clean.
- **D06:** Shrink to fit keeps shrinking until the text fits (not below readable size) and says whether it's fixed or what's left.
- **D07:** new charts, tables, diagrams, photos and 3D models go into free space; on a full slide they get a new slide.
- **Resize handles:** four corners and four side midpoints on everything you select, as in PowerPoint; Shift on a corner keeps proportions.
- **D13:** all six templates rebuilt with varied layouts (icon cards, key figures, columns, numbered lists, key words); no empty photo frames.

### v4 Sprint 21 part 1 — Copilot safety, bounded repair, progress and recovery (2026-12-29, branch `feat/s21-copilot-stability`, ADR-050)
- **Copilot keeps your numbers:** a change that puts a number on a slide that isn't in your deck or your request starts unticked, with "New numbers not in your deck: 73. Check them before you apply."; a change that drops numbers says which. A rewritten chart or table slide keeps its data unless you asked about the data. "This slide" and "Selected text" are checked again in the browser, so nothing outside them can change.
- **A failed part doesn't fail the deck:** a malformed AI answer is asked for once more; a batch of slides that fails is tried once more on its own; if it fails again, those slides are written from your approved outline (nothing cut) and the editor says which ones to rewrite. Busy quota, blocked topics and setup errors are never retried. Every retry fits the deck's time limit.
- **Progress:** the Create page shows each step as it happens — Researching the web → Planning your story; Writing slides (4 of 9) → Choosing photos → Checking every slide fits.
- **Nothing lost:** your settings and outline survive a reload or a failed try ("Your outline from before is back"); each error says what happened and what to do.
- **Credits back:** when Decko or the AI service fails (not a blocked topic), the try doesn't count toward today's limit. **Owner action:** run `supabase/migrations/0009_quota_refunds.sql` in the Supabase SQL editor (until then a failed try still counts).
- **Fix after the owner's test (ADR-051):** "slide 2 is problem, slide 3 solution, slide 4 is a chart…" in a prompt now fixes the slide order (the model had swapped two slides); a Copilot rewrite that loses most of the slide's own content, or copies another slide's chart, starts unticked with a warning; every Check-tab tip and warning jumps to its slide, and wording problems have "Fix with Copilot".

### v4 Sprint 21 part 2 — PDF download, tidier panel, readable colours, private feedback (2026-12-29, branch `feat/s21-polish`, ADR-052)
- **D10 PDF download:** Export → PDF downloads the file directly, one page per slide, looking exactly like the editor, with "Drawing slide 2 of 6…". Every format can export all slides, the current one, or numbers like "1-3, 5". The print view is still there for a PDF with selectable text. Also fixed: JPG pictures were really PNG files; they are now real, smaller JPEGs.
- **D12 editor panel:** text settings in four short sections (Text, Font, Paragraph, Colour); tooltips on every section and the less obvious settings; sections you fold stay folded; Arrange, Brand and Theme colours start folded. Zoom out / in / Fit under the slide (50–200%), remembered.
- **D14 readable colours:** all secondary text, accents and warnings measured at 4.5:1 or more in dark and light mode (a test checks the real colours); buttons on the purple accent use dark text in dark mode.
- **D15 Help & feedback:** a Help page with quick answers and a private feedback form (instead of public GitHub issues); only the Decko team can read messages; 5 a day per person.
- **First-deck metric:** how many people get a first deck, in how many tries, and which error stopped the others. Counts and error codes only, never content.
- **Owner action:** run `supabase/migrations/0010_feedback_and_first_deck.sql` in the Supabase SQL editor.

### v4 Sprint 22 — teaching decks, review fixes, v4.0 release (2026-12-31 to 2027-01-02, branches `feat/s22-release`, `feat/s22-review-fixes`, `chore/v4-release`, ADR-053)
- **15-prompt real-Gemini check** (normal and held-out prompts) against the v4 gates: all passed after the fixes below (median about 26 s a deck). Fixed on the way: invented chart sources, the same layout twice in a row after the design step, Gemini 503 errors (longer waits + fallback model), a user number lost from a slide.
- **Teaching decks** after the first blind comparison (8.1 vs 9.2): worked-example slides with real equations (2Mg + O₂ → 2MgO), numbered sections, a few class questions, summary coverage check.
- **Second blind review fixes** (6.5 vs 7.5): no cut sentences, equations balanced and written with subscripts, duplicate topics merged, no half-empty cards, stray "Thank you" slides rebuilt, formula box always fits.
- **Release:** version 4.0.0; `version-released/v4/` with release notes, README, captions, Instagram post, Reel and LinkedIn photo made from real screens (the showcase deck is a real chemistry deck made with free Gemini).
- **After merging:** tag `v4.0`.

### Next: v4.1 "Design variety" (planned)
Decks look alike across prompts. Plan: theme chosen per deck type and topic; two to three arrangements per layout; varied slide frames (title bands, side titles, full-colour slides); section dividers and accent shapes per theme; a check that no two slides share the same arrangement. Rule-based, works for every topic; words never change (owner's full-content rule).

### v4 Sprint 19C — quality pipeline, readable text, timelines (2026-12-27, branch `feat/s19c-quality`, ADR-045)
- **Render → Inspect → Repair → Validate** before every AI deck is delivered: each slide is built and inspected (overflow, broken words, body text under ~16 pt); a slide that does not fit switches to a roomier layout; slides that still fail go to one AI call that shortens them (at most one per deck); anything left moves into the speaker notes — nothing is cut silently. Regenerate and Copilot slides get the code repairs. The Check tab shows broken words, small body text, short / long / repeating notes and years out of order; the export dialog already sends you to Review issues first.
- **Readable text:** body text never below about 16 pt, card labels 15; no word ever breaks mid-word (the size follows the longest word); card number badges readable; one-row cards leave room under the last line.
- **Diagrams:** process steps with sentences put the step's name in the chevron and the sentence below it — in the app and in PowerPoint (fixes the broken diagrams in the reviewed deck). A "process" of dated events becomes a timeline. A deck that moves through the years gets a timeline: its dated slide, else the agenda (found by title or label) as a timeline of the slides that follow, else a recap slide.
- **Agenda:** English decks of 10+ slides get one as slide 2 when the AI left it out (not when the prompt fixes the count or headings).
- **Speaker notes:** 60–110 words with an opening, the explanation, an example and a link to the next slide.
- **Photos:** wide frames search for landscape photos; each photo is chosen from 8 results by how well its description matches the slide and the deck.
- **Sources:** a chart note naming a survey or study nobody gave becomes "Source: your prompt" (Copilot too).
- **PowerPoint export:** line spacing uses each font's own line height (card text no longer runs past the card), never tighter than 90% (no overlapping lines when PowerPoint swaps a missing font); the export dialog names fonts to install (e.g. Manrope) with a free download link.
- **Doubled words** are checked within a line only (a label and a title starting with the same word were false alarms).
- **10-prompt check on real Gemini** (ISRO history, World War II, cloud models, SDLC, renewable energy, investor update, fitness-tracker pitch, Hindi, education deck with fixed headings, Green Campus), same prompts before and after:

| Measure | Before | After |
|---|---|---|
| Body text under 16 units | 12% | 0% |
| Smallest body text | 13.4 pt | 15.4 pt |
| Slides with a broken word | 1 | 0 |
| Notes 40–120 words, not repeating the slide | 8% | 68% |
| Average notes words | 30 | 48 |
| Decks with an agenda | 0 | 1 |

  Two fixes came after this run (card badges, agenda/recap timelines); their unit tests cover them. Photos could not be compared: the free Unsplash key (50 searches an hour, shared with the live site) ran out during the runs.
- **Owner action (recommended):** apply for Unsplash "Production" access (free, 5,000 searches an hour) — with the demo key, about 10 decks an hour get photos across the whole site.

### v4 Sprint 19A — prompt and content intelligence (2026-12-27, branch `feat/s19a-prompt-content`, ADR-043)
- **"Decko understood…"** above the outline: deck type, audience level, purpose and assumptions, from the same outline call (no extra AI call). When the prompt contradicts itself, Decko asks one question with answer buttons; picking one adds "Clarification: …" to the prompt and plans the outline again.
- **Fixed headings:** "headings (in this order): A, B, C", "slide titles: …", "sections: …" or a list on the next lines. Decko keeps them as slide titles in that order (close matches stay where they are, otherwise the next slide is renamed); "Title"/"Cover" is slide 1, "Questions"/"Thank you" the last. The deck grows to fit them unless the prompt sets a slide count.
- **Charts from the prompt:** "a column chart on slide 3: Students 68%, Teachers 41%" (or numbers in the sentence before) makes that chart with exactly those numbers, noted "Source: your prompt" — on the named slide, else the slide about those numbers, else a middle slide. A chart the AI drew with other numbers is corrected.
- **Writing:** prompts ask for specific facts and examples, no filler phrases or exaggeration, no repeated points, and text for the audience level. Doubled words ("the the") are removed automatically. The Check tab flags doubled words (one-click fix), generic AI phrases, overclaims and near-repeated sentences; the benchmark counts them and fails decks with doubled words.
- **Fewer blocked prompts:** Gemini now blocks only clearly harmful content; prompts allow sensitive topics treated educationally; a blocked topic shows "Try as an educational topic".
- **Benchmark:** 113 prompts (new: the education deck with fixed headings, two chart requests, drug-abuse awareness, a conflicting prompt).

### v4 Sprint 19B — cover, visuals, storytelling (2026-12-27, branch `feat/s19b-cover-visuals`, ADR-044)
- **Three cover designs:** full photo with a dark wash and white text (most decks), title beside a photo (business, pitch, report, academic), and a bolder typographic cover when no photo is found. Choosing a photo layout in the editor for a slide without a photo finds one from the slide's words (fix after release: a cover switched to "full photo" showed an empty frame). The AI writes the cover's label, a one-line promise and cover photo words. Label, accent bar, title and promise now stack tightly whatever the title's length (fixes the misaligned subtitle).
- **New photo placements:** a banner across the top and a background photo with short text; photo slides rotate right → banner → left → background.
- **Visuals from the content's shape (code):** dated points become a timeline, ordered steps a process, "A vs B" a comparison, roles columns. Decks of 8+ slides always get at least one diagram, chart or table; numbered cards appear at most twice (three times from 13 slides).
- **Storytelling:** story arcs per deck type (educational, business, pitch, awareness); decks of 10+ slides open with an agenda that lists the slides that actually follow.
- **Shapes can be see-through** (`opacity`), exported to PowerPoint as transparency; the contrast check looks through the wash.

- ~~Vitest "intermittently" failing every file~~ **Solved (2026-12-18).** Vitest loaded twice when the working folder had a lowercase drive letter (`c:\dev\…`, as started by VS Code and Git Bash), but not with `C:\`. That's why it looked random. `npm test` now runs through `scripts/vitest.mjs`, which upper-cases the drive letter. The retry and cache workarounds were removed. Use `npm test`, not `npx vitest`.
- Short burst limits are in-memory per server instance (the daily limits that matter are in the database since Sprint 6).
- Editor is desktop-first; on small screens the slide rail is hidden (prev/next buttons instead). Drag-to-move/resize is not in the unit tests (jsdom has no layout); verified with a Playwright script — now covered by the Playwright E2E suite (Sprint 6).
- Generation is synchronous (one request per step). Fine for ≤12 slides (≈ 20–45 s in total on the live site); revisit in v2 (ADR-006).
