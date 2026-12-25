# Decko AI 3.0 "Complete": release notes (25 December 2026)

Version 3 is about everything between the first AI draft and the moment you present: editing with AI, real charts, your own brand, a PowerPoint you already have, sources you can check, and a whole new look.

## Highlights
- **AI Copilot:** say what should change for the whole deck, one slide or the selected text. Every change comes back as a before/after preview; nothing changes until you apply it, and one Undo takes it all back.
  - Rewrite, shorten, translate the deck (Hindi, Gujarati, Marathi, Bengali, Tamil, Telugu and more), adapt it for an audience, write speaker notes, compress or suggest next slides.
  - It can also direct 3D: put a 3D model on a slide or pick a 3D world for the deck.
- **AI Presentation Critic:** a score, what works, and specific findings (weak story, crowded slides, claims without proof), each with "Fix with Copilot".
- **Quality checker:** finds overlaps, text cut off at the edge, mixed fonts, blurry photos, missing alt text and hard-to-read text, many with a one-click fix.
- **Charts, diagrams and tables:** column, bar, line, area, pie and donut charts; process, flowchart, timeline, comparison, SWOT, org chart and cycle diagrams; tables. Paste from Excel or Sheets or import a CSV. They draw in while you present and stay editable in PowerPoint.
- **Redesign a PowerPoint:** upload a .pptx and get a new Decko design with motion and 3D. Same slides, exact chart numbers, notes kept word for word.
- **Research with sources:** optional Google Search before the outline, sources on each slide, a clickable Sources slide, and flags for unverified claims.
- **Templates and Brand Kit:** 6 templates with their own motion and 3D world; your logo, colours, fonts and footer on every new deck; your own photos.
- **Pro editor:** a new editor design, rotate, multi-select, group, align and distribute, lock, layer order and keyboard shortcuts.
- **Sharing and export:** a view-only share link that plays the full motion and 3D; PNG or JPG per slide, plus PowerPoint and PDF.
- **A whole new look:** new Home, Create, My presentations (search, favourites, sort, grid or list), Login, Account and Settings; a black dark theme for the whole site; a profile menu; a full footer; and a new Presenter view with notes, next slide, timer and a strip of all slides.
- **Try without an account:** a guest trial for 1 deck, with "Save your work" to keep it.

## Fixes since 2.0
- The audience control bar while presenting no longer hides behind the slide.
- Research falls back cleanly when the web search is busy, instead of failing the outline.
- The editor no longer leaves a white strip under it, and menus no longer run off the screen.

## Setup for a fresh install
Run the Supabase migrations 0001–0008 in order (0006 guest trial, 0007 share links, 0008 brand kit and photos), and switch on anonymous sign-ins for the guest trial. See `docs/supabase-setup.md`.
