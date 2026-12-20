# Decko AI 2.0 "Motion": release notes (21 December 2026)

Version 2 makes presentations move: AI-directed motion, 3D worlds you fly through, and live 3D models on slides. It also adds stock photos, file attachments and a phone-friendly layout.

## Highlights
- **Deck motion:**
  - Motion styles: Off, Subtle, Smooth, Cinematic.
  - Transitions: fade, slide, push, zoom, and **Smart Morph**, which glides matching titles and shapes into the next slide.
  - Builds: points appear one click at a time and follow the speaker notes.
  - An **AI motion director**: ask in plain words ("calm and elegant", "fly through it in 3D").
- **Living backgrounds:** Aurora, Glow and Drift (soft bokeh).
- **3D worlds:**
  - **Warp:** hyperspace jumps.
  - **Carousel:** a ring of slides around the audience.
  - **Mosaic:** zoom out over a wall of slides, then dive into the next.
  - Camera speed: Slow, Normal or Fast.
  - Reduced motion is respected, so people who ask for less movement get flat slides.
- **3D models:**
  - 10 built-in models in the theme's colours, or your own `.glb` uploads (private, up to 15 MB).
  - They turn on their own, and you can drag to spin them while presenting.
  - Exports show a still picture.
- **Photos:** free Unsplash photos chosen by the AI or by you, with the photographer credited.
- **Attachments:** attach files and photos to the prompt, and the AI builds the deck from them.
- **Richer decks:**
  - Exact slide count (3–20), a Detailed or Concise level, and a "Thank you" slide.
  - Search on Home.
  - A responsive layout for phones.
- **Brand:** the new "d" monogram logo. Home shows how many people use Decko.
- **Free plan:** 3 new decks per day.

## Fixes since 2.0 development began
- The old slide no longer flashes at the end of a transition.
- Shapes on a slide thumbnail no longer paint over the phone header.
- Smart Morph now hands over cleanly instead of overlapping text.

## Setup for a fresh install
Run the Supabase migrations 0001–0005 in order (0005 creates the private 3D model storage). See `docs/supabase-setup.md`.
