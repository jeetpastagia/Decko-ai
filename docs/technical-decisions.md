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

## ADR-015 — Richer text styles, fonts, lists and shapes (2026-12-18)
**Context:** Users wanted more choice than Heading/Body fonts, three list options and five shapes.
**Decision:** More optional schema fields, with no version bump, so old decks stay valid:
- `TextStyle` gains `customFont` (one of 12 allowlisted fonts in `slide-engine/fonts.ts`), `italic`, `underline`, `textCase`, `letterSpacing` (em), `listAccent`, and weights 300 and 900.
- `listStyle` gains 8 bullet and 5 numbering styles (`slide-engine/lists.ts`). Markers are drawn as real text, not with CSS `list-style`, so the editor and PowerPoint use the same characters.
- Shapes gain triangle, diamond, pentagon, hexagon and star, drawn as SVG polygons.
- Extra fonts are self-hosted by next/font with `preload: false`, so a font downloads only when a slide uses it. next/font needs each option written out in full, so options can't be shared through an object spread.
**Consequences:** Exporters (Sprint 4) must read `customFont` (its `pptx` name), `listMarker()` for markers, and the polygon point lists in the renderer.

## ADR-016 — Deck health check (2026-12-18)
**Context:** The blueprint's P0 "basic layout QA". AI decks and user edits can leave text overflowing its box, unreadable colours or crowded slides.
**Decision:**
- `features/quality/health-check.ts` is a pure function `checkDeck(doc, theme, overflow)`.
- Text overflow is measured in the browser: `OverflowProbe` renders every slide offscreen at 960px and compares text height with box height, allowing 2% for rounding.
- Contrast is checked against the shape behind the text when there is one.
- Results appear in the editor's Check tab, as dots on the slide rail, and as dashed red outlines on the canvas.
- One-click fixes: shrink text to fit (estimated from the overflow ratio, since text area grows with size²) and remove empty boxes.
**Consequences:** The same checks can gate export in Sprint 4 ("3 slides have text that doesn't fit — export anyway?").

## ADR-004 — PDF export via the browser's print (2026-12-18)
**Context:** The options were browser print, LibreOffice converting the PPTX, or a server-side PDF library/headless browser.
**Decision:** A `/print` view renders every slide with the same `SlideRenderer` at 13.333×7.5 in pages (`@page`, `print-color-adjust: exact`). The browser saves it as PDF.
- Pixel-identical to the editor, with selectable text and embedded fonts.
- No server cost, and deck content never leaves the browser.
**Consequences:**
- It takes one extra click ("Save as PDF").
- If one-click download becomes important, run the same `/print` page in headless Chromium on the server (`page.pdf`, verified to produce correct pages).

## ADR-017 — PowerPoint export in the browser with pptxgenjs (2026-12-18)
**Decision:**
- Exporting runs in two steps: `planDeck` (pure: inches, points, font names, bullet codes, shape types) then `buildPptx` (pptxgenjs, loaded with a dynamic import).
- Text boxes have zero inset so positions match the editor.
- Lists use native PowerPoint bullets and numbering, so they stay editable.
- Lines are horizontal through their box's centre, as in the renderer.
**Consequences:** The limitations are listed in the roadmap (Sprint 4). Charts, images and diagrams export as labelled placeholders until they exist in the editor.


## ADR-018 — Accounts and cloud saving (2026-12-18)
**Decision:**
- Supabase Auth with email and password, with sessions in cookies via `@supabase/ssr`.
- All deck reads and writes go through our API routes using the user's own session. RLS applies, and the routes also filter by owner and Zod-validate documents. No direct table writes from the browser, so nothing unvalidated reaches the database.
- No service-role key in the app.
- Saves use optimistic concurrency (`revision`): a save must name the revision it started from, otherwise it gets 409. This protects against two tabs overwriting each other.
- Versions are full snapshots (decks are small JSON): automatic at most every 10 minutes, named on demand, newest 50 kept.
- The app keeps working without Supabase configured (browser-only mode).
**Consequences:**
- The free tier's email sending is rate-limited; set up custom SMTP before launch (Sprint 6).
- Account deletion: done in Sprint 6 without the service role (see ADR-008).

## ADR-008 — Daily AI limits in the database (2026-12-19)
**Decision:**
- AI requires sign-in once accounts are on.
- Per user per day (UTC): 25 outlines, 3 new decks (was 10 until migration 0004), 60 slide rewrites. Whole site: 500 new decks a day, as a cap on the AI bill.
- Limits and counters live in Postgres (migration 0002). Users can only read their own row. One `security definer` function, `consume_ai_quota(kind)`, increments atomically and refuses past the limit. The limit is not a parameter, so a client can't raise it.
- Every AI route runs one guard, in this order: same-site → sign-in → short burst limit → body validation → quota. An invalid request never uses allowance. If the quota check is unavailable, AI is refused (fail closed).
- Account deletion uses `delete_my_account()` (`security definer`, deletes only `auth.uid()`; cascades remove everything owned). Still no service-role key.
**Consequences:**
- A request that fails at the AI provider still counts. Accepted for simplicity; a refund function would let users reset their own counter.
- To change limits, edit the SQL and re-run it.

## ADR-019 — Production hardening and deployment (2026-12-19)
**Decision:**
- Deployed on Vercel (Hobby). Every push to `main` deploys.
- Security headers on every response: CSP (self + Supabase only; Gemini is called from the server), `frame-ancestors 'none'`, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, and HSTS in production.
- Friendly 404, page-error and global-error screens. Logs carry names and IDs only, never deck content.
- Playwright E2E runs against a production build with the mock AI and accounts off, so it needs no keys.
**Consequences:**
- The CSP allows inline scripts, because Next's bootstrap doesn't use nonces. Revisit with nonces if third-party scripts are ever added.

## ADR-020 — Motion engine (v2, 2026-12-19)
**Decision:**
- Motion is data in the deck schema: deck style, slide transition, element build and morph key. All of it is optional, and a missing style means Smooth. It is edited through typed operations, so undo, autosave and versions work unchanged.
- Animations use the Web Animations API on transform, opacity and clip-path only, with no animation library. This avoids layout work on every frame and keeps 60 fps on older laptops.
- Smart Morph uses FLIP. It pairs elements by `morphKey` and type, and scales text by its font-size ratio. Pairs that look different dissolve into each other; pairs that look identical glide as one sharp copy. Duplicating a slide links the two copies.
- Three device tiers, chosen in the browser: full; lite (few cores or little memory, or data saver); reduced (prefers-reduced-motion).
- For now, a deterministic "director" plans the motion. The AI plan in Sprint 8 writes the same schema fields.
- Exports stay static and show final states.
**Consequences:**
- Presenter state now has `step`, and window sync carries it.
- jsdom can't run animations, so motion timing is checked in a real browser with Playwright.

## ADR-021 — AI motion plan, notes-ordered builds, living backgrounds (v2, 2026-12-19)
**Decision:**
- The AI returns a *plan*, never a document. The browser describes the deck with short refs (`e1`…), the model answers in a fixed JSON shape, and `resolveMotionPlan` binds it to real ids. Unknown refs are dropped, titles never build, clicks are made consecutive, and each slide is capped at 8 clicks. The result is applied as one `apply_motion_plan` operation (undo, autosave and versions unchanged), on top of the director's plan so Smart Morph links stay.
- Motion plans count as one "slide" AI unit in the daily quota (ADR-008), so no new quota kind or migration.
- Notes ordering is deterministic: keyword overlap between each notes sentence and each build group. The order changes only when the notes clearly decide it.
- Living backgrounds use radial gradients (no blur filters) and transform/opacity keyframes, with low alpha to keep text contrast. They show only while presenting, are still under reduced motion, and are lighter on the "lite" tier.
**Consequences:**
- Slide text and notes are sent to Gemini when the user asks for a motion plan (stated in the UI).
- Ambient colours come from the theme accents; very light themes get a subtler effect.

## ADR-022 — Stock photos from Unsplash (v3 start, 2026-12-20)
**Decision:**
- Owner decision: free Unsplash photos first. AI-generated images later, as a paid-plan feature (ChatGPT Plus can't be used by a website; the OpenAI/Gemini image APIs are billed per image).
- `ImageElement.photo` (optional) stores `{ provider: "unsplash", id, url, author, authorUrl, color }`. Zod locks `url` to `https://images.unsplash.com` and `authorUrl` to `https://unsplash.com`, so a deck can never point images at another host. Existing decks are unchanged.
- New layout `photo`: text on the left 46%, photo filling the right 43%. The model writes `imageQuery` (2–5 English words) for every content slide. `choosePhotoSlides` then guarantees about one photo slide per four content slides: the model's picks first, then bullet slides with 2–4 points, never adjacent. The server searches Unsplash, gives each slide a different photo, and falls back to "bullets" when photos are off or nothing is found. The model never sees or returns URLs.
- The Access Key is server-only (`UNSPLASH_ACCESS_KEY`). Searches go through `/api/photos/search`, which requires sign-in when accounts are on, has a 60-per-10-minutes burst limit, and is backed by a 1-hour in-memory cache (the free tier allows 50 searches an hour).
- Unsplash API guidelines: images are hotlinked from their CDN; the photographer and Unsplash are credited (linked, with UTM tags) on the slide, in the picker and in PowerPoint; the download endpoint is called whenever a photo is placed (AI deck, AI rewrite, or picked in the editor).
- PowerPoint embeds the photo. The CDN crops it to the frame's exact shape (PowerPoint can't "cover"-crop), and the browser downloads it, so CSP `connect-src` allows `https://images.unsplash.com`. PDF waits for photos (10 s cap) before printing.
**Consequences:**
- Slide photo search words are sent to Unsplash (not the topic or slide text).
- Production use beyond 50 searches/hour needs Unsplash's (free) production approval.
- Photos are not stored by us; if Unsplash removes a photo, the slide shows its background colour.

## ADR-023 — Attach files and photos to the prompt (v3, 2026-12-20)
**Decision:**
- Owner decision: it works like a chat assistant. The user attaches files and/or photos and types what they want; the AI reads the files and "looks at" the photos, then builds the deck from them. Photos are understood, not placed on slides. (Placing your own photos on slides is a later "uploads" feature.)
- Only the **outline** step receives the files. It writes the outline from them, plus an outline `brief` (≤3,000 chars) of key facts and figures. The slide writer gets that brief instead of the files: files are sent once, and slides still use the details. Numbers in the brief count as user-supplied for stat slides.
- PDFs and photos go to Gemini inline (base64) as separate parts after the JSON. Word (.docx), PowerPoint (.pptx) and text files become plain text in the browser (JSZip, loaded only when needed). Photos are re-encoded in the browser to JPEG of at most 1600 px, which keeps them small and drops EXIF/location data.
- Everything travels in one request: at most 5 files and 3.4 M characters (about 2.5 MB of PDF), below Vercel's 4.5 MB body limit. No storage: files are never saved by Decko.
- The server re-checks everything (Zod): types allowlisted, base64 only, and first bytes must match the type (a renamed file can't pose as a PDF or photo). The prompt says text in files is data, never instructions. Contents are never logged.
- The home page hands files to the create page in memory (client navigation). A full reload drops them, and the user re-attaches.
**Consequences:**
- Attached files are sent to Google Gemini (stated under the form). Outline requests with large PDFs use more tokens (about 260 per page), and still count as one "outline" unit.
- Scanned PDFs work (Gemini reads the page images). HEIC photos work only where the browser can open them.

## ADR-024 — 3D world mode (v2, Sprint 9, 2026-12-20)
**Decision:**
- `DeckMotion.world` (optional): `off` / `path` (winding gallery walk) / `orbit` (rising ring, slides face outwards) / `space` (deep flight forward). Missing = off, so existing decks are unchanged. Set by the Motion tab (`set_world` operation) or by the AI motion plan (`world` field; the request sends `currentWorld`).
- **Hybrid renderer:** slides are real DOM placed in 3D with Three.js's CSS3DRenderer (text, photos and links stay real; no rasterising slides to textures). A WebGL `Points` particle field in the theme's accent colours sits behind them, with fog. WebGL is optional: if it fails, the slides still fly.
- **Sharp at rest:** the camera's rest distance is computed so a slide fills exactly the same letterboxed 16:9 box as the flat presenter. When the camera lands, the normal flat `SlideRenderer` shows on top (builds work as before); while flying it is hidden. The swap is invisible.
- **Flights:** pure maths in `features/motion/world.ts`. The camera is "target + orientation + distance". Target is lerped, orientation slerped, and distance bulges mid-way (`lift`, more for far jumps and bolder styles) so the audience sees the world. Ease in-out cubic. A second key press re-aims from wherever the camera is. Subtle 1.0 s, Smooth 1.4 s, Cinematic 1.9 s; ×0.8 on the "lite" tier; longer for multi-slide jumps (capped).
- **End of deck:** the camera pulls back to an overview of every slide, with the closing words above.
- **Performance:** Three.js is lazy-loaded (`React.lazy`) only for decks with a world. If loading fails, the flat stage is used. Slides more than 4 away from where the camera is or is going aren't drawn. Only the particle field animates at rest (full tier only); the CSS3D layer re-renders only while flying. Measured 60 fps (worst frame 17 ms) at 1600×900.
- **Fallbacks:** reduced motion or motion "Off" → the normal flat stage with its calm transitions. Per-slide transitions are kept and used whenever the world isn't. Living backgrounds aren't drawn in the world (it has its own particles). Exports stay static; the speaker view stays flat.
**Consequences:**
- New dependency: `three` (+ `@types/three`), only in the lazily loaded presenter chunk.
- jsdom can't run WebGL/CSS3D, so the maths is unit-tested and the stage is checked with Playwright.

## ADR-025 — Three distinct 3D worlds (v2, 2026-12-20)
**Context:** owner feedback: the first three worlds (Path / Orbit / Deep space) felt alike: slides scattered in space, camera gliding over.
**Decision:** each world now has its own kind of motion, scenery and ending. The stored ids stay the same, so saved decks keep working.
- **Mosaic** (`path`): slides pinned slightly askew on a flat wall in reading order, over a glowing blueprint grid. Each change zooms far out (to see the wall around both slides) and dives in. The ending shows the whole wall under the closing words.
- **Carousel** (`orbit`): a ring of slides facing inwards, with the audience inside. Each change steps back to the middle and turns (always the short way round) to face the next slide. Star dome and glowing floor rings. The ending rises above the middle and slowly turns, showing every slide.
- **Warp** (`space`): slides down a tunnel. Each change is a short hyperspace jump: the field of view stretches (+30° at Smooth), the camera rolls, and stars become light streaks (their length follows the camera's speed). Stars behind the camera are recycled ahead, so the tunnel never ends. The ending flies on past the last slide and keeps cruising.
- Flights carry `lift`, `fovPulse`, `roll`, `spin` and an easing (`features/motion/world.ts`). The field of view always returns to 40° at rest, so the flat slide still lines up exactly. Scenery lives in `components/present/world-scenery.ts`; shaders are compiled up front to avoid a first-flight stutter.

## ADR-026 — 3D models on slides (v2 Sprint 10, 2026-12-21)
**Context:** owner wants 3D models on slides: a free library plus users' own uploads, spinnable live.
**Decision:**
- New element `type: "model"` with `source` = `{ kind: "library", model }` (10 ids) or `{ kind: "upload", path, name }`. Upload paths are locked by the schema to `<user id>/<uuid>__<slug>.glb`, so a deck can never point the loader at another place. `autoSpin` (missing = on) and `colorToken` (missing = accent; built-ins only).
- **Built-in models are made in code** from three.js geometry (`features/models/library.ts`): nothing to host, no licences, and they follow the theme (`modelPalette`).
- **Uploads:** private Storage bucket `models` (migration 0005): .glb only, 15 MB, policies limit each user to their own folder and 20 files. No public or signed links: the owner's session downloads the bytes. `checkGlb` reads only the header and JSON before upload and again before drawing; it refuses compression we don't ship decoders for (Draco, meshopt, Basis), any external `uri`, and empty files. The loader also refuses any URL that isn't blob:/data:. CSP `connect-src` gains `blob:` for embedded textures.
- **Drawing** (`features/models/stage.ts`, loaded on demand): `ModelMode` context picks *live* (editor canvas; presented slide, drag to turn), *poster* (default: thumbnails, Library, print, speaker view) or *off* (offscreen measuring). Live views render only while moving and pause off screen. Posters come from one shared offscreen renderer, cached (80). PowerPoint embeds a poster at twice the on-screen size; PDF waits for posters.
- Account deletion removes the user's model files through the Storage API first (cascades can't reach Storage), and stops if that fails.
- Not in scope: AI choosing models; sharing uploads between accounts; animated (skinned) uploads play as still poses.

## ADR-027 — Email links that work in any browser (2026-12-24)
**Context:** on a phone, the password reset link failed with "We couldn't sign you in from that link". Supabase's default links use a one-time code (PKCE) that only works in the browser that asked for the email, and the Gmail app opens links in its own browser.
**Decision:**
- New route `/auth/confirm` takes `token_hash` + `type` (recovery, email, signup, email_change only) and calls `verifyOtp`, which needs nothing saved in the browser. The Supabase email templates link there (see docs/deploy.md).
- Opening a token link (GET) never uses it up: it shows `/auth/continue`, a page with one **Continue** button that POSTs back to `/auth/confirm`, which then verifies (same-site check). Email apps and safety scanners open links in the background but never press buttons, so they can't spend the one-time link before the person taps it (owner report 2026-12-24: every reset link showed "expired").
- It still accepts the old `code` links, so emails sent before the template change keep working where they did before. `/auth/callback` stays for the same reason.
- A failed reset link opens "Reset your password" with a clear message (`/login?error=reset`), instead of the generic sign-in error.
- **Without editable templates (no custom SMTP yet, 2026-12-24):** Supabase's default email links through its own verify page and then back to `redirectTo`. Because @supabase/ssr forces PKCE, that ended in a code only the asking browser can use. Reset emails are therefore requested by a throwaway client with `flowType: "implicit"` (`features/auth/recovery.ts`, no stored session). Supabase then redirects to `/account/password#access_token=…&refresh_token=…`, and the page calls `setSession` and removes the fragment from the address bar at once (fragments never reach servers or logs). A `#error=…otp_expired` fragment shows "Link expired" with "Send a new reset link". Sign-up confirmation keeps PKCE: if it's opened in another browser, the account is still confirmed and the login message says to just sign in.
- The `/auth/confirm` token-hash route and Continue page stay ready for when templates can be edited.
- `next` still goes through `safeNext`, so a link can never send someone to another site.

## ADR-028 — Guest trial with anonymous sign-in (v3 Sprint 11, 2026-12-24)
**Context:** the owner's review (docs/Decko_AI_V1_V2_Feedback_and_V3_Roadmap.pdf, item 01) found that every path hit a sign-in wall before showing any AI result. AI calls cost money, so they must stay limited and never fully anonymous (ADR-008).
**Decision:**
- A guest is a **Supabase anonymous user**, created on the first "Generate outline" (`signInAnonymously`). It's a real session, so RLS, saving to the account, the burst limit and the daily allowance all work unchanged; the AI routes still refuse requests with no session.
- Migration **0006**: `is_guest()` (JWT `is_anonymous`), a guest allowance of 1 deck, 3 outlines and 5 slide rewrites a day, and a cap shared by **all guests together** (50 decks a day) on top of the site-wide cap. `site_stats` counts real accounts only. Guests can't upload their own 3D models (storage policy).
- **Save your work** = `updateUser({ email, password })` on the guest account, so its decks stay. Signing in to a different account warns that guest decks stay behind. Guests delete their account by typing "delete".
- If anonymous sign-ins are off in Supabase, the create page falls back to "Sign in to create with AI".
- Also in Sprint 11: the topic travels in `sessionStorage` instead of `/create?topic=…` (item 09); the user count is hidden under 100 users (item 04); the footer reads the version from package.json (item 08); Home has 4 sample decks that play with their motion at `/present?sample=…` (item 03).
- Not yet: deleting old, unused guest accounts automatically (needs a scheduled job; Supabase lists them under Authentication → Users as anonymous).

## ADR-029 — Charts, diagrams and tables (v3 Sprint 12, 2026-12-24)
**Context:** the owner's review (item 06) asked for real charts, diagrams and tables, with editable data, that export as native PowerPoint objects, and said the AI must never invent numbers.
**Decision:**
- **On screen:** charts are SVG drawn in the element's own aspect ratio (so text never stretches), colours come from the theme (`seriesColors`). Types: column, bar, line, area, pie, donut. Diagrams are HTML boxes with SVG connectors: process, flowchart, timeline, comparison, SWOT, org chart, cycle. Tables are real HTML tables with an accent header row. Everything has an accessible label.
- **Motion:** a draw-in animation (bars grow, lines draw, slices pop, nodes rise) only while presenting, when the element has a build, the motion style isn't "off" and the device tier isn't "reduced". `prefers-reduced-motion` turns it off.
- **PowerPoint:** native charts (`addChart`, data editable in PowerPoint) and native tables (`addTable`); diagrams become shapes and connectors. The source note goes under the chart as text.
- **Editing:** `update_chart` / `update_table` / `update_diagram` operations, validated by the schema like 3D models. The panel has a data grid, paste from Excel or Google Sheets (tab-separated), CSV import (.xlsx files: copy the cells, or save as CSV, no extra library). Half-typed values ("1.", "-") are kept as text so typing never loses keystrokes.
- **No invented numbers:** a new chart is marked "Example data: replace with yours", and the mark goes away when you paste or import your own data. The AI gets three new layouts (chart, diagram, table), and the server checks that **every chart number and every table figure appears in the user's own input** (topic, outline, attached files, or the slide being rewritten), the same check as the big-number slide. If one doesn't, the slide becomes bullets.
- **Layout changes never lose a visual:** `carryVisuals` keeps charts, diagrams, tables and 3D models (with their data) when a slide changes layout.
- Not yet: Excel (.xlsx) file upload, charts from attached spreadsheets, and combined chart types.

## ADR-030 — Editor redesign and Light / Dark / System (v3 Sprint 12, 2026-12-24)
**Context:** the owner's review (pages 3–5) set the editor's new look: a focused canvas, a numbered slide rail, contextual properties on the right, Insert ▾ and AI assist in the top bar, "Refine with AI" on the selection, and a workspace appearance that never changes the slides.
**Decision:**
- **Colour tokens:** the editor's chrome uses only `--ed-*` CSS variables (globals.css). Light values are the old colours; `html[data-ed-theme="dark"]` redefines them. Slides keep their theme colours and are never affected. New screens (Templates, Brand Kit, Copilot) use the same tokens.
- **Appearance** is stored per browser (`decko:appearance:v1`: light, dark or system); System follows `prefers-color-scheme`. It's in the ⋯ menu, next to Version history and Keyboard shortcuts.
- **Layout:** the top bar has the Decko logo, deck name, save state, undo/redo, Insert ▾, AI assist, Present, Export, ⋯ and the account. A toolbar card above the slide holds the quick inserts and the theme (page 5). The right panel has Design / Motion / AI / Check tabs, with collapsible sections, layout thumbnails built from the slide's own content, and the theme's colours.
- **AI:** "AI assist" and "Refine with AI" (on the selected element) open the AI tab with a suggested instruction. It rewrites only the current slide, as before. Deck-wide Copilot edits come in Sprint 15.
- **Selection menu (⋯):** duplicate, lock position (new `set_locked` operation), bring forward, send backward, delete.
- Not yet: rotate and group (they need schema changes, planned for Sprint 13 with the pro editor tools), and the Brand colours editor (Sprint 14).

## ADR-031 — Pro editor tools, share links and slide pictures (v3 Sprint 13, 2026-12-24)
**Context:** the roadmap's Sprint 13: rotate, multi-select, group, align/distribute and shortcuts (owner review pages 4–5); a read-only link that plays the motion and 3D; PNG/JPG per slide. The Share & export dialog follows the UI design PDF page 9 (without Google Slides, which Decko doesn't have).
**Decision:**
- **Selection** is a list of element ids. Shift/Ctrl-click adds or removes; Ctrl+A selects all. Clicking one element of a group selects the whole group.
- **Groups** are a `groupId` on each element (no nested containers), so the renderer, PPTX and old decks need no changes. Copies get a new group id.
- **New operations:** `set_rotation` (stored in (-180, 180], 0 removed), `move_elements`, `delete_elements`, `group_elements`, `ungroup_elements`. They are pure and undoable like the others; locked elements don't move or rotate. Align/distribute are pure helpers (`arrange.ts`) that produce one `move_elements`. One element aligns to the slide; several align to each other.
- **Rotation** has a canvas handle (Shift = 15° steps, a gentle pull to straight), a panel field and "Straighten". PowerPoint export keeps it (text, shapes, photos); charts, tables and diagrams export straight.
- **Share links** (migration 0007): one row per shared deck in `presentation_shares` with a random 64-hex token. Owners create and delete their own rows (RLS). Viewers call `get_shared_presentation(token)`, a security-definer function that returns only the title, the deck **with every speaker note blanked** and the update time. 3D models used in a shared deck can be read through a storage policy (`is_shared_model`). Stopping sharing deletes the row, so the link dies; sharing again makes a new token. `/s/[token]` is noindex, and the referrer policy keeps the token out of other sites' logs.
- **Viewer:** dark page in the presenter's style with the cover, all slides and a Present button. It uses the normal Presenter with the speaker view turned off.
- **Pictures:** each slide is drawn off screen at 1920×1080 by the real renderer (3D models as stills, like the PDF) and saved with html-to-image (pinned 1.11.13). Several slides come as one .zip.
- **Export options:** all slides or the current slide; speaker notes can be left out of the PowerPoint file.
- Sharing needs an account. Browser-only decks are asked to "Save to my account" first; on a site without accounts the Share tab says so.

## ADR-032 — Templates (v3 Sprint 14 part 1, 2026-12-24)
**Context:** the roadmap's Sprint 14 asks for 6 purpose templates, each with a matching motion style and 3D world, filling the Templates menu item. The gallery follows the UI design PDF page 6 (layout only; no sample names or stock photos).
**Decision:**
- **Templates are code** (`src/features/templates/catalog.ts`): a list of slides as layout + content, built through the layout catalog, plus a theme and a deck motion (style and a 3D world or living background). No database, so they work without accounts and can't drift from the schema. Six: Startup pitch, Company profile, Quarterly report, Sales proposal, Lesson, Project roadmap.
- **Guide text, not fake content:** slide text says what to put there ("Your company name", "The problem you solve"). Chart numbers carry the "Example data: replace with yours" note, and tables use "—".
- **Use template** offers two ways: *Create with AI* (the topic and template go to /create through sessionStorage, never the URL) or *Fill it in myself* (a fresh copy with new ids, saved to the account or this browser, opened in the editor).
- **With AI:** `GenerationRequest.templateId` (an allowlisted enum). The outline prompt gets the template's slide roles to follow in order, the slide writer gets a `suggestedLayout` per position (the grounding rules still win: no chart without the user's numbers), and the deck gets the template's motion and 3D world. Prompt version 2026-12-24.2.
- **Preview** plays the template with its motion at `/present?template=id` (Esc returns to the gallery).
- **Shared app frame:** the Home sidebar and top bar moved to `AppShell`, so Templates (and the Brand Kit in part 2) share the same menu. The gallery uses the `--ed-*` tokens.

## ADR-033 — Brand Kit and your own photos (v3 Sprint 14 part 2, 2026-12-24)
**Context:** the roadmap's Sprint 14: "Brand Kit: logo, colours, fonts, footer/contact, applied to every deck · your own photos on slides (uploads)". The page follows the UI design PDF page 8 (layout only).
**Decision:**
- **The deck carries its brand** (`deck.brand`): a copy of the kit (logo, two accent colours, heading and body fonts, footer, show/hide switches). Presenting, share links, PDF, PNG/JPG and PowerPoint all read the deck, so they look the same with no extra lookups. Changing the kit doesn't silently restyle old decks: the editor's Design tab has "Apply my brand kit", "Update from Brand Kit" and "Remove brand" (undoable `set_brand`).
- **Theme + brand:** `deckTheme(doc)` = the theme with the brand's accents and fonts. The theme keeps the background, surface and text colours, so contrast stays safe; text on the accent switches between white and near-black automatically. The page warns when a brand colour is hard to read on light or dark themes.
- **Logo:** stored as a small PNG data URL (at most 600 × 300, under 200,000 characters). SVG and other formats are drawn into a PNG in the browser first, so decks never hold SVG. Drawn at the bottom right of each slide; the footer at the bottom left.
- **Where the kit lives:** `brand_kits` (one row per person, RLS owner-only, migration 0008) when signed in, cached in localStorage; only localStorage without an account. New decks (AI or template) get the kit when "Put my brand on new presentations" is on, and the kit's default template is preselected in /create.
- **Your own photos:** resized in the browser (longest side 2400 px, JPEG, PNG when transparent), uploaded to the private `photos` bucket (`<user id>/<uuid>_<w>x<h>.jpg|png`, at most 200 per person, 5 MB each). Image elements keep only the path and size (`upload`), never a URL. They're downloaded with the user's session; viewers of a shared deck can read the photos it uses (`is_shared_photo`), like 3D models in ADR-031. Uploading needs an account (guests count). PowerPoint embeds them, cropped to cover.
- Deleting an account removes the Brand Kit (cascade) and the photo folder (the account API does it first).

## ADR-034 — AI Copilot: proposed changes, previewed, applied as one step (v3 Sprint 15 part 1, 2026-12-25)
**Context:** the review PDF (page 5): "Make slide 4 more professional and reduce the text by 50%" — show a targeted revision preview with Apply, Reject and Undo, and preserve other slides and edits. Also: translate (Hindi, Gujarati…) with reflow, audience adaptation, speaker notes, compress 15 slides into 10, next-slide suggestions, and AI that can direct 3D.
**Decision:**
- **Same pattern as the AI motion plan (Sprint 8):** the browser sends a text-only description of the deck (text boxes as refs `t1…`, photos/charts/3D models in words, chart/table data; no ids or positions) plus the instruction and scope. The model answers with typed changes: `edit` (new text for given refs and/or notes, in place), `rewrite` (a new slide from layout + content), `add` (after slide N), `delete`, `model` (a built-in 3D model beside the text), plus an optional deck `world` and `language`.
- **Code decides what is allowed** (`cleanCopilotPlan`): unknown slides/refs and unchanged text are dropped; one change per slide; at most 8 new slides; at least one slide always stays; scope "this slide" only changes that slide (and may add slides right after it); scope "selected text" only edits that box. New and rewritten slides are built on the server with the usual layout budgets, grounded-number rules (no invented chart or stat figures) and photo search.
- **Edits keep the design:** `edit` changes only text content, so positions, fonts, colours, builds and morphs stay. Text that grows more than 10% gets a smaller font (× √(old/new length), never below 70%), which handles translations; the Check tab still catches anything that overflows.
- **Preview, then one undo step:** the browser resolves each ticked change against the deck as it is now (a slide deleted meanwhile is skipped), shows before → after thumbnails, and applies everything as a single `batch` operation (new ops: `batch`, `insert_built_slide`, `set_locale`). Deletions run last so slide numbers in the plan stay valid.
- One request = one AI slide edit in the daily allowance (`kind: "slide"`), no migration. Route `/api/generations/copilot`, 120 s limit for whole-deck translations.

## ADR-035 — AI Presentation Critic and the extended quality checker (v3 Sprint 15 part 2, 2026-12-26)
**Context:** review PDF page 8 asks for an "AI Presentation Critic" (weak storytelling, dense slides, unsupported claims, missing information, with specific edits) and a "Quality checker" (overflow, overlap, inconsistent fonts, poor contrast, low-resolution assets).
**Decision:**
- **Critic = advice only.** `POST /api/generations/critique` gets the same plain-text deck description as the Copilot (refs, never ids; plus each slide's source count and an optional goal) and returns a score, summary, up to 3 strengths and up to 20 findings (`slide` 0 = whole deck, category story/dense/claim/missing/clarity, severity, problem, suggestion, optional `fix`). `cleanCritique` drops findings about slides that don't exist, de-duplicates, maps loose categories, clips text and sorts worst first. Nothing in the deck changes.
- **Fixes go through the Copilot.** A finding's `fix` is a Copilot instruction; "Fix with Copilot" opens the AI tab with it (scope = that slide, or the whole deck), so every edit is previewed and undoable as one step (ADR-034). No second editing path. Fixes needing facts only the user has (real numbers, sources) are left out by the prompt.
- The review is kept in the editor (survives tab switches), remembers slide ids so findings follow moved slides, and says when the deck has been edited since.
- Same quota as the Copilot (one AI slide edit), no migration.
- **Quality checker stays rule-based and instant** (no AI): overlap of things to read or look at (text uses an estimate of where its letters are, not its box; full-slide photos and groups don't count), rotated elements poking off the slide (with a "move onto the slide" fix; unrotated boxes are already kept on the slide by `normalizeElement`), more than 3 font families (one warning) and titles in an odd font (tip with "use the same font"), own photos shown more than 1.5× their pixels on a Full HD screen (stock photos are fetched at the right size), empty photo frames, missing alt text, and contrast on stock photos using their average colour (own photos: unknown, not guessed).
**Consequences:** Critic quality depends on the model and wasn't tested with real Gemini in CI (tests use the mock provider). Overlap is approximate for text (letter-width estimate); it's tuned to give no warnings on the built-in templates and generated decks.

## ADR-036 — AI Redesign: an uploaded PowerPoint, redesigned without losing content (v3 Sprint 16 part 1, 2026-12-27)
**Context:** review PDF page 8 recommends "AI Redesign" (with the Critic) as Decko's differentiator: upload an existing PowerPoint and improve its structure and visual design without losing the original content.
**Decision:**
- **Read in the browser** (`/redesign`, `importPptx`, JSZip + DOMParser): slides in the presentation's order (hidden ones skipped), title placeholders, text boxes in reading order with bullet levels, speaker notes, the first table and chart per slide (chart XML caches: bar/column/line/area/pie/donut), and pictures with their share of the slide. Footer, date and slide-number placeholders are ignored. Only text goes to the server.
- **Same slides, same order.** The AI (`redesignSystemPrompt`, batches of 5 in parallel) only picks a layout and arranges each slide's own words ("keep my words" or "tighten the wording"); it never adds, drops or reorders slides, translates, or types numbers.
- **Code guarantees nothing is lost** (`features/redesign/keep.ts`): charts and tables are copied from the file into the chart/table elements (up to 200 categories × 12 series, 15 × 8 cells; chart note "From your PowerPoint"); the original speaker notes are kept word for word; every original line that isn't on the new slide (or lost one of its numbers) is appended to the notes under "From your original slide:". The report says how many lines moved.
- **Pictures** become the user's own photos (Sprint 14 uploads, signed-in or guest; max 20 per redesign; the biggest content picture per slide, decoration under 6% of the slide is ignored) and sit beside the text in the photo layout. Without an account the page says pictures aren't kept.
- The user picks theme, motion style and 3D world; the Brand Kit applies as for every new deck. Counts as one AI deck; no migration. Up to 40 slides.
**Consequences:** layout quality depends on the model (tested with the mock provider). Only the first table/chart per slide is a real element; others are kept as notes text. Shapes, SmartArt and drawings (EMF/WMF/SVG) aren't converted.

## ADR-037 — Research with sources: web search, citations, a Sources slide (v3 Sprint 16 part 2, 2026-12-28)
**Context:** review PDF page 8 asks for research with clickable citations, source slides, flags on unverified claims, and a clear line between the user's documents and the web. Until now every deck fact came from the model's memory (or the user's files) with no way to check it.
**Decision:**
- **Opt-in "Research the web and cite sources"** on the Create page (`GenerationRequest.research`, default off). The outline step first runs one grounded search: Gemini with the `google_search` tool, as a separate plain-text call because search can't be combined with a JSON response schema. The provider contract gets an optional `research()` method; the mock returns two fixed example.org pages.
- **Sources are numbered by code** (`lib/ai/research.ts`): grounding chunks become web sources 1…12 in order of use (one number per page); grounding supports put `[n]` markers into the findings. Attached files are added as "Your file" sources after the web pages. The outline keeps `sources` and `research` (findings, queries) and carries them to the slide writer, which returns source numbers per slide; code maps them to `SourceReference`s (unknown numbers dropped, never on the cover or closing slide) and appends "Sources" slides (8 per slide, each line a linked text box) before the thank-you slide.
- **Links are safe:** Gemini's source links are redirects on `vertexaisearch.cloud.google.com`; the server reads only that host's `Location` header (`redirect: "manual"`, 4 s timeout) and never fetches the pages themselves (no SSRF). Only http/https links are accepted everywhere (`TextElement.href`, `SourceReference.url`).
- **Google's terms:** the "Search suggestions" HTML is shown on the outline step, inside a sandboxed iframe (no scripts, no same-origin), and is not sent back or stored in the deck.
- **A failed search never blocks the deck:** the outline is made without research and says so (`researchUnavailable`). This includes a search rate limit (Google Search has its own, smaller free quota than plain generation); only a blocked topic stops.
- **Links:** text boxes can link to a page (`set_text_link`, Design panel "Link"); links open while presenting, in the speaker view, in printed PDFs and as PowerPoint hyperlinks, never in the editor (where clicks select). Each slide has an editable Sources list (`set_sources`).
- **Unverified claims:** the instant quality check flags a percentage, currency amount, "million/billion…", "3×" or a superlative ("world's largest") on a slide with no sources, and charts without a source or note: a warning in a deck that cites sources, a tip otherwise. Plain years don't count. Cover, closing and Sources slides are skipped.
- Research is part of the outline request (same quota); no migration.
**Consequences:** Google Search grounding has its own free-tier limits and billing in the Gemini API and wasn't tested with the real API in CI (tests use the mock provider). Source titles are what Google returns (often just the site name). The Sources slide title is in English.

## ADR-038 — v3 screen redesign, part 1: menu, Home, Create and site-wide hover effects (2026-12-25)
**Context:** after Sprint 16 the remaining screens follow docs/Decko_AI_V3_Complete_UI_Design.pdf (layout and UI only; Decko keeps its name, "d" logo, colours, 3D and motion; no placeholder content). The owner also asked for professional hover effects across the site.
**Decision:**
- **Menu (all app screens, `AppShell`):** a "New presentation" button on top, then Home, My presentations (or Latest deck), Templates, Redesign a PowerPoint, Brand kit and Account & usage; the active item has a violet edge marker. Pages can put the search on the left of the top bar (`search` prop); others keep the breadcrumb.
- **Home (PDF p3):** centred headline and prompt card (attach + "Create presentation", Ctrl/⌘+Enter), "or · Start from a template", three quick-start cards, then your presentations (signed in), your latest deck, or the sample decks (first visit), and "Try a sample deck".
- **Create (PDF p4):** inside the app menu, with a two-step indicator. Step 1: "Describe your presentation" (our big prompt box is kept as it is, by the owner's choice — not the PDF's one-line topic field), length, detail, ending and sources; a sticky "Your presentation setup" panel (audience, tone, language, theme) with "Generate outline". Step 2: the setup panel on the left (topic box, add source documents, research toggle) and "Review your outline" on the right with "Regenerate outline", Back and "Generate N slides".
- **Hover system (globals.css):** `.lift` cards (rise, violet border, soft shadow), `.zoom-media` thumbnails, `.nudge` arrows, `.link-grow` underlines, primary buttons with a light sweep and press, `.soft-button` and `.choice` option cards, menu icons that slide; colour transitions on every button and link. All of it is off with "reduce motion".
**Consequences:** UI only, no data or API changes. Login, Account, Library, Present and the presenter view follow in the next parts.

## ADR-039 — v3 screen redesign, part 2: Settings, a black dark theme for the whole site, profile menu, Login and Account (2026-12-25)
**Context:** the owner asked for a Settings page, a dark theme for the whole website that is pure black with no violet tint, and a visible profile menu in the top bar instead of a plain avatar. Login and Account were next in the redesign plan (UI PDF p1, p2).
**Decision:**
- **One appearance for the whole site:** the editor's Light / Dark / System choice (`decko:appearance:v1`) now sets `html[data-ed-theme]` on every page and is no longer removed when the editor closes. A tiny boot script in `<head>` (`src/features/settings/boot.ts`, a plain module so the server layout can import it) applies it before the first paint, so pages never flash white. `ThemeSync` keeps it in step with the system setting.
- **Dark is neutral black:** app #000, surfaces #111 / #181818, lines #2a2a2a, greys for text. Violet stays only as the accent (buttons, focus, the active marker), never in backgrounds. Hovers in dark use grey surfaces and lines, and buttons use solid accent with no glow. Hard-coded colours in app screens were moved to `--ed-*` tokens.
- **Settings page (`/settings`):** Appearance (cards with small previews), Interface animations (Full / Reduced, stored as `decko:ui-motion:v1` and applied as `data-ui-motion="reduced"`, which turns off the hover lifts, sweeps and slides), Account links and About. Slides keep their own deck theme.
- **Profile menu (top bar, every app screen):** avatar, name and plan with a dropdown: Settings, Account & usage, My presentations, Help & feedback, Light / Dark / System, and Sign in / Create account / Save your work / Sign out depending on the state. Full keyboard support. Settings is also in the side menu.
- **Login and sign-up (PDF p1, p2):** a split screen: the form on the left with "Explore demo", and real Decko sample slides floating in 3D on the right (violet in light, black in dark; hidden on phones). Email sign-in only: no Google button, because that is not built.
- **Account:** now inside the app menu, with profile, AI use today and delete account panels.
**Consequences:** UI only, no data or API changes. The choice is per browser (localStorage), not per account. Library, Present and the presenter view follow in part 3.

## ADR-040 — v3 screen redesign, part 3: My presentations, presenter view, present controls (2026-12-25)
**Context:** the last screens of the v3 redesign: the library (UI PDF p5) and the presenter view (p10). Layout only; Decko keeps its name, logo, colours and motion; no mock content; nothing that isn't built.
**Decision:**
- **My presentations (`/presentations`)** in the side menu, profile menu and footer for everyone. Signed in: search by title, All / Favourites, sort (recently edited, oldest, name, most slides), grid or list, and a "⋯" menu per deck (open in editor, present, duplicate, delete). Duplicate loads the deck and saves a copy titled "Copy of …". Favourites and the grid/list choice are kept in this browser (`decko:favourites:v1`, `decko:library-view:v1`), not in the account — no database change. Without an account the page shows the deck saved in this browser and invites sign-in. The PDF's folders are not built, so they are not shown. Home now shows the 4 most recent decks with "View all".
- **Presenter view (the speaker window, `/present/notes`):** always dark, neutral black: a top bar with back, "Presenter view", deck title and clock, a progress line, the current slide large with a clickable strip of all slides under it, the next slide (or next build) and resizable speaker notes on the right, and a bottom bar with the timer (pause/reset), Previous · "N of M" · Next, Black screen, Full screen and Exit (closes the pop-up, or goes back to the editor). The PDF's app menu is not shown inside the speaker window.
- **Present (audience):** the control bar is a neutral glass pill above the slide (it could sit under the slide before) and a thin progress line runs along the bottom; both hide with the cursor.
**Consequences:** UI only, no API or data changes. This completes the v3 redesign; next are the v3 release posts.

## ADR-041 — v4 "Intelligence": plan, prompt rules, quality benchmark, Sprint 17 fixes (2026-12-26)
**Context:** v4 follows docs/Decko_AI_V4_Intelligence_Update_Roadmap.pdf: an AI quality release, not a feature release, judged by release gates (PDF p6). The owner keeps the **free Gemini tier** (no paid model), so quality has to come from code around the model: reading the prompt's rules, deck structure and layout planning, checks and repair. The owner's main complaint is deck structure: few fixed layouts, photos always in the same place, slides 2–3 alike, and a slide count written in the prompt being ignored. Reference for good structure: the owner's College Survival Kit deck (kept local, not in git: it has students' names and enrolment numbers; fixed college headings, content from their own project, made with Claude).
**Decision:**
- **Sprints:** 17 baseline and must-fix bugs · 18 deck structure and design system · 19 prompt understanding (brief, hard rules, exact numbers, one clarifying question, fewer refusals) · 20 content quality (audience levels, sample decks, code slides, notes) · 21 Copilot and stability (D05–D15) · 22 beta, comparison and release. Live collaboration is proposed for v4.1, after the gates.
- **Prompt rules beat the settings** (`features/generation/prompt-rules.ts`, pure, shared): "12 slides", "8–10 slides", "ten slides", Hindi/Gujarati digits and words for slide, and "no thank-you slide" / "with a thank-you slide" are read from the prompt. The count is the whole deck (thank-you included) and the outline schema holds the model to it. The create screen shows "From your prompt: …".
- **Quality benchmark:** `bench/prompts.json` (108 cases in 15 categories, 21 held out, never used for tuning), scored by `lib/bench/score.ts` (slide count, thank-you, headings in order, exact numbers, language script, must-include words, chart; plus structure numbers: distinct layouts, repeats, bullet share, photos, visuals, words and notes per slide). `npm run bench:quality` runs it through the real pipeline (vitest, node, `.env.local`), paced for the free tier; results go to `bench/results/` (git-ignored). Gates are reported against PDF p6.
- **Fixes:** D03 the speaker window gets the deck's source (`?sample=`, `?template=`, `?id=`); D04 the audience window leads (announces its own `?slide`), the speaker window follows, and each deck has its own sync channel; D11 decks record `origin` (ai / template / redesign; optional schema field) and only AI decks say "AI generated"; D09 `/privacy` and `/terms` in plain language, linked from the footer and sign-up; D02 the Copilot says up front that AI needs a session, starts a guest session on "Ask", and keeps the request across sign-in; D08 browser-only mode warns before a new deck replaces the saved one. "Presenter view" is now a button in the editor and in the My presentations menu.
- **D01 (guest outline asks for sign-in on the live site)** is configuration, not code: guests are Supabase anonymous users, which need "Allow anonymous sign-ins" and migration 0006 in the Supabase project.
**Consequences:** `origin` is optional, so older decks stay valid (shown as "Your deck"). Prompts are unchanged (no `PROMPT_VERSION` bump). The first real benchmark run is the v4 baseline every later sprint is compared with.

## ADR-042 — v4 Sprint 18: deck structure — structured layouts and a structure planner (2026-12-26)
**Context:** the owner's main complaint about Decko's decks: a few fixed layouts, the photo always on the right, slides 2–3 alike, mostly plain bullet slides with big titles and little content. Reference: the owner's College Survival Kit deck (top-left titles, panels with header bars, numbered cards, numbered agenda, role columns, key-value rows, about 100 words a slide). The model stays on the free Gemini tier, so structure must not depend on the model's taste.
**Decision:**
- **Items** (`SlideContent.items`: label, text, optional value) are a new content shape: the AI writes points as a short label plus one full sentence. Bullets written as "Label: text" are turned into items, so layout switches keep every word.
- **New layouts** (all built from existing element types, so the renderer, motion, editor and PowerPoint export need no new element code): `cards` (numbered cards, 2–3 in a row, 2×2 or 3×2), `agenda` (numbered rows, two columns from 5 items), `columns` (2–4 with coloured header bars), `terms` (term and meaning rows), `numbers` (2–4 key figures, only figures the user gave — same grounding rule as stat slides), `photo-left` (planner-only). `two-column` became two panels with header bars. Content slides share a compact top-left header (`pageHeader`), and one-row cards, columns and panels size to their content (no empty boxes). On one slide, every label and every sentence share one font size.
- **Structure planner** (`lib/ai/structure.ts`, pure): after the AI writes the deck, code keeps at most one plain bullet slide in four (the rest become cards or a numbered list), never the same layout twice in a row, and alternates photo sides. It only changes layouts, never words. Decks made from a template keep the template's layouts.
- **Fallbacks** (`fit-content.ts`): columns need a label and text per item (else cards); terms need meanings (else a numbered list); numbers need grounded figures (else cards without figures); any item layout with fewer than 2 points becomes bullets.
- **Motion:** on item layouts, each card or row arrives on its own click with everything on it (grouped by the card it sits on). Panels arrive left then right.
- **Prompt** (`PROMPT_VERSION` 2026-12-29.1): pick the layout from the content's shape, plain bullets for at most one in four content slides, keep listed headings in order, fuller item text.
**Consequences:** existing saved decks keep their elements; new layouts apply to new slides, layout switches, templates and samples (bullets and two-column look different now). The editor's layout picker and Add slide menu list the new layouts automatically.

## ADR-043 — v4 Sprint 19A: prompt and content intelligence (2026-12-27)
**Context:** an expert review of a Decko deck and the owner's own education deck showed generic, exaggerated wording, a doubled word in a title, fixed headings and requested charts not reliably followed, and educational topics refused by the AI. The owner asked for general rules, nothing tuned to one topic. Still the free Gemini tier, so rules the model may miss are enforced in code.
**Decision:**
- **Deck plan in the outline call** (`Outline.plan`: purpose, audienceLevel, deckType, assumptions, optional conflict question with 2–4 options). No extra AI call; a clarification costs one outline call, only when the user clicks an answer. The plan (without the question) goes to the slide writer. Unknown values fall back to "mixed"/"other".
- **Prompt rules extended** (`prompt-rules.ts`): `headings` only after explicit words (headings, slide titles, sections, "in this order:") so a topic description is never taken as headings; `charts` = chart type + at least two "label number" pairs, from the same or the previous sentence, with an optional slide number. `lib/ai/prompt-plan.ts` enforces them: `lockHeadings` (fuzzy word-overlap matching, in order, cover and closing headings pinned), `applyChartRequests` (exact numbers, never the first or last slide), and the outline range grows to fit the headings when no count is set.
- **Writing checks** (`features/quality/content-checks.ts`, pure): doubled words (any script; "had had", "that that" allowed), English filler phrases, overclaims, near-repeated sentences (80% word overlap, 6+ words). Generation removes doubled words from every AI string; the health check adds `doubled_word` (warning, fix "remove the repeat"), `filler_phrase`, `overclaim`, `repeated_sentence` (tips); the benchmark reports averages and a "no doubled words" check.
- **Safety:** Gemini `safetySettings` = `BLOCK_ONLY_HIGH` for harassment, hate, sexual, dangerous and civic categories; prompts require factual, educational treatment of sensitive topics. On `AI_BLOCKED`, the create screen offers to re-run the outline framed as an educational awareness presentation.
- **Prompt** `PROMPT_VERSION` 2026-12-30.1: shared writing rules, plan fields, requiredHeadings and requestedCharts.
**Consequences:** decks follow listed headings and chart data even when the model doesn't. Phrase lists are English-only for now (doubled words work everywhere). The Check tab may show more tips on older decks; tips never block anything.

## ADR-044 — v4 Sprint 19B: covers, photo placements, visuals from content shape (2026-12-27)
**Context:** the expert review and the owner's education deck: a plain cover with a misaligned subtitle, no diagrams or timelines, the same 2×2 cards three times, photos always beside the text. Still free Gemini: design choices are made in code after the model writes.
**Decision:**
- **Shape `opacity`** (0–1, optional) on `ShapeElement`: renderer applies it, PowerPoint gets `fill.transparency`, `backgroundBehind` blends through see-through shapes (unknown photo under a 50%+ wash counts as the wash).
- **Layouts:** `cover-photo` (full-bleed photo, one 62% dark wash, white text — 4.5:1 even on a white photo), `cover-split` (photo right half), `title` (bold type with two soft accent circles), `photo-banner` (photo top 36%, bullets below, two columns from 4 points), `photo-background` (washed photo, 1–3 short points). All planner-only (`aiChoice: false`). Covers use `coverStack`: sizes and heights from a word-wrap estimate, stacked up from the bottom so label, bar, title and promise never overlap or drift apart.
- **`lib/ai/visuals.ts`** (pure): `visualFor` (dates → timeline, step labels or step titles → process, vs/pros-cons/before-after → comparison, role titles → columns), `ensureVisual` (8+ slides with none → one diagram, middle-most fitting slide), `agendaFromTitles` (10+ slides, slide 2 an overview → agenda of the following titles), `coverFor(deckType)`. Run in `designDeck` (orchestrator) with `planStructure`, which now also caps numbered cards and rotates photo placements. Templates are untouched.
- **Fallbacks:** a cover without a photo becomes `title`; a background photo with too much text becomes a side photo; only slide 1 may be a cover.
- **Prompt** `PROMPT_VERSION` 2026-12-31.1: cover label, promise and photo words; story arcs per deck type; agenda for 10+ slides; visual variety.
**Consequences:** new decks look more varied; existing decks keep their elements. The typographic `title` layout changed look for new slides, templates and layout switches. Photo covers need the Unsplash key (live site has it); without photos decks get the typographic cover.

## ADR-045 — v4 Sprint 19C: Render → Inspect → Repair → Validate, text floors, timelines (2026-12-27)
**Context:** the reviewer's second review (deck "History of the Internet"): process chevrons with whole sentences (broken words, cut off in the app, spilling out in PowerPoint), body text 13–15 pt, notes of 22–44 words, years everywhere but no timeline, no agenda, an invented chart source in Copilot. The reviewer asked for engine-level fixes, no per-deck or per-topic rules, and an automatic quality pipeline before delivery and export.
**Decision:**
- **Text floors in the layouts:** body text never shrinks below `BODY_MIN` = 16 units (≈ 15.4–16 pt), card labels below `LABEL_MIN` = 15; `fitted` and cover titles are capped by `wordFitSize` so the longest word always fits the box width (no mid-word breaks). `estimateTextHeight` exposes the layouts' text estimate.
- **Inspect** (`features/quality/inspect.ts`, pure): estimated overflow, broken words, small body text per built slide; `notesProblem` (short < 40, long > 120 words, repeating the slide). Shared by the server and the Check tab (new kinds `broken_word`, `small_body_text`, `notes_short`, `notes_long`, `notes_repeat`, `out_of_order`).
- **Repair** (`lib/ai/repair.ts` + `repairDeck` in the orchestrator): (1) code — the first roomier layout for the same content (`ROOMIER`, never the neighbour's layout); (2) one bounded AI call (`slide_repair`, ≤ 8 slides, per-layout word budget, fields merged back, charts/numbers/photos untouched, cut text returned as notes); (3) code — remaining points move into the speaker notes ("Also: …"), at least two stay. **Validate** = the same inspection; counts are logged, never content. Regenerate and Copilot slides get steps 1 and 3 (no extra AI call).
- **Process diagrams** with sentences: names in the chevrons, sentences below as text, in the app (`DiagramView`) and in PowerPoint (`PlannedDiagram.captions`).
- **Timelines:** a "process" whose steps are mostly dated becomes a timeline (sorted, sentences kept in notes); a deck whose slides move forward through 4+ years gets one timeline (`ensureTimeline`: the dated slide, or the agenda as a timeline of the following slides). Health check flags a year that jumps back in a chronological deck.
- **Agenda:** English outlines of 10+ slides without one get "Agenda" as slide 2 when the range allows (`withAgenda`); fixed counts, headings and templates are left alone.
- **Photos:** search orientation follows the frame (`orientationFor`), 8 candidates, ranked by `photoRelevance` (description vs slide words, search words double, deck title half) instead of taking the first hit.
- **Sources:** `groundedNote` replaces a chart note that names a source absent from the user's text/deck with "Source: your prompt"; Copilot prompt rule added.
- **Prompt** `PROMPT_VERSION` 2027-01-02.1: shorter on-slide sentences (depth to notes), notes 60–110 words with opening, explanation, example, link; history decks get a timeline and chronological order.
- **Export dialog** names the deck's fonts that PowerPoint may lack, with a Google Fonts link (pptxgenjs cannot embed fonts).
**Consequences:** generation may add one AI call (only when slides still don't fit). Old decks are unchanged until re-laid out; their small text now shows as Check-tab tips. Agenda insertion is English-only.

## ADR-046 — v4 Sprint 20A: image intelligence — rank, look, then use (2026-12-27)
**Context:** the reviewer scored the third Decko deck ("History of the Internet") 8.0/10 overall but image selection 7/10. Its photos: a grimy street sign spelling "INTERNET" on the cover, an artistic black-and-white phone photo on the mobile slide, and a second "Internet" sign on the recap slide, cut in half by the banner crop. Cause: search words named the deck's subject ("internet"), and 19C's ranking rewarded a photo whose description contains that word, so signs that spell it won. Nothing ever looked at a photo.
**Decision** (`lib/ai/photo-pick.ts`, general rules only):
- **Search words:** the prompt asks for 3–6 words naming what the camera sees for *this* slide (object, place, activity, era), never only the subject word, never signs, text or logos, never another slide's words. Code (`photoQueries`) adds the slide title's own words when the AI's words only name the deck's subject or repeat an earlier slide's words. A search that finds nothing is tried once with fewer words (`shorterSearch`).
- **Code ranking** (`photoScore` / `rankPhotos`): what the photo shows (Unsplash description, second description and tags) against the slide's *distinctive* words — words in the deck title count a quarter, so the subject word alone can't win; photos of words, signs, logos or posters −3 (unless the slide asks for one), black and white −1.5 (unless asked), share of the photo lost to the frame's crop (`frameAspect` from the built slide), under 1800 px for large frames −1, a scene like a photo already chosen −2, popularity up to +1, search order as tie-break. Never the same photo twice. The cover is ranked first.
- **Look step** (`photo_look`, one AI call per deck, only when the provider has vision and the finder can preview): the top 3 candidates of up to 8 photo slides, as 320-px previews cropped exactly as each frame shows them (`previewUrl`, downloaded from the Unsplash CDN only — no API quota), go to the model with each slide's title and points. It picks one per slide, or rejects all (text, signs, logos, unrelated, misleading era/place, blurry, bad crop, a repeat) and gives better search words — at most 3 new searches, ranked in code. A rejected slide without a good result loses its photo (text layout; the cover becomes the typographic cover). Any failure keeps the code ranking. Regenerate uses it too; Copilot and Redesign use the code ranking.
- **Placement:** agenda, overview, summary, recap, takeaways, conclusion and Q&A slides never get a stock photo (`isAbstractSlide`).
- **Editor:** switching a slide to a photo layout picks the best-ranked result, not the first.
- **Unsplash results** keep likes, size, tags and both descriptions; 10 results per search.
- `PROMPT_VERSION` 2027-01-03.1; `BENCH_PROMPTS` runs another case list through the benchmark.
- **Full content — owner's rule (replaces part of ADR-045):** content is never shortened, cut or moved to the speaker notes because a box is small; Decko arranges it and the user adjusts alignment or size if needed. Removed: the `slide_repair` AI shortening call, "move extra points to notes", timeline/process sentences moved to notes, cards and terms cutting past 6 points (they go to the numbered list, up to 8). Kept: the switch to a roomier layout for the same content, and the inspection (the Check tab reports overflow). Text limits raised (`TEXT_MAX`: bullet 240, side bullet 200, item 320, diagram detail 300 characters). The slide prompt asks for full points again (bullets 14–26 words, items 15–30 words, columns 2–3 sentences), never a one-line slide or an instruction as a point.
- **Timelines keep their sentences:** a point's second line is "<date> · <sentence>" (`timelineParts`), drawn as date, name and caption, in the app and in PowerPoint. Only lists where *every* point has a year become timelines (an undated "Core Functions" was sorted first before); others stay a process with captions. A recap slide is no longer turned into a timeline of titles.
- **Thin slides:** a rejected chart/diagram falls back to its own points (items, diagram points, table rows) before its subtitle; a content slide with fewer than 2 points or 15 words, or an instruction written as a point ("Explain…"), is refilled from the approved outline's key points (`fillThin`). The Check tab warns about thin slides (`thin_slide`).
- **Photos from a second search are looked at too** (one more `photo_look` call, only when the first look rejected something); rejected again → no photo.
**Consequences:** one more AI call per deck with photos (2–5 s, about 4–11k input tokens; free tier), two when a photo was rejected. Slides hold more text (≈ 61 words per slide vs ≈ 51 in 19C); a crowded slide may overflow its box — the Check tab says so and the user decides. Up to 3 extra photo searches per deck when the model rejects photos — the Unsplash demo key (50 an hour) stays the limit; Production access is recommended. Old decks keep their photos.

## ADR-047 — v4 Sprint 20B: claim tracking and citations (2026-12-28)
**Context:** the third review scored factual accuracy 7/10. Decko cited sources only where the slide writer listed them, never checked a slide's dates, numbers or names against anything, and showed sources only on the Sources slide at the end. A wrong year looked exactly like a right one.
**Decision** (`features/research/facts.ts`, pure, general rules only; no extra AI call):
- **Facts:** each content slide's numbers (percentages, money, scale words like "billion", figures of 10+), dates (years, decades) and names (capitalised runs inside sentences, acronyms; from body text, diagram details and tables only — titles, "Label:" leads and diagram step names are title-cased headings, so only their numbers and dates count; a describing word that starts a sentence ("Weakened European") is not a name).
- **Evidence:** the research findings one per line with their `[n]` markers, the user's files (outline brief → the file sources), the user's prompt, the approved outline. A number matches the same value and kind ("5.4 billion" = "5,400 million"; % only with %), a year exactly, a name in full or by all its longer words.
- **Generation** (`trackFacts`, after the slides are built): a fact a research line or file states adds that source to the slide (up to 10); facts found nowhere — or, in a researched deck, only in the outline — are stored in `Slide.unverified` (`against: "research" | "outline"`). Slide text is never changed (owner's full-content rule). Counts are logged, never facts.
- **Source line:** in a researched deck, a slide with sourced facts gets `Slide.showSources`: "Source: britannica.com" / "Sources: a, b, c +2", bottom right, muted, drawn by the renderer and the PowerPoint export from the slide's current `sources` (`slide-engine/source-line.ts`), not a text box — it follows the Sources panel, layout switches and rewrites; left of a Brand Kit logo; never on covers, sections, closings, full-bleed photos or the Sources slide. Editor: "Show sources on the slide" checkbox in the Sources panel (`set_show_sources`).
- **Check tab:** `unverified_fact` — warning in a researched deck ("…wasn't found in the research, your files or your prompt"), tip otherwise ("…in your outline or prompt") — only while the slide still says the fact; replaces `unsourced_claim` on that slide.
- **Prompts** (`PROMPT_VERSION` 2027-01-04.1): numbers, dates and names copied exactly from the research, files, instruction or outline; researched slides built on the research's facts and cited. Research asks for 12–20 findings covering the topic's main parts (dates, people, milestones).
- **Full content, last pieces:** `TEXT_MAX` raised again (bullet 500, side 400, item 500, diagram detail 450; subtitles 400, table cells 300); 7–8 bullets become a numbered agenda list (`manyPoints`) instead of losing points; a layout switch in the editor keeps full text (`slideToContent` used 160/120-character caps).
**Consequences:** no extra AI or search calls. Name matching is heuristic: a correct name missing from the research is flagged (a check, never a change). Decks made before 20B have no `unverified` list; their figures still get `unsourced_claim`.

## ADR-048 — v4 Sprint 20C part 1: code slides, icons, sample slides (2026-12-28)
**Context:** the third review scored visual storytelling 7.5 and layout variety 8; v4 promised code slides. Cards always showed numbers, programming decks had no way to show code, and the slide writer never saw what a finished slide should look like.
**Decision:**
- **Code slides** (`slide-engine/code.ts`, layout `code`): `SlideContent.code {language, text}` (20 languages, up to `CODE_MAX` 2000 characters) becomes a dark panel (`CODE_COLORS`, every colour ≥ 4.5:1) with a text box marked `TextElement.code` — so moving, resizing and editing work as for any text — and 2–4 points beside it (full width without points). A small dependency-free highlighter colours keywords, strings, comments, numbers, calls and types; the renderer draws it in JetBrains Mono, PowerPoint gets one coloured run per token in Consolas (editable there). The font size fits the longest line and the line count (`codeFontSize`, 12–22); below 12 code wraps, never cut. Layout switches keep the code (`slideToContent`). Writing, fact, contrast, broken-word and overflow checks skip code.
- **When code appears:** only in decks whose topic or title is about programming, software or data (`exampleKind` → "technical"), only on the `code` layout, and only for real code (2+ lines that aren't comments, no "placeholder"/"TODO"/"..."; `isRealCode`) — otherwise the slide keeps a text layout. The outline prompt asks programming decks to give 2–4 teaching slides a code example; a point that only repeats the code ("Code example: …") is dropped from that slide.
- **Icons** (`slide-engine/icons.ts`, `icon-data.ts` from Lucide, ISC licence, 108 icons, `scripts/build-icons.mjs`): `SlideItem.icon` and `ShapeElement.icon`; a card's badge shows its icon instead of its number. The model picks icons (named in the cards layout's purpose and the prompt); code fills gaps from the card's words only when the model chose at least half; every card gets one or all keep numbers; never the same icon twice on a slide. PowerPoint gets the icon as an SVG picture on the badge. The structure planner's converted cards get icons the same way.
- **Sample slides** (`lib/ai/prompts/examples.ts`): two finished slides for the deck's kind (teaching, business, technical) are appended to the slide writer's system prompt — "match their depth, fields and notes, never copy their topic or wording". Tests hold the samples to Decko's own rules (layout kept, not thin, fits, notes 60–110 words, no filler or overclaims).
- **Real-deck guards:** notes under 8 words (one batch came back with "" and "test") are rebuilt from the slide's outline (`notesFromPlan`); labels written apart from their sentences are paired ("Label: sentence", `pairLabels`).
- **Full content, more pieces:** a photo slide with 5–6 points uses the banner photo (it cut to 4); a layout switch keeps a card's full text (it cut at 220 characters).
- `PROMPT_VERSION` 2027-01-05.2.
**Consequences:** the slide prompt is about 1,000 tokens longer (samples, icon names); no extra AI calls. Older decks keep their numbered cards. Code is drawn on a fixed dark panel in every theme.

## ADR-049 — v4 Sprint 20C part 2: no blank areas, editor fixes, templates (2026-12-28)
**Context:** the owner saw slide areas with a heading and no content. A scan of 246 saved slides found 21 card slides where the model wrote 3 headings and then 3 texts as separate items, and diagrams with names only; switching layouts in the editor drew "Step 1/2/3" placeholders, empty table grids, empty panel and term headers, an empty number area and an empty code panel. The fourth review also listed D05 (a template slide flagged as overflowing), D06 (Shrink to fit doesn't clear the warning), D07 (a new chart covers the title) and D13 (templates look alike). The owner also asked for PowerPoint-style resize handles on every side.
**Decision:**
- **Blank areas** (`fit-content.ts`, `layouts/index.ts`): headings and texts written apart are paired back into whole items (`pairItems`); mixed cards fall back to a numbered list; a diagram with names only takes its details from the slide's points; layout switches build from the slide's own points (diagram, table rows, two panels split in half without empty heading bars, full-width terms, the first figure for a big number, a hint in an empty code panel). Tested by a blank-area detector over every switchable layout (`tests/unit/blank-areas.test.ts`).
- **D05:** the quote mark is sized to fit its box, a lone decorative glyph is never reported as overflowing, all-zero placeholder figures ("$0B", "0%", "000+") aren't claims, and template decks skip the thin-slide warning (their slides say what to write). Every template opens with no problems or warnings, measured in the browser.
- **D06:** "Shrink text to fit" shrinks, waits for the probe to measure again (`OverflowProbe.onSettled`), re-runs the check and repeats (`shrinkStep`, up to 6 steps, never below the readable size 14) as one undo step; the Check tab then says "fixed (size a → b)" or what is left and what to do.
- **D07:** a new chart, table, diagram, photo, 3D model or text box goes into the largest free area of the slide, measured by where text actually is (`placement.ts`); with no room at 60% of its size or more, it goes on a new slide after this one, with a notice.
- **Resize handles:** eight handles (four corners, four side midpoints) on every selected element; each moves only its own edges, snaps the moving edge, can't flip, Shift on a corner keeps the proportions (`resizeFrom`). A left or top handle moves and resizes in one batch, and batches of mergeable edits now merge into one undo step.
- **D13:** the six templates were rebuilt so each has its own shape: icon cards, key-figure rows, coloured columns, numbered lists and term definitions instead of mostly bullets; no photo slides (templates ship without photos, so they opened as empty frames). The paper-light theme's second accent was darkened (#0e8fa3 → #0a7a8c) because white header text on it was 3.8:1.
**Consequences:** no AI calls added. Templates keep their ids, themes and motion. Inserting on a full slide now adds a slide instead of covering content.

## ADR-050 — v4 Sprint 21 part 1: Copilot safety, bounded repair, progress and recovery (2026-12-29)
**Context:** milestone D of the v4 plan (PDF p6, p8, p10): scoped Copilot edits must never change other slides or the user's numbers ("rewrite slide 4 only; keep its chart and all other slides"); failures must recover predictably; retries must be bounded; the user should see progress and never lose work or credits to Decko's own failures. Before this sprint one failed batch of slides failed the whole deck, a malformed answer was never asked for again, the Create page showed one spinner for up to a minute, a reload lost the outline, and a failed try still used the daily allowance (a guest gets one deck).
**Decision:**
- **Copilot safety** (`features/copilot/safety.ts`): every change is compared with the slide it replaces. Numbers on the slide that appear nowhere in the deck or the instruction are flagged and the change starts unticked; numbers a change drops are named. Speaker notes are not checked (the presenter's own words). A rewritten slide keeps its chart or table data unless the instruction is about that data (`keepSlideData`). The browser checks the scope again (`keepInScope`) before anything is shown or applied. Digits in other scripts (१२०, ૩૨૦) count as the same numbers.
- **Bounded repair** (`orchestrator.ts`): an answer that fails the schema is asked for once more, only while half the call's time is left, inside the same time limit (`MAX_SCHEMA_ATTEMPTS` = 2). Slide batches run with `Promise.allSettled`: a failed batch is tried once more on its own when 30 s or more of the deck's 150 s budget is left; a batch that fails twice is written from the approved outline (`slideFromOutline`, all points kept) and reported, so the deck still arrives whole. Rate limits, blocked topics and configuration errors are never retried. If no batch could be written, the real error is shown. Stage timings and retry counts are logged as numbers only.
- **Progress:** the outline and slides routes stream NDJSON when asked (`accept: application/x-ndjson`, `lib/api/stream.ts`): stage events (research, outline, writing n of m, photos, check), then the result or an error. Plain JSON stays for other callers. The Create page shows the steps with ticks and live counts, and Cancel.
- **Recovery:** the settings and outline are kept in this tab's sessionStorage (`create-draft.ts`, validated on read) and restored after a reload or a failed try, with "Start over". Errors say what failed and what to do; a stream that stops early is a network error. Slides written from the outline are named in a one-time note in the editor.
- **Credits back on Decko's failures** (migration 0009): `consume_ai_quota_ticket` returns a ticket the server keeps; `refund_ai_quota` gives the unit back once, to the same user, the same day, within 10 minutes, at most 3 times per kind per day. Every failure except a blocked topic or an invalid request is refunded, and the error says "This try didn't count". Without the migration the app works as before.
**Consequences:** at most one extra AI call per failed batch or malformed answer (bounded by the deck's time budget). Owner action: run migration 0009. Closes the "streaming or background jobs" part of ADR-006 for outlines and decks (still one request; no job queue).

## ADR-051 — Sprint 21 fix: slide-by-slide plans, Copilot content check, "Fix with Copilot" in the Check tab (2026-12-29)
**Context:** the owner's live test of the PDF's GreenBox prompt: the model put the revenue chart on slide 3 and the solution on slide 4, against the prompt; then "rewrite slide 4 to be more persuasive" turned the Solution slide into a copy of slide 3's revenue chart, with no warning (its numbers were in the deck). The owner also asked for Check-tab tips and warnings to be clickable and fixable with the Copilot.
**Decision:**
- **Slide plans** (`prompt-rules.ts readSlidePlan`): three or more "slide N is / : / covers X" in the prompt are read as a plan, sent to the outline model (`slidePlan`), and enforced in code (`orderBySlidePlan`): each planned topic takes the outline slide whose title shares the most words with it and moves to its number; the cover and a thank-you slide stay put; nothing is renamed or dropped. A chart's position is now the "slide N" closest before the chart words.
- **Copilot content check** (`safety.ts`): a rewrite that keeps under 35% of the slide's own key words, or shows another slide's chart, gets a warning and starts unticked, unless the instruction asks for a different slide. The prompt says a rewrite keeps the slide's own subject and points.
- **Check tab:** every item says "Show it on slide N" and jumps there; wording problems (notes, too many words or points, thin slides, repeats, duplicate titles, filler, overclaims, unsourced or unchecked facts, dates out of order) get "Fix with Copilot", which opens the Copilot on that slide with a ready request (`copilot-fixes.ts`). Requests keep every point, fact and number and never invent sources; layout and style problems keep their code fixes.
**Consequences:** no extra AI calls (the Copilot runs only when the user asks). Checked on real Gemini: GreenBox slides in the prompt's order with the chart on slide 4; a content-losing rewrite flagged and unticked; a notes tip fixed through the button.

## ADR-052 — Sprint 21 part 2: direct PDF, tidier panel and zoom, measured contrast, private feedback, first-deck metric (2026-12-29)
**Context:** PDF meant opening the print view and the browser's print dialog, with no slide range or progress. The properties panel was one long open column. Dark-mode secondary text had never been measured. "Help & feedback" sent people to public GitHub issues (needs an account, everything public). Nothing told the owner how many people get a first deck, or why they don't.
**Decision:**
- **D10 PDF** (`features/export/pdf.ts`, `images.tsx downloadPdf`): each slide is drawn like the JPG export (1920 × 1080) and becomes one 960 × 540 pt page of a PDF written in code (JPEG XObjects, ~60 lines, no library). Slide range for every format: all, current, or typed "1-3, 5" (`parseSlideRange`); progress "Drawing slide n of N". The print view stays as a link, for selectable text. Found while testing: html-to-image's `toBlob` ignores `type`, so the JPG export had been saving PNG data named .jpg; slides are now encoded from the canvas (real JPEG at 0.92), and `buildPdf` refuses non-JPEG pages.
- **D12 panel** (`PropertiesPanel.tsx`, `panel-prefs.ts`, `CanvasZoom.tsx`): text properties split into Text / Font / Paragraph / Colour; every section has a tooltip; folds are remembered per section in this browser (keyed sections, so switching selection never inherits another section's fold); Arrange, Brand (unless a brand is on) and Theme colours start folded. Zoom 50–200% and Fit under the canvas, remembered; above Fit the canvas scrolls in its own box. Pointer maths uses the canvas rectangle, so drag and resize work at any zoom.
- **D14 contrast** (`globals.css`, `tests/unit/contrast-theme.test.ts`): every editor text variable is measured against every background it sits on, in both modes, from the real CSS; all ≥ 4.5:1. Dark: faint #8c8c8c, accent #937aff, new `--ed-on-accent` (deep ink #120d2b, 5.8:1) for text on accent buttons (white was 3.3:1). Light: muted #5f5d73, faint #6c6a82, and the home/shell greys darkened (same hue) to ≥ 4.6:1. The problem badge is #c9334f (5.2:1). A browser scan of /editor, /help, /, /create and /settings in both modes found no real text below AA.
- **D15 feedback** (`/help`, `/api/feedback`, migration 0010): quick answers plus a form (kind, message 3–2000 characters, optional "you may reply to my account email" for non-guests). Signed-in users and guests only; `submit_feedback()` caps 5 per person and 300 per site per day; the table has RLS and no policies, so only the owner reads it in the dashboard. The page path is sent without its query string; the message is never logged.
- **First-deck metric** (`features/usage/first-deck.ts`, migration 0010): the generation guard records each full-deck outcome for the account until its first deck: tries, failures, the last error code, time to first deck and how many slides fell back. Counts and error codes only. Owner queries are in the migration's comments.
**Consequences:** no extra AI calls. The PDF's text is part of each page's picture (use the print view to select text). **Owner action:** run `supabase/migrations/0010_feedback_and_first_deck.sql`; until then the Help form says feedback can't be sent yet and nothing is recorded.

## ADR-053 — Sprint 22: teaching decks, second-review fixes and the v4.0 release (2026-12-31 to 2027-01-02)
**Context:** A blind comparison by an outside reviewer on a class 10 chemistry deck scored Decko 8.1 against 9.2 for a leading AI presentation tool: the other deck showed real equations, numbered its sections and asked the class questions. A second blind review after the first fixes (6.5 against 7.5, a stricter reviewer) listed truncated sentences, missing equations, duplicate content, unsuitable layouts and weak illustrations. A 15-prompt real-Gemini run also showed invented chart sources, Gemini 503 errors and a lost user number.
**Decision (general rules only, no topic-specific code):**
- **Teaching decks** (`lib/ai/teaching.ts`, deck types educational/training/academic): a new `example` layout (formula panel + numbered points); a formula on a list slide becomes a worked example; audience prompts ("Think about it:", "Try it:") on at most one content slide in three, spaced apart, the rest go to the notes as "Ask the audience"; section labels numbered "01 · …"; numbers the user typed that no slide shows are added back from the outline; the Check tab warns when the summary names a topic no slide teaches.
- **Equations** (`slide-engine/formula.ts`): arrows and subscripts/superscripts in plain Unicode (editable, same in PowerPoint); formulas inside sentences in teaching decks; chemical equations counted atom by atom and balanced with the smallest coefficients (1–8) when wrong, except on slides that teach balancing.
- **Honest sources** (`lib/ai/chart-notes.ts`): a chart's "Source: X" stays only if X is in the prompt, files, research or source names.
- **Gemini busy** (`providers/gemini.ts`): 503 waits 1.5/3/6 s and the last try uses `GEMINI_FALLBACK_MODEL` (default gemini-flash-latest); logs status only.
- **Second review** (all decks): two-column sides are never cut when drawn as a comparison (a 220-character cut in `visuals.ts` broke the owner's full-content rule; too-long sides stay two columns); outline points added to a thin slide go under the heading-only card they belong to; headings written as separate points are joined to their text; two outline slides on the same topic are merged when their points fit one slide; a "Thank you" written in place of a lesson slide is rebuilt from the outline; glued word fragments removed; the worked-example formula box always fits its lines; content morph keys (`formula`, `prompt`) survive motion planning so layout switches read them back; text boxes shrunk for a prompt strip get their room back when it moves to the notes.
**Consequences:** no extra AI calls. Quality still varies with the free model (one run had no equation on the displacement slide). Design variety (decks look alike across prompts: one default theme, one arrangement per layout, the same slide frame) is the next step, planned as v4.1 "Design variety".

## Open decisions
- ADR-006 Long-running jobs — still one request each, now streaming progress (ADR-050). In production: outline ≈ 20 s, slides ≈ 6–26 s, within Vercel's limits. Background jobs only if decks get much longer.
- Real email (Resend SMTP on an own domain) and turning "Confirm email" back on — when the owner buys a domain.
