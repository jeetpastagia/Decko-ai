# Decko AI 4.0 "Intelligence": release notes (January 2027)

Version 4 is about the AI's work itself: decks that follow your instructions exactly, keep your numbers, look varied and professional, use photos that show the slide's idea, and come with notes you can actually say aloud. It still runs on the free Gemini tier. The quality comes from Decko's own checks around the model.

## Highlights
- **It does what you asked:** "make 12 slides", "8–10 slides", "no thank-you slide", fixed headings, and "slide 3 is the solution" in your prompt now win over every default, in English, Hindi and Gujarati. The outline step shows what Decko understood (purpose, audience, deck type) and asks one question when the prompt contradicts itself.
- **Your numbers stay exact:** numbers you typed are kept word for word on slides, charts and in Copilot edits. Copilot warns before adding a number that isn't in your deck.
- **Facts you can check:** dates, numbers and names are tracked from the outline to the slide and checked against the web research, your files and your prompt. Researched slides show a small source line. Facts Decko couldn't confirm are listed in the Check tab.
- **Varied, professional layouts:** 23 slide designs, including icon cards, key numbers, timelines, process steps, comparisons, agendas, key terms, photo banners, code slides and the new worked example. A planner keeps the same design from appearing twice in a row and limits plain bullet slides.
- **Teaching decks:** lessons and training decks show real worked examples, with the equation or formula large and the steps below it (2Mg + O₂ → 2MgO). Chemical formulas get proper subscripts, and a chemical equation that doesn't balance is corrected. Sections are numbered ("01 · Observation"), and a few slides ask the class a question ("Try it: …"). The other questions go into the speaker notes. The Check tab warns when the summary mentions a topic no slide explains.
- **Full slides, never cut:** Decko never shortens your content to fit a box. It switches to a roomier layout instead. Text stays at least about 16 pt, and no word breaks in the middle. Headings and their explanations always stay together in one card, and two slides on the same topic become one.
- **Better photos:** each slide searches for its own scene, not the subject's name. Photos of signs, text and logos are marked down. Decko looks at the top candidates, as cropped on the slide, before using one.
- **Covers and story:** three cover designs with an AI-chosen photo and promise line; story arcs for each kind of deck; agenda and section slides for longer decks.
- **Speaker notes worth saying:** an opening, an explanation, an example and a link to the next slide, 40–120 words.
- **Code slides:** programming decks show real code with syntax colours, still editable in PowerPoint.
- **A quality check before you see the deck:** every slide is inspected for overflow, overlap, tiny text, crowding and empty space, and repaired in code with at most one AI repair call. The report is in the Check tab, and every tip jumps to its slide, many with "Fix with Copilot".
- **Safer Copilot:** "This slide" and "Selected text" can't change anything outside them. Rewrites that lose most of a slide's content start unticked with a warning.
- **More reliable:** when Gemini is busy, Decko waits and tries again, then uses a second model. A failed part doesn't fail the deck. You see each step live (Planning your story, Writing slides 4 of 9, Choosing photos, Checking every slide fits). Your outline survives a reload, and a failed try doesn't count toward your daily limit.

## Also new
- **PDF download:** one page per slide, with progress. Every format can export all slides, the current one, or numbers like "1-3, 5".
- **Tidier editor:** text settings in short sections that remember being folded, tooltips, and zoom from 50 to 200%.
- **Readable colours:** all text measured at 4.5:1 contrast or more in light and dark mode.
- **Help & feedback:** a Help page with quick answers and a private feedback form.
- **Templates rebuilt** with varied layouts; the presenter view is one click from the editor.
- **Privacy and Terms pages.**

## Fixes since 3.0
- JPG export saved PNG data under a .jpg name. It now saves real, smaller JPEGs.
- "Present from slide N" always starts at slide N.
- The speaker view of sample and template decks finds its deck.
- Template decks no longer say "AI generated" or show problems they don't have.
- Shrink to fit keeps shrinking until the text fits.
- New charts, tables and photos go into free space instead of covering the title.
- Selected items have 8 resize handles, as in PowerPoint.
- A chart never names a source you didn't give ("Source: company database"). It says "Source: your prompt" or "your files" instead.
- Switching a worked-example slide to another layout keeps its equation.

## How v4 was measured
- **Real prompts on the free model:** 15 prompts Decko had never been tuned on (school and college lessons, a pitch, a finance review with exact numbers, history, prompts with fixed slide counts and headings, a source-only prompt), run on the same free Gemini model as the live site. After the fixes in this release every deck passed every v4 check: slide count and headings followed, user numbers kept exactly, the right language, no cut text, no invented chart sources. Median time: about 26 seconds a deck.
- **Blind reviews:** an outside reviewer compared a Decko lesson deck with the same lesson from a leading AI presentation tool, without knowing which was which. Decko's design and typography were rated competitive. Decko scored lower on content and teaching (first round 8.1 vs 9.2, second round with a stricter reviewer 6.5 vs 7.5). Every point the reviewer named became a fix in this release: worked examples, equations, numbered sections, class questions, no cut sentences, no duplicate slides, no half-empty cards. The next review comes after v4.1.
- **Tests:** 800+ automated tests run before every release, including the new teaching, equation and no-cut checks.
- **Next, v4.1 "Design variety":** decks still look alike from one prompt to the next (one default theme, one arrangement per layout). v4.1 gives each deck its own theme, arrangements and slide frames.

## Setup for a fresh install
Run the Supabase migrations 0001–0010 in order (0009 credit refunds, 0010 feedback and the first-deck metric), and turn on anonymous sign-ins for the guest trial. See `docs/supabase-setup.md`.
