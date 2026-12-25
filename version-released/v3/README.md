# Decko AI — Version 3.0 "Complete"

**Live:** https://decko-ai.vercel.app · **Released:** 25 December 2026

This folder is the record of version 3. It isn't a copy of the code; the code lives in the repo (tag it `v3.0` after the release pull request is merged).

| File | What it is |
|---|---|
| [`RELEASE-NOTES.md`](RELEASE-NOTES.md) | What's in v3, in short |
| [`marketing/captions.md`](marketing/captions.md) | Ready-to-paste LinkedIn and Instagram texts |
| [`marketing/decko-ai-v3-instagram-post-1080x1350.png`](marketing/decko-ai-v3-instagram-post-1080x1350.png) | Instagram feed photo (4:5) |
| [`marketing/decko-ai-v3-instagram-reel-1080x1920.mp4`](marketing/decko-ai-v3-instagram-reel-1080x1920.mp4) | Instagram Reel (9:16, 23.5 s) with real footage of the app |
| [`marketing/decko-ai-v3-linkedin-post-1200x627.png`](marketing/decko-ai-v3-linkedin-post-1200x627.png) | LinkedIn post photo (1.91:1) |
| [`marketing/source/`](marketing/source/) | How they were made: `poster.html` (photos), `video.html` (Reel), `capture.cjs` (records the app), `render-marketing.cjs` (renders PNG/MP4), `showcase-deck.json` (Decko's Quarterly Report sample plus a chart and a timeline), `shots/` (stills from the app) |

Same light lavender look as v1 and v2. Every picture is a real screen of Decko; the deck shown is Decko's own sample.

To make them again: build and start the app with the mock AI on port 3123, then
`NODE_PATH=node_modules node version-released/v3/marketing/source/capture.cjs http://localhost:3123 <footage folder>`
and `NODE_PATH=node_modules node version-released/v3/marketing/source/render-marketing.cjs <footage folder>`.
