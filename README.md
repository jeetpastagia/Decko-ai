# Decko AI

AI-powered presentation platform: turn an idea into an editable, beautiful deck. Work in progress (P0 MVP).

## Status

Sprints 1–3 of 6 are done: slide schema, 8 themes, 7 layouts, AI deck generation with Google Gemini (prompt → editable outline → slides), and a full slide editor with undo/redo, autosave and AI slide rewrite. Presenting/export and accounts come next.

Setup: copy `.env.example` to `.env.local` and add a Gemini API key (or set `AI_PROVIDER=mock`). See `docs/implementation-roadmap.md`.

## Requirements

- Node.js 20.9 or newer
- npm
- Git (recommended)

## Run locally

1. Open a terminal in this folder.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open http://localhost:3000.

## Build

```bash
npm run build
npm start
```

## AI provider integration rules

- Keep provider keys in server-only environment variables.
- Never name secret variables `NEXT_PUBLIC_*`.
- Validate all model responses against a schema.
- Do not execute model-generated HTML or JavaScript.
- Add quotas, rate limiting, timeouts, and error handling before public launch.
- Review each provider's current pricing, free quota, privacy terms, and data-use policy.

## Tests and checks

```bash
npm test          # unit tests
npm run check     # typecheck + lint + tests + build
```

## License

Private project starter. Choose a license before publishing it publicly.
