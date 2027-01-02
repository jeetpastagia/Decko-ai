# Decko AI — Version 4.0 "Intelligence"

**Live:** https://decko-ai.vercel.app · **Released:** 2 January 2027

This folder is the record of version 4. It isn't a copy of the code; the code lives in the repo (tag it `v4.0` after the release pull request is merged).

| File | What it is |
|---|---|
| [`RELEASE-NOTES.md`](RELEASE-NOTES.md) | What's in v4, in short, and how it was measured |
| [`marketing/captions.md`](marketing/captions.md) | Ready-to-paste LinkedIn and Instagram texts |
| [`marketing/decko-ai-v4-instagram-post-1080x1350.png`](marketing/decko-ai-v4-instagram-post-1080x1350.png) | Instagram feed photo (4:5) |
| [`marketing/decko-ai-v4-instagram-reel-1080x1920.mp4`](marketing/decko-ai-v4-instagram-reel-1080x1920.mp4) | Instagram Reel (9:16, 23.5 s) with real footage of the app |
| [`marketing/decko-ai-v4-linkedin-post-1200x627.png`](marketing/decko-ai-v4-linkedin-post-1200x627.png) | LinkedIn post photo (1.91:1) |
| [`marketing/source/`](marketing/source/) | How they were made: `poster.html` (photos), `video.html` (Reel), `capture.cjs` (records the app), `render-marketing.cjs` (renders PNG/MP4), `showcase-deck.json` (a real deck Decko made with the free Gemini model for "Chemical reactions and equations for class 10 science"; only the cover title was set by hand), `shots/` (stills from the app) |

Same light lavender look as v1–v3. Every picture is a real screen of Decko.

To make them again: build and start the app with the mock AI on port 3123, then
`NODE_PATH=node_modules node version-released/v4/marketing/source/capture.cjs http://localhost:3123 <footage folder>`
and `NODE_PATH=node_modules node version-released/v4/marketing/source/render-marketing.cjs <footage folder>`.
