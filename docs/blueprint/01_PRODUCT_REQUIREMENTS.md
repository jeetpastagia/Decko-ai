# 01 — Product Requirements

## Product vision

Make high-quality presentations accessible to anyone by turning an idea or source material into a clear story and a beautiful, editable deck.

## Primary audiences

- Students and teachers
- Startups and business teams
- Professionals and consultants
- Designers and content creators
- General users who need to explain an idea

## Core user journey

1. User creates a presentation from a prompt, a document, a URL, or a dataset.
2. User chooses audience, purpose, language, tone, slide count, and visual style.
3. Decko drafts an outline and lets the user revise it.
4. The generation pipeline produces structured slide content and layout choices.
5. The user edits text and elements, rearranges slides, changes the theme, and requests AI edits.
6. Quality checks identify overflow, poor contrast, missing sources, repetitive layouts, and likely factual issues.
7. User presents in-browser or exports to PPTX/PDF.
8. The project is saved and can be reopened.

## MVP requirements (P0)

- Prompt-based deck creation
- Outline preview and editing
- 8–12 strong themes/layouts
- 16:9 canvas and slide thumbnails
- Add/edit/delete/reorder slides
- Editable text and basic shapes
- Change theme and regenerate a single slide
- Autosave or explicit save with recovery
- PPTX export with editable native text/shapes
- PDF export
- Presenter mode and speaker notes
- Responsive dashboard
- Clear generation/export progress and error states
- Basic layout QA and usage limits

## Next priorities (P1)

- PDF/DOCX/PPTX import
- URL and web research with citations
- AI chat editing with a change preview
- Charts, diagrams, tables, timelines, and comparison layouts
- Translation and audience-level adaptation
- Brand colors, logos, and fonts
- Source inspector and claim/source mapping
- Improved visual QA and accessibility checks

## Advanced features (P2)

- Realtime co-editing and comments
- Team workspaces and permissions
- Image generation and asset library
- Narration and video export
- Rehearsal coach and pacing feedback
- Interactive quizzes/polls
- Viewer analytics
- API/integrations
- Paid plans and billing

## Non-functional requirements

- Security: per-user data isolation, server-side secrets, upload validation, rate limits.
- Reliability: recoverable AI/export failures; no silent data loss.
- Performance: progressive status for long-running jobs; lazy-load large decks.
- Accessibility: keyboard navigation, readable contrast, reduced-motion support, meaningful labels.
- Compatibility: current Chrome, Edge, Firefox, Safari; test PPTX in Microsoft PowerPoint and LibreOffice.
- Privacy: disclose third-party processing; offer deletion/export of user data.
- Cost: quotas, token and image budgets, caching, retry caps.
- Maintainability: typed contracts, schema migrations, tests, provider adapters.

## Success metrics

- Time from prompt to first usable draft
- Generation completion rate
- Percentage of decks exported
- Slide edits required before export
- Export failure rate
- User return rate
- Cost per successful generated deck
- User-reported presentation quality
- Accessibility and security test pass rate

## Explicit non-goals for MVP

- Pixel-perfect import of every PowerPoint effect
- Unlimited free AI generation
- Full realtime multiplayer editor
- General-purpose animation/video timeline
- Arbitrary AI-generated executable slide code
