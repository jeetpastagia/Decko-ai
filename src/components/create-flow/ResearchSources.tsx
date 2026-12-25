"use client";

import { ExternalLink, FileText, Globe2, Info } from "lucide-react";
import type { Outline } from "@/features/generation/schemas";
import { siteName } from "@/features/research/sources";

/**
 * What the web research found (v3 Sprint 16 part 2, ADR-037), shown above the outline:
 * the numbered sources the slides will cite, and Google's search suggestions, which
 * Google's terms ask us to show with grounded results. The suggestions are Google's own
 * HTML, so they render only inside a sandboxed frame (no scripts, no same-origin).
 */
export function ResearchSources({ outline }: { outline: Outline }) {
  const sources = outline.sources ?? [];
  if (outline.researchUnavailable && !sources.length) {
    return (
      <p role="status" className="m-0 flex items-start gap-2 rounded-xl border border-[#f1e2b8] bg-[#fffaf0] px-3 py-2.5 text-[12px] text-[#7a5a12]">
        <Info size={15} className="mt-0.5 shrink-0" aria-hidden />
        <span>Web research wasn&apos;t available just now (Google Search may be busy or its free daily limit used up), so this outline uses the AI&apos;s own knowledge. Check facts and figures before you present, or try &quot;New outline&quot; later.</span>
      </p>
    );
  }
  if (!sources.length) return null;
  const web = sources.filter((s) => s.kind === "web").length;
  return (
    <section aria-label="Sources" className="rounded-xl border border-[#e9e6f2] bg-[#fbfaff] p-3">
      <h2 className="m-0 mb-1 flex items-center gap-1.5 text-[12px] font-bold text-[#25233a]"><Globe2 size={14} className="text-[#6246dc]" aria-hidden /> Sources</h2>
      <p className="m-0 mb-2 text-[11px] text-[#6e6c80]">
        {web ? `Found ${web} web source${web === 1 ? "" : "s"}` : "Your files"}{web && sources.length > web ? " and your files" : ""}. Slides cite them by number, and the deck ends with a clickable Sources slide.
      </p>
      <ol className="m-0 grid list-none gap-1 p-0">
        {sources.map((s) => (
          <li key={s.n} className="flex items-center gap-2 text-[12px] text-[#25233a]">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#efeaff] text-[10px] font-bold text-[#6246dc]">{s.n}</span>
            {s.kind === "document" ? <FileText size={13} className="shrink-0 text-[#8a88a0]" aria-label="Your file" /> : <Globe2 size={13} className="shrink-0 text-[#8a88a0]" aria-label="Web" />}
            {s.url ? (
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-w-0 items-center gap-1 text-[#6246dc] hover:underline">
                <span className="truncate">{s.title}</span>
                {!s.title.toLowerCase().includes((s.publisher ?? siteName(s.url, "")).toLowerCase()) && <span className="shrink-0 text-[11px] text-[#8a88a0]">{s.publisher ?? siteName(s.url, "")}</span>}
                <ExternalLink size={11} className="shrink-0" aria-hidden />
              </a>
            ) : (
              <span className="truncate">{s.title}</span>
            )}
          </li>
        ))}
      </ol>
      {outline.research?.suggestionsHtml && (
        <iframe
          title="Google Search suggestions"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<base target="_blank">${outline.research.suggestionsHtml}`}
          className="mt-2 block h-[64px] w-full rounded-lg border-0 bg-transparent"
        />
      )}
      <p className="m-0 mt-2 text-[10.5px] text-[#8a88a0]">AI can still get details wrong. Open a source to check a fact before you present it.</p>
    </section>
  );
}
