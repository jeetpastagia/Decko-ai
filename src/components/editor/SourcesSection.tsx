"use client";

import { useState } from "react";
import { ExternalLink, FileText, Globe2, Plus, X } from "lucide-react";
import { SourceReference, type Slide } from "@/slide-engine/schema";
import { newId } from "@/slide-engine/ids";
import { siteName } from "@/features/research/sources";
import type { Operation } from "@/features/editing/operations";

const field = "w-full rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 py-1.5 text-[12px] text-[var(--ed-ink)] focus:border-[var(--ed-focus)] focus:outline-none";

/**
 * The slide's sources (v3 Sprint 16 part 2, ADR-037): where its facts come from.
 * Research fills them in; you can open, remove or add one. The quality check flags
 * figures on slides without a source.
 */
export function SourcesSection({ slide, dispatch }: { slide: Slide; dispatch: (op: Operation) => void }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sources = slide.sources;
  const set = (next: Slide["sources"]) => dispatch({ type: "set_sources", slideId: slide.id, sources: next });

  const add = () => {
    const link = url.trim();
    const candidate = { id: newId("src"), title: (title.trim() || siteName(link, "")).slice(0, 300), ...(link ? { url: link, kind: "web" as const, accessedAt: new Date().toISOString() } : {}) };
    if (!candidate.title) return setError("Give the source a name or a link.");
    const parsed = SourceReference.safeParse(candidate);
    if (!parsed.success) return setError("Links must start with http:// or https://");
    if (sources.length >= 50) return setError("A slide can list at most 50 sources.");
    set([...sources, parsed.data]);
    setTitle("");
    setUrl("");
    setError(null);
  };

  return (
    <div className="space-y-2">
      {sources.length ? (
        <ol className="m-0 list-none space-y-1 p-0" aria-label="Sources on this slide">
          {sources.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1.5 text-[11.5px] text-[var(--ed-ink)]">
              <span className="w-4 shrink-0 text-right text-[10px] font-bold text-[var(--ed-muted)]">{i + 1}</span>
              {s.kind === "document" ? <FileText size={12} className="shrink-0 text-[var(--ed-faint)]" aria-label="Your file" /> : <Globe2 size={12} className="shrink-0 text-[var(--ed-faint)]" aria-label="Web" />}
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" title={s.url} className="flex min-w-0 flex-1 items-center gap-1 text-[var(--ed-accent)] hover:underline">
                  <span className="truncate">{s.title}</span>
                  <ExternalLink size={10} className="shrink-0" aria-hidden />
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
              )}
              <button type="button" aria-label={`Remove source ${s.title}`} onClick={() => set(sources.filter((x) => x.id !== s.id))}
                className="grid h-5 w-5 shrink-0 place-items-center rounded border-0 bg-transparent text-[var(--ed-faint)] hover:bg-[var(--ed-subtle)] hover:text-[var(--ed-bad)]"><X size={12} /></button>
            </li>
          ))}
        </ol>
      ) : null}
      {sources.length ? (
        <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--ed-ink)]">
          <input type="checkbox" checked={Boolean(slide.showSources)} onChange={(e) => dispatch({ type: "set_show_sources", slideId: slide.id, show: e.target.checked })} />
          Show sources on the slide
        </label>
      ) : (
        <p className="m-0 text-[11px] text-[var(--ed-muted)]">No sources on this slide. Add one where its facts or figures come from.</p>
      )}
      <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className={field} aria-label="Source name" placeholder="Source name, e.g. WHO report 2025" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex gap-1.5">
          <input className={field} aria-label="Source link" type="url" inputMode="url" placeholder="https://… (optional)" value={url} maxLength={2000} onChange={(e) => setUrl(e.target.value)} />
          <button type="submit" className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--ed-line)] bg-[var(--ed-surface)] px-2 text-[11px] font-semibold"><Plus size={12} /> Add</button>
        </div>
        {error && <p role="alert" className="m-0 text-[11px] text-[var(--ed-bad)]">{error}</p>}
      </form>
    </div>
  );
}
