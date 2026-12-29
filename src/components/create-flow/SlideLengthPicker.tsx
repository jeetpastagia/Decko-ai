"use client";

import { Clock3, Hash, Sparkles } from "lucide-react";
import { DURATION_PRESETS, MAX_SLIDES, MIN_SLIDES, slideRange, type GenerationRequest } from "@/features/generation/schemas";

type Value = Pick<GenerationRequest, "lengthMode" | "slideCount" | "durationMinutes">;

const modes = [
  { id: "auto", label: "Let AI decide", hint: "Best if you're not sure", Icon: Sparkles },
  { id: "duration", label: "By talk length", hint: "I know how long I'll speak", Icon: Clock3 },
  { id: "exact", label: "Exact number", hint: "I know how many slides", Icon: Hash }
] as const;

/** How long should the deck be? Three ways, for people who do and don't know. */
export function SlideLengthPicker({ value, onChange }: { value: Value; onChange: (patch: Partial<Value>) => void }) {
  const range = slideRange(value);
  const summary = range.min === range.max ? `${range.min} slides` : `about ${range.min}–${range.max} slides`;

  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]">HOW LONG SHOULD IT BE?</legend>
      <div role="radiogroup" aria-label="Deck length" className="grid gap-2 sm:grid-cols-3">
        {modes.map(({ id, label, hint, Icon }) => {
          const selected = value.lengthMode === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={selected} onClick={() => onChange({ lengthMode: id })}
              className={`choice flex items-start gap-2 rounded-xl border-2 bg-[var(--ed-surface)] p-2.5 text-left ${selected ? "border-[var(--ed-accent)] bg-[var(--ed-accent-soft)]" : "border-[var(--ed-line)]"}`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${selected ? "bg-[var(--ed-accent)] text-[var(--ed-on-accent)]" : "bg-[var(--ed-accent-soft)] text-[var(--ed-accent)]"}`}><Icon size={14} /></span>
              <span className="min-w-0">
                <span className="block text-[12px] font-bold text-[var(--ed-ink)]">{label}</span>
                <span className="block text-[10.5px] text-[var(--ed-muted)]">{hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-xl bg-[var(--ed-subtle)] px-3 py-2.5">
        {value.lengthMode === "auto" && (
          <p className="m-0 text-[12px] text-[var(--ed-ink2)]">Decko will choose what your topic needs — usually <b>{range.min}–{range.max} slides</b>. No padding, no cramming.</p>
        )}

        {value.lengthMode === "duration" && (
          <div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Talk length in minutes">
              {DURATION_PRESETS.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={value.durationMinutes === m} onClick={() => onChange({ durationMinutes: m })}
                  className={`rounded-lg border px-3 py-1.5 text-[12px] font-semibold ${value.durationMinutes === m ? "border-[var(--ed-accent)] bg-[var(--ed-accent)] text-[var(--ed-on-accent)]" : "border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-ink2)]"}`}>
                  {m} min
                </button>
              ))}
            </div>
            <p className="m-0 mt-2 text-[12px] text-[var(--ed-ink2)]">
              A {value.durationMinutes}-minute talk → <b>{summary}</b> (about 1–2 minutes per slide).
              {range.max === MAX_SLIDES && value.durationMinutes >= 25 && <span className="text-[var(--ed-muted)]"> Capped at {MAX_SLIDES} slides for now.</span>}
            </p>
          </div>
        )}

        {value.lengthMode === "exact" && (
          <div className="block">
            <label className="flex items-center gap-2 text-[12px] text-[var(--ed-ink2)]">
              <input type="number" inputMode="numeric" aria-label="Exact number of slides" min={MIN_SLIDES} max={MAX_SLIDES} value={value.slideCount}
                onChange={(e) => { const n = Math.round(Number(e.target.value)); if (Number.isFinite(n) && n > 0) onChange({ slideCount: Math.min(MAX_SLIDES, n) }); }}
                onBlur={() => onChange({ slideCount: Math.min(MAX_SLIDES, Math.max(MIN_SLIDES, value.slideCount)) })}
                className="w-16 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1 text-center text-[13px] font-bold text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none" />
              slides <span className="text-[var(--ed-faint)]">(type any number from {MIN_SLIDES} to {MAX_SLIDES}, or drag)</span>
            </label>
            <input type="range" aria-label="Number of slides" className="mt-1 w-full accent-[var(--ed-accent)]" min={MIN_SLIDES} max={MAX_SLIDES} value={value.slideCount}
              onChange={(e) => onChange({ slideCount: Number(e.target.value) })} />
            <span className="flex justify-between text-[10px] text-[var(--ed-faint)]"><span>{MIN_SLIDES}</span><span>{MAX_SLIDES}</span></span>
          </div>
        )}
      </div>
      <p className="m-0 mt-1.5 text-[11px] text-[var(--ed-faint)]">Not final — you can add or remove slides in the outline step before anything is written.</p>
    </fieldset>
  );
}
