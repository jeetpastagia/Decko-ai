# Decko AI 1.0 — release notes (19 December 2026)

The first public version of Decko AI: type a topic and get an editable, well-designed presentation that you can present, export and keep in your account.

## Highlights
- **Create with AI (Google Gemini).**
  - Choose the topic, audience, tone and language.
  - Deck length: let the AI decide, set it by talk length, or give an exact number.
  - Edit the outline before the slides are written.
  - "Rewrite this slide" can follow an instruction.
- **Professional design by default:** 8 themes that pass contrast checks, and 7 layouts whose text always fits.
- **Editor:**
  - Edit text in place; drag, resize and snapping guides.
  - 10 shapes, 12 fonts, 8 bullet and 5 numbering styles, and custom colours.
  - Undo/redo, copy/paste, keyboard shortcuts (press `?`) and speaker notes.
- **Deck health check:** finds text that doesn't fit, poor contrast, tiny text, crowded slides and missing notes, with a one-click fix.
- **Present:**
  - Full-screen slideshow.
  - A speaker view in a second window (notes, next slide, timer), kept in sync.
- **Export:** PowerPoint (.pptx, with editable text) and PDF.
- **Accounts and cloud saving:**
  - Autosave, so your decks open on any device.
  - Two-tab protection, offline retry, version history with undoable restore, and a library.
- **Fair use:** a daily AI allowance per user (10 new decks, 25 outlines, 60 slide rewrites), with an Account page showing usage and self-service account deletion.

## Security and privacy
- Every user can see and change only their own data, enforced by the database (Row Level Security).
- No secret keys in the browser, and no admin key used at all.
- AI limits that users can't tamper with.
- Security headers (CSP, no embedding, HSTS), and requests from other websites are blocked.
- Deck content and prompts are never logged.

## Quality
- 179 unit and UI tests, plus 11 browser tests on a production build. All pass.
- Every sprint was verified in a real browser. Accounts, limits and the live site were verified against the real database.

## Known limitations
- Confirmation and password-reset emails need an own domain and email service (planned). Until then, change your password from the Account page.
- A full deck takes about 20–45 seconds to generate.
- The editor is made for desktop screens.
- PowerPoint export: bullet markers use the text colour, and font weights become regular or bold.

## Next: version 2 "Motion"
AI-directed cinematic transitions first ("Smart Morph", builds synced to your notes, living themes), then a 3D world mode, interactive 3D objects, and live audience features.
