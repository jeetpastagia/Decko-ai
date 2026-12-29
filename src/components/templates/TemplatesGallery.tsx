"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Play, Search, Sparkles, SquarePen, X } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { SlideRenderer } from "@/slide-engine/renderer/SlideRenderer";
import { deckTheme } from "@/slide-engine/themes";
import { templateCategories, templateDeck, templates, type Template, type TemplateCategory } from "@/features/templates/catalog";
import { saveTemplateChoice } from "@/features/templates/choice";
import { saveTopicDraft } from "@/features/generation/topic-draft";
import { saveLocalDeck, useLocalDeck } from "@/features/presentations/local-store";
import { cloud } from "@/features/presentations/cloud-client";
import { useAuth } from "@/features/auth/useAuth";
import { loadBrandKit, withBrandKit } from "@/features/brand/kit";

/**
 * Template gallery (v3 Sprint 14, UI design PDF page 6): purpose templates with
 * their own theme, motion style and 3D world. Preview plays it with motion;
 * "Use template" starts with AI or opens it to edit by hand.
 */
export function TemplatesGallery() {
  const [category, setCategory] = useState<TemplateCategory | "All">("All");
  const [query, setQuery] = useState("");
  const [using, setUsing] = useState<Template | null>(null);
  const shown = templates.filter((t) => (category === "All" || t.category === category)
    && (!query.trim() || `${t.name} ${t.blurb} ${t.category}`.toLowerCase().includes(query.trim().toLowerCase())));

  return (
    <AppShell active="templates" crumb="Templates">
      <div className="text-[var(--ed-ink)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="m-0 font-[family-name:var(--font-manrope)] text-[30px] font-extrabold tracking-tight">Templates</h1>
            <p className="m-0 mt-1 text-[13px] text-[var(--ed-muted)]">Ready-made structures for common goals, each with its own motion and 3D world.</p>
          </div>
          <label className="flex w-full max-w-[340px] items-center gap-2 rounded-xl border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-2 focus-within:border-[var(--ed-focus)]">
            <Search size={15} className="text-[var(--ed-muted)]" aria-hidden />
            <span className="sr-only">Search templates</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search templates" className="w-full border-0 bg-transparent text-[13px] outline-none" />
          </label>
        </div>

        <div role="group" aria-label="Category" className="mt-5 flex flex-wrap gap-2">
          {(["All", ...templateCategories] as const).map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
              className={`rounded-lg border-0 px-3.5 py-1.5 text-[12px] font-semibold ${category === c ? "bg-[var(--ed-accent)] text-[var(--ed-on-accent)]" : "bg-[var(--ed-accent-soft)] text-[var(--ed-ink)] hover:bg-[var(--ed-hover)]"}`}>{c}</button>
          ))}
        </div>

        {shown.length ? (
          <ul className="m-0 mt-5 grid list-none gap-4 p-0 md:grid-cols-2 2xl:grid-cols-3">
            {shown.map((t) => <TemplateCard key={t.id} template={t} onUse={() => setUsing(t)} />)}
          </ul>
        ) : (
          <p role="status" className="mt-8 text-[13px] text-[var(--ed-muted)]">No templates match &ldquo;{query}&rdquo;.</p>
        )}
      </div>
      <UseTemplateDialog template={using} onClose={() => setUsing(null)} />
    </AppShell>
  );
}

function TemplateCard({ template, onUse }: { template: Template; onUse: () => void }) {
  const deck = useMemo(() => templateDeck(template), [template]);
  const theme = deckTheme(deck);
  return (
    <li className="lift rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-2.5 shadow-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_28%] gap-2" aria-hidden>
        <div className="pointer-events-none self-center overflow-hidden rounded-lg ring-1 ring-[var(--ed-line)]"><SlideRenderer slide={deck.slides[0]} theme={theme} label={`${template.name} cover`} /></div>
        <div className="pointer-events-none flex flex-col justify-between gap-1.5">
          {deck.slides.slice(1, 4).map((s, i) => <div key={s.id} className="overflow-hidden rounded ring-1 ring-[var(--ed-line)]"><SlideRenderer slide={s} theme={theme} label={`${template.name} slide ${i + 2}`} /></div>)}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 px-1 pb-1">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[15px] font-bold">{template.name}</h2>
          <p className="m-0 text-[11px] text-[var(--ed-muted)]">{deck.slides.length} slides · {template.motionLabel}</p>
        </div>
        <a href={`/present?template=${template.id}`} aria-label={`Preview ${template.name}`}
          className="flex items-center gap-1 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ed-ink)] no-underline hover:border-[var(--ed-accent-line)]"><Play size={12} /> Preview</a>
        <button type="button" onClick={onUse} aria-label={`Use ${template.name} template`}
          className="rounded-lg border-0 bg-[var(--ed-accent)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ed-on-accent)] hover:bg-[var(--ed-accent-hover)]">Use template</button>
      </div>
      <p className="m-0 px-1 pb-1 text-[12px] text-[var(--ed-muted)]">{template.blurb}</p>
    </li>
  );
}

/** "Use template": tell the AI your topic (it follows the structure), or open the template to fill in yourself. */
function UseTemplateDialog({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const auth = useAuth();
  const localDeck = useLocalDeck();
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (template && !d.open) d.showModal?.();
    if (!template && d.open) d.close?.();
  }, [template]);

  function withAi() {
    if (!template) return;
    saveTemplateChoice(template.id);
    if (topic.trim()) saveTopicDraft(topic.trim());
    router.push("/create");
  }

  async function editMyself() {
    if (!template) return;
    setBusy(true);
    setError(null);
    const deck = withBrandKit(templateDeck(template, { fresh: true }), await loadBrandKit());
    if (auth.status === "signed-in") {
      try {
        const created = await cloud.create(deck);
        router.push(`/editor?id=${created.id}`);
        return;
      } catch {
        /* fall back to this browser */
      }
    }
    if (saveLocalDeck(deck)) router.push("/editor");
    else { setError("Couldn't save it in this browser (storage full or blocked)."); setBusy(false); }
  }

  const replacesLocal = auth.status !== "signed-in" && Boolean(localDeck);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="use-template-title"
      className="m-auto w-[min(480px,94vw)] rounded-2xl border border-[var(--ed-line)] bg-[var(--ed-surface)] p-0 text-[var(--ed-ink)] shadow-2xl backdrop:bg-[#1b173c]/50">
      {template && (
        <div className="space-y-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="use-template-title" className="m-0 text-[17px] font-extrabold">Use &ldquo;{template.name}&rdquo;</h2>
              <p className="m-0 mt-0.5 text-[12px] text-[var(--ed-muted)]">{template.slides.length} slides · {template.motionLabel}</p>
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg border-0 bg-transparent text-[var(--ed-muted)] hover:bg-[var(--ed-hover)]"><X size={16} /></button>
          </div>
          <div className="rounded-xl border border-[var(--ed-accent-line)] bg-[var(--ed-accent-soft)] p-3">
            <label htmlFor="template-topic" className="block text-[13px] font-bold">What&apos;s it about?</label>
            <p className="m-0 mb-2 text-[11px] text-[var(--ed-muted)]">The AI writes your slides in this template&apos;s structure, look and motion. You review the outline first.</p>
            <textarea id="template-topic" rows={3} maxLength={500} value={topic} onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. A seed pitch for a recycling app for apartment buildings"
              className="w-full resize-none rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] p-2.5 text-[13px] outline-none focus:border-[var(--ed-focus)]" />
            <button type="button" onClick={withAi} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border-0 bg-[var(--ed-accent)] px-4 py-2.5 text-[13px] font-semibold text-[var(--ed-on-accent)] hover:bg-[var(--ed-accent-hover)]"><Sparkles size={15} /> Create with AI</button>
          </div>
          <div>
            <button type="button" onClick={() => void editMyself()} disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--ed-line)] bg-[var(--ed-surface)] px-4 py-2.5 text-[13px] font-semibold text-[var(--ed-ink)] hover:border-[var(--ed-accent-line)] disabled:opacity-60">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <SquarePen size={15} />} Fill it in myself
            </button>
            <p className="m-0 mt-1.5 text-[11px] text-[var(--ed-muted)]">
              Opens the template in the editor with guide text to replace.
              {replacesLocal && " It replaces the deck saved in this browser."}
            </p>
            {error && <p role="alert" className="m-0 mt-1 text-[12px] text-[var(--ed-bad)]">{error}</p>}
          </div>
        </div>
      )}
    </dialog>
  );
}
