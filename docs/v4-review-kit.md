# Decko v4: blind comparison and human rating kit (Sprint 22)

This kit is for the release gate "human rating ≥ 4 out of 5" and for the blind comparison with other AI slide tools. It takes about one hour.

## 1. Make the decks (the owner, about 30 min)

Use the **same 5 prompts** in Decko and in **one or two other tools** (for example Gamma, or a free slide generator you already use). Use each tool's default settings, without editing anything afterwards.

| # | Prompt | Why this one |
|---|---|---|
| A | Chemical reactions and equations for class 10 science | School teaching |
| B | Software development life cycle models: waterfall, agile, spiral and V-model, for second-year engineering students | College, comparison |
| C | 6-slide pitch for a campus food delivery startup to student investors. Include a thank-you slide. | Pitch, slide count |
| D | Quarterly expenses: Salaries 4.2 crore, Rent 0.8 crore, Marketing 1.1 crore, Travel 0.3 crore. Make a 5-slide finance review for the management team. | Numbers must stay exact |
| E | Presentation on the history of the Internet for a general audience | Facts and images |

Export each deck as a **PDF** and rename the files so the tool can't be guessed: `A-1.pdf`, `A-2.pdf`, `B-1.pdf`, and so on. Shuffle which number is Decko for each prompt and write the key down somewhere the reviewer can't see.

Before sharing, remove anything that gives the tool away: watermarks, "Made with…" footers, tool logos on the last slide.

## 2. Rate the decks (the reviewer, about 30 min)

For each PDF, give a score from **1 (poor)** to **5 (excellent)** for each line. Don't try to guess the tool.

| Criterion | What 5 looks like |
|---|---|
| Story | A clear beginning, middle and end; every slide moves the story on |
| Content | Specific, correct and complete; right for the audience |
| Text fit | All text is readable and fits; nothing cut off or crowded |
| Layout variety | Slides don't all look the same; visuals where they help |
| Images | Photos and icons match the slide; no random or text-heavy stock photos |
| Facts | No made-up numbers, dates or sources; the user's numbers kept exactly |
| Speaker notes | Useful, natural to say aloud (write "none" if the tool has none) |
| Would present it | "I'd present this with only small edits" |

### Rating sheet

Copy this table once per prompt.

| File | Story | Content | Text fit | Layout | Images | Facts | Notes | Would present | Average |
|---|---|---|---|---|---|---|---|---|---|
| A-1 | | | | | | | | | |
| A-2 | | | | | | | | | |

Add one line of comments per deck: the best thing and the worst thing.

## 3. Read the result (the owner, 5 min)

Use the key to find Decko's rows.

- **Human rating gate:** Decko's average over its 5 decks is **4.0 or higher**.
- **Comparison:** for each prompt, note whether Decko scored higher, the same or lower. Record any criterion where Decko is clearly behind; that's where the next fix goes.

Send the filled-in sheet (a photo is fine) to Claude in Claude Code, and it goes into the release decision.
