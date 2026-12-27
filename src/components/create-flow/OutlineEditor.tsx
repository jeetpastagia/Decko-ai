"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { MAX_OUTLINE_SLIDES, MIN_SLIDES, type Outline } from "@/features/generation/schemas";

const input = "w-full rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 text-[13px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";

/** Edit the AI outline before slides are written: titles, points, order, count. */
export function OutlineEditor({ outline, onChange }: { outline: Outline; onChange: (outline: Outline) => void }) {
  const slides = outline.slides;
  const update = (index: number, patch: Partial<Outline["slides"][number]>) =>
    onChange({ ...outline, slides: slides.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
  const move = (index: number, delta: number) => {
    const next = [...slides];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange({ ...outline, slides: next });
  };
  const remove = (index: number) => onChange({ ...outline, slides: slides.filter((_, i) => i !== index) });
  // New slides go before the thank-you slide, so it stays last.
  const add = () => {
    const blank = { title: "New slide", purpose: "", keyPoints: [] };
    const at = slides.at(-1)?.kind === "thank-you" ? slides.length - 1 : slides.length;
    onChange({ ...outline, slides: [...slides.slice(0, at), blank, ...slides.slice(at)] });
  };

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[11px] font-bold tracking-wide text-[var(--ed-muted)]">DECK TITLE</span>
        <input className={`${input} font-semibold`} value={outline.title} maxLength={120} onChange={(e) => onChange({ ...outline, title: e.target.value })} />
      </label>
      <ol className="m-0 list-none space-y-2.5 p-0" aria-label="Outline slides">
        {slides.map((slide, i) => (
          <li key={i} className="rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-3 transition-[border-color,box-shadow] duration-200 hover:border-[var(--ed-accent-line)] hover:shadow-[0_8px_22px_-14px_#3b2a9450] focus-within:border-[var(--ed-accent-line)]">
            <div className="flex items-start gap-2">
              <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--ed-accent-soft)] text-[12px] font-bold text-[var(--ed-accent)]">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-2">
                <input aria-label={`Slide ${i + 1} title`} className={`${input} font-semibold`} value={slide.title} maxLength={120} onChange={(e) => update(i, { title: e.target.value })} />
                <textarea
                  aria-label={`Slide ${i + 1} key points, one per line`}
                  className={`${input} min-h-[64px] resize-y`}
                  value={slide.keyPoints.join("\n")}
                  placeholder="Key points, one per line"
                  onChange={(e) => update(i, { keyPoints: e.target.value.split("\n").slice(0, 6).map((p) => p.slice(0, 200)) })}
                />
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                <button type="button" aria-label={`Move slide ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className="grid h-7 w-7 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-muted)] hover:border-[var(--ed-accent-line)] hover:bg-[var(--ed-accent-soft)] hover:text-[var(--ed-accent)] disabled:opacity-30 disabled:hover:bg-[var(--ed-surface)]"><ArrowUp size={14} /></button>
                <button type="button" aria-label={`Move slide ${i + 1} down`} disabled={i === slides.length - 1} onClick={() => move(i, 1)} className="grid h-7 w-7 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-muted)] hover:border-[var(--ed-accent-line)] hover:bg-[var(--ed-accent-soft)] hover:text-[var(--ed-accent)] disabled:opacity-30 disabled:hover:bg-[var(--ed-surface)]"><ArrowDown size={14} /></button>
                <button type="button" aria-label={`Delete slide ${i + 1}`} disabled={slides.length <= MIN_SLIDES} onClick={() => remove(i)} className="grid h-7 w-7 place-items-center rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] text-[var(--ed-bad)] hover:border-[var(--ed-bad-line)] hover:bg-[var(--ed-bad-bg)] disabled:opacity-30"><Trash2 size={14} /></button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={add} disabled={slides.length >= MAX_OUTLINE_SLIDES} className="flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--ed-accent-line)] bg-transparent px-3 py-2 text-[12px] font-semibold text-[var(--ed-accent)] hover:border-[var(--ed-focus)] hover:bg-[var(--ed-accent-soft)] disabled:opacity-40">
        <Plus size={14} /> Add slide <span className="font-normal text-[var(--ed-faint)]">({slides.length}/{MAX_OUTLINE_SLIDES})</span>
      </button>
    </div>
  );
}

/** Remove blank lines/titles before sending the outline to the server. */
export function cleanOutline(outline: Outline): Outline {
  return {
    title: outline.title.trim() || "Untitled presentation",
    slides: outline.slides.map((s) => ({
      title: s.title.trim() || "Untitled slide",
      purpose: s.purpose,
      keyPoints: s.keyPoints.map((p) => p.trim()).filter(Boolean),
      ...(s.kind ? { kind: s.kind } : {})
    })),
    // What Decko understood (audience level, deck type) guides the slide writer; the question is answered by now.
    ...(outline.plan ? { plan: { ...outline.plan, conflict: undefined } } : {}),
    // Facts from attached files travel on to the slide writer.
    ...(outline.brief ? { brief: outline.brief } : {}),
    // Research travels on so slides can cite it; Google's suggestions HTML is only for this screen.
    ...(outline.sources?.length ? { sources: outline.sources } : {}),
    ...(outline.research ? { research: { brief: outline.research.brief, queries: outline.research.queries } } : {})
  };
}
