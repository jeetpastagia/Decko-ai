/**
 * Sample slides shown to the slide writer (v4 Sprint 20C, ADR-048): two finished slides
 * of the quality Decko wants — full, specific points, the right fields, speaker notes that
 * add to the slide. One set per kind of deck. The model is told to copy the quality and
 * the format, never the topic, facts or wording. Every fact in them is true.
 */
import type { DeckPlan } from "@/features/generation/schemas";

export type ExampleKind = "teaching" | "business" | "technical";

const TEACHING = [
  {
    layoutId: "cards",
    content: {
      eyebrow: "The basics",
      title: "How a Vaccine Trains Your Immune System",
      items: [
        { label: "A Harmless Preview", icon: "eye", text: "A vaccine shows the body a weakened virus, an inactive piece of it, or instructions to make one of its proteins, so no real infection takes place." },
        { label: "The Alarm Is Raised", icon: "alert", text: "Immune cells recognise the unfamiliar protein as foreign and call in helper T cells, which coordinate the response over the next one to two weeks." },
        { label: "Antibodies Are Made", icon: "shield", text: "B cells produce antibodies shaped to fit that exact protein, ready to block the virus before it can enter healthy cells." },
        { label: "Memory Is Kept", icon: "brain", text: "Memory B and T cells stay in the body for years, so a later real infection is recognised and stopped within days." }
      ]
    },
    speakerNotes: "Let's look at what actually happens after the injection. Think of a vaccine as a training exercise: the body meets a harmless version of the threat and practises its response. The key word is memory — the first response takes one to two weeks, but the memory cells it leaves behind react within days. That is also why some vaccines need a booster: it refreshes that memory. Next, we'll see how a new vaccine is tested before anyone receives it.",
    sources: []
  },
  {
    layoutId: "diagram",
    content: {
      title: "From Lab to Clinic: How a Vaccine Is Approved",
      diagram: {
        type: "process",
        items: [
          { label: "Lab Studies", detail: "Lab and animal studies check that the candidate triggers an immune response and is safe enough to test in people." },
          { label: "Phase 1", detail: "A few dozen healthy adults receive it to test safety and find the right dose." },
          { label: "Phase 2", detail: "Hundreds of volunteers show how the immune response differs with age and health." },
          { label: "Phase 3", detail: "Thousands of volunteers compare it with a placebo to measure how well it prevents the disease." },
          { label: "Approval", detail: "Regulators such as the FDA or the EMA review all the data before the vaccine reaches clinics." }
        ]
      }
    },
    speakerNotes: "Every vaccine follows these steps, in this order. Each phase involves more people than the last, which is how rare side effects become visible before approval. Phase 3 is the decisive one: half the volunteers get the vaccine, half a placebo, and only the comparison shows whether it works. Even after approval, safety monitoring continues. With that process in mind, let's look at why some vaccines need boosters.",
    sources: []
  },
  {
    layoutId: "example",
    content: {
      eyebrow: "Using the law",
      title: "Working Out Current with Ohm's Law",
      formula: "V = I × R\nI = V ÷ R = 12 V ÷ 4 Ω = 3 A",
      bullets: [
        "Write down what you know: the battery gives 12 volts and the bulb's resistance is 4 ohms.",
        "Rearrange V = I × R to make current the subject: divide both sides by R.",
        "Substitute the values and keep the units: 12 V divided by 4 Ω gives a current of 3 amperes."
      ],
      prompt: "Try it: what current flows if the same bulb is connected to a 6 V battery?"
    },
    speakerNotes: "Let's use the law on a real circuit. A 12-volt battery lights a bulb with a resistance of 4 ohms. Before we touch the numbers, we rearrange the formula so current is on its own: I equals V divided by R. Then we substitute, and we keep the units at every step, because units are where most marks are lost. Twelve divided by four gives three amperes. Now try the question at the bottom with the same bulb on a smaller battery, and we'll check it together.",
    sources: []
  }
];

const BUSINESS = [
  {
    layoutId: "two-column",
    content: {
      eyebrow: "Choosing the site",
      title: "Two Locations for Our Second Café",
      leftHeading: "Business District",
      leftBullets: [
        "Heavy foot traffic from office workers on weekdays, with a strong morning rush between 7 and 10 a.m.",
        "Higher rent per square metre, offset by larger average orders from group coffee runs and catering.",
        "Quiet evenings and weekends, so staff hours and opening times can be planned tightly."
      ],
      rightHeading: "Residential Neighbourhood",
      rightBullets: [
        "Steadier traffic across the whole week, including weekend brunch and afternoon visits from families.",
        "Lower rent and room for seating, which suits customers who stay longer and order food.",
        "Loyal regulars build slowly, so the first six months need local marketing and events."
      ]
    },
    speakerNotes: "We narrowed the search to two very different sites. The business district gives us volume quickly but only on weekdays, and the rent is higher. The neighbourhood site grows more slowly but keeps us busy all week and fits our food menu. The question for today is which risk we prefer: higher fixed costs, or a slower start. On the next slide we'll compare the costs of each in detail.",
    sources: []
  },
  {
    layoutId: "columns",
    content: {
      title: "What the Launch Needs",
      items: [
        { label: "Lease and Fit-Out", text: "Sign a lease with a rent-free fit-out period. Reuse our current suppliers for the espresso machine and furniture to keep the design consistent." },
        { label: "Hiring and Training", text: "Promote two experienced baristas from the first café as shift leads. New hires train there for two weeks before opening day." },
        { label: "Opening Marketing", text: "Introduce ourselves to nearby offices or schools with free tasting mornings. A loyalty card shared across both cafés brings existing customers along." }
      ]
    },
    speakerNotes: "Whichever site we choose, the launch rests on these three workstreams. The lease terms matter most, because a rent-free period covers the weeks we can't trade. Promoting from within keeps our service standard and gives the team a career step. And the shared loyalty card turns our current customers into the new café's first regulars. Let's go through the timeline for each.",
    sources: []
  }
];

const TECHNICAL = [
  {
    layoutId: "code",
    content: {
      eyebrow: "Python basics",
      title: "Reading a Text File Safely",
      code: {
        language: "python",
        text: [
          "from pathlib import Path",
          "",
          'path = Path("notes.txt")',
          "# 'with' closes the file even if an error happens",
          'with path.open(encoding="utf-8") as file:',
          "    for number, line in enumerate(file, start=1):",
          "        print(number, line.rstrip())"
        ].join("\n")
      },
      bullets: [
        "Path builds file paths that work the same way on Windows, macOS and Linux.",
        "The with block closes the file automatically, even when the loop raises an error.",
        "Looping over the file reads one line at a time, so even very large files fit in memory."
      ]
    },
    speakerNotes: "Here is the pattern you'll use most often. Notice three things. First, pathlib's Path instead of plain strings, so paths work on any system. Second, the with statement: it guarantees the file is closed, which matters once programs run for hours. Third, we loop over the file itself rather than reading everything at once. Setting the encoding explicitly avoids surprises on Windows. Next, what happens when the file isn't there.",
    sources: []
  },
  {
    layoutId: "cards",
    content: {
      title: "Three Errors You Will Meet",
      items: [
        { label: "FileNotFoundError", icon: "search", text: "The path is wrong or the file doesn't exist yet. Check it with path.exists() or catch the error and show a clear message." },
        { label: "PermissionError", icon: "lock", text: "The program may not read that file, often because another program has it open or the folder is protected." },
        { label: "UnicodeDecodeError", icon: "file", text: "The file was saved in a different encoding than the one given. Ask where it came from, or try encoding=\"latin-1\"." }
      ]
    },
    speakerNotes: "When file code fails, it is almost always one of these three. The names tell you exactly what went wrong, so read the error before changing code. FileNotFoundError is usually a typo or the wrong working folder. PermissionError often means the file is open in Excel. Encoding errors appear with files from older systems. In the exercise, you'll catch the first one and print a friendly message.",
    sources: []
  }
];

const TECH_WORDS = /\b(code|coding|program(?:ming|mer)?s?|developers?|software|python|javascript|typescript|java|kotlin|swift|rust|golang|c\+\+|c#|sql|database|api|apis|algorithms?|data structures?|react|node\.?js|html|css|git|linux|bash|devops|machine learning|backend|frontend)\b/i;

/** Which sample fits a deck: technical for programming topics, business for business, pitch and report decks, else teaching. */
export function exampleKind(topic: string, plan?: Pick<DeckPlan, "deckType">): ExampleKind {
  if (TECH_WORDS.test(topic)) return "technical";
  return plan && ["business", "pitch", "report"].includes(plan.deckType) ? "business" : "teaching";
}

/** The sample as a prompt section. */
export function exampleSection(kind: ExampleKind): string {
  const slides = kind === "technical" ? TECHNICAL : kind === "business" ? BUSINESS : TEACHING;
  return [
    "Sample of finished slides (a DIFFERENT topic, in English): match their depth, specificity, full sentences, fields and speaker notes. Never copy their topic, facts, wording or layouts in order — write for this deck, in its language.",
    JSON.stringify({ slides })
  ].join("\n");
}
